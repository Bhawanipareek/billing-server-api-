import mongoose, { Schema, Document } from 'mongoose';
import { FolioChargeType } from '@hotel-pos/shared-types';

export interface IFolioCharge {
  type: FolioChargeType;
  description: string;
  amount: number; // minor units
  referenceOrderId?: mongoose.Types.ObjectId;
  date: Date;
}

export interface IFolioPayment {
  amount: number; // minor units
  method: string;
  transactionRef?: string;
  paidAt: Date;
}

export interface IFolio extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  reservationId: mongoose.Types.ObjectId;
  roomId: mongoose.Types.ObjectId;
  charges: IFolioCharge[];
  payments: IFolioPayment[];
  totalCharges: number; // minor units
  totalPaid: number; // minor units
  balanceDue: number; // minor units
  isSettled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const FolioChargeSchema = new Schema<IFolioCharge>(
  {
    type: { type: String, enum: Object.values(FolioChargeType), required: true },
    description: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    referenceOrderId: { type: Schema.Types.ObjectId, ref: 'Order' },
    date: { type: Date, default: Date.now },
  },
  { _id: true }
);

const FolioPaymentSchema = new Schema<IFolioPayment>(
  {
    amount: { type: Number, required: true, min: 1 },
    method: { type: String, required: true },
    transactionRef: { type: String },
    paidAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const FolioSchema = new Schema<IFolio>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    reservationId: { type: Schema.Types.ObjectId, ref: 'Reservation', required: true, unique: true },
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    charges: [FolioChargeSchema],
    payments: [FolioPaymentSchema],
    totalCharges: { type: Number, default: 0 },
    totalPaid: { type: Number, default: 0 },
    balanceDue: { type: Number, default: 0 },
    isSettled: { type: Boolean, default: false },
  },
  { timestamps: true }
);

import { createTenantModel } from '../db/tenant-model.js';

export const FolioModel = createTenantModel<IFolio>('Folio', FolioSchema);
