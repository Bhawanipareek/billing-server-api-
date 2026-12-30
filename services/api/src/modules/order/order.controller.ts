import { Request, Response, NextFunction } from 'express';
import { createOrderSchema, updateOrderStatusSchema, updateOrderChargesSchema } from '@hotel-pos/validation';
import { OrderService } from './order.service.js';

export class OrderController {
  public static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createOrderSchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const order = await OrderService.createOrder(validated, businessId, outletId, userId);

      res.status(201).json({
        success: true,
        data: order,
        message: 'Order created successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const { channel, status, tableId, startDate, endDate } = req.query;

      const filters: any = {};
      if (channel) filters.channel = channel;
      if (status) filters.status = status;
      if (tableId) filters.tableId = tableId;
      if (startDate || endDate) {
        filters.createdAt = {};
        if (startDate) filters.createdAt.$gte = new Date(startDate as string);
        if (endDate) filters.createdAt.$lte = new Date(endDate as string);
      }

      const orders = await OrderService.getOrders(businessId, outletId, filters);

      res.status(200).json({
        success: true,
        data: orders,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      const order = await OrderService.getOrderById(id, businessId, outletId);

      res.status(200).json({
        success: true,
        data: order,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async updateCharges(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateOrderChargesSchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const updated = await OrderService.updateCharges(id, validated, businessId, outletId, userId);

      res.status(200).json({
        success: true,
        data: updated,
        message: 'Order charges updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async updateStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateOrderStatusSchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const updated = await OrderService.updateOrderStatus(id, validated.status, businessId, outletId, userId);

      res.status(200).json({
        success: true,
        data: updated,
        message: 'Order status updated',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async sendKOT(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId, userId } = req.tenantContext!;
      const kot = await OrderService.sendKOT(id, businessId, outletId, userId);

      res.status(201).json({
        success: true,
        data: kot,
        message: 'KOT sent to kitchen',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async addItems(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId, userId } = req.tenantContext!;
      const { items, dispatchKOT } = req.body;
      if (!items || !Array.isArray(items) || items.length === 0) {
        res.status(400).json({ success: false, message: 'At least one item is required' });
        return;
      }
      const result = await OrderService.addItemsToOrder(
        id,
        items,
        businessId,
        outletId,
        userId,
        dispatchKOT !== false
      );

      res.status(200).json({
        success: true,
        data: result,
        message: 'Items added to order successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}

