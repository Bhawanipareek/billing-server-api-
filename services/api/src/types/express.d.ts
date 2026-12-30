import { TenantContext, TokenPayload } from '@hotel-pos/shared-types';

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
      tenantContext?: TenantContext;
      idempotencyKey?: string;
    }
  }
}
