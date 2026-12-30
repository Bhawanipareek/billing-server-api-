import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { BusinessModel } from '../src/models/Business.js';
import { OutletModel } from '../src/models/Outlet.js';
import { UserModel } from '../src/models/User.js';
import { UserRole, OutletType, BusinessStatus } from '@hotel-pos/shared-types';

describe('Tenant & Outlet Isolation Suite', () => {
  const app = createApp();

  let tokenOwnerA: string;
  let tokenWaiterA1: string;
  let businessAId: string;
  let businessBId: string;
  let outletA1Id: string;
  let outletA2Id: string;

  beforeEach(async () => {
    const passwordHash = await bcrypt.hash('Test@1234', 10);

    // Business A
    const businessA = await BusinessModel.create({
      name: 'Business A Cafe',
      contactEmail: 'contact@business-a.com',
      contactPhone: '1111111111',
      status: BusinessStatus.ACTIVE,
    });
    businessAId = businessA._id.toString();

    // Business B
    const businessB = await BusinessModel.create({
      name: 'Business B Hotel',
      contactEmail: 'contact@business-b.com',
      contactPhone: '2222222222',
      status: BusinessStatus.ACTIVE,
    });
    businessBId = businessB._id.toString();

    // Outlets for Business A
    const outletA1 = await OutletModel.create({
      businessId: businessA._id,
      name: 'Business A Outlet 1',
      code: 'BA-01',
      type: OutletType.CAFE,
      address: { street: '1st St', city: 'Jaipur', state: 'RJ', postalCode: '302001', country: 'India' },
      phone: '1111111111',
      email: 'a1@test.com',
    });
    outletA1Id = outletA1._id.toString();

    const outletA2 = await OutletModel.create({
      businessId: businessA._id,
      name: 'Business A Outlet 2',
      code: 'BA-02',
      type: OutletType.CAFE,
      address: { street: '2nd St', city: 'Jaipur', state: 'RJ', postalCode: '302001', country: 'India' },
      phone: '1111111112',
      email: 'a2@test.com',
    });
    outletA2Id = outletA2._id.toString();

    // Owner of Business A
    await UserModel.create({
      businessId: businessA._id,
      name: 'Owner A',
      email: 'owner-a@test.com',
      phone: '1111111111',
      passwordHash,
      role: UserRole.BUSINESS_OWNER,
      status: 'ACTIVE',
    });

    // Waiter assigned ONLY to Outlet A1
    await UserModel.create({
      businessId: businessA._id,
      outletIds: [outletA1._id],
      name: 'Waiter A1',
      email: 'waiter-a1@test.com',
      phone: '1111111113',
      passwordHash,
      role: UserRole.WAITER,
      status: 'ACTIVE',
    });

    // Login Owner A
    const loginOwnerRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'owner-a@test.com', password: 'Test@1234' });
    tokenOwnerA = loginOwnerRes.body.data.accessToken;

    // Login Waiter A1
    const loginWaiterRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'waiter-a1@test.com', password: 'Test@1234' });
    tokenWaiterA1 = loginWaiterRes.body.data.accessToken;
  });

  it('Owner A cannot access or query Outlets from Business B', async () => {
    const res = await request(app)
      .get(`/api/v1/outlets?businessId=${businessBId}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('AUTHORIZATION_ERROR');
  });

  it('Owner A cannot create an outlet under Business B', async () => {
    const res = await request(app)
      .post('/api/v1/outlets')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({
        businessId: businessBId,
        name: 'Malicious Outlet',
        code: 'MAL-01',
        type: OutletType.CAFE,
        address: { street: 'Street', city: 'City', state: 'State', postalCode: '123456', country: 'India' },
        phone: '9876543210',
        email: 'malicious@test.com',
      });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('AUTHORIZATION_ERROR');
  });

  it('RBAC Enforcement: Waiter cannot create or update staff users', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokenWaiterA1}`)
      .send({
        name: 'New Cashier',
        email: 'newcashier@test.com',
        phone: '9876543210',
        password: 'Password@123',
        role: UserRole.CASHIER,
      });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('AUTHORIZATION_ERROR');
  });
});
