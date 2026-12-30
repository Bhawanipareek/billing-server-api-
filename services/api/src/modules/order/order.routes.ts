import { Router } from 'express';
import { OrderController } from './order.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { resolveTenantContext } from '../../middlewares/tenant.js';
import { requirePermission } from '../../middlewares/rbac.js';
import { Permission } from '@hotel-pos/shared-types';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ requireOutlet: true }));

router.get('/', requirePermission(Permission.ORDER_READ), OrderController.getAll);
router.get('/:id', requirePermission(Permission.ORDER_READ), OrderController.getById);
router.post('/', requirePermission(Permission.ORDER_CREATE), OrderController.create);
router.patch('/:id/status', requirePermission(Permission.ORDER_UPDATE), OrderController.updateStatus);
router.patch('/:id/charges', requirePermission(Permission.ORDER_UPDATE), OrderController.updateCharges);
router.post('/:id/kot', requirePermission(Permission.ORDER_CREATE), OrderController.sendKOT);
router.post('/:id/items', requirePermission(Permission.ORDER_CREATE), OrderController.addItems);

export default router;
