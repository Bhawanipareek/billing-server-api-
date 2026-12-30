import { Router } from 'express';
import { ReportController } from './report.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { resolveTenantContext } from '../../middlewares/tenant.js';
import { requirePermission } from '../../middlewares/rbac.js';
import { Permission } from '@hotel-pos/shared-types';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ requireOutlet: false }));

router.get('/dashboard-stats', requirePermission(Permission.REPORTS_READ), ReportController.getDashboardStats);
router.get('/sales', requirePermission(Permission.REPORTS_READ), ReportController.getSalesAnalytics);
router.get('/export-csv', requirePermission(Permission.REPORTS_EXPORT), ReportController.exportCSV);
router.get('/customers', requirePermission(Permission.REPORTS_READ), ReportController.getCustomerReport);
router.get('/customers/export-csv', requirePermission(Permission.REPORTS_EXPORT), ReportController.exportCustomerCSV);
router.get('/hotel', requirePermission(Permission.REPORTS_READ), ReportController.getHotelReport);
router.get('/hotel/export-csv', requirePermission(Permission.REPORTS_EXPORT), ReportController.exportHotelCSV);

export default router;
