import mongoose, { Schema, Document } from 'mongoose';
import { InventoryUnit } from '@hotel-pos/shared-types';

export interface IInventoryItem extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  name: string;
  sku: string;
  category?: string;
  unit: InventoryUnit;
  currentStock: number; // e.g. grams, ml, pieces
  minimumStockAlert: number;
  costPerUnit: number; // minor units
  createdAt: Date;
  updatedAt: Date;
}

const InventoryItemSchema = new Schema<IInventoryItem>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    name: { type: String, required: true, trim: true },
    sku: { type: String, required: true, trim: true, uppercase: true },
    category: { type: String },
    unit: { type: String, enum: Object.values(InventoryUnit), required: true },
    currentStock: { type: Number, default: 0 },
    minimumStockAlert: { type: Number, default: 10 },
    costPerUnit: { type: Number, default: 0 },
  },
  { timestamps: true }
);

InventoryItemSchema.index({ businessId: 1, outletId: 1, sku: 1 }, { unique: true });

import { createTenantModel } from '../db/tenant-model.js';

export const InventoryItemModel = createTenantModel<IInventoryItem>('InventoryItem', InventoryItemSchema);
