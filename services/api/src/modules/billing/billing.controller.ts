import { Request, Response, NextFunction } from 'express';
import { checkoutSchema } from '@hotel-pos/validation';
import { BillingService } from './billing.service.js';

export class BillingController {
  public static async calculate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { orderId, discountAmount, discountReason, packingCharge, deliveryCharge } = req.body;
      const { businessId, outletId } = req.tenantContext!;

      const calculation = await BillingService.calculateBill(
        orderId,
        discountAmount || 0,
        discountReason,
        businessId,
        outletId,
        packingCharge,
        deliveryCharge
      );

      res.status(200).json({
        success: true,
        data: calculation,
        message: 'Bill calculated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async checkout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = checkoutSchema.parse(req.body);
      const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
      const { businessId, outletId, userId } = req.tenantContext!;

      const result = await BillingService.checkout(
        validated,
        businessId,
        outletId,
        userId,
        idempotencyKey
      );

      res.status(200).json({
        success: true,
        data: result,
        message: result.isDuplicate ? 'Order already checked out (Idempotent response)' : 'Checkout completed successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async refund(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { orderId, refundAmount, reason } = req.body;
      const { businessId, outletId, userId } = req.tenantContext!;

      const result = await BillingService.refund(
        orderId,
        refundAmount,
        reason || 'Customer request',
        businessId,
        outletId,
        userId
      );

      res.status(200).json({
        success: true,
        data: result,
        message: 'Order refunded successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}
