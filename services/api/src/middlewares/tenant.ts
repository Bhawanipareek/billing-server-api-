import { Request, Response, NextFunction } from 'express';
import { AuthorizationError, BusinessRuleError } from '@hotel-pos/utils';
import { UserRole } from '@hotel-pos/shared-types';
import { tenantContextStorage } from '../db/tenant-manager.js';

export function resolveTenantContext(
  options: { requireOutlet?: boolean } = { requireOutlet: true }
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = req.user;
    if (!user) {
      throw new AuthorizationError('User must be authenticated to resolve tenant context');
    }

    // Super Admin platform level access
    if (user.role === UserRole.SUPER_ADMIN && !user.isImpersonated) {
      const headerBusinessId = req.headers['x-business-id'] as string;
      const headerOutletId = req.headers['x-outlet-id'] as string;

      req.tenantContext = {
        businessId: headerBusinessId || '',
        outletId: headerOutletId || '',
        userId: user.sub,
        role: user.role,
        permissions: user.permissions,
        isImpersonated: false,
      };

      if (headerBusinessId) {
        return tenantContextStorage.run(
          { businessId: headerBusinessId, isSuperAdmin: true },
          () => next()
        );
      }
      return next();
    }

    // Tenant user or Impersonated Super Admin
    const businessId = user.businessId;
    if (!businessId) {
      throw new AuthorizationError('User does not belong to any business organization');
    }

    // Resolve outlet: either from token or from header/query if user has access to multiple outlets
    let outletId = user.outletId;
    const requestedOutletId = (req.headers['x-outlet-id'] || req.query.outletId) as string;

    if (requestedOutletId) {
      if (user.role === UserRole.BUSINESS_OWNER || user.role === UserRole.SUPER_ADMIN) {
        outletId = requestedOutletId;
      } else {
        if (!outletId || outletId !== requestedOutletId) {
          throw new AuthorizationError('You do not have access to the requested outlet');
        }
      }
    }

    if (options.requireOutlet && !outletId) {
      throw new BusinessRuleError('Outlet context is required for this operation. Select an outlet.');
    }

    req.tenantContext = {
      businessId,
      outletId: outletId || '',
      userId: user.sub,
      role: user.role,
      permissions: user.permissions,
      isImpersonated: user.isImpersonated || false,
      originalAdminId: user.originalAdminId,
    };

    tenantContextStorage.run(
      { businessId, isSuperAdmin: user.role === UserRole.SUPER_ADMIN },
      () => next()
    );
  };
}
