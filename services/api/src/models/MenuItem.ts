import mongoose, { Schema, Document } from 'mongoose';

export interface IMenuItemVariant {
  name: string;
  price: number; // in minor units (e.g. paise)
  sku?: string;
  costPrice?: number;
}

export interface IMenuItemAddon {
  name: string;
  price: number; // in minor units
  isAvailable: boolean;
}

export interface IMenuItem extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  categoryId: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  price: number; // minor units
  costPrice?: number;
  taxRate: number; // e.g. 5 for 5%
  taxApplicable: 'GST' | 'VAT' | 'BOTH';
  vatRate: number; // e.g. 20 for 20%
  taxType: 'INCLUSIVE' | 'EXCLUSIVE';
  sku?: string;
  barcode?: string;
  image?: string;
  dietary: 'VEG' | 'NON_VEG' | 'VEGAN' | 'EGG';
  spicyLevel: number;
  preparationTimeMinutes: number;
  isAvailable: boolean;
  trackInventory: boolean;
  variants: IMenuItemVariant[];
  addons: IMenuItemAddon[];
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}

const MenuItemSchema = new Schema<IMenuItem>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    price: { type: Number, required: true, min: 0 },
    costPrice: { type: Number, default: 0 },
    taxRate: { type: Number, default: 5 },
    taxApplicable: { type: String, enum: ['GST', 'VAT', 'BOTH'], default: 'GST' },
    vatRate: { type: Number, default: 0 },
    taxType: { type: String, enum: ['INCLUSIVE', 'EXCLUSIVE'], default: 'EXCLUSIVE' },
    sku: { type: String, trim: true },
    barcode: { type: String, trim: true },
    image: { type: String },
    dietary: { type: String, enum: ['VEG', 'NON_VEG', 'VEGAN', 'EGG'], default: 'VEG' },
    spicyLevel: { type: Number, default: 0, min: 0, max: 3 },
    preparationTimeMinutes: { type: Number, default: 15 },
    isAvailable: { type: Boolean, default: true, index: true },
    trackInventory: { type: Boolean, default: false },
    variants: [
      {
        name: { type: String, required: true },
        price: { type: Number, required: true, min: 0 },
        sku: { type: String },
        costPrice: { type: Number, default: 0 },
      },
    ],
    addons: [
      {
        name: { type: String, required: true },
        price: { type: Number, required: true, min: 0 },
        isAvailable: { type: Boolean, default: true },
      },
    ],
    tags: [{ type: String }],
  },
  { timestamps: true }
);

MenuItemSchema.index({ businessId: 1, outletId: 1, name: 1 });
MenuItemSchema.index({ businessId: 1, outletId: 1, sku: 1 }, { sparse: true });

import { createTenantModel } from '../db/tenant-model.js';

export const MenuItemModel = createTenantModel<IMenuItem>('MenuItem', MenuItemSchema);
