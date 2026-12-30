import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { BusinessModel } from '../src/models/Business.js';
import { OutletModel } from '../src/models/Outlet.js';
import { UserModel } from '../src/models/User.js';
import { CategoryModel } from '../src/models/Category.js';
import { MenuItemModel } from '../src/models/MenuItem.js';
import {
  UserRole,
  OutletType,
  BusinessStatus,
  DeliveryStatus,
  DeliveryPartnerStatus,
} from '@hotel-pos/shared-types';

describe('Home Delivery & Takeaway Feature Suite', () => {
  const app = createApp();

  let tokenManager: string;
  let tokenRider: string;
  let businessId: string;
  let outletId: string;
  let pizzaItemId: string;
  let riderId: string;

  beforeEach(async () => {
    const passwordHash = await bcrypt.hash('Test@1234', 10);

    // 1. Business & Outlet with delivery settings
    const business = await BusinessModel.create({
      name: 'Delhi Royal Feast',
      contactEmail: 'contact@royalfeast.com',
      contactPhone: '9876543210',
      status: BusinessStatus.ACTIVE,
    });
    businessId = business._id.toString();

    const outlet = await OutletModel.create({
      businessId: business._id,
      name: 'Royal Feast Central Delhi',
      code: 'RF-DEL-01',
      type: OutletType.RESTAURANT,
      address: { street: 'Connaught Place', city: 'New Delhi', state: 'Delhi', postalCode: '110001', country: 'India' },
      phone: '9876543211',
      email: 'delhi@royalfeast.com',
      taxSettings: {
        isTaxInclusive: false,
        defaultTaxRate: 5,
        cgstRate: 2.5,
        sgstRate: 2.5,
      },
      deliverySettings: {
        defaultPackingCharge: 2000,
        defaultDeliveryCharge: 4000,
      },
    });
    outletId = outlet._id.toString();

    // 2. Manager
    await UserModel.create({
      businessId: business._id,
      outletIds: [outlet._id],
      name: 'Manager Ramesh',
      email: 'manager@royalfeast.com',
      phone: '9876543212',
      passwordHash,
      role: UserRole.OUTLET_MANAGER,
      status: 'ACTIVE',
    });

    // 3. Delivery Partner (Rider)
    const rider = await UserModel.create({
      businessId: business._id,
      outletIds: [outlet._id],
      name: 'Vikram Rider',
      email: 'rider.vikram@royalfeast.com',
      phone: '9988776655',
      passwordHash,
      role: UserRole.DELIVERY_BOY,
      status: 'ACTIVE',
      deliveryStatus: DeliveryPartnerStatus.AVAILABLE,
      totalDeliveriesCompleted: 0,
    });
    riderId = rider._id.toString();

    // 4. Menu Item
    const category = await CategoryModel.create({
      businessId: business._id,
      outletId: outlet._id,
      name: 'Main Course',
    });

    const item = await MenuItemModel.create({
      businessId: business._id,
      outletId: outlet._id,
      categoryId: category._id,
      name: 'Paneer Butter Masala',
      price: 25000, // ₹250
      taxRate: 5,
      isAvailable: true,
    });
    pizzaItemId = item._id.toString();

    // Login Manager
    const loginMgr = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'manager@royalfeast.com', password: 'Test@1234', outletId });
    tokenManager = loginMgr.body.data.accessToken;

    // Login Rider
    const loginRdr = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'rider.vikram@royalfeast.com', password: 'Test@1234', outletId });
    tokenRider = loginRdr.body.data.accessToken;
  });

  it('1. Takeaway order correctly includes ₹20 packing charge', async () => {
    const res = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tokenManager}`)
      .set('x-outlet-id', outletId)
      .send({
        channel: 'TAKEAWAY',
        customerName: 'Rohit Kumar',
        customerPhone: '9876543210',
        packingCharge: 2000,
        items: [{ menuItemId: pizzaItemId, quantity: 1 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.calculation.packingCharge).toBe(2000);
    expect(res.body.data.calculation.subtotal).toBe(25000);
    // 25000 + 1250 (5% tax) + 2000 (packing) = 28250
    expect(res.body.data.calculation.grandTotal).toBe(28250);
  });

  it('2. Home Delivery strictly enforces mandatory Customer Name, Phone, and Address', async () => {
    // Missing address
    const res1 = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tokenManager}`)
      .set('x-outlet-id', outletId)
      .send({
        channel: 'DELIVERY',
        customerName: 'Anil Gupta',
        customerPhone: '9811223344',
        items: [{ menuItemId: pizzaItemId, quantity: 1 }],
      });

    expect([400, 422]).toContain(res1.status);

    // Missing phone
    const res2 = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tokenManager}`)
      .set('x-outlet-id', outletId)
      .send({
        channel: 'DELIVERY',
        customerName: 'Anil Gupta',
        deliveryAddress: { street: 'Block C, Sector 12' },
        items: [{ menuItemId: pizzaItemId, quantity: 1 }],
      });

    expect([400, 422]).toContain(res2.status);
  });

  it('3. Complete Home Delivery flow: Order creation -> 1-Click Auto Assign -> Out for Delivery -> Delivered -> Rider stats', async () => {
    // A. Create Delivery Order
    const createRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tokenManager}`)
      .set('x-outlet-id', outletId)
      .send({
        channel: 'DELIVERY',
        customerName: 'Suman Roy',
        customerPhone: '9822334455',
        deliveryAddress: {
          street: 'Flat 304, Green Heights',
          landmark: 'Near City Park',
          city: 'New Delhi',
        },
        paymentMode: 'COD',
        packingCharge: 2000,
        deliveryCharge: 4000,
        items: [{ menuItemId: pizzaItemId, quantity: 2 }],
      });

    if (createRes.status !== 201) {
      console.log('CREATE RES ERROR:', JSON.stringify(createRes.body));
    }
    expect(createRes.status).toBe(201);
    const order = createRes.body.data;
    expect(order.deliveryStatus).toBe(DeliveryStatus.PENDING);
    expect(order.calculation.packingCharge).toBe(2000);
    expect(order.calculation.deliveryCharge).toBe(4000);
    expect(order.paymentMode).toBe('COD');

    // B. Manager 1-Click Auto-Assigns next available rider
    const autoAssignRes = await request(app)
      .post(`/api/v1/delivery/auto-assign/${order._id}`)
      .set('Authorization', `Bearer ${tokenManager}`)
      .set('x-outlet-id', outletId);

    expect(autoAssignRes.status).toBe(200);
    expect(autoAssignRes.body.data.order.deliveryStatus).toBe(DeliveryStatus.ASSIGNED);
    expect(autoAssignRes.body.data.rider.name).toBe('Vikram Rider');

    // Verify rider is now ON_DELIVERY
    const riderAfterAssign = await UserModel.findById(riderId);
    expect(riderAfterAssign?.deliveryStatus).toBe(DeliveryPartnerStatus.ON_DELIVERY);

    // C. Rider views their assigned orders
    const myOrdersRes = await request(app)
      .get('/api/v1/delivery/my-orders')
      .set('Authorization', `Bearer ${tokenRider}`)
      .set('x-outlet-id', outletId);

    expect(myOrdersRes.status).toBe(200);
    expect(myOrdersRes.body.data.length).toBe(1);
    expect(myOrdersRes.body.data[0].customerName).toBe('Suman Roy');
    expect(myOrdersRes.body.data[0].paymentMode).toBe('COD');

    // D. Rider marks OUT_FOR_DELIVERY
    const outRes = await request(app)
      .patch(`/api/v1/delivery/status/${order._id}`)
      .set('Authorization', `Bearer ${tokenRider}`)
      .set('x-outlet-id', outletId)
      .send({ status: DeliveryStatus.OUT_FOR_DELIVERY });

    expect(outRes.status).toBe(200);
    expect(outRes.body.data.deliveryStatus).toBe(DeliveryStatus.OUT_FOR_DELIVERY);

    // E. Rider marks DELIVERED
    const deliveredRes = await request(app)
      .patch(`/api/v1/delivery/status/${order._id}`)
      .set('Authorization', `Bearer ${tokenRider}`)
      .set('x-outlet-id', outletId)
      .send({ status: DeliveryStatus.DELIVERED });

    expect(deliveredRes.status).toBe(200);
    expect(deliveredRes.body.data.deliveryStatus).toBe(DeliveryStatus.DELIVERED);

    // Verify Rider is freed back to AVAILABLE and totalDeliveriesCompleted is incremented
    const freedRider = await UserModel.findById(riderId);
    expect(freedRider?.deliveryStatus).toBe(DeliveryPartnerStatus.AVAILABLE);
    expect(freedRider?.totalDeliveriesCompleted).toBe(1);

    // F. Manager checks Fleet status
    const fleetRes = await request(app)
      .get('/api/v1/delivery/riders')
      .set('Authorization', `Bearer ${tokenManager}`)
      .set('x-outlet-id', outletId);

    expect(fleetRes.status).toBe(200);
    const fleetRider = fleetRes.body.data.find((r: any) => (r._id || r.id)?.toString() === riderId.toString());
    expect(fleetRider).toBeDefined();
    expect(fleetRider.totalDeliveriesCompleted).toBe(1);
    expect(fleetRider.deliveryStatus).toBe(DeliveryPartnerStatus.AVAILABLE);
  });
});
