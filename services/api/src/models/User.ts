import mongoose, { Schema, Document } from 'mongoose';
import bcrypt from 'bcryptjs';
import { UserRole, ROLE_DEFAULT_PERMISSIONS, Permission } from '@hotel-pos/shared-types';

export interface IUser extends Document {
  businessId?: mongoose.Types.ObjectId;
  outletIds: mongoose.Types.ObjectId[];
  username: string;
  name: string;
  email?: string;
  phone?: string;
  passwordHash: string;
  role: UserRole;
  customPermissions: string[];
  status: 'ACTIVE' | 'SUSPENDED';
  deliveryStatus?: 'AVAILABLE' | 'ON_DELIVERY' | 'OFFLINE';
  totalDeliveriesCompleted?: number;
  currentDeliveryOrderId?: mongoose.Types.ObjectId;
  vehicleNumber?: string;
  vehicleType?: string;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
  getAllPermissions(): string[];
}

const UserSchema = new Schema<IUser>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', index: true },
    outletIds: [{ type: Schema.Types.ObjectId, ref: 'Outlet' }],
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: false, lowercase: true, trim: true, index: true },
    phone: { type: String, trim: true, default: '' },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: Object.values(UserRole),
      required: true,
      index: true,
    },
    customPermissions: [{ type: String }],
    status: {
      type: String,
      enum: ['ACTIVE', 'SUSPENDED'],
      default: 'ACTIVE',
      index: true,
    },
    deliveryStatus: {
      type: String,
      enum: ['AVAILABLE', 'ON_DELIVERY', 'OFFLINE'],
      default: 'AVAILABLE',
      index: true,
    },
    totalDeliveriesCompleted: { type: Number, default: 0 },
    currentDeliveryOrderId: { type: Schema.Types.ObjectId, ref: 'Order' },
    vehicleNumber: { type: String, trim: true },
    vehicleType: { type: String, trim: true, default: 'Bike' },
    lastLoginAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, any>) {
        delete ret.passwordHash;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret: Record<string, any>) {
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

// Ensure username and email are populated if missing
UserSchema.pre('validate', function (next) {
  if (!this.username && this.email) {
    this.username = this.email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '_');
  }
  if (!this.email && this.username) {
    this.email = `${this.username.toLowerCase()}@hotelpos.local`;
  }
  next();
});

// Method to verify password (supports direct string check as fallback or bcrypt)
UserSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  if (this.passwordHash === candidatePassword) {
    return true;
  }
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

// Method to combine role default permissions + custom permissions
UserSchema.methods.getAllPermissions = function (): string[] {
  const defaultPerms = ROLE_DEFAULT_PERMISSIONS[this.role as UserRole] || [];
  const combined = new Set([...defaultPerms, ...(this.customPermissions || [])]);
  return Array.from(combined);
};

import { createTenantModel } from '../db/tenant-model.js';

export const UserModel = createTenantModel<IUser>('User', UserSchema);
export const MasterUserModel = createTenantModel<IUser>('User', UserSchema, true);
