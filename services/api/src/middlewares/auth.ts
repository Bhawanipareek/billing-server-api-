import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { AuthenticationError } from '@hotel-pos/utils';
import { TokenPayload, UserRole } from '@hotel-pos/shared-types';
import { config } from '../config/index.js';
import { tenantContextStorage } from '../db/tenant-manager.js';

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AuthenticationError('Authorization header missing or invalid format');
  }

  const token = authHeader.split(' ')[1];
  try {
    const payload = jwt.verify(token, config.jwt.accessSecret) as TokenPayload;
    req.user = payload;

    const headerBusinessId = (req.headers['x-business-id'] || req.query.businessId) as string;
    const targetBusinessId = payload.businessId || (payload.role === UserRole.SUPER_ADMIN ? headerBusinessId : undefined);

    if (targetBusinessId) {
      tenantContextStorage.run(
        { businessId: targetBusinessId, isSuperAdmin: payload.role === UserRole.SUPER_ADMIN },
        () => next()
      );
    } else {
      next();
    }
  } catch (error: any) {
    if (error.name === 'TokenExpiredError') {
      throw new AuthenticationError('Access token has expired');
    }
    throw new AuthenticationError('Invalid access token');
  }
}
