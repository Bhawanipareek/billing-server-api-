import { Request, Response, NextFunction } from 'express';
import { AuthorizationError } from '@hotel-pos/utils';
import { Permission, UserRole } from '@hotel-pos/shared-types';

export function requirePermission(...requiredPermissions: Permission[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = req.user;
    if (!user) {
      throw new AuthorizationError('Authentication required');
    }

    // Unrestricted super admin
    if (user.role === UserRole.SUPER_ADMIN && !user.isImpersonated) {
      return next();
    }

    const userPermissions = new Set(user.permissions || []);
    const hasAll = requiredPermissions.every((perm) => userPermissions.has(perm));

    if (!hasAll) {
      throw new AuthorizationError(
        `Permission denied. Required permission(s): ${requiredPermissions.join(', ')}`
      );
    }

    next();
  };
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = req.user;
    if (!user) {
      throw new AuthorizationError('Authentication required');
    }

    if (user.role === UserRole.SUPER_ADMIN && !user.isImpersonated) {
      return next();
    }

    if (!allowedRoles.includes(user.role)) {
      throw new AuthorizationError(
        `Role denied. Allowed role(s): ${allowedRoles.join(', ')}`
      );
    }

    next();
  };
}
