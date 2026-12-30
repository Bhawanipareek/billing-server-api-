import mongoose, { Schema, Document } from 'mongoose';

export interface ITabletActivityLog extends Document {
  tabletId: mongoose.Types.ObjectId;
  tabletCode: string;
  waiterId?: mongoose.Types.ObjectId;
  waiterName?: string;
  outletId: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  action: string;
  referenceId?: string;
  details?: string;
  createdAt: Date;
}

const TabletActivityLogSchema = new Schema<ITabletActivityLog>(
  {
    tabletId: { type: Schema.Types.ObjectId, ref: 'Tablet', required: true, index: true },
    tabletCode: { type: String, required: true, index: true },
    waiterId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    waiterName: { type: String, trim: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    action: { type: String, required: true, trim: true, index: true },
    referenceId: { type: String, trim: true },
    details: { type: String, trim: true },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);

import { createTenantModel } from '../db/tenant-model.js';

export const TabletActivityLogModel = createTenantModel<ITabletActivityLog>(
  'TabletActivityLog',
  TabletActivityLogSchema
);
