import { z } from 'zod';
import {
  UserRole,
  OutletType,
  BusinessStatus,
  OutletStatus,
  OrderChannel,
  OrderStatus,
  PaymentMethod,
  TableStatus,
  KotStatus,
  KotPriority,
  InventoryUnit,
  InventoryTransactionType,
  DeliveryStatus,
  DeliveryPartnerStatus,
} from '@hotel-pos/shared-types';

// ==========================================
// AUTHENTICATION SCHEMAS
// ==========================================
export const loginSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    const identifier = val.username || val.email || val.identifier;
    return {
      ...val,
      email: identifier,
      username: identifier,
    };
  }
  return val;
}, z.object({
  email: z.string().min(1, 'Username or Email is required'),
  username: z.string().optional(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  outletId: z.string().optional(),
}));
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

export const impersonateSchema = z.object({
  businessId: z.string().min(1, 'Target Business ID is required'),
  outletId: z.string().min(1, 'Target Outlet ID is required'),
  reason: z.string().min(5, 'A clear reason for impersonation is required (min 5 characters)'),
});
export type ImpersonateInput = z.infer<typeof impersonateSchema>;

// ==========================================
// BUSINESS & OUTLET SCHEMAS
// ==========================================
export const createBusinessSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      contactEmail: val.contactEmail || val.email,
      contactPhone: val.contactPhone || val.phone,
      subscriptionPlan: val.subscriptionPlan || val.plan || val.subscription?.plan || 'STANDARD',
    };
  }
  return val;
}, z.object({
  name: z.string().min(2, 'Business name must be at least 2 characters'),
  legalName: z.string().optional(),
  logoUrl: z.string().optional(),
  taxIdentifier: z.string().optional(),
  contactEmail: z.string().email('Invalid contact email'),
  contactPhone: z.string().min(8, 'Invalid contact phone number'),
  subscriptionPlan: z.string().default('STANDARD'),
}));
export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;

export const updateBusinessSchema = z.object({
  name: z.string().min(2).optional(),
  legalName: z.string().optional(),
  logoUrl: z.string().optional(),
  taxIdentifier: z.string().optional(),
  contactEmail: z.string().email().optional(),
  contactPhone: z.string().min(8).optional(),
  subscriptionPlan: z.string().optional(),
  status: z.nativeEnum(BusinessStatus).optional(),
  maxOutlets: z.number().int().positive().optional(),
  maxStaff: z.number().int().positive().optional(),
  subscription: z.any().optional(),
});
export type UpdateBusinessInput = z.infer<typeof updateBusinessSchema>;

const baseCreateOutletSchema = z.object({
  businessId: z.string().min(1, 'Business ID is required'),
  name: z.string().min(2, 'Outlet name must be at least 2 characters'),
  code: z.string().min(2, 'Outlet code must be at least 2 characters').toUpperCase(),
  type: z.nativeEnum(OutletType),
  logoUrl: z.string().optional(),
  address: z.object({
    street: z.string().min(1, 'Street is required'),
    city: z.string().min(1, 'City is required'),
    state: z.string().min(1, 'State is required'),
    postalCode: z.string().min(1, 'Postal code is required'),
    country: z.string().default('India'),
  }),
  phone: z.string().min(8, 'Phone number must be at least 8 digits'),
  email: z.string().email('Invalid outlet email address'),
  timezone: z.string().default('Asia/Kolkata'),
  currency: z.string().default('INR'),
  taxSettings: z.object({
    isTaxInclusive: z.boolean().default(false),
    defaultTaxRate: z.number().nonnegative().default(5),
    cgstRate: z.number().nonnegative().default(2.5),
    sgstRate: z.number().nonnegative().default(2.5),
    vatRate: z.number().nonnegative().default(0),
    taxId: z.string().optional(),
    vatId: z.string().optional(),
  }).default({ isTaxInclusive: false, defaultTaxRate: 5, cgstRate: 2.5, sgstRate: 2.5, vatRate: 0 }),
  invoiceSettings: z.object({
    prefix: z.string().default('INV'),
    nextNumber: z.number().int().positive().default(1),
    receiptFooter: z.string().default('Thank you for dining with us!'),
  }).default({ prefix: 'INV', nextNumber: 1, receiptFooter: 'Thank you for dining with us!' }),
  inventorySettings: z.object({
    autoInventory: z.boolean().default(false),
  }).default({ autoInventory: false }).optional(),
  billingLimits: z.object({
    daily: z.number().int().nonnegative().default(0),
    monthly: z.number().int().nonnegative().default(0),
    yearly: z.number().int().nonnegative().default(0),
  }).default({ daily: 0, monthly: 0, yearly: 0 }).optional(),
});

export const createOutletSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    let normalizedType = val.type;
    if (normalizedType === 'FINE_DINING' || normalizedType === 'CASUAL_DINING') {
      normalizedType = OutletType.RESTAURANT;
    } else if (normalizedType === 'QUICK_SERVICE' || normalizedType === 'QSR') {
      normalizedType = OutletType.CAFE;
    }

    let normalizedTaxSettings = val.taxSettings;
    if (normalizedTaxSettings && typeof normalizedTaxSettings === 'object') {
      normalizedTaxSettings = {
        isTaxInclusive: normalizedTaxSettings.isTaxInclusive ?? false,
        defaultTaxRate: typeof normalizedTaxSettings.defaultTaxRate === 'number' ? normalizedTaxSettings.defaultTaxRate : (typeof normalizedTaxSettings.rate === 'number' ? normalizedTaxSettings.rate : 5),
        cgstRate: typeof normalizedTaxSettings.cgstRate === 'number' ? normalizedTaxSettings.cgstRate : 2.5,
        sgstRate: typeof normalizedTaxSettings.sgstRate === 'number' ? normalizedTaxSettings.sgstRate : 2.5,
        vatRate: typeof normalizedTaxSettings.vatRate === 'number' ? normalizedTaxSettings.vatRate : 0,
        taxId: normalizedTaxSettings.taxId,
        vatId: normalizedTaxSettings.vatId,
      };
    }

    return {
      ...val,
      type: normalizedType,
      taxSettings: normalizedTaxSettings,
    };
  }
  return val;
}, baseCreateOutletSchema);
export type CreateOutletInput = z.infer<typeof baseCreateOutletSchema>;

export const updateOutletSchema = baseCreateOutletSchema.partial().extend({
  status: z.nativeEnum(OutletStatus).optional(),
});
export type UpdateOutletInput = z.infer<typeof updateOutletSchema>;

// ==========================================
// USER & STAFF SCHEMAS
// ==========================================
export const createUserSchema = z.object({
  businessId: z.string().optional(),
  outletIds: z.array(z.string()).default([]),
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username cannot exceed 30 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username can only contain letters, numbers, underscores, dashes and dots')
    .transform((val) => val.toLowerCase().trim())
    .optional(),
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  phone: z.string().min(8, 'Phone number must be at least 8 digits'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.nativeEnum(UserRole),
  customPermissions: z.array(z.string()).default([]),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = createUserSchema.partial().omit({ password: true }).extend({
  password: z.string().min(6).optional().or(z.literal('')),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username cannot exceed 30 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username can only contain letters, numbers, underscores, dashes and dots')
    .transform((val) => val.toLowerCase().trim())
    .optional(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

// ==========================================
// MENU CATEGORY & ITEM SCHEMAS
// ==========================================
export const createCategorySchema = z.object({
  name: z.string().min(1, 'Category name is required'),
  description: z.string().optional(),
  sortOrder: z.number().default(0),
  isActive: z.boolean().default(true),
  image: z.string().optional(),
  defaultTaxApplicable: z.enum(['GST', 'VAT', 'BOTH']).default('GST').optional(),
  defaultTaxRate: z.number().nonnegative().optional(),
  defaultVatRate: z.number().nonnegative().optional(),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = createCategorySchema.partial();
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const menuItemVariantSchema = z.object({
  name: z.string().min(1, 'Variant name is required'),
  price: z.number().nonnegative('Variant price must be non-negative'),
  sku: z.string().optional(),
  costPrice: z.number().nonnegative().optional(),
});

export const menuItemAddonSchema = z.object({
  name: z.string().min(1, 'Addon name is required'),
  price: z.number().nonnegative('Addon price must be non-negative'),
  isAvailable: z.boolean().default(true),
});

export const createMenuItemSchema = z.object({
  categoryId: z.string().min(1, 'Category ID is required'),
  name: z.string().min(1, 'Menu item name is required'),
  description: z.string().optional(),
  price: z.number().nonnegative('Price must be non-negative'),
  costPrice: z.number().nonnegative().optional(),
  taxRate: z.number().nonnegative().default(5),
  taxApplicable: z.enum(['GST', 'VAT', 'BOTH']).default('GST'),
  vatRate: z.number().nonnegative().default(0),
  taxType: z.enum(['INCLUSIVE', 'EXCLUSIVE']).default('EXCLUSIVE'),
  sku: z.string().optional(),
  barcode: z.string().optional(),
  image: z.string().optional(),
  dietary: z.enum(['VEG', 'NON_VEG', 'VEGAN', 'EGG']).default('VEG'),
  spicyLevel: z.number().min(0).max(3).default(0),
  preparationTimeMinutes: z.number().positive().default(15),
  isAvailable: z.boolean().default(true),
  trackInventory: z.boolean().default(false),
  variants: z.array(menuItemVariantSchema).default([]),
  addons: z.array(menuItemAddonSchema).default([]),
  tags: z.array(z.string()).default([]),
});
export type CreateMenuItemInput = z.infer<typeof createMenuItemSchema>;

export const updateMenuItemSchema = createMenuItemSchema.partial();
export type UpdateMenuItemInput = z.infer<typeof updateMenuItemSchema>;

// ==========================================
// FLOOR & TABLE SCHEMAS
// ==========================================
export const createFloorSchema = z.object({
  name: z.string().min(1, 'Floor name is required'),
  sortOrder: z.number().default(0),
});
export type CreateFloorInput = z.infer<typeof createFloorSchema>;

export const updateFloorSchema = createFloorSchema.partial();
export type UpdateFloorInput = z.infer<typeof updateFloorSchema>;

export const createTableSchema = z.object({
  floorId: z.string().min(1, 'Floor ID is required'),
  tableNumber: z.string().min(1, 'Table number is required'),
  capacity: z.number().positive().default(4),
});
export type CreateTableInput = z.infer<typeof createTableSchema>;

export const updateTableSchema = z.object({
  floorId: z.string().optional(),
  tableNumber: z.string().optional(),
  capacity: z.number().positive().optional(),
  status: z.nativeEnum(TableStatus).optional(),
  assignedWaiterId: z.string().nullable().optional(),
});
export type UpdateTableInput = z.infer<typeof updateTableSchema>;

export const transferTableSchema = z.object({
  fromTableId: z.string().min(1, 'Source table ID is required'),
  toTableId: z.string().min(1, 'Target table ID is required'),
});
export type TransferTableInput = z.infer<typeof transferTableSchema>;

// ==========================================
// ORDER, KOT & BILLING SCHEMAS
// ==========================================
export const orderItemInputSchema = z.object({
  menuItemId: z.string().min(1, 'Menu Item ID is required'),
  variantName: z.string().optional(),
  addonNames: z.array(z.string()).default([]),
  quantity: z.number().int().positive('Quantity must be at least 1'),
  notes: z.string().optional(),
});
export type OrderItemInput = z.infer<typeof orderItemInputSchema>;

export const deliveryAddressSchema = z.object({
  fullAddress: z.string().optional(),
  street: z.string().optional(),
  landmark: z.string().optional(),
  city: z.string().optional(),
  pincode: z.string().optional(),
}).refine(
  (data) => (data.fullAddress && data.fullAddress.trim().length >= 5) || (data.street && data.street.trim().length >= 5),
  { message: 'Delivery address is required (min 5 characters)' }
);
export type DeliveryAddressInput = z.infer<typeof deliveryAddressSchema>;

export const createOrderSchema = z.object({
  channel: z.nativeEnum(OrderChannel).default(OrderChannel.DINE_IN),
  tableId: z.string().optional(),
  customerId: z.string().optional(),
  customerName: z.string().optional(),
  customerPhone: z.string().optional(),
  waiterId: z.string().optional(),
  items: z.array(orderItemInputSchema).min(1, 'Order must contain at least one item'),
  notes: z.string().optional(),
  deliveryAddress: deliveryAddressSchema.optional(),
  deliveryPartnerId: z.string().optional(),
  packingCharge: z.number().int().nonnegative().optional(),
  deliveryCharge: z.number().int().nonnegative().optional(),
  paymentMode: z.enum(['PREPAID', 'COD']).default('COD'),
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const assignDeliverySchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      ...val,
      deliveryPartnerId: val.deliveryPartnerId || val.riderId,
    };
  }
  return val;
}, z.object({
  orderId: z.string().optional(),
  deliveryPartnerId: z.string().min(1, 'Delivery Partner / Rider ID is required'),
}));
export type AssignDeliveryInput = z.infer<typeof assignDeliverySchema>;

export const updateDeliveryStatusSchema = z.object({
  deliveryStatus: z.nativeEnum(DeliveryStatus).optional(),
  status: z.nativeEnum(DeliveryStatus).optional(),
  notes: z.string().optional(),
}).refine(
  (data) => !!(data.deliveryStatus || data.status),
  { message: 'deliveryStatus or status is required' }
);
export type UpdateDeliveryStatusInput = z.infer<typeof updateDeliveryStatusSchema>;

export const updateRiderAvailabilitySchema = z.object({
  status: z.nativeEnum(DeliveryPartnerStatus),
});
export type UpdateRiderAvailabilityInput = z.infer<typeof updateRiderAvailabilitySchema>;

export const createRiderSchema = z.object({
  name: z.string().min(2, 'Delivery Boy name must be at least 2 characters'),
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username cannot exceed 30 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username can only contain letters, numbers, underscores, dashes and dots')
    .transform((val) => val.toLowerCase().trim())
    .optional(),
  phone: z.string().min(8, 'Valid phone number is required'),
  email: z.string().email().optional().or(z.literal('')),
  password: z.string().min(4, 'Password/PIN must be at least 4 characters').default('1234'),
  vehicleNumber: z.string().optional(),
  vehicleType: z.string().optional(),
  outletId: z.string().optional(),
});
export type CreateRiderInput = z.infer<typeof createRiderSchema>;

export const updateRiderSchema = z.object({
  name: z.string().min(2).optional(),
  phone: z.string().min(8).optional(),
  deliveryStatus: z.nativeEnum(DeliveryPartnerStatus).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  vehicleNumber: z.string().optional(),
  vehicleType: z.string().optional(),
});
export type UpdateRiderInput = z.infer<typeof updateRiderSchema>;

export const updateOrderStatusSchema = z.object({
  status: z.nativeEnum(OrderStatus),
});
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;

export const paymentSplitInputSchema = z.object({
  method: z.nativeEnum(PaymentMethod),
  amount: z.number().int().positive('Payment split amount must be positive in minor units'),
  transactionReference: z.string().optional(),
  roomId: z.string().optional(),
});

export const updateOrderChargesSchema = z.object({
  packingCharge: z.number().int().nonnegative().optional(),
  deliveryCharge: z.number().int().nonnegative().optional(),
});
export type UpdateOrderChargesInput = z.infer<typeof updateOrderChargesSchema>;

export const checkoutSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  discountAmount: z.number().int().nonnegative().default(0), // minor units
  discountReason: z.string().optional(),
  packingCharge: z.number().int().nonnegative().optional(),
  deliveryCharge: z.number().int().nonnegative().optional(),
  roomId: z.string().optional(),
  splits: z.array(paymentSplitInputSchema).min(1, 'At least one payment method is required'),
  customer: z.object({
    name: z.string().optional(),
    phone: z.string().optional(),
    taxId: z.string().optional(),
  }).optional(),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const updateKotStatusSchema = z.object({
  status: z.nativeEnum(KotStatus),
  delayReason: z.string().optional(),
});
export type UpdateKotStatusInput = z.infer<typeof updateKotStatusSchema>;

// ==========================================
// INVENTORY SCHEMAS
// ==========================================
export const createInventoryItemSchema = z.object({
  name: z.string().min(1, 'Item name is required'),
  sku: z.string().min(1, 'SKU is required').toUpperCase(),
  category: z.string().optional(),
  unit: z.nativeEnum(InventoryUnit),
  initialStock: z.number().nonnegative().default(0),
  minimumStockAlert: z.number().nonnegative().default(10),
  costPerUnit: z.number().int().nonnegative().default(0), // minor units
});
export type CreateInventoryItemInput = z.infer<typeof createInventoryItemSchema>;

export const adjustInventorySchema = z.object({
  inventoryItemId: z.string().min(1, 'Inventory Item ID is required'),
  type: z.nativeEnum(InventoryTransactionType),
  quantityChanged: z.number(), // positive or negative
  notes: z.string().optional(),
});
export type AdjustInventoryInput = z.infer<typeof adjustInventorySchema>;

export const createRecipeSchema = z.object({
  menuItemId: z.string().min(1, 'Menu Item ID is required'),
  variantName: z.string().optional(),
  ingredients: z.array(
    z.object({
      inventoryItemId: z.string().min(1, 'Inventory Item ID is required'),
      quantity: z.number().positive('Quantity must be greater than 0'),
    })
  ).min(1, 'Recipe must have at least one ingredient'),
});
export type CreateRecipeInput = z.infer<typeof createRecipeSchema>;

export const recordPurchaseSchema = z.object({
  inventoryItemId: z.string().min(1, 'Inventory Item ID is required'),
  quantity: z.number().positive('Quantity must be greater than 0'),
  costPerUnit: z.number().nonnegative().optional(),
  billNumber: z.string().min(1, 'Bill or invoice number is required'),
  vendorName: z.string().min(1, 'Vendor or supplier name is required'),
  notes: z.string().optional(),
});
export type RecordPurchaseInput = z.infer<typeof recordPurchaseSchema>;

export const updateInventorySettingsSchema = z.object({
  autoInventory: z.boolean(),
});
export type UpdateInventorySettingsInput = z.infer<typeof updateInventorySettingsSchema>;

// ==========================================
// QR ORDER SCHEMAS
// ==========================================
export const qrOrderItemInputSchema = z.object({
  menuItemId: z.string().min(1, 'Menu Item ID is required'),
  variantName: z.string().optional(),
  addonNames: z.array(z.string()).default([]),
  quantity: z.number().int().min(1, 'Quantity must be at least 1').max(100, 'Quantity cannot exceed 100'),
  notes: z.string().max(200).optional(),
});
export type QrOrderItemInput = z.infer<typeof qrOrderItemInputSchema>;

export const placeQrOrderSchema = z.object({
  tableId: z.string().min(1, 'Table ID is required'),
  customerName: z.string().min(1, 'Customer name is required').max(100),
  customerPhone: z.string().min(8, 'Valid phone number is required').max(20),
  items: z.array(qrOrderItemInputSchema).min(1, 'Order must contain at least one item').max(50, 'Max 50 items per order'),
  notes: z.string().max(500).optional(),
});
export type PlaceQrOrderInput = z.infer<typeof placeQrOrderSchema>;
