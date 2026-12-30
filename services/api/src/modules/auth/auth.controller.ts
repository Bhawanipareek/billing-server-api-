import { Request, Response, NextFunction } from 'express';
import { loginSchema, refreshTokenSchema } from '@hotel-pos/validation';
import { AuthService } from './auth.service.js';

export class AuthController {
  public static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = loginSchema.parse(req.body);
      const userAgent = req.headers['user-agent'];
      const ipAddress = req.ip || req.socket.remoteAddress;

      const result = await AuthService.login(
        validated.username || validated.email,
        validated.password,
        validated.outletId,
        userAgent,
        ipAddress
      );

      res.status(200).json({
        success: true,
        data: result,
        message: 'Login successful',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async refreshToken(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = refreshTokenSchema.parse(req.body);
      const userAgent = req.headers['user-agent'];
      const ipAddress = req.ip || req.socket.remoteAddress;

      const result = await AuthService.refreshToken(validated.refreshToken, userAgent, ipAddress);

      res.status(200).json({
        success: true,
        data: result,
        message: 'Token refreshed successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const refreshToken = req.body.refreshToken;
      const userId = req.user?.sub;

      await AuthService.logout(refreshToken, userId);

      res.status(200).json({
        success: true,
        data: null,
        message: 'Logged out successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.sub;
      const result = await AuthService.getMe(userId);

      res.status(200).json({
        success: true,
        data: result,
        message: 'User profile retrieved',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.sub;
      const { currentPassword, newPassword } = req.body;
      const result = await AuthService.changePassword(userId, currentPassword, newPassword);

      res.status(200).json({
        success: true,
        data: result,
        message: 'Password updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  public static async checkUsername(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const username = (req.query.username as string) || '';
      const excludeUserId = (req.query.excludeUserId as string) || undefined;
      const result = await AuthService.checkUsername(username, excludeUserId);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
}
