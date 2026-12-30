import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { resolveTenantContext } from '../../middlewares/tenant.js';
import { DeliveryController } from './delivery.controller.js';

const router = Router();

router.use(authenticate);

// Delivery Boy personal endpoints
router.get('/my-orders', DeliveryController.getMyOrders);
router.patch('/rider-status', DeliveryController.toggleAvailability);
router.patch('/riders/:riderId/availability', DeliveryController.toggleAvailability);
router.patch('/status/:orderId', DeliveryController.updateStatus);
router.patch('/orders/:orderId/status', DeliveryController.updateStatus);

// Manager / Cashier fleet endpoints (require tenantContext)
router.use(resolveTenantContext({ requireOutlet: true }));
router.get('/riders', DeliveryController.getRiders);
router.post('/riders', DeliveryController.createRider);
router.patch('/riders/:riderId', DeliveryController.updateRider);
router.delete('/riders/:riderId', DeliveryController.deleteRider);
router.get('/orders', DeliveryController.getDeliveryOrders);
router.post('/auto-assign/:orderId', DeliveryController.autoAssign);
router.post('/assign', DeliveryController.assign);
router.post('/assign/:orderId', DeliveryController.assign);

export { router as deliveryRoutes };
