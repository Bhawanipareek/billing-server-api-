import { Router } from 'express';
import { UserController } from './user.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { requirePermission } from '../../middlewares/rbac.js';
import { Permission } from '@hotel-pos/shared-types';

const router = Router();

router.use(authenticate);

router.post('/', requirePermission(Permission.STAFF_MANAGE), UserController.create);
router.get('/', requirePermission(Permission.STAFF_MANAGE), UserController.getAll);
router.get('/:id', requirePermission(Permission.STAFF_MANAGE), UserController.getById);
router.patch('/:id', requirePermission(Permission.STAFF_MANAGE), UserController.update);
router.delete('/:id', requirePermission(Permission.STAFF_MANAGE), UserController.delete);

export default router;
