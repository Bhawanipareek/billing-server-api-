import mongoose, { Schema, Document } from 'mongoose';
import { PaymentMethod, PaymentStatus } from '@hotel-pos/shared-types';

export interface IPaymentSplit {
  method: PaymentMethod;
  amount: number; // minor units
  transactionReference?: string;
  roomId?: string;
}

export interface IPayment extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  orderId: mongoose.Types.ObjectId;
  invoiceId?: mongoose.Types.ObjectId;
  splits: IPaymentSplit[];
  totalAmount: number; // minor units
  status: PaymentStatus;
  receivedByUserId: mongoose.Types.ObjectId;
  idempotencyKey?: string;
  paidAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentSplitSchema = new Schema<IPaymentSplit>(
  {
    method: { type: String, enum: Object.values(PaymentMethod), required: true },
    amount: { type: Number, required: true, min: 1 },
    transactionReference: { type: String },
    roomId: { type: String },
  },
  { _id: false }
);

const PaymentSchema = new Schema<IPayment>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice' },
    splits: [PaymentSplitSchema],
    totalAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: Object.values(PaymentStatus),
      default: PaymentStatus.COMPLETED,
      index: true,
    },
    receivedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    idempotencyKey: { type: String, unique: true, sparse: true, index: true },
    paidAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

PaymentSchema.index({ businessId: 1, outletId: 1, createdAt: -1 });

import { createTenantModel } from '../db/tenant-model.js';

export const PaymentModel = createTenantModel<IPayment>('Payment', PaymentSchema);
