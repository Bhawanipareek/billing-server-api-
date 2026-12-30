import mongoose, { Schema, Document } from 'mongoose';
import { BusinessStatus } from '@hotel-pos/shared-types';

export interface IBusiness extends Document {
  name: string;
  legalName?: string;
  logoUrl?: string;
  taxIdentifier?: string;
  contactEmail: string;
  contactPhone: string;
  subscription: {
    plan: string;
    status: 'ACTIVE' | 'PAST_DUE' | 'CANCELLED' | 'EXPIRED' | 'SUSPENDED';
    expiresAt?: Date;
    features?: string[];
    maxOutlets?: number;
    maxStaff?: number;
  };
  status: BusinessStatus;
  createdAt: Date;
  updatedAt: Date;
}

const BusinessSchema = new Schema<IBusiness>(
  {
    name: { type: String, required: true, trim: true },
    legalName: { type: String, trim: true },
    logoUrl: { type: String, trim: true },
    taxIdentifier: { type: String, trim: true },
    contactEmail: { type: String, required: true, trim: true, lowercase: true },
    contactPhone: { type: String, required: true, trim: true },
    subscription: {
      plan: { type: String, default: 'STANDARD' },
      status: { type: String, enum: ['ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED', 'SUSPENDED'], default: 'ACTIVE' },
      expiresAt: { type: Date },
      features: { type: [String], default: [] },
      maxOutlets: { type: Number, default: 1 },
      maxStaff: { type: Number, default: 5 },
    },
    status: {
      type: String,
      enum: Object.values(BusinessStatus),
      default: BusinessStatus.ACTIVE,
      index: true,
    },
  },
  { timestamps: true }
);

import { createTenantModel } from '../db/tenant-model.js';

export const BusinessModel = createTenantModel<IBusiness>('Business', BusinessSchema, true);
