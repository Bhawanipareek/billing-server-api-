import mongoose, { Schema, Document } from 'mongoose';
import bcrypt from 'bcryptjs';
import { TabletStatus } from '@hotel-pos/shared-types';

export interface ITablet extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  name: string;
  tabletId: string; // e.g. "TAB-OUT01-0001"
  tabletCode: string; // e.g. "8F4K92"
  username: string;
  passwordHash: string;
  status: TabletStatus;
  assignedWaiterId?: mongoose.Types.ObjectId;
  assignedWaiterName?: string;
  assignedTables: mongoose.Types.ObjectId[];
  assignedAt?: Date;
  lastLoginAt?: Date;
  lastActiveAt?: Date;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const TabletSchema = new Schema<ITablet>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    name: { type: String, required: true, trim: true },
    tabletId: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
    tabletCode: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    status: {
      type: String,
      enum: Object.values(TabletStatus),
      default: TabletStatus.ACTIVE,
      index: true,
    },
    assignedWaiterId: { type: Schema.Types.ObjectId, ref: 'User' },
    assignedWaiterName: { type: String, trim: true },
    assignedTables: [{ type: Schema.Types.ObjectId, ref: 'Table' }],
    assignedAt: { type: Date },
    lastLoginAt: { type: Date },
    lastActiveAt: { type: Date },
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

TabletSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

import { createTenantModel } from '../db/tenant-model.js';

export const TabletModel = createTenantModel<ITablet>('Tablet', TabletSchema);
