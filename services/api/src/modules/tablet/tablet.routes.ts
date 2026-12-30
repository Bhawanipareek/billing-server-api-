import { Router } from 'express';
import { TabletController } from './tablet.controller.js';
import { authenticate } from '../../middlewares/auth.js';

const router = Router();

// Public device login
router.post('/auth/login', TabletController.tabletLogin);

// Protected routes (Both manager and tablet sessions authenticated via JWT)
router.use(authenticate);

// 1. Tablet Device Endpoints
router.get('/device/session', TabletController.getTabletSession);
router.get('/device/floors-and-tables', TabletController.getTabletFloorAndTables);
router.get('/device/menu', TabletController.getTabletMenu);
router.post('/device/orders/place', TabletController.placeTabletOrder);
router.post('/device/orders/request-bill', TabletController.requestBill);

// 2. Manager Tablet Management Endpoints
router.post('/', TabletController.createTablet);
router.get('/', TabletController.listTablets);
router.get('/:id', TabletController.getTablet);
router.post('/:id/assign', TabletController.assignTablet);
router.post('/:id/reassign', TabletController.reassignTablet);
router.post('/:id/revoke', TabletController.revokeTablet);
router.post('/:id/assign-tables', TabletController.assignTables);
router.patch('/:id/status', TabletController.toggleStatus);
router.get('/:id/activity', TabletController.getActivityLogs);
router.get('/:id/orders', TabletController.getTabletOrders);

export default router;
