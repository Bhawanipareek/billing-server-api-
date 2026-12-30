import mongoose, { Schema, Document } from 'mongoose';

export interface IPlatformSettings extends Document {
  platformName: string;
  platformSubtitle: string;
  tagline: string;
  logoUrl: string;
  faviconUrl?: string;
  supportEmail?: string;
  supportPhone?: string;
  landingNotice?: {
    enabled: boolean;
    text: string;
    badge?: string;
    type?: string;
  };
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const PlatformSettingsSchema = new Schema<IPlatformSettings>(
  {
    platformName: { type: String, required: true, default: 'Pinakin OS', trim: true },
    platformSubtitle: { type: String, default: 'Hotel & Restaurant Management System', trim: true },
    tagline: { type: String, default: 'Manage Today • Serve Better Tomorrow', trim: true },
    logoUrl: {
      type: String,
      required: true,
      default: 'https://res.cloudinary.com/kxjabxoj/image/upload/v1798650998/billing_server/branding/billingserver-logo.png',
    },
    faviconUrl: { type: String },
    supportEmail: { type: String, default: 'support@pinakin.com' },
    supportPhone: { type: String, default: '+91 98765 43210' },
    landingNotice: {
      enabled: { type: Boolean, default: true },
      text: {
        type: String,
        default: '🎉 Special Launch Offer: Flat 20% OFF on Annual Multi-Outlet Enterprise Plans! Request Account today or contact support.',
      },
      badge: { type: String, default: 'IMPORTANT NOTICE' },
      type: { type: String, default: 'INFO' },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

import { createTenantModel } from '../db/tenant-model.js';

export const PlatformSettingsModel = createTenantModel<IPlatformSettings>(
  'PlatformSettings',
  PlatformSettingsSchema,
  true
);
