import { Request, Response, NextFunction } from 'express';
import {
  createInventoryItemSchema,
  adjustInventorySchema,
  createRecipeSchema,
  recordPurchaseSchema,
  updateInventorySettingsSchema,
} from '@hotel-pos/validation';
import { InventoryService } from './inventory.service.js';

export class InventoryController {
  public static async createItem(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createInventoryItemSchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const item = await InventoryService.createItem(validated, businessId, outletId, userId);

      res.status(201).json({
        success: true,
        data: item,
        message: 'Inventory item created successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getItems(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const items = await InventoryService.getItems(businessId, outletId);

      res.status(200).json({
        success: true,
        data: items,
        message: 'Inventory items retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async adjustStock(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = adjustInventorySchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const result = await InventoryService.adjustStock(validated, businessId, outletId, userId);

      res.status(200).json({
        success: true,
        data: result,
        message: 'Stock adjusted successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async recordPurchase(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = recordPurchaseSchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const result = await InventoryService.recordPurchase(validated, businessId, outletId, userId);

      res.status(201).json({
        success: true,
        data: result,
        message: 'Stock purchase recorded successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getStockStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const status = await InventoryService.getStockStatus(businessId, outletId);

      res.status(200).json({
        success: true,
        data: status,
        message: 'Stock status retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getInventorySummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const summary = await InventoryService.getInventorySummary(businessId, outletId);

      res.status(200).json({
        success: true,
        data: summary,
        message: 'Inventory summary retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getInventorySettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const settings = await InventoryService.getInventorySettings(businessId, outletId);

      res.status(200).json({
        success: true,
        data: settings,
        message: 'Inventory settings retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async updateInventorySettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = updateInventorySettingsSchema.parse(req.body);
      const { businessId, outletId } = req.tenantContext!;
      const settings = await InventoryService.updateInventorySettings(validated, businessId, outletId);

      res.status(200).json({
        success: true,
        data: settings,
        message: 'Inventory settings updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async createOrUpdateRecipe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createRecipeSchema.parse(req.body);
      const { businessId, outletId } = req.tenantContext!;
      const recipe = await InventoryService.createOrUpdateRecipe(validated, businessId, outletId);

      res.status(201).json({
        success: true,
        data: recipe,
        message: 'Recipe created/updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getRecipe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { menuItemId } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      const recipe = await InventoryService.getRecipe(menuItemId, businessId, outletId);

      res.status(200).json({
        success: true,
        data: recipe,
        message: 'Recipe retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getAllRecipes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const recipes = await InventoryService.getAllRecipes(businessId, outletId);

      res.status(200).json({
        success: true,
        data: recipes,
        message: 'Recipes retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getTransactions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const { inventoryItemId, type } = req.query as { inventoryItemId?: string; type?: string };
      const transactions = await InventoryService.getTransactions(businessId, outletId, inventoryItemId, type);

      res.status(200).json({
        success: true,
        data: transactions,
        message: 'Transactions retrieved',
      });
    } catch (error) {
      next(error);
    }
  }
}
