import { Router } from 'express';
import { UserRole } from '@hotel-pos/shared-types';
import { authenticate } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/rbac.js';
import { PlatformController } from './platform.controller.js';

const router = Router();

router.get('/branding', PlatformController.getBranding);
router.put('/branding', authenticate, requireRole(UserRole.SUPER_ADMIN), PlatformController.updateBranding);

export default router;
