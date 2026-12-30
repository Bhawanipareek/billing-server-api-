import mongoose, { Schema, Document } from 'mongoose';
import { OutletType, OutletStatus } from '@hotel-pos/shared-types';

export interface IOutlet extends Document {
  businessId: mongoose.Types.ObjectId;
  name: string;
  code: string;
  type: OutletType;
  logoUrl?: string;
  address: {
    street: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  phone: string;
  email: string;
  timezone: string;
  currency: string;
  taxSettings: {
    isTaxInclusive: boolean;
    defaultTaxRate: number;
    cgstRate: number;
    sgstRate: number;
    vatRate?: number;
    taxId?: string;
    vatId?: string;
  };
  invoiceSettings: {
    prefix: string;
    nextNumber: number;
    receiptFooter: string;
  };
  serviceChargeSettings: {
    enabled: boolean;
    rate: number;
  };
  inventorySettings?: {
    autoInventory: boolean;
  };
  deliverySettings?: {
    defaultPackingCharge: number;
    defaultDeliveryCharge: number;
  };
  billingLimits?: {
    daily?: number;
    monthly?: number;
    yearly?: number;
  };
  status: OutletStatus;
  createdAt: Date;
  updatedAt: Date;
}

const OutletSchema = new Schema<IOutlet>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    type: { type: String, enum: Object.values(OutletType), required: true },
    logoUrl: { type: String, trim: true },
    address: {
      street: { type: String, required: true },
      city: { type: String, required: true },
      state: { type: String, required: true },
      postalCode: { type: String, required: true },
      country: { type: String, default: 'India' },
    },
    phone: { type: String, required: true },
    email: { type: String, required: true, lowercase: true },
    timezone: { type: String, default: 'Asia/Kolkata' },
    currency: { type: String, default: 'INR' },
    taxSettings: {
      isTaxInclusive: { type: Boolean, default: false },
      defaultTaxRate: { type: Number, default: 5 },
      cgstRate: { type: Number, default: 2.5 },
      sgstRate: { type: Number, default: 2.5 },
      vatRate: { type: Number, default: 0 },
      taxId: { type: String },
      vatId: { type: String },
    },
    invoiceSettings: {
      prefix: { type: String, default: 'INV' },
      nextNumber: { type: Number, default: 1 },
      receiptFooter: { type: String, default: 'Thank you for your visit!' },
    },
    serviceChargeSettings: {
      enabled: { type: Boolean, default: false },
      rate: { type: Number, default: 0 },
    },
    inventorySettings: {
      autoInventory: { type: Boolean, default: false },
    },
    deliverySettings: {
      defaultPackingCharge: { type: Number, default: 2000 },
      defaultDeliveryCharge: { type: Number, default: 4000 },
    },
    billingLimits: {
      daily: { type: Number, default: 0 },
      monthly: { type: Number, default: 0 },
      yearly: { type: Number, default: 0 },
    },
    status: {
      type: String,
      enum: Object.values(OutletStatus),
      default: OutletStatus.ACTIVE,
      index: true,
    },
  },
  { timestamps: true }
);

// Compound index to ensure outlet codes are unique per business
OutletSchema.index({ businessId: 1, code: 1 }, { unique: true });

import { createTenantModel } from '../db/tenant-model.js';

export const OutletModel = createTenantModel<IOutlet>('Outlet', OutletSchema);
