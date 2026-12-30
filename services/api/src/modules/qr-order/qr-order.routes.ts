import { Router } from 'express';
import { QrOrderController } from './qr-order.controller.js';

const router = Router();

// Publicly accessible endpoints for mobile customers scanning QR code
router.get('/server-info', QrOrderController.getServerInfo);
router.get('/table/:tableIdOrToken', QrOrderController.getTableAndMenu);
router.post('/place', QrOrderController.placeOrder);
router.post('/request-bill', QrOrderController.requestBill);
router.get('/order/:orderId', QrOrderController.getOrderStatus);

export default router;
