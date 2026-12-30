import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { AuthenticationError, NotFoundError, BusinessRuleError } from '@hotel-pos/utils';
import { TokenPayload, UserRole } from '@hotel-pos/shared-types';
import { config } from '../../config/index.js';
import { UserModel, MasterUserModel, IUser } from '../../models/User.js';
import { runWithTenantContext } from '../../db/tenant-manager.js';
import { UserSessionModel } from '../../models/UserSession.js';
import { BusinessModel } from '../../models/Business.js';
import { PlanModel } from '../../models/Plan.js';
import { OutletModel } from '../../models/Outlet.js';
import { AuditLogModel } from '../../models/AuditLog.js';

export class AuthService {
  private static hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private static async hydrateBusinessSubscription(business: any) {
    if (!business || !business.subscription?.plan) return business;
    const sub = business.subscription;
    const hasFeatures = Array.isArray(sub.features) && sub.features.length > 0;
    if (!hasFeatures) {
      try {
        const planDoc = await PlanModel.findOne({ code: String(sub.plan).toUpperCase() });
        if (planDoc) {
          if (Array.isArray(planDoc.features) && planDoc.features.length > 0) {
            sub.features = planDoc.features;
          }
          if (!sub.maxOutlets || (planDoc.maxOutlets && sub.maxOutlets < planDoc.maxOutlets)) {
            sub.maxOutlets = planDoc.maxOutlets;
          }
          if (!sub.maxStaff || (planDoc.maxStaff && sub.maxStaff < planDoc.maxStaff)) {
            sub.maxStaff = planDoc.maxStaff;
          }
        }
      } catch (_) {}
    }
    return business;
  }

  private static generateTokens(user: IUser, outletId?: string, isImpersonated = false, originalAdminId?: string, impersonationSessionId?: string) {
    const permissions = user.getAllPermissions();

    const payload: TokenPayload = {
      sub: user._id.toString(),
      businessId: user.businessId?.toString(),
      outletId: outletId || (user.outletIds && user.outletIds.length > 0 ? user.outletIds[0].toString() : undefined),
      role: user.role,
      permissions,
      isImpersonated,
      originalAdminId,
      impersonationSessionId,
    };

    const accessToken = jwt.sign(payload, config.jwt.accessSecret, {
      expiresIn: config.jwt.accessExpiry as any,
    });

    const rawRefreshToken = crypto.randomBytes(40).toString('hex');

    return { accessToken, rawRefreshToken, payload };
  }

  public static async login(
    identifier: string,
    passwordPlain: string,
    requestedOutletId?: string,
    userAgent?: string,
    ipAddress?: string
  ) {
    const clean = (identifier || '').trim().toLowerCase();

    // Primary & ONLY Source of Truth: Supabase PostgreSQL (public.users)
    const user: any = await MasterUserModel.findOne({
      $or: [{ username: clean }, { email: clean }],
    });

    if (!user) {
      throw new AuthenticationError('Invalid username/email or password');
    }

    if (user.status !== 'ACTIVE') {
      throw new AuthenticationError('Account is suspended. Please contact administrator.');
    }

    const isMatch = await user.comparePassword(passwordPlain);
    if (!isMatch) {
      throw new AuthenticationError('Invalid username/email or password');
    }

    // 4. Verify & Resolve outlet access
    let targetOutletId = requestedOutletId;
    if (user.role !== UserRole.SUPER_ADMIN) {
      if (user.outletIds && user.outletIds.length > 0) {
        if (targetOutletId) {
          const hasAccess = user.outletIds.some((id: any) => id.toString() === targetOutletId);
          if (!hasAccess && user.role !== UserRole.BUSINESS_OWNER) {
            targetOutletId = user.outletIds[0].toString();
          }
        } else {
          targetOutletId = user.outletIds[0].toString();
        }
      } else if (!targetOutletId && user.businessId) {
        const defaultOutlet = await runWithTenantContext(user.businessId.toString(), () =>
          OutletModel.findOne({ businessId: user.businessId }).sort({ createdAt: 1 })
        );
        if (defaultOutlet) {
          targetOutletId = defaultOutlet._id.toString();
        }
      }
    }

    const { accessToken, rawRefreshToken, payload } = this.generateTokens(user, targetOutletId);

    // Store hashed refresh token in database
    const refreshTokenHash = this.hashToken(rawRefreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    await UserSessionModel.create({
      userId: user._id,
      refreshTokenHash,
      userAgent,
      ipAddress,
      expiresAt,
    });

    user.lastLoginAt = new Date();
    await user.save();
    if (user.businessId) {
      runWithTenantContext(user.businessId.toString(), () =>
        UserModel.findByIdAndUpdate(user._id, { lastLoginAt: user.lastLoginAt })
      ).catch(() => {});
    }

    // Audit log login
    await AuditLogModel.create({
      actorUserId: user._id,
      businessId: user.businessId,
      outletId: targetOutletId,
      action: 'USER_LOGIN',
      entityType: 'User',
      entityId: user._id.toString(),
      ipAddress,
      userAgent,
    });

    let business = null;
    if (user.businessId) {
      business = await BusinessModel.findById(user.businessId);
      business = await this.hydrateBusinessSubscription(business);
    }

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      user: {
        id: user._id,
        username: user.username,
        name: user.name,
        email: user.email,
        role: user.role,
        businessId: user.businessId,
        outletId: targetOutletId,
        permissions: payload.permissions,
        business,
      },
      business,
    };
  }

  public static async refreshToken(
    rawRefreshToken: string,
    userAgent?: string,
    ipAddress?: string
  ) {
    const refreshTokenHash = this.hashToken(rawRefreshToken);
    const session = await UserSessionModel.findOne({
      refreshTokenHash,
      isRevoked: false,
      expiresAt: { $gt: new Date() },
    });

    if (!session) {
      throw new AuthenticationError('Invalid or expired refresh token');
    }

    // Revoke current session (token rotation)
    session.isRevoked = true;
    await session.save();

    const user = await MasterUserModel.findById(session.userId);
    if (!user || user.status !== 'ACTIVE') {
      throw new AuthenticationError('User account not active');
    }

    const { accessToken, rawRefreshToken: newRefreshToken, payload } = this.generateTokens(
      user,
      user.outletIds && user.outletIds.length > 0 ? user.outletIds[0].toString() : undefined
    );

    // Save new session
    const newSessionHash = this.hashToken(newRefreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await UserSessionModel.create({
      userId: user._id,
      refreshTokenHash: newSessionHash,
      userAgent,
      ipAddress,
      expiresAt,
    });

    return {
      accessToken,
      refreshToken: newRefreshToken,
    };
  }

  public static async logout(rawRefreshToken?: string, userId?: string) {
    if (rawRefreshToken) {
      const refreshTokenHash = this.hashToken(rawRefreshToken);
      await UserSessionModel.updateMany({ refreshTokenHash }, { $set: { isRevoked: true } });
    } else if (userId) {
      await UserSessionModel.updateMany({ userId }, { $set: { isRevoked: true } });
    }
    return true;
  }

  public static async getMe(userId: string) {
    const user = await MasterUserModel.findById(userId).select('-passwordHash');
    if (!user) {
      throw new NotFoundError('User not found');
    }

    let business = null;
    if (user.businessId) {
      business = await BusinessModel.findById(user.businessId);
      business = await this.hydrateBusinessSubscription(business);
    }

    let outlets: any[] = [];
    if (user.businessId) {
      outlets = await runWithTenantContext(user.businessId.toString(), async () => {
        if (user.outletIds && user.outletIds.length > 0) {
          return OutletModel.find({ _id: { $in: user.outletIds } });
        } else if (user.businessId && (user.role === UserRole.BUSINESS_OWNER || user.role === UserRole.SUPER_ADMIN)) {
          return OutletModel.find({ businessId: user.businessId });
        }
        return [];
      });
    }

    return {
      user: {
        id: user._id,
        username: user.username,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        permissions: user.getAllPermissions(),
        businessId: user.businessId,
        outletIds: user.outletIds,
        business,
      },
      business,
      outlets,
    };
  }

  public static async checkUsername(usernameRaw: string, excludeUserId?: string) {
    if (!usernameRaw || typeof usernameRaw !== 'string') {
      return { available: false, error: 'Username is required' };
    }
    const username = usernameRaw.toLowerCase().trim();
    if (username.length < 3 || username.length > 30) {
      return { available: false, error: 'Username must be between 3 and 30 characters' };
    }
    const validRegex = /^[a-z0-9_.-]+$/;
    if (!validRegex.test(username)) {
      return { available: false, error: 'Username can only contain letters, numbers, underscores (_), hyphens (-), and dots (.)' };
    }

    const query: any = { username };
    if (excludeUserId) {
      query._id = { $ne: excludeUserId };
    }

    const existingUser = await MasterUserModel.findOne(query);
    if (existingUser) {
      return { available: false, error: `Username "${username}" is already taken. Please choose another.` };
    }

    // Also check pending onboarding requests to prevent conflict
    const { OnboardingRequestModel } = await import('../../models/OnboardingRequest.js');
    const existingReq = await OnboardingRequestModel.findOne({ username, status: 'PENDING' });
    if (existingReq) {
      return { available: false, error: `Username "${username}" has already been requested. Please choose another.` };
    }

    return { available: true, message: `Username "${username}" is available!` };
  }

  public static async changePassword(userId: string, currentPass: string, newPass: string) {
    const user = await MasterUserModel.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }
    const isMatch = await user.comparePassword(currentPass);
    if (!isMatch) {
      throw new BusinessRuleError('Current password is incorrect');
    }
    if (!newPass || newPass.length < 6) {
      throw new BusinessRuleError('New password must be at least 6 characters');
    }
    user.passwordHash = await bcrypt.hash(newPass, 12);
    await user.save();
    if (user.businessId) {
      runWithTenantContext(user.businessId.toString(), () =>
        UserModel.findByIdAndUpdate(user._id, { passwordHash: user.passwordHash })
      ).catch(() => {});
    }
    return { success: true, message: 'Password changed successfully' };
  }
}
