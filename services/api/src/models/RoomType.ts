import mongoose, { Schema, Document } from 'mongoose';

export interface IRoomType extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  basePrice: number; // minor units
  maxOccupancy: number;
  amenities: string[];
  createdAt: Date;
  updatedAt: Date;
}

const RoomTypeSchema = new Schema<IRoomType>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String },
    basePrice: { type: Number, required: true, min: 0 },
    maxOccupancy: { type: Number, default: 2, min: 1 },
    amenities: [{ type: String }],
  },
  { timestamps: true }
);

RoomTypeSchema.index({ businessId: 1, outletId: 1, name: 1 }, { unique: true });

import { createTenantModel } from '../db/tenant-model.js';

export const RoomTypeModel = createTenantModel<IRoomType>('RoomType', RoomTypeSchema);
