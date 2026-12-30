import { Request, Response, NextFunction } from 'express';
import { updateKotStatusSchema } from '@hotel-pos/validation';
import { KOTService } from './kot.service.js';

export class KOTController {
  public static async getActive(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const kots = await KOTService.getActiveKOTs(businessId, outletId);

      res.status(200).json({
        success: true,
        data: kots,
        message: 'Active KOTs retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async updateStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateKotStatusSchema.parse(req.body);
      const { businessId, outletId } = req.tenantContext!;

      const updated = await KOTService.updateKOTStatus(
        id,
        validated.status,
        validated.delayReason,
        businessId,
        outletId
      );

      res.status(200).json({
        success: true,
        data: updated,
        message: 'KOT status updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}
