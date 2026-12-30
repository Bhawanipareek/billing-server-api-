import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { BusinessModel } from '../src/models/Business.js';
import { OutletModel } from '../src/models/Outlet.js';
import { UserModel } from '../src/models/User.js';
import { RoomTypeModel } from '../src/models/RoomType.js';
import { RoomModel } from '../src/models/Room.js';
import { ReservationModel } from '../src/models/Reservation.js';
import { FolioModel } from '../src/models/Folio.js';
import { OrderModel } from '../src/models/Order.js';
import {
  UserRole,
  OutletType,
  BusinessStatus,
  RoomStatus,
  ReservationStatus,
  OrderStatus,
} from '@hotel-pos/shared-types';

describe('Hotel Management & Reports Suite', () => {
  const app = createApp();

  let tokenManager: string;
  let businessId: string;
  let outletId: string;

  beforeEach(async () => {
    const passwordHash = await bcrypt.hash('Test@1234', 10);

    const business = await BusinessModel.create({
      name: 'Grand Heritage Hotel & Resort',
      contactEmail: 'contact@grandheritage.com',
      contactPhone: '9876543210',
      status: BusinessStatus.ACTIVE,
    });
    businessId = business._id.toString();

    const outlet = await OutletModel.create({
      businessId: business._id,
      name: 'Grand Heritage Udaipur',
      code: 'GHU-01',
      type: OutletType.HOTEL,
      address: { street: 'Palace Rd', city: 'Udaipur', state: 'RJ', postalCode: '313001', country: 'India' },
      phone: '9876543211',
      email: 'udaipur@grandheritage.com',
    });
    outletId = outlet._id.toString();

    await UserModel.create({
      businessId: business._id,
      outletIds: [outlet._id],
      name: 'Hotel Manager',
      email: 'manager@grandheritage.com',
      phone: '9876543212',
      passwordHash,
      role: UserRole.OUTLET_MANAGER,
      status: 'ACTIVE',
    });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'manager@grandheritage.com', password: 'Test@1234', outletId });
    tokenManager = loginRes.body.data.accessToken;
  });

  it('Hotel Flow: Room Type -> Room -> Reservation -> Check-in -> Restaurant Room Charge -> Check-out & Folio Settlement', async () => {
    // 1. Create Room Type: Royal Suite (?5,000 / night = 500000 paise)
    const typeRes = await request(app)
      .post('/api/v1/hotel/room-types')
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({
        name: 'Royal Lakeview Suite',
        basePrice: 500000,
        maxOccupancy: 3,
        amenities: ['Lake View', 'Jacuzzi', 'King Bed', 'WiFi'],
      });

    expect(typeRes.status).toBe(201);
    const roomTypeId = typeRes.body.data._id;

    // 2. Create Room 301
    const roomRes = await request(app)
      .post('/api/v1/hotel/rooms')
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({
        roomTypeId,
        roomNumber: '301',
        floor: 3,
      });

    expect(roomRes.status).toBe(201);
    const roomId = roomRes.body.data._id;
    expect(roomRes.body.data.status).toBe(RoomStatus.AVAILABLE);

    // 3. Create Reservation with advance ?1,000 (100000 paise)
    const checkInDate = new Date();
    const checkOutDate = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const resRes = await request(app)
      .post('/api/v1/hotel/reservations')
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({
        roomId,
        guestName: 'Vikramaditya Rathore',
        guestPhone: '9876549999',
        guestEmail: 'vikram@rathore.com',
        checkInDate,
        checkOutDate,
        advancePaid: 100000,
      });

    expect(resRes.status).toBe(201);
    const reservationId = resRes.body.data.reservation._id;

    // Room status should now be RESERVED
    const roomsAfterReserveRes = await request(app)
      .get('/api/v1/hotel/rooms')
      .set('Authorization', `Bearer ${tokenManager}`);
    const roomAfterReserve = roomsAfterReserveRes.body.data.find((r: any) => r._id === roomId);
    expect(roomAfterReserve?.status).toBe(RoomStatus.RESERVED);

    // 4. Check-in Guest
    const checkinRes = await request(app)
      .post(`/api/v1/hotel/reservations/${reservationId}/checkin`)
      .set('Authorization', `Bearer ${tokenManager}`);

    expect(checkinRes.status).toBe(200);
    const roomsAfterCheckinRes = await request(app)
      .get('/api/v1/hotel/rooms')
      .set('Authorization', `Bearer ${tokenManager}`);
    const roomAfterCheckin = roomsAfterCheckinRes.body.data.find((r: any) => r._id === roomId);
    expect(roomAfterCheckin?.status).toBe(RoomStatus.OCCUPIED);

    // Folio should have room charge of 500000 and advance of 100000 -> balance 400000
    const folioRes = await request(app)
      .get(`/api/v1/hotel/folios/${reservationId}`)
      .set('Authorization', `Bearer ${tokenManager}`);

    expect(folioRes.status).toBe(200);
    expect(folioRes.body.data.totalCharges).toBe(500000);
    expect(folioRes.body.data.totalPaid).toBe(100000);
    expect(folioRes.body.data.balanceDue).toBe(400000);

    // 5. Spec Section 38: Charge Restaurant Order (?1,250 = 125000 paise) to Room 301
    const dummyOrder = await OrderModel.create({
      businessId,
      outletId,
      orderNumber: 'ORD-ROOM-001',
      channel: 'DINE_IN',
      items: [],
      status: OrderStatus.CONFIRMED,
      calculation: { grandTotal: 125000 },
    });

    const chargeRes = await request(app)
      .post('/api/v1/hotel/folios/charge-room')
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({
        roomId,
        orderId: dummyOrder._id.toString(),
        amount: 125000,
        description: 'Dinner at Royal Dining Restaurant',
      });

    expect(chargeRes.status).toBe(200);
    expect(chargeRes.body.data.totalCharges).toBe(625000); // 500000 room + 125000 restaurant
    expect(chargeRes.body.data.balanceDue).toBe(525000); // 625000 - 100000 advance

    // 6. Check-out Guest & Settle Folio
    const checkoutRes = await request(app)
      .post(`/api/v1/hotel/reservations/${reservationId}/checkout`)
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({
        payments: [{ amount: 525000, method: 'CARD' }],
      });

    expect(checkoutRes.status).toBe(200);
    expect(checkoutRes.body.data.folio.isSettled).toBe(true);
    expect(checkoutRes.body.data.folio.balanceDue).toBe(0);

    // Room should be transitioned to CLEANING
    const roomsAfterCheckoutRes = await request(app)
      .get('/api/v1/hotel/rooms')
      .set('Authorization', `Bearer ${tokenManager}`);
    const roomAfterCheckout = roomsAfterCheckoutRes.body.data.find((r: any) => r._id === roomId);
    expect(roomAfterCheckout?.status).toBe(RoomStatus.CLEANING);
  });

  it('Reports & Dashboard: retrieves daily stats and CSV export', async () => {
    const statsRes = await request(app)
      .get('/api/v1/reports/dashboard-stats')
      .set('Authorization', `Bearer ${tokenManager}`);

    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.todaySales).toBeDefined();
    expect(statsRes.body.data.orderCount).toBeDefined();

    const csvRes = await request(app)
      .get('/api/v1/reports/export-csv')
      .set('Authorization', `Bearer ${tokenManager}`);

    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Order Number,Channel,Table');
  });
});
