import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { BusinessModel } from '../src/models/Business.js';
import { OutletModel } from '../src/models/Outlet.js';
import { UserModel } from '../src/models/User.js';
import { AuditLogModel } from '../src/models/AuditLog.js';
import { ImpersonationSessionModel } from '../src/models/ImpersonationSession.js';
import { UserRole, OutletType } from '@hotel-pos/shared-types';

describe('Super Admin Impersonation & Audit Trail Suite', () => {
  const app = createApp();

  let tokenSuperAdmin: string;
  let tokenOwner: string;
  let businessId: string;
  let outletId: string;

  beforeEach(async () => {
    const passwordHash = await bcrypt.hash('Test@1234', 10);

    // Super Admin
    await UserModel.create({
      name: 'Super Admin',
      email: 'admin@platform.com',
      phone: '0000000000',
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      status: 'ACTIVE',
    });

    // Business & Outlet
    const business = await BusinessModel.create({
      name: 'Customer Hotel',
      contactEmail: 'contact@customerhotel.com',
      contactPhone: '1111111111',
    });
    businessId = business._id.toString();

    const outlet = await OutletModel.create({
      businessId: business._id,
      name: 'Customer Outlet 1',
      code: 'CO-01',
      type: OutletType.HOTEL,
      address: { street: 'Main Rd', city: 'Delhi', state: 'DL', postalCode: '110001', country: 'India' },
      phone: '1111111111',
      email: 'outlet1@customerhotel.com',
    });
    outletId = outlet._id.toString();

    // Customer Owner
    await UserModel.create({
      businessId: business._id,
      name: 'Customer Owner',
      email: 'owner@customerhotel.com',
      phone: '1111111112',
      passwordHash,
      role: UserRole.BUSINESS_OWNER,
      status: 'ACTIVE',
    });

    const superRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@platform.com', password: 'Test@1234' });
    tokenSuperAdmin = superRes.body.data.accessToken;

    const ownerRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'owner@customerhotel.com', password: 'Test@1234' });
    tokenOwner = ownerRes.body.data.accessToken;
  });

  it('Regular user cannot start an impersonation session (403)', async () => {
    const res = await request(app)
      .post('/api/v1/impersonate/start')
      .set('Authorization', `Bearer ${tokenOwner}`)
      .send({
        businessId,
        outletId,
        reason: 'Unauthorized attempt to impersonate',
      });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('Super Admin can start impersonation and audit log is recorded', async () => {
    const res = await request(app)
      .post('/api/v1/impersonate/start')
      .set('Authorization', `Bearer ${tokenSuperAdmin}`)
      .send({
        businessId,
        outletId,
        reason: 'Customer reported issue with invoice numbering format',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.impersonationToken).toBeDefined();
    expect(res.body.data.sessionId).toBeDefined();
    expect(res.body.data.outlet.code).toBe('CO-01');

    // Verify session record in DB
    const session = await ImpersonationSessionModel.findById(res.body.data.sessionId);
    expect(session).toBeDefined();
    expect(session?.isActive).toBe(true);
    expect(session?.reason).toBe('Customer reported issue with invoice numbering format');

    // Verify Audit Log
    const auditLogs = await AuditLogModel.find({ action: 'IMPERSONATION_STARTED' });
    expect(auditLogs.length).toBe(1);
    expect(auditLogs[0].isImpersonated).toBe(true);

    // Super Admin exits impersonation
    const exitRes = await request(app)
      .post('/api/v1/impersonate/exit')
      .set('Authorization', `Bearer ${tokenSuperAdmin}`)
      .send({ sessionId: res.body.data.sessionId });

    expect(exitRes.status).toBe(200);
    expect(exitRes.body.success).toBe(true);

    const updatedSession = await ImpersonationSessionModel.findById(res.body.data.sessionId);
    expect(updatedSession?.isActive).toBe(false);
    expect(updatedSession?.endedAt).toBeDefined();
  });
});
