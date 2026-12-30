import mongoose, { Schema, Document } from 'mongoose';

export interface IPasswordResetRequest extends Document {
  email: string;
  phone: string;
  businessName: string;
  designation: string;
  reason?: string;
  status: 'PENDING' | 'RESOLVED' | 'REJECTED';
  resolutionNotes?: string;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const PasswordResetRequestSchema = new Schema<IPasswordResetRequest>(
  {
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, required: true, trim: true },
    businessName: { type: String, required: true, trim: true },
    designation: { type: String, required: true, trim: true },
    reason: { type: String, trim: true },
    status: { type: String, enum: ['PENDING', 'RESOLVED', 'REJECTED'], default: 'PENDING' },
    resolutionNotes: { type: String, trim: true },
    resolvedAt: { type: Date },
  },
  { timestamps: true }
);

import { createTenantModel } from '../db/tenant-model.js';

export const PasswordResetRequestModel = createTenantModel<IPasswordResetRequest>(
  'PasswordResetRequest',
  PasswordResetRequestSchema,
  true
);
