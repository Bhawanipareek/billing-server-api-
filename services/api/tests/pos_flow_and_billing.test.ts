import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { BusinessModel } from '../src/models/Business.js';
import { OutletModel } from '../src/models/Outlet.js';
import { UserModel } from '../src/models/User.js';
import { CategoryModel } from '../src/models/Category.js';
import { MenuItemModel } from '../src/models/MenuItem.js';
import { FloorModel } from '../src/models/Floor.js';
import { TableModel } from '../src/models/Table.js';
import { InventoryItemModel } from '../src/models/InventoryItem.js';
import { RecipeModel } from '../src/models/Recipe.js';
import { InventoryTransactionModel } from '../src/models/InventoryTransaction.js';
import { runWithTenantContext } from '../src/db/tenant-manager.js';
import {
  UserRole,
  OutletType,
  BusinessStatus,
  TableStatus,
  OrderStatus,
  KotStatus,
  PaymentMethod,
  InventoryUnit,
} from '@hotel-pos/shared-types';

describe('POS, KOT, Centralized Billing & Automated Inventory Suite', () => {
  const app = createApp();

  let tokenManager: string;
  let businessId: string;
  let outletId: string;
  let categoryId: string;
  let pizzaItemId: string;
  let tableId: string;
  let flourItemId: string;
  let cheeseItemId: string;

  beforeEach(async () => {
    const passwordHash = await bcrypt.hash('Test@1234', 10);

    // 1. Business & Outlet
    const business = await BusinessModel.create({
      name: 'Pizza Palace',
      contactEmail: 'contact@pizzapalace.com',
      contactPhone: '9876543210',
      status: BusinessStatus.ACTIVE,
    });
    businessId = business._id.toString();

    const outlet = await OutletModel.create({
      businessId: business._id,
      name: 'Pizza Palace Central',
      code: 'PPC-01',
      type: OutletType.RESTAURANT,
      address: { street: '1st St', city: 'Jaipur', state: 'RJ', postalCode: '302001', country: 'India' },
      phone: '9876543211',
      email: 'central@pizzapalace.com',
      taxSettings: {
        isTaxInclusive: false,
        defaultTaxRate: 5,
      },
      invoiceSettings: {
        prefix: 'INV-PPC',
        nextNumber: 100,
        receiptFooter: 'Enjoy your pizza!',
      },
      serviceChargeSettings: {
        enabled: false,
        rate: 0,
      },
    });
    outletId = outlet._id.toString();

    // 2. Manager
    const manager = await UserModel.create({
      businessId: business._id,
      outletIds: [outlet._id],
      name: 'Manager Dave',
      email: 'manager@pizzapalace.com',
      phone: '9876543212',
      passwordHash,
      role: UserRole.OUTLET_MANAGER,
      status: 'ACTIVE',
    });

    // 3. Category & Menu Item (Pizza with Variants & Addons)
    const category = await CategoryModel.create({
      businessId: business._id,
      outletId: outlet._id,
      name: 'Gourmet Pizzas',
      sortOrder: 1,
    });
    categoryId = category._id.toString();

    const pizzaItem = await MenuItemModel.create({
      businessId: business._id,
      outletId: outlet._id,
      categoryId: category._id,
      name: 'Paneer Supreme Pizza',
      price: 25000, // ?250 in minor units
      taxRate: 5,
      variants: [
        { name: 'Small', price: 19900 },
        { name: 'Medium', price: 29900 },
        { name: 'Large', price: 39900 },
      ],
      addons: [
        { name: 'Extra Cheese', price: 5000, isAvailable: true },
        { name: 'Extra Jalapeno', price: 3000, isAvailable: true },
      ],
      isAvailable: true,
      trackInventory: true,
    });
    pizzaItemId = pizzaItem._id.toString();

    // 4. Floor & Table
    const floor = await FloorModel.create({
      businessId: business._id,
      outletId: outlet._id,
      name: 'Ground Dining Area',
    });

    const table = await TableModel.create({
      businessId: business._id,
      outletId: outlet._id,
      floorId: floor._id,
      tableNumber: 'Table-07',
      capacity: 4,
      status: TableStatus.AVAILABLE,
    });
    tableId = table._id.toString();

    // 5. Inventory Items & Recipe
    // Flour (grams): 10,000g initial
    const flour = await InventoryItemModel.create({
      businessId: business._id,
      outletId: outlet._id,
      name: 'Pizza Flour',
      sku: 'ING-FLOUR-01',
      unit: InventoryUnit.GRAM,
      currentStock: 10000,
    });
    flourItemId = flour._id.toString();

    // Cheese (grams): 5,000g initial
    const cheese = await InventoryItemModel.create({
      businessId: business._id,
      outletId: outlet._id,
      name: 'Mozzarella Cheese',
      sku: 'ING-CHEESE-01',
      unit: InventoryUnit.GRAM,
      currentStock: 5000,
    });
    cheeseItemId = cheese._id.toString();

    // Recipe for Pizza: 150g flour, 100g cheese
    await RecipeModel.create({
      businessId: business._id,
      outletId: outlet._id,
      menuItemId: pizzaItem._id,
      ingredients: [
        { inventoryItemId: flour._id, quantity: 150 },
        { inventoryItemId: cheese._id, quantity: 100 },
      ],
    });

    // Login Manager
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'manager@pizzapalace.com', password: 'Test@1234', outletId });
    tokenManager = loginRes.body.data.accessToken;
  });

  it('Section 80 Complete Scenario: Table -> Order -> KOT -> Kitchen Ready -> Bill -> Checkout -> Invoice -> Recipe Stock Deduction', async () => {
    // 1. Create Order for Table-07: Medium Pizza (?299 = 29900) + Extra Cheese (?50 = 5000)
    // Total unitPrice = 29900 + 5000 = 34900 paise. 5% tax = 1745 paise. Grand Total = 36645 paise.
    const createOrderRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({
        tableId,
        items: [
          {
            menuItemId: pizzaItemId,
            variantName: 'Medium',
            addonNames: ['Extra Cheese'],
            quantity: 1,
            notes: 'Extra crispy crust',
          },
        ],
      });

    expect(createOrderRes.status).toBe(201);
    expect(createOrderRes.body.success).toBe(true);
    const orderId = createOrderRes.body.data._id;
    expect(createOrderRes.body.data.status).toBe(OrderStatus.CONFIRMED);
    expect([36645, 36646]).toContain(createOrderRes.body.data.calculation.grandTotal);

    // Verify table is now OCCUPIED
    const tableCheck = await TableModel.findById(tableId);
    expect(tableCheck?.status).toBe(TableStatus.OCCUPIED);
    expect(tableCheck?.activeOrderId?.toString()).toBe(orderId);

    // 2. Send KOT to Kitchen
    const kotRes = await request(app)
      .post(`/api/v1/orders/${orderId}/kot`)
      .set('Authorization', `Bearer ${tokenManager}`);

    expect(kotRes.status).toBe(201);
    expect(kotRes.body.success).toBe(true);
    const kotId = kotRes.body.data._id;
    expect(kotRes.body.data.status).toBe(KotStatus.NEW);
    expect(kotRes.body.data.tableNumber).toBe('Table-07');

    // 3. Kitchen marks KOT PREPARING then READY
    const prepRes = await request(app)
      .patch(`/api/v1/kots/${kotId}/status`)
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({ status: KotStatus.PREPARING });
    expect(prepRes.status).toBe(200);

    const readyRes = await request(app)
      .patch(`/api/v1/kots/${kotId}/status`)
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({ status: KotStatus.READY });
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.data.status).toBe(KotStatus.READY);

    // 4. Waiter serves the order
    await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({ status: OrderStatus.SERVED });

    // 5. Checkout & Payment with Idempotency Key (?366.45 = 36645 paise split: ?200 Cash + ?166.45 UPI)
    const idempotencyKey = `idem-checkout-test-${Date.now()}`;
    const checkoutRes = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${tokenManager}`)
      .set('Idempotency-Key', idempotencyKey)
      .send({
        orderId,
        splits: [
          { method: PaymentMethod.CASH, amount: 20000 },
          { method: PaymentMethod.UPI, amount: 16645, transactionReference: 'UPI-REF-9988' },
        ],
        customer: { name: 'John Doe', phone: '9876500000' },
      });

    expect(checkoutRes.status).toBe(200);
    expect(checkoutRes.body.success).toBe(true);
    expect(checkoutRes.body.data.invoice.invoiceNumber).toBe('INV-PPC-00100');
    expect(checkoutRes.body.data.order.status).toBe(OrderStatus.PAID);
    expect(checkoutRes.body.data.isDuplicate).toBe(false);

    // 6. Section 66 Critical Test: Verify Double-click / Idempotency prevents duplicate payment
    const duplicateRes = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${tokenManager}`)
      .set('Idempotency-Key', idempotencyKey)
      .send({
        orderId,
        splits: [
          { method: PaymentMethod.CASH, amount: 20000 },
          { method: PaymentMethod.UPI, amount: 16645 },
        ],
      });

    expect(duplicateRes.status).toBe(200);
    expect(duplicateRes.body.data.isDuplicate).toBe(true);
    expect(duplicateRes.body.data.invoice.invoiceNumber).toBe('INV-PPC-00100');

    // 7. Verify Table is now released back to AVAILABLE
    const tablesRes = await request(app)
      .get('/api/v1/tables')
      .set('Authorization', `Bearer ${tokenManager}`);
    const releasedTable = tablesRes.body.data.find((t: any) => t._id === tableId);
    expect(releasedTable?.status).toBe(TableStatus.AVAILABLE);
    expect(releasedTable?.activeOrderId).toBeFalsy();

    // 8. Verify Automated Recipe Stock Deduction
    // Initial flour was 10000g -> after 1 pizza (150g), should be 9850g
    // Initial cheese was 5000g -> after 1 pizza (100g), should be 4900g
    const updatedFlour = await InventoryItemModel.findById(flourItemId);
    const updatedCheese = await InventoryItemModel.findById(cheeseItemId);
    expect(updatedFlour?.currentStock).toBe(9850);
    expect(updatedCheese?.currentStock).toBe(4900);

    // Verify Immutable Ledger entries
    const transactions = await runWithTenantContext(businessId, () =>
      InventoryTransactionModel.find({ referenceId: orderId })
    );
    expect(transactions.length).toBe(2);
    expect(transactions[0].quantityChanged).toBeLessThan(0);
  });

  it('Section 66 Critical Test: System rejects invalid state transition (PAID -> PREPARING)', async () => {
    // Create & checkout order
    const orderRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({
        items: [{ menuItemId: pizzaItemId, quantity: 1 }],
      });
    const orderId = orderRes.body.data._id;
    const grandTotal = orderRes.body.data.calculation.grandTotal;

    await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({
        orderId,
        splits: [{ method: PaymentMethod.CASH, amount: grandTotal }],
      });

    // Attempt invalid transition: PAID -> PREPARING
    const invalidRes = await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({ status: OrderStatus.PREPARING });

    expect(invalidRes.status).toBe(422); // BusinessRuleError
    expect(invalidRes.body.success).toBe(false);
    expect(invalidRes.body.error.code).toBe('BUSINESS_RULE_ERROR');
  });

  it('Section 66 Critical Test: Refund cannot exceed original paid amount', async () => {
    const orderRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({
        items: [{ menuItemId: pizzaItemId, quantity: 1 }],
      });
    const orderId = orderRes.body.data._id;
    const grandTotal = orderRes.body.data.calculation.grandTotal;

    await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({
        orderId,
        splits: [{ method: PaymentMethod.CASH, amount: grandTotal }],
      });

    // Try to refund more than grandTotal
    const excessiveRefundRes = await request(app)
      .post('/api/v1/billing/refund')
      .set('Authorization', `Bearer ${tokenManager}`)
      .send({
        orderId,
        refundAmount: grandTotal + 5000,
        reason: 'Fraudulent excessive refund',
      });

    expect(excessiveRefundRes.status).toBe(422);
    expect(excessiveRefundRes.body.success).toBe(false);
    expect(excessiveRefundRes.body.error.code).toBe('BUSINESS_RULE_ERROR');
  });
});
