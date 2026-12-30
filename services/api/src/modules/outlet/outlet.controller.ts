import { Request, Response, NextFunction } from 'express';
import { createOutletSchema, updateOutletSchema } from '@hotel-pos/validation';
import { UserRole } from '@hotel-pos/shared-types';
import { OutletService } from './outlet.service.js';

export class OutletController {
  public static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createOutletSchema.parse(req.body);
      const actorUserId = req.user!.sub;
      const actorBusinessId = req.user!.businessId;
      const actorRole = req.user!.role;

      const outlet = await OutletService.createOutlet(validated, actorUserId, actorBusinessId, actorRole);

      res.status(201).json({
        success: true,
        data: outlet,
        message: 'Outlet created successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const businessId = (req.query.businessId as string) || req.user!.businessId;
      const actorBusinessId = req.user!.businessId;
      const isSuperAdmin = req.user!.role === UserRole.SUPER_ADMIN && !req.user!.isImpersonated;

      const outlets = await OutletService.getOutlets(businessId!, actorBusinessId, isSuperAdmin);

      res.status(200).json({
        success: true,
        data: outlets,
        message: 'Outlets retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const actorBusinessId = req.user!.businessId;
      const isSuperAdmin = req.user!.role === UserRole.SUPER_ADMIN && !req.user!.isImpersonated;

      const outlet = await OutletService.getOutletById(id, actorBusinessId, isSuperAdmin);

      res.status(200).json({
        success: true,
        data: outlet,
        message: 'Outlet retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getBillingQuota(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { BillingService } = await import('../billing/billing.service.js');
      const quota = await BillingService.getOutletBillingQuota(id);

      res.status(200).json({
        success: true,
        data: quota,
        message: 'Billing quota retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateOutletSchema.parse(req.body);
      const actorUserId = req.user!.sub;
      const actorBusinessId = req.user!.businessId;
      const isSuperAdmin = req.user!.role === UserRole.SUPER_ADMIN && !req.user!.isImpersonated;

      const updated = await OutletService.updateOutlet(id, validated, actorUserId, actorBusinessId, isSuperAdmin);

      res.status(200).json({
        success: true,
        data: updated,
        message: 'Outlet updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const actorUserId = req.user!.sub;
      const actorBusinessId = req.user!.businessId;
      const isSuperAdmin = req.user!.role === UserRole.SUPER_ADMIN && !req.user!.isImpersonated;

      const result = await OutletService.deleteOutlet(id, actorUserId, actorBusinessId, isSuperAdmin);

      res.status(200).json({
        success: true,
        data: result,
        message: 'Outlet deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}
