import { Router } from 'express';
import { MenuController } from './menu.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { resolveTenantContext } from '../../middlewares/tenant.js';
import { requirePermission } from '../../middlewares/rbac.js';
import { Permission } from '@hotel-pos/shared-types';

const router = Router();

// All menu routes require authentication and outlet tenant context
router.use(authenticate);
router.use(resolveTenantContext({ requireOutlet: true }));

// Categories
router.get('/categories', requirePermission(Permission.MENU_READ), MenuController.getCategories);
router.post('/categories', requirePermission(Permission.MENU_CREATE), MenuController.createCategory);
router.patch('/categories/:id', requirePermission(Permission.MENU_UPDATE), MenuController.updateCategory);
router.delete('/categories/:id', requirePermission(Permission.MENU_DELETE), MenuController.deleteCategory);

// Items
router.get('/items', requirePermission(Permission.MENU_READ), MenuController.getMenuItems);
router.get('/items/:id', requirePermission(Permission.MENU_READ), MenuController.getMenuItemById);
router.post('/items', requirePermission(Permission.MENU_CREATE), MenuController.createMenuItem);
router.patch('/items/:id', requirePermission(Permission.MENU_UPDATE), MenuController.updateMenuItem);
router.delete('/items/:id', requirePermission(Permission.MENU_DELETE), MenuController.deleteMenuItem);

export default router;
