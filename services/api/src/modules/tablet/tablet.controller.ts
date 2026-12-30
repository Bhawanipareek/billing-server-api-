import { Request, Response, NextFunction } from 'express';
import { TabletService } from './tablet.service.js';
import { AuthorizationError, BusinessRuleError } from '@hotel-pos/utils';

export class TabletController {
  // ==========================================
  // MANAGER CONTROLLER ENDPOINTS
  // ==========================================

  public static async createTablet(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const businessId = req.user?.businessId;
      const outletId = (req.headers['x-outlet-id'] as string) || req.user?.outletId;
      if (!businessId || !outletId) {
        throw new BusinessRuleError('Business ID and Outlet ID are required');
      }

      const tablet = await TabletService.createTablet(req.body, businessId, outletId, req.user?.sub);
      res.status(201).json({
        success: true,
        message: 'Tablet registered successfully',
        data: tablet,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async listTablets(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const outletId = (req.headers['x-outlet-id'] as string) || req.user?.outletId;
      if (!outletId) {
        throw new BusinessRuleError('Outlet ID is required to list tablets');
      }

      const data = await TabletService.listTablets(outletId);
      res.status(200).json({
        success: true,
        message: 'Tablets retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getTablet(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const outletId = (req.headers['x-outlet-id'] as string) || req.user?.outletId;
      if (!outletId) throw new BusinessRuleError('Outlet ID is required');

      const data = await TabletService.getTablet(req.params.id, outletId);
      res.status(200).json({
        success: true,
        message: 'Tablet details retrieved',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async assignTablet(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { waiterId, tableIds } = req.body;
      if (!waiterId) throw new BusinessRuleError('Waiter ID is required');

      const tablet = await TabletService.assignTablet(req.params.id, waiterId, tableIds || [], req.user?.sub);
      res.status(200).json({
        success: true,
        message: `Tablet assigned to waiter successfully`,
        data: tablet,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async reassignTablet(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { waiterId, tableIds } = req.body;
      if (!waiterId) throw new BusinessRuleError('New Waiter ID is required');

      const tablet = await TabletService.reassignTablet(req.params.id, waiterId, tableIds || [], req.user?.sub);
      res.status(200).json({
        success: true,
        message: `Tablet reassigned successfully`,
        data: tablet,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async revokeTablet(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const tablet = await TabletService.revokeTablet(req.params.id, req.user?.sub);
      res.status(200).json({
        success: true,
        message: 'Tablet assignment revoked. Tablet is now unassigned.',
        data: tablet,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async assignTables(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tableIds } = req.body;
      if (!Array.isArray(tableIds)) throw new BusinessRuleError('tableIds must be an array of table IDs');

      const tablet = await TabletService.assignTables(req.params.id, tableIds, req.user?.sub);
      res.status(200).json({
        success: true,
        message: 'Tables assigned to tablet successfully',
        data: tablet,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async toggleStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { status } = req.body;
      if (!status) throw new BusinessRuleError('Status is required');

      const tablet = await TabletService.toggleStatus(req.params.id, status, req.user?.sub);
      res.status(200).json({
        success: true,
        message: `Tablet status updated to ${status}`,
        data: tablet,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getActivityLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const logs = await TabletService.getActivityLogs(req.params.id);
      res.status(200).json({
        success: true,
        message: 'Tablet activity logs retrieved',
        data: logs,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getTabletOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orders = await TabletService.getTabletOrders(req.params.id);
      res.status(200).json({
        success: true,
        message: 'Orders placed via tablet retrieved',
        data: orders,
      });
    } catch (error) {
      next(error);
    }
  }

  // ==========================================
  // TABLET FLOOR DEVICE ENDPOINTS
  // ==========================================

  public static async tabletLogin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { username, password } = req.body;
      if (!username || !password) {
        throw new BusinessRuleError('Tablet username and password are required');
      }

      const clientIp = req.ip || req.socket.remoteAddress;
      const result = await TabletService.tabletLogin(username, password, clientIp);
      res.status(200).json({
        success: true,
        message: 'Tablet authenticated successfully',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getTabletSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const tabletId = (req.user as any)?.tabletId;
      const outletId = req.user?.outletId;
      if (!tabletId || !outletId) {
        throw new AuthorizationError('Active tablet session required');
      }

      const data = await TabletService.getTablet(tabletId, outletId);
      res.status(200).json({
        success: true,
        message: 'Tablet session info',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getTabletFloorAndTables(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const tabletId = (req.user as any)?.tabletId;
      const outletId = req.user?.outletId;
      if (!tabletId || !outletId) {
        throw new AuthorizationError('Active tablet session required');
      }

      const data = await TabletService.getTabletFloorAndTables(tabletId, outletId);
      res.status(200).json({
        success: true,
        message: 'Floor and tables retrieved',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getTabletMenu(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const outletId = req.user?.outletId;
      if (!outletId) throw new BusinessRuleError('Outlet ID required');

      const data = await TabletService.getTabletMenu(outletId);
      res.status(200).json({
        success: true,
        message: 'Menu catalog retrieved',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async placeTabletOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const tabletId = (req.user as any)?.tabletId;
      const waiterId = req.user?.sub;
      if (!tabletId || !waiterId) {
        throw new AuthorizationError('Active tablet session required to place orders');
      }

      const result = await TabletService.placeTabletOrder(req.body, tabletId, waiterId);
      res.status(201).json({
        success: true,
        message: result.message,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async requestBill(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const tabletId = (req.user as any)?.tabletId;
      const { tableId } = req.body;
      if (!tableId) throw new BusinessRuleError('Table ID is required');

      const result = await TabletService.requestBill(tableId, tabletId || '');
      res.status(200).json({
        success: true,
        message: result.message,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
}
