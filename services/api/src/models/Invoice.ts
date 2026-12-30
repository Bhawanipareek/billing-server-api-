import mongoose, { Schema, Document } from 'mongoose';

export interface IInvoice extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  invoiceNumber: string;
  orderId: mongoose.Types.ObjectId;
  paymentId?: mongoose.Types.ObjectId;
  customerSnapshot?: {
    name?: string;
    phone?: string;
    taxId?: string;
  };
  itemsSnapshot: Array<{
    name: string;
    variantName?: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    taxRate: number;
    taxApplicable?: 'GST' | 'VAT' | 'BOTH';
    vatRate?: number;
    taxAmount: number;
    vatAmount?: number;
  }>;
  subtotal: number; // minor units
  discountTotal: number;
  taxTotal: number;
  cgstAmount?: number;
  sgstAmount?: number;
  vatAmount?: number;
  cgstRate?: number;
  sgstRate?: number;
  vatRate?: number;
  serviceChargeTotal: number;
  grandTotal: number; // minor units
  currency: string;
  issuedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const InvoiceSchema = new Schema<IInvoice>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    invoiceNumber: { type: String, required: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true },
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment' },
    customerSnapshot: {
      name: { type: String },
      phone: { type: String },
      taxId: { type: String },
    },
    itemsSnapshot: [
      {
        name: { type: String, required: true },
        variantName: { type: String },
        quantity: { type: Number, required: true },
        unitPrice: { type: Number, required: true },
        subtotal: { type: Number, required: true },
        taxRate: { type: Number, default: 5 },
        taxApplicable: { type: String, enum: ['GST', 'VAT', 'BOTH'], default: 'GST' },
        vatRate: { type: Number, default: 0 },
        taxAmount: { type: Number, default: 0 },
        vatAmount: { type: Number, default: 0 },
      },
    ],
    subtotal: { type: Number, required: true },
    discountTotal: { type: Number, default: 0 },
    taxTotal: { type: Number, default: 0 },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    vatAmount: { type: Number, default: 0 },
    cgstRate: { type: Number, default: 2.5 },
    sgstRate: { type: Number, default: 2.5 },
    vatRate: { type: Number, default: 0 },
    serviceChargeTotal: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    issuedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// Strictly unique per outlet
InvoiceSchema.index({ businessId: 1, outletId: 1, invoiceNumber: 1 }, { unique: true });

import { createTenantModel } from '../db/tenant-model.js';

export const InvoiceModel = createTenantModel<IInvoice>('Invoice', InvoiceSchema);
