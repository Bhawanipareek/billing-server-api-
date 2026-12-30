import mongoose, { Schema, Document } from 'mongoose';
import { createTenantModel } from '../db/tenant-model.js';

export type MobileDeviceStatus = 'ACTIVE' | 'BLOCKED' | 'REVOKED' | 'INACTIVE';
export type MobilePlatform = 'android' | 'ios';

export interface IMobileDevicePermissions {
  canTakeOrders: boolean;
  canViewBills: boolean;
  canRoomService: boolean;
  canCancelKOT: boolean;
}

export interface IMobileDevice extends Document {
  deviceId: string; // Unique client device UUID
  deviceName: string; // Friendly device model e.g. "Pixel 7 Pro", "Samsung S23", "iPhone 15"
  platform: MobilePlatform;
  appVersion: string;
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  userName?: string;
  userRole?: string;
  userPhone?: string;
  ipAddress?: string;
  status: MobileDeviceStatus;
  currentScreen?: string; // e.g. "Table 4 - KOT Order", "Dashboard", "Room 201"
  lastActiveAt: Date;
  permissions: IMobileDevicePermissions;
  deviceSecret?: string;
  blockedReason?: string;
  batteryLevel?: number;
  isCharging?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const MobileDeviceSchema = new Schema<IMobileDevice>(
  {
    deviceId: { type: String, required: true, unique: true, trim: true, index: true },
    deviceName: { type: String, required: true, trim: true },
    platform: { type: String, enum: ['android', 'ios'], default: 'android', index: true },
    appVersion: { type: String, default: '1.0.0' },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    userName: { type: String, trim: true },
    userRole: { type: String, trim: true },
    userPhone: { type: String, trim: true },
    ipAddress: { type: String, trim: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'BLOCKED', 'REVOKED', 'INACTIVE'],
      default: 'ACTIVE',
      index: true,
    },
    currentScreen: { type: String, default: 'Home' },
    lastActiveAt: { type: Date, default: Date.now, index: true },
    permissions: {
      canTakeOrders: { type: Boolean, default: true },
      canViewBills: { type: Boolean, default: true },
      canRoomService: { type: Boolean, default: true },
      canCancelKOT: { type: Boolean, default: false },
    },
    deviceSecret: { type: String },
    blockedReason: { type: String },
    batteryLevel: { type: Number },
    isCharging: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const MobileDeviceModel = createTenantModel<IMobileDevice>('MobileDevice', MobileDeviceSchema, true);
