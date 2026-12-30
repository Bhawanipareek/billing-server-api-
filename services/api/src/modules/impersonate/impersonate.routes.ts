import { Router } from 'express';
import { ImpersonateController } from './impersonate.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { requirePermission } from '../../middlewares/rbac.js';
import { Permission } from '@hotel-pos/shared-types';

const router = Router();

router.post('/start', authenticate, requirePermission(Permission.PLATFORM_IMPERSONATE), ImpersonateController.start);
router.post('/exit', authenticate, ImpersonateController.exit);

export default router;
