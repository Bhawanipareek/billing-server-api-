import { Request, Response, NextFunction } from 'express';
import { createUserSchema, updateUserSchema } from '@hotel-pos/validation';
import { UserService } from './user.service.js';

export class UserController {
  public static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createUserSchema.parse(req.body);
      const actorUserId = req.user!.sub;
      const actorRole = req.user!.role;
      const actorBusinessId = req.user!.businessId;

      const user = await UserService.createUser(validated, actorUserId, actorRole, actorBusinessId);

      res.status(201).json({
        success: true,
        data: user,
        message: 'User created successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.query as { businessId?: string; outletId?: string };
      const actorRole = req.user!.role;
      const actorBusinessId = req.user!.businessId;

      const users = await UserService.getUsers(businessId, outletId, actorRole, actorBusinessId);

      res.status(200).json({
        success: true,
        data: users,
        message: 'Users retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const actorRole = req.user!.role;
      const actorBusinessId = req.user!.businessId;

      const user = await UserService.getUserById(id, actorRole, actorBusinessId);

      res.status(200).json({
        success: true,
        data: user,
        message: 'User details retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateUserSchema.parse(req.body);
      const actorUserId = req.user!.sub;
      const actorRole = req.user!.role;
      const actorBusinessId = req.user!.businessId;

      const updated = await UserService.updateUser(id, validated, actorUserId, actorRole, actorBusinessId);

      res.status(200).json({
        success: true,
        data: updated,
        message: 'User updated successfully',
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

      const result = await UserService.deleteUser(id, actorUserId, actorRole, actorBusinessId);

      res.status(200).json({
        success: true,
        data: result,
        message: 'User deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}
