import { Router } from 'express';
import { OutletController } from './outlet.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { requirePermission } from '../../middlewares/rbac.js';
import { Permission } from '@hotel-pos/shared-types';

const router = Router();

router.use(authenticate);

router.post('/', requirePermission(Permission.OUTLET_MANAGE), OutletController.create);
router.get('/', requirePermission(Permission.OUTLET_MANAGE), OutletController.getAll);
router.get('/:id/billing-quota', OutletController.getBillingQuota);
router.get('/:id', OutletController.getById);
router.patch('/:id', requirePermission(Permission.OUTLET_MANAGE), OutletController.update);
router.delete('/:id', requirePermission(Permission.OUTLET_MANAGE), OutletController.delete);

export default router;
