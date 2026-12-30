import { Request, Response, NextFunction } from 'express';
import {
  assignDeliverySchema,
  updateDeliveryStatusSchema,
  updateRiderAvailabilitySchema,
  createRiderSchema,
  updateRiderSchema,
} from '@hotel-pos/validation';
import { DeliveryService } from './delivery.service.js';

export class DeliveryController {
  public static async getRiders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const allOutlets = req.query.allOutlets === 'true';
      const targetOutlet = allOutlets ? undefined : outletId;
      const riders = await DeliveryService.getRiders(businessId, targetOutlet);
      res.status(200).json({ success: true, data: riders });
    } catch (error) {
      next(error);
    }
  }

  public static async createRider(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createRiderSchema.parse(req.body);
      const { businessId, outletId, userId } = req.tenantContext!;
      const rider = await DeliveryService.createRider(validated, businessId, outletId, userId);
      res.status(201).json({
        success: true,
        data: rider,
        message: `Delivery Boy "${rider.name}" created successfully!`,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async updateRider(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { riderId } = req.params;
      const validated = updateRiderSchema.parse(req.body);
      const { businessId } = req.tenantContext!;
      const rider = await DeliveryService.updateRider(riderId, validated, businessId);
      res.status(200).json({
        success: true,
        data: rider,
        message: 'Delivery Boy updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async deleteRider(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { riderId } = req.params;
      const { businessId } = req.tenantContext!;
      await DeliveryService.deleteRider(riderId, businessId);
      res.status(200).json({
        success: true,
        message: 'Delivery Boy removed successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getDeliveryOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const { status } = req.query as { status?: string };
      const orders = await DeliveryService.getDeliveryOrders(businessId, outletId, status);
      res.status(200).json({ success: true, data: orders });
    } catch (error) {
      next(error);
    }
  }

  public static async autoAssign(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { orderId } = req.params;
      const { businessId, outletId, userId } = req.tenantContext!;
      const result = await DeliveryService.autoAssignDelivery(orderId, businessId, outletId, userId);
      res.status(200).json({
        success: true,
        data: result,
        message: `Order auto-assigned to ${result.rider.name}`,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async assign(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const orderId = req.params.orderId || req.body.orderId;
      if (!orderId) {
        res.status(400).json({ success: false, message: 'Order ID is required' });
        return;
      }
      const validated = assignDeliverySchema.parse({ ...req.body, orderId });
      const { businessId, outletId, userId } = req.tenantContext!;
      const result = await DeliveryService.assignDelivery(
        orderId,
        validated.deliveryPartnerId,
        businessId,
        outletId,
        userId
      );
      res.status(200).json({
        success: true,
        data: result,
        message: `Order successfully assigned to ${result.rider.name}`,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getMyOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.sub;
      const orders = await DeliveryService.getMyAssignedOrders(userId);
      res.status(200).json({ success: true, data: orders });
    } catch (error) {
      next(error);
    }
  }

  public static async updateStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { orderId } = req.params;
      const validated = updateDeliveryStatusSchema.parse(req.body);
      const userId = req.user!.sub;
      const statusToUpdate = (validated.deliveryStatus || validated.status)!;
      const order = await DeliveryService.updateDeliveryStatus(
        orderId,
        statusToUpdate,
        userId,
        validated.notes
      );
      res.status(200).json({
        success: true,
        data: order,
        message: `Delivery status updated to ${statusToUpdate}`,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async toggleAvailability(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = updateRiderAvailabilitySchema.parse(req.body);
      const userId = req.user!.sub;
      const result = await DeliveryService.toggleRiderAvailability(userId, validated.status);
      res.status(200).json({
        success: true,
        data: result,
        message: `Status updated to ${validated.status}`,
      });
    } catch (error) {
      next(error);
    }
  }
}
