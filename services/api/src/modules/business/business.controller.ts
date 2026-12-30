import { Request, Response, NextFunction } from 'express';
import { createBusinessSchema, updateBusinessSchema } from '@hotel-pos/validation';
import { Permission, UserRole } from '@hotel-pos/shared-types';
import { AuthorizationError } from '@hotel-pos/utils';
import { BusinessService } from './business.service.js';

export class BusinessController {
  public static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createBusinessSchema.parse(req.body);
      const actorUserId = req.user!.sub;
      const business = await BusinessService.createBusiness(validated, actorUserId);

      res.status(201).json({
        success: true,
        data: business,
        message: 'Business created successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { search, status } = req.query as { search?: string; status?: string };
      const businesses = await BusinessService.getAllBusinesses({ search, status });

      res.status(200).json({
        success: true,
        data: businesses,
        message: 'Businesses retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const user = req.user!;
      const isSuperAdmin = user.role === UserRole.SUPER_ADMIN && !user.isImpersonated;
      const hasManagePerm = Array.isArray(user.permissions) && user.permissions.includes(Permission.BUSINESS_MANAGE);
      const isOwnBusiness = Boolean(user.businessId && String(user.businessId) === String(id));

      if (!isSuperAdmin && !hasManagePerm && !isOwnBusiness) {
        throw new AuthorizationError('Permission denied. You can only access your own business.');
      }

      const result = await BusinessService.getBusinessById(id);

      res.status(200).json({
        success: true,
        data: result,
        message: 'Business details retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateBusinessSchema.parse(req.body);
      const actorUserId = req.user!.sub;
      const actorRole = req.user!.role;
      const actorBusinessId = req.user!.businessId;
      const isSuperAdmin = actorRole === UserRole.SUPER_ADMIN && !req.user!.isImpersonated;

      const updated = await BusinessService.updateBusiness(
        id,
        validated,
        actorUserId,
        actorRole,
        actorBusinessId,
        isSuperAdmin
      );

      res.status(200).json({
        success: true,
        data: updated,
        message: 'Business updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const actorUserId = req.user!.sub;
      const actorRole = req.user!.role;
      const actorBusinessId = req.user!.businessId;
      const isSuperAdmin = actorRole === UserRole.SUPER_ADMIN && !req.user!.isImpersonated;

      const result = await BusinessService.deleteBusiness(
        id,
        actorUserId,
        actorRole,
        actorBusinessId,
        isSuperAdmin
      );

      res.status(200).json({
        success: true,
        data: result,
        message: 'Business deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}
