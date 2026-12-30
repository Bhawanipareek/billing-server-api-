import mongoose, { Schema, Document } from 'mongoose';

export interface IFloor extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  name: string;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const FloorSchema = new Schema<IFloor>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    name: { type: String, required: true, trim: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

FloorSchema.index({ businessId: 1, outletId: 1, name: 1 }, { unique: true });

import { createTenantModel } from '../db/tenant-model.js';

export const FloorModel = createTenantModel<IFloor>('Floor', FloorSchema);
