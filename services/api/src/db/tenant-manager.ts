import { AsyncLocalStorage } from 'async_hooks';

export interface TenantContextStore {
  businessId: string;
  isSuperAdmin?: boolean;
}

export const tenantContextStorage = new AsyncLocalStorage<TenantContextStore>();

export async function runWithTenantContext<T>(
  businessId: string,
  fn: () => Promise<T>,
  isSuperAdmin = false
): Promise<T> {
  return tenantContextStorage.run({ businessId, isSuperAdmin }, fn);
}

export function getCurrentTenantStore(): TenantContextStore | undefined {
  return tenantContextStorage.getStore();
}
