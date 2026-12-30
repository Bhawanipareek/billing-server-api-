import { Request, Response, NextFunction } from 'express';
import { AuthorizationError } from '@hotel-pos/utils';
import { UserRole } from '@hotel-pos/shared-types';
import { ReportService } from './report.service.js';

export class ReportController {
  private static resolveAuthorizedOutletId(req: Request, paramOutletId?: string): string | undefined {
    const userRole = (req.user as any)?.role;
    const userOutletId = (req.user as any)?.outletId || req.tenantContext?.outletId;
    const isOwnerOrSuperAdmin = userRole === UserRole.BUSINESS_OWNER || userRole === UserRole.SUPER_ADMIN;

    if (!isOwnerOrSuperAdmin) {
      // Outlet Manager, Waiter, Cashier, Kitchen, etc.
      if (!userOutletId) {
        throw new AuthorizationError('Outlet manager or staff must be assigned to an outlet to access reports');
      }
      // If user attempted to access ALL or another branch
      if (paramOutletId && paramOutletId !== userOutletId) {
        throw new AuthorizationError('Outlet managers can only view and download reports for their assigned outlet');
      }
      return userOutletId;
    }

    // Business Owner or Super Admin
    const selected = paramOutletId || req.tenantContext?.outletId || 'ALL';
    return selected === 'ALL' ? undefined : selected;
  }

  public static async getDashboardStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId } = req.tenantContext!;
      const targetOutletId = ReportController.resolveAuthorizedOutletId(req, req.query.outletId as string);
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;

      const stats = await ReportService.getDashboardStats(
        businessId,
        targetOutletId,
        startDate,
        endDate
      );

      res.status(200).json({
        success: true,
        data: stats,
        message: 'Dashboard statistics retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getSalesAnalytics(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId } = req.tenantContext!;
      const { startDate, endDate, outletId: paramOutletId } = req.query as {
        startDate?: string;
        endDate?: string;
        outletId?: string;
      };
      const targetOutletId = ReportController.resolveAuthorizedOutletId(req, paramOutletId);

      const analytics = await ReportService.getSalesAnalytics(
        businessId,
        targetOutletId,
        startDate ? new Date(startDate) : undefined,
        endDate ? new Date(endDate) : undefined
      );

      res.status(200).json({
        success: true,
        data: analytics,
        message: 'Sales analytics retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async exportCSV(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId } = req.tenantContext!;
      const { startDate, endDate, outletId: paramOutletId, type } = req.query as {
        startDate?: string;
        endDate?: string;
        outletId?: string;
        type?: string;
      };

      const targetOutletId = ReportController.resolveAuthorizedOutletId(req, paramOutletId);

      const { csvData, filename } = await ReportService.exportSalesCSV({
        businessId,
        outletId: targetOutletId,
        startDate: startDate ? new Date(startDate) : undefined,
        endDate: endDate ? new Date(endDate) : undefined,
        type,
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(csvData);
    } catch (error) {
      next(error);
    }
  }

  public static async getCustomerReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId } = req.tenantContext!;
      const targetOutletId = ReportController.resolveAuthorizedOutletId(req, req.query.outletId as string);
      const search = req.query.search as string;

      const report = await ReportService.getCustomerReport(
        businessId,
        targetOutletId,
        search
      );

      res.status(200).json({
        success: true,
        data: report,
        message: 'Customer report retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async exportCustomerCSV(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId } = req.tenantContext!;
      const targetOutletId = ReportController.resolveAuthorizedOutletId(req, req.query.outletId as string);
      const csvData = await ReportService.exportCustomerCSV(
        businessId,
        targetOutletId
      );

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="customer-report-${Date.now()}.csv"`);
      res.status(200).send(csvData);
    } catch (error) {
      next(error);
    }
  }

  public static async getHotelReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId } = req.tenantContext!;
      const targetOutletId = ReportController.resolveAuthorizedOutletId(req, req.query.outletId as string);
      const { startDate, endDate, bookingType } = req.query as {
        startDate?: string;
        endDate?: string;
        bookingType?: string;
      };

      const report = await ReportService.getHotelManagementReport(
        businessId,
        targetOutletId,
        startDate ? new Date(startDate) : undefined,
        endDate ? new Date(endDate) : undefined,
        bookingType
      );

      res.status(200).json({
        success: true,
        data: report,
        message: 'Hotel management report retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async exportHotelCSV(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId } = req.tenantContext!;
      const targetOutletId = ReportController.resolveAuthorizedOutletId(req, req.query.outletId as string);
      const { startDate, endDate, bookingType } = req.query as {
        startDate?: string;
        endDate?: string;
        bookingType?: string;
      };

      const csvData = await ReportService.exportHotelCSV(
        businessId,
        targetOutletId,
        startDate ? new Date(startDate) : undefined,
        endDate ? new Date(endDate) : undefined,
        bookingType
      );

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="hotel-report-${Date.now()}.csv"`);
      res.status(200).send(csvData);
    } catch (error) {
      next(error);
    }
  }
}
