import { Request, Response, NextFunction } from 'express';
import { PlatformService } from './platform.service.js';

export class PlatformController {
  public static async getBranding(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const branding = await PlatformService.getBranding();
      res.status(200).json({
        success: true,
        data: branding,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async updateBranding(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.sub;
      const updated = await PlatformService.updateBranding(userId, req.body);
      res.status(200).json({
        success: true,
        data: updated,
        message: 'Platform branding updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}
