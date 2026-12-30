import { Request, Response, NextFunction } from 'express';
import {
  createFloorSchema,
  updateFloorSchema,
  createTableSchema,
  updateTableSchema,
  transferTableSchema,
} from '@hotel-pos/validation';
import { TableService } from './table.service.js';

export class TableController {
  // Floors
  public static async createFloor(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createFloorSchema.parse(req.body);
      const { businessId, outletId } = req.tenantContext!;
      const floor = await TableService.createFloor(validated, businessId, outletId);

      res.status(201).json({
        success: true,
        data: floor,
        message: 'Floor created successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getFloors(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const floors = await TableService.getFloors(businessId, outletId);

      res.status(200).json({
        success: true,
        data: floors,
        message: 'Floors retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async updateFloor(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateFloorSchema.parse(req.body);
      const { businessId, outletId } = req.tenantContext!;
      const updated = await TableService.updateFloor(id, validated, businessId, outletId);

      res.status(200).json({
        success: true,
        data: updated,
        message: 'Floor updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  // Tables
  public static async createTable(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createTableSchema.parse(req.body);
      const { businessId, outletId } = req.tenantContext!;
      const table = await TableService.createTable(validated, businessId, outletId);

      res.status(201).json({
        success: true,
        data: table,
        message: 'Table created successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getTables(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const { floorId } = req.query as { floorId?: string };
      const tables = await TableService.getTables(businessId, outletId, floorId);

      res.status(200).json({
        success: true,
        data: tables,
        message: 'Tables retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getTableById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      const table = await TableService.getTableById(id, businessId, outletId);

      res.status(200).json({
        success: true,
        data: table,
        message: 'Table retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async updateTable(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateTableSchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const updated = await TableService.updateTable(id, validated, businessId, outletId, userId);

      res.status(200).json({
        success: true,
        data: updated,
        message: 'Table updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async transferTable(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = transferTableSchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const result = await TableService.transferTable(validated, businessId, outletId, userId);

      res.status(200).json({
        success: true,
        data: result,
        message: result.message,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async deleteTable(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId, userId } = req.tenantContext!;
      const result = await TableService.deleteTable(id, businessId, outletId, userId);

      res.status(200).json({
        success: true,
        data: null,
        message: result.message,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async deleteFloor(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      const result = await TableService.deleteFloor(id, businessId, outletId);

      res.status(200).json({
        success: true,
        data: null,
        message: result.message,
      });
    } catch (error) {
      next(error);
    }
  }
}
