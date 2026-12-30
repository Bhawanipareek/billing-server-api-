import mongoose, { Schema, Document } from 'mongoose';

export interface IPlan extends Document {
  name: string;
  code: string;
  description?: string;
  price: number;
  billingCycle: 'MONTHLY' | 'ANNUAL';
  maxOutlets: number;
  maxStaff: number;
  features: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const PlanSchema = new Schema<IPlan>(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, trim: true },
    price: { type: Number, required: true, default: 0 },
    billingCycle: { type: String, enum: ['MONTHLY', 'ANNUAL'], default: 'MONTHLY' },
    maxOutlets: { type: Number, required: true, default: 1 },
    maxStaff: { type: Number, required: true, default: 5 },
    features: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

import { createTenantModel } from '../db/tenant-model.js';

export const PlanModel = createTenantModel<IPlan>('Plan', PlanSchema, true);
