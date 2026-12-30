import { Router } from 'express';
import { BusinessController } from './business.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { requirePermission } from '../../middlewares/rbac.js';
import { Permission } from '@hotel-pos/shared-types';

const router = Router();

router.use(authenticate);

router.post('/', requirePermission(Permission.BUSINESS_MANAGE), BusinessController.create);
router.get('/', requirePermission(Permission.BUSINESS_MANAGE), BusinessController.getAll);
router.get('/:id', BusinessController.getById);
router.patch('/:id', requirePermission(Permission.BUSINESS_MANAGE), BusinessController.update);
router.delete('/:id', requirePermission(Permission.BUSINESS_MANAGE), BusinessController.delete);

export default router;
