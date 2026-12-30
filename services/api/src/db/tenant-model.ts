import { Document, Model, Schema } from 'mongoose';
import { createSupabaseModel } from './supabase-model.js';

/**
 * Creates a Supabase-backed model for multi-tenant Hotel & Restaurant POS entities.
 * All data is persisted strictly in Supabase PostgreSQL — no MongoDB or MySQL.
 */
export function createTenantModel<T extends Document>(
  modelName: string,
  schema: Schema<T>,
  _isMasterOnly = false
): Model<T> {
  return createSupabaseModel<T>(modelName, schema);
}
