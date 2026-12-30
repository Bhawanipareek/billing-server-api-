import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { UserModel } from '../src/models/User.js';
import { UserRole } from '@hotel-pos/shared-types';

describe('Auth & JWT Authentication Suite', () => {
  const app = createApp();

  beforeEach(async () => {
    const passwordHash = await bcrypt.hash('Test@1234', 10);
    await UserModel.create({
      name: 'Test Owner',
      email: 'owner@test.com',
      phone: '9999999999',
      passwordHash,
      role: UserRole.BUSINESS_OWNER,
      status: 'ACTIVE',
    });
  });

  it('POST /api/v1/auth/login - should authenticate user and return access + refresh tokens', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: 'owner@test.com',
        password: 'Test@1234',
      });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.accessToken).toBeDefined();
    expect(response.body.data.refreshToken).toBeDefined();
    expect(response.body.data.user.email).toBe('owner@test.com');
    expect(response.body.data.user.role).toBe(UserRole.BUSINESS_OWNER);
  });

  it('POST /api/v1/auth/login - should reject invalid password with 401', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: 'owner@test.com',
        password: 'WrongPassword',
      });

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('AUTHENTICATION_ERROR');
  });

  it('POST /api/v1/auth/refresh - should rotate refresh token and issue new access token', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: 'owner@test.com',
        password: 'Test@1234',
      });

    const refreshToken = loginRes.body.data.refreshToken;

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.success).toBe(true);
    expect(refreshRes.body.data.accessToken).toBeDefined();
    expect(refreshRes.body.data.refreshToken).toBeDefined();
    expect(refreshRes.body.data.refreshToken).not.toBe(refreshToken); // Token rotated

    // Attempting to reuse old refresh token should fail
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });

    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('AUTHENTICATION_ERROR');
  });

  it('GET /api/v1/auth/me - should return authenticated user profile', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: 'owner@test.com',
        password: 'Test@1234',
      });

    const accessToken = loginRes.body.data.accessToken;

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.success).toBe(true);
    expect(meRes.body.data.user.email).toBe('owner@test.com');
  });
});
