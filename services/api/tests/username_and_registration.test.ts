import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { UserModel } from '../src/models/User.js';
import { UserRole } from '@hotel-pos/shared-types';

describe('Username, Duplicate Email & Availability Tests', () => {
  const app = createApp();

  beforeEach(async () => {
    const passwordHash = await bcrypt.hash('Password@123', 10);
    await UserModel.create({
      username: 'rajesh_owner',
      name: 'Rajesh Sharma',
      email: 'owner@test.com',
      phone: '9876500001',
      passwordHash,
      role: UserRole.BUSINESS_OWNER,
      status: 'ACTIVE',
    });
  });

  it('GET /api/v1/auth/check-username - should report taken username as unavailable', async () => {
    const res = await request(app).get('/api/v1/auth/check-username?username=rajesh_owner');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.available).toBe(false);
  });

  it('GET /api/v1/auth/check-username - should report unused username as available', async () => {
    const res = await request(app).get('/api/v1/auth/check-username?username=fresh_unique_biz');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.available).toBe(true);
  });

  it('POST /api/v1/auth/login - should log in using username instead of email', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: 'rajesh_owner',
        password: 'Password@123',
      });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.username).toBe('rajesh_owner');
    expect(res.body.data.accessToken).toBeDefined();
  });

  it('Should allow two users with the SAME email but DIFFERENT usernames', async () => {
    const passwordHash = await bcrypt.hash('Password@123', 10);
    const secondUser = await UserModel.create({
      username: 'vikram_manager',
      name: 'Vikram Singh',
      email: 'owner@test.com', // SAME EMAIL AS RAJESH!
      phone: '9876500002',
      passwordHash,
      role: UserRole.OUTLET_MANAGER,
      status: 'ACTIVE',
    });

    expect(secondUser).toBeDefined();
    expect(secondUser.username).toBe('vikram_manager');
    expect(secondUser.email).toBe('owner@test.com');

    const login1 = await request(app).post('/api/v1/auth/login').send({
      email: 'rajesh_owner',
      password: 'Password@123',
    });
    expect(login1.status).toBe(200);
    expect(login1.body.data.user.username).toBe('rajesh_owner');

    const login2 = await request(app).post('/api/v1/auth/login').send({
      email: 'vikram_manager',
      password: 'Password@123',
    });
    expect(login2.status).toBe(200);
    expect(login2.body.data.user.username).toBe('vikram_manager');
  });

  it('POST /api/v1/requests/onboarding - should require username and reject duplicate', async () => {
    const resDup = await request(app)
      .post('/api/v1/requests/onboarding')
      .send({
        businessName: 'My Restaurant',
        ownerName: 'Test Owner',
        username: 'rajesh_owner',
        email: 'new@test.com',
        phone: '9876543210',
      });
    expect(resDup.status).toBe(400);

    const resOk = await request(app)
      .post('/api/v1/requests/onboarding')
      .send({
        businessName: 'My Restaurant',
        ownerName: 'Test Owner',
        username: 'my_brand_new_restro',
        email: 'new@test.com',
        phone: '9876543210',
      });
    expect(resOk.status).toBe(201);
    expect(resOk.body.data.username).toBe('my_brand_new_restro');

    const resCheck = await request(app).get('/api/v1/auth/check-username?username=my_brand_new_restro');
    expect(resCheck.body.data.available).toBe(false);
  });
});
