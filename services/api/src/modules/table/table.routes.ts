import { Router } from 'express';
import { TableController } from './table.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { resolveTenantContext } from '../../middlewares/tenant.js';
import { requirePermission } from '../../middlewares/rbac.js';
import { Permission } from '@hotel-pos/shared-types';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ requireOutlet: true }));

// Floors
router.get('/floors', requirePermission(Permission.TABLE_READ), TableController.getFloors);
router.post('/floors', requirePermission(Permission.TABLE_CREATE), TableController.createFloor);
router.patch('/floors/:id', requirePermission(Permission.TABLE_UPDATE), TableController.updateFloor);
router.delete('/floors/:id', requirePermission(Permission.TABLE_DELETE), TableController.deleteFloor);

// Tables
router.get('/', requirePermission(Permission.TABLE_READ), TableController.getTables);
router.get('/:id', requirePermission(Permission.TABLE_READ), TableController.getTableById);
router.post('/', requirePermission(Permission.TABLE_CREATE), TableController.createTable);
router.patch('/:id', requirePermission(Permission.TABLE_UPDATE), TableController.updateTable);
router.delete('/:id', requirePermission(Permission.TABLE_DELETE), TableController.deleteTable);
router.post('/transfer', requirePermission(Permission.TABLE_UPDATE), TableController.transferTable);

export default router;
