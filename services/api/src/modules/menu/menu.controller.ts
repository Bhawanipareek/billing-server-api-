import { Request, Response, NextFunction } from 'express';
import {
  createCategorySchema,
  updateCategorySchema,
  createMenuItemSchema,
  updateMenuItemSchema,
} from '@hotel-pos/validation';
import { MenuService } from './menu.service.js';

export class MenuController {
  // Categories
  public static async createCategory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createCategorySchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const category = await MenuService.createCategory(validated, businessId, outletId, userId);

      res.status(201).json({
        success: true,
        data: category,
        message: 'Category created successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getCategories(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const categories = await MenuService.getCategories(businessId, outletId);

      res.status(200).json({
        success: true,
        data: categories,
        message: 'Categories retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async updateCategory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateCategorySchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const updated = await MenuService.updateCategory(id, validated, businessId, outletId, userId);

      res.status(200).json({
        success: true,
        data: updated,
        message: 'Category updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async deleteCategory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      await MenuService.deleteCategory(id, businessId, outletId);

      res.status(200).json({
        success: true,
        data: null,
        message: 'Category deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  // Menu Items
  public static async createMenuItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createMenuItemSchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const item = await MenuService.createMenuItem(validated, businessId, outletId, userId);

      res.status(201).json({
        success: true,
        data: item,
        message: 'Menu item created successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getMenuItems(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const { categoryId, dietary, isAvailable, search } = req.query as any;

      const items = await MenuService.getMenuItems(businessId, outletId, {
        categoryId,
        dietary,
        isAvailable: isAvailable !== undefined ? isAvailable === 'true' : undefined,
        search,
      });

      res.status(200).json({
        success: true,
        data: items,
        message: 'Menu items retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getMenuItemById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      const item = await MenuService.getMenuItemById(id, businessId, outletId);

      res.status(200).json({
        success: true,
        data: item,
        message: 'Menu item details retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async updateMenuItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateMenuItemSchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const updated = await MenuService.updateMenuItem(id, validated, businessId, outletId, userId);

      res.status(200).json({
        success: true,
        data: updated,
        message: 'Menu item updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async deleteMenuItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      await MenuService.deleteMenuItem(id, businessId, outletId);

      res.status(200).json({
        success: true,
        data: null,
        message: 'Menu item deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}
