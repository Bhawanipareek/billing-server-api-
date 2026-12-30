import mongoose, { Schema, Document } from 'mongoose';
import { KotStatus, KotPriority } from '@hotel-pos/shared-types';

export interface IKOTItem {
  menuItemId: mongoose.Types.ObjectId;
  name: string;
  variantName?: string;
  addons: string[];
  quantity: number;
  notes?: string;
}

export interface IKOT extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  kotNumber: string;
  orderId: mongoose.Types.ObjectId;
  tableNumber?: string;
  waiterName?: string;
  tabletId?: mongoose.Types.ObjectId;
  tabletCode?: string;
  items: IKOTItem[];
  priority: KotPriority;
  status: KotStatus;
  delayReason?: string;
  createdAt: Date;
  preparedAt?: Date;
  servedAt?: Date;
}

const KOTItemSchema = new Schema<IKOTItem>(
  {
    menuItemId: { type: Schema.Types.ObjectId, ref: 'MenuItem', required: true },
    name: { type: String, required: true },
    variantName: { type: String },
    addons: [{ type: String }],
    quantity: { type: Number, required: true, min: 1 },
    notes: { type: String },
  },
  { _id: false }
);

const KOTSchema = new Schema<IKOT>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    kotNumber: { type: String, required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    tableNumber: { type: String },
    waiterName: { type: String },
    tabletId: { type: Schema.Types.ObjectId, ref: 'Tablet' },
    tabletCode: { type: String, trim: true },
    items: [KOTItemSchema],
    priority: { type: String, enum: Object.values(KotPriority), default: KotPriority.NORMAL },
    status: {
      type: String,
      enum: Object.values(KotStatus),
      default: KotStatus.NEW,
      index: true,
    },
    delayReason: { type: String },
    preparedAt: { type: Date },
    servedAt: { type: Date },
  },
  { timestamps: true }
);

KOTSchema.index({ businessId: 1, outletId: 1, status: 1 });

import { createTenantModel } from '../db/tenant-model.js';

export const KOTModel = createTenantModel<IKOT>('KOT', KOTSchema);
