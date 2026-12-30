import { Router } from 'express';
import { KOTController } from './kot.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { resolveTenantContext } from '../../middlewares/tenant.js';
import { requirePermission } from '../../middlewares/rbac.js';
import { Permission } from '@hotel-pos/shared-types';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ requireOutlet: false }));

router.get('/active', requirePermission(Permission.KOT_READ), KOTController.getActive);
router.patch('/:id/status', requirePermission(Permission.KOT_MANAGE), KOTController.updateStatus);

export default router;
