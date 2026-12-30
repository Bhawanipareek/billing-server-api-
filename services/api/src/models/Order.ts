import mongoose, { Schema, Document } from 'mongoose';
import { OrderChannel, OrderStatus, DeliveryStatus } from '@hotel-pos/shared-types';

export interface IOrderItem {
  menuItemId: mongoose.Types.ObjectId;
  name: string;
  variantName?: string;
  addons: Array<{ name: string; price: number }>;
  quantity: number;
  unitPrice: number; // minor units
  subtotal: number; // minor units: (unitPrice * qty) + sum(addons * qty)
  taxRate: number;
  taxApplicable?: 'GST' | 'VAT' | 'BOTH';
  vatRate?: number;
  taxAmount: number;
  vatAmount?: number;
  notes?: string;
  status: 'ORDERED' | 'CANCELLED';
}

export interface IOrderCalculation {
  subtotal: number; // minor units
  addonTotal: number; // minor units
  discountAmount: number; // minor units
  discountReason?: string;
  serviceChargeAmount: number; // minor units
  packingCharge?: number; // minor units
  deliveryCharge?: number; // minor units
  taxAmount: number; // minor units
  cgstAmount?: number; // minor units
  sgstAmount?: number; // minor units
  vatAmount?: number; // minor units
  cgstRate?: number;
  sgstRate?: number;
  vatRate?: number;
  grandTotal: number; // minor units
}

export interface IOrder extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  orderNumber: string;
  channel: OrderChannel;
  tableId?: mongoose.Types.ObjectId;
  customerId?: mongoose.Types.ObjectId;
  customerName?: string;
  customerPhone?: string;
  waiterId?: mongoose.Types.ObjectId;
  tabletId?: mongoose.Types.ObjectId;
  tabletCode?: string;
  items: IOrderItem[];
  status: OrderStatus;
  calculation: IOrderCalculation;
  notes?: string;
  deliveryAddress?: {
    fullAddress: string;
    landmark?: string;
    street?: string;
    city?: string;
    pincode?: string;
  };
  deliveryStatus?: DeliveryStatus;
  deliveryPartnerId?: mongoose.Types.ObjectId;
  deliveryPartnerName?: string;
  deliveryPartnerPhone?: string;
  paymentMode?: 'PREPAID' | 'COD';
  deliveryAssignedAt?: Date;
  deliveryDispatchedAt?: Date;
  deliveryCompletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const OrderItemSchema = new Schema<IOrderItem>(
  {
    menuItemId: { type: Schema.Types.ObjectId, ref: 'MenuItem', required: true },
    name: { type: String, required: true },
    variantName: { type: String },
    addons: [
      {
        name: { type: String, required: true },
        price: { type: Number, required: true },
      },
    ],
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, default: 5 },
    taxApplicable: { type: String, enum: ['GST', 'VAT', 'BOTH'], default: 'GST' },
    vatRate: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    vatAmount: { type: Number, default: 0 },
    notes: { type: String },
    status: { type: String, enum: ['ORDERED', 'CANCELLED'], default: 'ORDERED' },
  },
  { _id: true }
);

const OrderCalculationSchema = new Schema<IOrderCalculation>(
  {
    subtotal: { type: Number, default: 0 },
    addonTotal: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    discountReason: { type: String },
    serviceChargeAmount: { type: Number, default: 0 },
    packingCharge: { type: Number, default: 0 },
    deliveryCharge: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    vatAmount: { type: Number, default: 0 },
    cgstRate: { type: Number, default: 2.5 },
    sgstRate: { type: Number, default: 2.5 },
    vatRate: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
  },
  { _id: false }
);

const OrderSchema = new Schema<IOrder>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    orderNumber: { type: String, required: true, index: true },
    channel: { type: String, enum: Object.values(OrderChannel), default: OrderChannel.DINE_IN },
    tableId: { type: Schema.Types.ObjectId, ref: 'Table' },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
    customerName: { type: String, trim: true },
    customerPhone: { type: String, trim: true },
    waiterId: { type: Schema.Types.ObjectId, ref: 'User' },
    tabletId: { type: Schema.Types.ObjectId, ref: 'Tablet' },
    tabletCode: { type: String, trim: true },
    items: [OrderItemSchema],
    status: {
      type: String,
      enum: Object.values(OrderStatus),
      default: OrderStatus.DRAFT,
      index: true,
    },
    calculation: { type: OrderCalculationSchema, default: () => ({}) },
    notes: { type: String },
    deliveryAddress: {
      fullAddress: { type: String, trim: true },
      landmark: { type: String, trim: true },
      street: { type: String, trim: true },
      city: { type: String, trim: true },
      pincode: { type: String, trim: true },
    },
    deliveryStatus: {
      type: String,
      enum: Object.values(DeliveryStatus),
      index: true,
    },
    deliveryPartnerId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    deliveryPartnerName: { type: String, trim: true },
    deliveryPartnerPhone: { type: String, trim: true },
    paymentMode: { type: String, enum: ['PREPAID', 'COD'], default: 'COD' },
    deliveryAssignedAt: { type: Date },
    deliveryDispatchedAt: { type: Date },
    deliveryCompletedAt: { type: Date },
  },
  { timestamps: true }
);

OrderSchema.index({ businessId: 1, outletId: 1, orderNumber: 1 });
OrderSchema.index({ businessId: 1, outletId: 1, createdAt: -1 });
OrderSchema.index({ businessId: 1, outletId: 1, deliveryStatus: 1 });
OrderSchema.index({ deliveryPartnerId: 1, deliveryStatus: 1 });

import { createTenantModel } from '../db/tenant-model.js';

export const OrderModel = createTenantModel<IOrder>('Order', OrderSchema);
