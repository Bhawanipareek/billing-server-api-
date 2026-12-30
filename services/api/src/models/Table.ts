import mongoose, { Schema, Document } from 'mongoose';
import crypto from 'crypto';
import { TableStatus } from '@hotel-pos/shared-types';

export interface ITable extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  floorId: mongoose.Types.ObjectId;
  tableNumber: string;
  capacity: number;
  status: TableStatus;
  activeOrderId?: mongoose.Types.ObjectId;
  assignedWaiterId?: mongoose.Types.ObjectId;
  qrCodeToken: string;
  createdAt: Date;
  updatedAt: Date;
}

const TableSchema = new Schema<ITable>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    floorId: { type: Schema.Types.ObjectId, ref: 'Floor', required: true, index: true },
    tableNumber: { type: String, required: true, trim: true },
    capacity: { type: Number, required: true, min: 1, default: 4 },
    status: {
      type: String,
      enum: Object.values(TableStatus),
      default: TableStatus.AVAILABLE,
      index: true,
    },
    activeOrderId: { type: Schema.Types.ObjectId, ref: 'Order' },
    assignedWaiterId: { type: Schema.Types.ObjectId, ref: 'User' },
    qrCodeToken: {
      type: String,
      required: true,
      unique: true,
      default: () => crypto.randomBytes(16).toString('hex'),
    },
  },
  { timestamps: true }
);

TableSchema.index({ businessId: 1, outletId: 1, tableNumber: 1 }, { unique: true });

import { createTenantModel } from '../db/tenant-model.js';

export const TableModel = createTenantModel<ITable>('Table', TableSchema);
