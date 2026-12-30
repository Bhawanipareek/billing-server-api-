import { Router } from 'express';
import { InventoryController } from './inventory.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { resolveTenantContext } from '../../middlewares/tenant.js';
import { requirePermission } from '../../middlewares/rbac.js';
import { Permission } from '@hotel-pos/shared-types';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ requireOutlet: true }));

router.get('/settings', requirePermission(Permission.INVENTORY_READ), InventoryController.getInventorySettings);
router.patch('/settings', requirePermission(Permission.OUTLET_MANAGE), InventoryController.updateInventorySettings);
router.get('/summary', requirePermission(Permission.INVENTORY_READ), InventoryController.getInventorySummary);
router.get('/stock-status', requirePermission(Permission.ORDER_READ), InventoryController.getStockStatus);

router.get('/items', requirePermission(Permission.INVENTORY_READ), InventoryController.getItems);
router.post('/items', requirePermission(Permission.INVENTORY_CREATE), InventoryController.createItem);
router.post('/adjust', requirePermission(Permission.INVENTORY_ADJUST), InventoryController.adjustStock);
router.post('/purchase', requirePermission(Permission.INVENTORY_CREATE), InventoryController.recordPurchase);

router.get('/recipes', requirePermission(Permission.INVENTORY_READ), InventoryController.getAllRecipes);
router.post('/recipes', requirePermission(Permission.INVENTORY_CREATE), InventoryController.createOrUpdateRecipe);
router.get('/recipes/:menuItemId', requirePermission(Permission.INVENTORY_READ), InventoryController.getRecipe);

router.get('/transactions', requirePermission(Permission.INVENTORY_READ), InventoryController.getTransactions);

export default router;

