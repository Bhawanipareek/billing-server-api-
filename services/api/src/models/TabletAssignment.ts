import mongoose, { Schema, Document } from 'mongoose';
import { TabletAssignmentStatus } from '@hotel-pos/shared-types';

export interface ITabletAssignment extends Document {
  tabletId: mongoose.Types.ObjectId;
  waiterId: mongoose.Types.ObjectId;
  waiterName: string;
  outletId: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  assignedTables: mongoose.Types.ObjectId[];
  assignedAt: Date;
  revokedAt?: Date;
  status: TabletAssignmentStatus;
  createdBy?: mongoose.Types.ObjectId;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const TabletAssignmentSchema = new Schema<ITabletAssignment>(
  {
    tabletId: { type: Schema.Types.ObjectId, ref: 'Tablet', required: true, index: true },
    waiterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    waiterName: { type: String, required: true, trim: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    assignedTables: [{ type: Schema.Types.ObjectId, ref: 'Table' }],
    assignedAt: { type: Date, default: Date.now },
    revokedAt: { type: Date },
    status: {
      type: String,
      enum: Object.values(TabletAssignmentStatus),
      default: TabletAssignmentStatus.ACTIVE,
      index: true,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

import { createTenantModel } from '../db/tenant-model.js';

export const TabletAssignmentModel = createTenantModel<ITabletAssignment>(
  'TabletAssignment',
  TabletAssignmentSchema
);
