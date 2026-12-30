import { Request, Response, NextFunction } from 'express';
import { MobileService } from './mobile.service.js';
import { UserRole } from '@hotel-pos/shared-types';
import { AuthorizationError } from '@hotel-pos/utils';

export class MobileController {
  /**
   * POST /api/v1/mobile/auth/login
   */
  public static async login(req: Request, res: Response, next: NextFunction) {
    try {
      const { identifier, password, outletId, device } = req.body;
      const ipAddress = req.ip || req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      const result = await MobileService.loginWithDevice(
        identifier,
        password,
        outletId,
        device,
        ipAddress,
        userAgent
      );

      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/mobile/heartbeat
   */
  public static async heartbeat(req: Request, res: Response, next: NextFunction) {
    try {
      const { deviceId, currentScreen, batteryLevel, isCharging } = req.body;
      const headerDeviceId = (req.headers['x-device-id'] as string) || deviceId;

      const result = await MobileService.heartbeat(
        headerDeviceId,
        currentScreen,
        batteryLevel,
        isCharging
      );

      return res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/mobile/auth/logout
   */
  public static async logout(req: Request, res: Response, next: NextFunction) {
    try {
      const { deviceId } = req.body;
      const headerDeviceId = (req.headers['x-device-id'] as string) || deviceId;
      await MobileService.logoutDevice(headerDeviceId);
      return res.status(200).json({ success: true, message: 'Logged out successfully' });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/mobile/devices (Admin)
   */
  public static async getDevices(req: Request, res: Response, next: NextFunction) {
    try {
      const user = req.user;
      if (!user) throw new AuthorizationError('Authentication required');

      const businessId = user.businessId || (req.headers['x-business-id'] as string);
      const outletId = (req.query.outletId as string) || user.outletId;

      const result = await MobileService.getDevices(businessId, outletId);
      return res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/mobile/devices/:deviceId/force-logout (Admin)
   */
  public static async forceLogout(req: Request, res: Response, next: NextFunction) {
    try {
      const { deviceId } = req.params;
      const result = await MobileService.forceLogoutDevice(deviceId);
      return res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/mobile/devices/:deviceId/block (Admin)
   */
  public static async blockDevice(req: Request, res: Response, next: NextFunction) {
    try {
      const { deviceId } = req.params;
      const { reason } = req.body;
      const result = await MobileService.blockDevice(deviceId, reason);
      return res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/mobile/devices/:deviceId/unblock (Admin)
   */
  public static async unblockDevice(req: Request, res: Response, next: NextFunction) {
    try {
      const { deviceId } = req.params;
      const result = await MobileService.unblockDevice(deviceId);
      return res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /api/v1/mobile/devices/:deviceId/permissions (Admin)
   */
  public static async updatePermissions(req: Request, res: Response, next: NextFunction) {
    try {
      const { deviceId } = req.params;
      const { permissions } = req.body;
      const result = await MobileService.updatePermissions(deviceId, permissions);
      return res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  /**
   * DELETE /api/v1/mobile/devices/:deviceId (Admin)
   */
  public static async deleteDevice(req: Request, res: Response, next: NextFunction) {
    try {
      const { deviceId } = req.params;
      const result = await MobileService.deleteDevice(deviceId);
      return res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
}
