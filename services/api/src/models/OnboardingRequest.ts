import mongoose, { Schema, Document } from 'mongoose';

export interface IOnboardingRequest extends Document {
  businessName: string;
  ownerName: string;
  username: string;
  email: string;
  phone: string;
  city?: string;
  estimatedOutlets?: number;
  selectedPlan?: string;
  message?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const OnboardingRequestSchema = new Schema<IOnboardingRequest>(
  {
    businessName: { type: String, required: true, trim: true },
    ownerName: { type: String, required: true, trim: true },
    username: { type: String, required: true, trim: true, lowercase: true, index: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, required: true, trim: true },
    city: { type: String, trim: true },
    estimatedOutlets: { type: Number, default: 1 },
    selectedPlan: { type: String, trim: true, default: 'PRO' },
    message: { type: String, trim: true },
    status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
    adminNotes: { type: String, trim: true },
  },
  { timestamps: true }
);

import { createTenantModel } from '../db/tenant-model.js';

export const OnboardingRequestModel = createTenantModel<IOnboardingRequest>(
  'OnboardingRequest',
  OnboardingRequestSchema,
  true
);
