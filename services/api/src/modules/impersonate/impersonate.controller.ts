import { Request, Response, NextFunction } from 'express';
import { impersonateSchema } from '@hotel-pos/validation';
import { ImpersonateService } from './impersonate.service.js';

export class ImpersonateController {
  public static async start(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = impersonateSchema.parse(req.body);
      const adminUserId = req.user!.sub;
      const ipAddress = req.ip || req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      const result = await ImpersonateService.startImpersonation(
        adminUserId,
        validated.businessId,
        validated.outletId,
        validated.reason,
        ipAddress,
        userAgent
      );

      res.status(200).json({
        success: true,
        data: result,
        message: 'Impersonation session established',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async exit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const sessionId = req.body.sessionId || req.user?.impersonationSessionId;
      const adminUserId = req.user?.originalAdminId || req.user?.sub;
      const ipAddress = req.ip || req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      const result = await ImpersonateService.exitImpersonation(
        adminUserId!,
        sessionId,
        ipAddress,
        userAgent
      );

      res.status(200).json({
        success: true,
        data: result,
        message: 'Exited impersonation successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}
