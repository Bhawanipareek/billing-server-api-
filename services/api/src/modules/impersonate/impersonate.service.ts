import jwt from 'jsonwebtoken';
import { AuthenticationError, AuthorizationError, NotFoundError, BusinessRuleError } from '@hotel-pos/utils';
import { UserRole, TokenPayload, ROLE_DEFAULT_PERMISSIONS, Permission } from '@hotel-pos/shared-types';
import { config } from '../../config/index.js';
import { UserModel } from '../../models/User.js';
import { BusinessModel } from '../../models/Business.js';
import { OutletModel } from '../../models/Outlet.js';
import { ImpersonationSessionModel } from '../../models/ImpersonationSession.js';
import { AuditLogModel } from '../../models/AuditLog.js';

export class ImpersonateService {
  public static async startImpersonation(
    adminUserId: string,
    targetBusinessId: string,
    targetOutletId: string,
    reason: string,
    ipAddress?: string,
    userAgent?: string
  ) {
    const admin = await UserModel.findById(adminUserId);
    if (!admin || admin.role !== UserRole.SUPER_ADMIN) {
      throw new AuthorizationError('Only Super Admin is authorized to start an impersonation session');
    }

    const business = await BusinessModel.findById(targetBusinessId);
    if (!business) {
      throw new NotFoundError('Target business not found');
    }

    const outlet = await OutletModel.findOne({ _id: targetOutletId, businessId: targetBusinessId });
    if (!outlet) {
      throw new NotFoundError('Target outlet not found in specified business');
    }

    // Create impersonation session
    const session = await ImpersonationSessionModel.create({
      actorAdminId: admin._id,
      targetBusinessId: business._id,
      targetOutletId: outlet._id,
      reason,
      ipAddress,
      userAgent,
      startedAt: new Date(),
      isActive: true,
    });

    // Generate temporary impersonation token with Outlet Manager / Business Owner permissions
    const outletPermissions = ROLE_DEFAULT_PERMISSIONS[UserRole.OUTLET_MANAGER];

    const tokenPayload: TokenPayload = {
      sub: admin._id.toString(),
      businessId: business._id.toString(),
      outletId: outlet._id.toString(),
      role: UserRole.OUTLET_MANAGER,
      permissions: outletPermissions,
      isImpersonated: true,
      originalAdminId: admin._id.toString(),
      impersonationSessionId: session._id.toString(),
    };

    const impersonationToken = jwt.sign(tokenPayload, config.jwt.accessSecret, {
      expiresIn: config.impersonation.expiry as any,
    });

    // Audit log impersonation start
    await AuditLogModel.create({
      actorUserId: admin._id,
      businessId: business._id,
      outletId: outlet._id,
      action: 'IMPERSONATION_STARTED',
      entityType: 'ImpersonationSession',
      entityId: session._id.toString(),
      before: undefined,
      after: {
        targetBusinessName: business.name,
        targetOutletName: outlet.name,
        reason,
      },
      ipAddress,
      userAgent,
      isImpersonated: true,
      originalAdminId: admin._id,
    });

    return {
      impersonationToken,
      sessionId: session._id,
      business: { id: business._id, name: business.name },
      outlet: { id: outlet._id, name: outlet.name, code: outlet.code },
      expiresIn: config.impersonation.expiry,
      reason,
    };
  }

  public static async exitImpersonation(
    adminUserId: string,
    sessionId: string,
    ipAddress?: string,
    userAgent?: string
  ) {
    const session = await ImpersonationSessionModel.findById(sessionId);
    if (!session || !session.isActive) {
      throw new BusinessRuleError('Active impersonation session not found');
    }

    session.isActive = false;
    session.endedAt = new Date();
    await session.save();

    await AuditLogModel.create({
      actorUserId: session.actorAdminId,
      businessId: session.targetBusinessId,
      outletId: session.targetOutletId,
      action: 'IMPERSONATION_ENDED',
      entityType: 'ImpersonationSession',
      entityId: session._id.toString(),
      ipAddress,
      userAgent,
      isImpersonated: false,
      originalAdminId: session.actorAdminId,
    });

    return {
      message: 'Impersonation session terminated successfully',
    };
  }
}
