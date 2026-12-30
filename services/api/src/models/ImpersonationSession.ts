import mongoose, { Schema, Document } from 'mongoose';

export interface IImpersonationSession extends Document {
  actorAdminId: mongoose.Types.ObjectId;
  targetBusinessId: mongoose.Types.ObjectId;
  targetOutletId: mongoose.Types.ObjectId;
  reason: string;
  ipAddress?: string;
  userAgent?: string;
  startedAt: Date;
  endedAt?: Date;
  isActive: boolean;
}

const ImpersonationSessionSchema = new Schema<IImpersonationSession>(
  {
    actorAdminId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    targetBusinessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    targetOutletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    reason: { type: String, required: true },
    ipAddress: { type: String },
    userAgent: { type: String },
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

import { createTenantModel } from '../db/tenant-model.js';

export const ImpersonationSessionModel = createTenantModel<IImpersonationSession>(
  'ImpersonationSession',
  ImpersonationSessionSchema,
  true
);
