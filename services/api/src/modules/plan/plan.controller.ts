import { Request, Response, NextFunction } from 'express';
import { PlanService } from './plan.service.js';
import { UserRole } from '@hotel-pos/shared-types';

export class PlanController {
  public static async getPublic(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const plans = await PlanService.getAllPlans(false);
      res.status(200).json({
        success: true,
        data: plans,
        message: 'Active subscription plans retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const isSuperAdmin = req.user?.role === UserRole.SUPER_ADMIN && !req.user?.isImpersonated;
      const plans = await PlanService.getAllPlans(isSuperAdmin);

      res.status(200).json({
        success: true,
        data: plans,
        message: 'Subscription plans retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const plan = await PlanService.getPlanById(id);

      res.status(200).json({
        success: true,
        data: plan,
        message: 'Subscription plan retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = req.user!.sub;
      const plan = await PlanService.createPlan(req.body, actorUserId);

      res.status(201).json({
        success: true,
        data: plan,
        message: 'Subscription plan created successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const actorUserId = req.user!.sub;
      const updated = await PlanService.updatePlan(id, req.body, actorUserId);

      res.status(200).json({
        success: true,
        data: updated,
        message: 'Subscription plan updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const actorUserId = req.user!.sub;
      const isPermanent = req.query.permanent === 'true';
      const result = await PlanService.deletePlan(id, actorUserId, isPermanent);

      res.status(200).json({
        success: true,
        data: result,
        message: result.deleted ? 'Subscription plan permanently deleted successfully' : 'Subscription plan deactivated successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}
