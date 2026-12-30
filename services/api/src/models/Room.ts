import mongoose, { Schema, Document } from 'mongoose';
import { RoomStatus } from '@hotel-pos/shared-types';

export interface IRoom extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  roomTypeId: mongoose.Types.ObjectId;
  roomNumber: string;
  floor: number;
  status: RoomStatus;
  currentReservationId?: mongoose.Types.ObjectId;
  maintenanceReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const RoomSchema = new Schema<IRoom>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    roomTypeId: { type: Schema.Types.ObjectId, ref: 'RoomType', required: true, index: true },
    roomNumber: { type: String, required: true, trim: true },
    floor: { type: Number, default: 1 },
    status: {
      type: String,
      enum: Object.values(RoomStatus),
      default: RoomStatus.AVAILABLE,
      index: true,
    },
    currentReservationId: { type: Schema.Types.ObjectId, ref: 'Reservation' },
    maintenanceReason: { type: String },
  },
  { timestamps: true }
);

RoomSchema.index({ businessId: 1, outletId: 1, roomNumber: 1 }, { unique: true });

import { createTenantModel } from '../db/tenant-model.js';

export const RoomModel = createTenantModel<IRoom>('Room', RoomSchema);
