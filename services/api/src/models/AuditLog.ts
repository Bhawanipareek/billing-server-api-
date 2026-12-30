import mongoose, { Schema, Document } from 'mongoose';

export interface IAuditLog extends Document {
  actorUserId: mongoose.Types.ObjectId;
  businessId?: mongoose.Types.ObjectId;
  outletId?: mongoose.Types.ObjectId;
  action: string;
  entityType: string;
  entityId?: string;
  before?: Record<string, any>;
  after?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  isImpersonated?: boolean;
  originalAdminId?: mongoose.Types.ObjectId;
  timestamp: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', index: true },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true },
    entityId: { type: String },
    before: { type: Schema.Types.Mixed },
    after: { type: Schema.Types.Mixed },
    ipAddress: { type: String },
    userAgent: { type: String },
    isImpersonated: { type: Boolean, default: false },
    originalAdminId: { type: Schema.Types.ObjectId, ref: 'User' },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);

import { createTenantModel } from '../db/tenant-model.js';

export const AuditLogModel = createTenantModel<IAuditLog>('AuditLog', AuditLogSchema, true);
