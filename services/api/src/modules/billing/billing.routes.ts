import { Router } from 'express';
import { BillingController } from './billing.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { resolveTenantContext } from '../../middlewares/tenant.js';
import { requirePermission } from '../../middlewares/rbac.js';
import { Permission } from '@hotel-pos/shared-types';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ requireOutlet: true }));

router.post('/calculate', requirePermission(Permission.BILLING_READ), BillingController.calculate);
router.post('/checkout', requirePermission(Permission.BILLING_CREATE), BillingController.checkout);
router.post('/refund', requirePermission(Permission.BILLING_REFUND), BillingController.refund);

export default router;
