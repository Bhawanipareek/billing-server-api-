import { Router } from 'express';
import { MobileController } from './mobile.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/rbac.js';
import { UserRole } from '@hotel-pos/shared-types';

export const mobileRoutes = Router();

// Public / Mobile Client Auth
mobileRoutes.post('/auth/login', MobileController.login);
mobileRoutes.post('/heartbeat', MobileController.heartbeat);
mobileRoutes.post('/auth/logout', MobileController.logout);

// Admin Remote Management (Protected by Authenticate + BUSINESS_OWNER or SUPER_ADMIN)
mobileRoutes.use('/devices', authenticate, requireRole(UserRole.BUSINESS_OWNER, UserRole.SUPER_ADMIN));
mobileRoutes.get('/devices', MobileController.getDevices);
mobileRoutes.post('/devices/:deviceId/force-logout', MobileController.forceLogout);
mobileRoutes.post('/devices/:deviceId/block', MobileController.blockDevice);
mobileRoutes.post('/devices/:deviceId/unblock', MobileController.unblockDevice);
mobileRoutes.patch('/devices/:deviceId/permissions', MobileController.updatePermissions);
mobileRoutes.delete('/devices/:deviceId', MobileController.deleteDevice);
