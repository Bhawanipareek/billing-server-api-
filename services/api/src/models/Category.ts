import mongoose, { Schema, Document } from 'mongoose';

export interface ICategory extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  sortOrder: number;
  isActive: boolean;
  image?: string;
  defaultTaxApplicable?: 'GST' | 'VAT' | 'BOTH';
  defaultTaxRate?: number;
  defaultVatRate?: number;
  createdAt: Date;
  updatedAt: Date;
}

const CategorySchema = new Schema<ICategory>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true, index: true },
    image: { type: String },
    defaultTaxApplicable: { type: String, enum: ['GST', 'VAT', 'BOTH'], default: 'GST' },
    defaultTaxRate: { type: Number, default: 5 },
    defaultVatRate: { type: Number, default: 0 },
  },
  { timestamps: true }
);

CategorySchema.index({ businessId: 1, outletId: 1, name: 1 }, { unique: true });

import { createTenantModel } from '../db/tenant-model.js';

export const CategoryModel = createTenantModel<ICategory>('Category', CategorySchema);
