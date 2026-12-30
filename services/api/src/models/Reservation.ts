import mongoose, { Schema, Document } from 'mongoose';
import { ReservationStatus } from '@hotel-pos/shared-types';

export interface IReservation extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  guestName: string;
  guestPhone: string;
  guestEmail?: string;
  guestIdType?: string;
  guestIdNumber?: string;
  guestIdProof?: string;
  bookingType?: string;
  numberOfGuests?: number;
  numberOfKids?: number;
  roomId: mongoose.Types.ObjectId;
  checkInDate: Date;
  checkOutDate: Date;
  actualCheckIn?: Date;
  actualCheckOut?: Date;
  status: ReservationStatus;
  advancePaid: number; // minor units
  specialRequests?: string;
  folioId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ReservationSchema = new Schema<IReservation>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    guestName: { type: String, required: true, trim: true },
    guestPhone: { type: String, required: true, trim: true },
    guestEmail: { type: String, lowercase: true, trim: true },
    guestIdType: { type: String },
    guestIdNumber: { type: String },
    guestIdProof: { type: String },
    bookingType: { type: String, default: 'GENERAL' },
    numberOfGuests: { type: Number, default: 1 },
    numberOfKids: { type: Number, default: 0 },
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
    checkInDate: { type: Date, required: true },
    checkOutDate: { type: Date, required: true },
    actualCheckIn: { type: Date },
    actualCheckOut: { type: Date },
    status: {
      type: String,
      enum: Object.values(ReservationStatus),
      default: ReservationStatus.CONFIRMED,
      index: true,
    },
    advancePaid: { type: Number, default: 0 },
    specialRequests: { type: String },
    folioId: { type: Schema.Types.ObjectId, ref: 'Folio' },
  },
  { timestamps: true }
);

import { createTenantModel } from '../db/tenant-model.js';

export const ReservationModel = createTenantModel<IReservation>('Reservation', ReservationSchema);
