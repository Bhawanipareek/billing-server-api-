import mongoose, { Schema, Document } from 'mongoose';
import { InventoryTransactionType } from '@hotel-pos/shared-types';
import { createTenantModel } from '../db/tenant-model.js';

export interface IInventoryTransaction extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  inventoryItemId: mongoose.Types.ObjectId;
  type: InventoryTransactionType;
  quantityChanged: number; // positive or negative
  balanceAfter: number;
  referenceId?: mongoose.Types.ObjectId;
  notes?: string;
  billNumber?: string;
  vendorName?: string;
  costPerUnit?: number;
  totalCost?: number;
  actorUserId?: mongoose.Types.ObjectId;
  createdAt: Date;
}

const InventoryTransactionSchema = new Schema<IInventoryTransaction>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    inventoryItemId: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true, index: true },
    type: { type: String, enum: Object.values(InventoryTransactionType), required: true },
    quantityChanged: { type: Number, required: true },
    balanceAfter: { type: Number, required: true },
    referenceId: { type: Schema.Types.ObjectId },
    notes: { type: String },
    billNumber: { type: String, trim: true },
    vendorName: { type: String, trim: true },
    costPerUnit: { type: Number },
    totalCost: { type: Number },
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);

export const InventoryTransactionModel = createTenantModel<IInventoryTransaction>(
  'InventoryTransaction',
  InventoryTransactionSchema
);
