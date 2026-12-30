// ==========================================
// USER & RBAC ROLES & PERMISSIONS
// ==========================================
export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  BUSINESS_OWNER = 'BUSINESS_OWNER',
  OUTLET_MANAGER = 'OUTLET_MANAGER',
  CASHIER = 'CASHIER',
  WAITER = 'WAITER',
  DELIVERY_BOY = 'DELIVERY_BOY',
  KITCHEN_STAFF = 'KITCHEN_STAFF',
  INVENTORY_MANAGER = 'INVENTORY_MANAGER',
  ACCOUNTANT = 'ACCOUNTANT',
}

export enum Permission {
  // Platform & Super Admin
  PLATFORM_MANAGE = 'platform.manage',
  PLATFORM_IMPERSONATE = 'platform.impersonate',

  // Business & Outlet
  BUSINESS_MANAGE = 'business.manage',
  OUTLET_MANAGE = 'outlet.manage',
  SETTINGS_MANAGE = 'settings.manage',
  STAFF_MANAGE = 'staff.manage',

  // Menu & Catalog
  MENU_READ = 'menu.read',
  MENU_CREATE = 'menu.create',
  MENU_UPDATE = 'menu.update',
  MENU_DELETE = 'menu.delete',

  // Floor & Tables
  TABLE_READ = 'table.read',
  TABLE_CREATE = 'table.create',
  TABLE_UPDATE = 'table.update',
  TABLE_DELETE = 'table.delete',

  // Orders & KOT
  ORDER_READ = 'order.read',
  ORDER_CREATE = 'order.create',
  ORDER_UPDATE = 'order.update',
  ORDER_CANCEL = 'order.cancel',
  KOT_READ = 'kot.read',
  KOT_MANAGE = 'kot.manage',

  // Billing & Payment
  BILLING_READ = 'billing.read',
  BILLING_CREATE = 'billing.create',
  BILLING_REFUND = 'billing.refund',

  // Inventory & Suppliers
  INVENTORY_READ = 'inventory.read',
  INVENTORY_CREATE = 'inventory.create',
  INVENTORY_ADJUST = 'inventory.adjust',
  PURCHASE_MANAGE = 'purchase.manage',
  SUPPLIER_MANAGE = 'supplier.manage',

  // Hotel
  HOTEL_MANAGE = 'hotel.manage',
  ROOM_MANAGE = 'room.manage',
  RESERVATION_MANAGE = 'reservation.manage',
  FOLIO_MANAGE = 'folio.manage',

  // Reports & CRM
  REPORTS_READ = 'reports.read',
  REPORTS_EXPORT = 'reports.export',
  CRM_MANAGE = 'crm.manage',
  EXPENSE_MANAGE = 'expense.manage',
  SHIFT_MANAGE = 'shift.manage',
}

// Role default permissions mapping
export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, Permission[]> = {
  [UserRole.SUPER_ADMIN]: Object.values(Permission),
  [UserRole.BUSINESS_OWNER]: Object.values(Permission).filter(
    (p) => p !== Permission.PLATFORM_MANAGE && p !== Permission.PLATFORM_IMPERSONATE
  ),
  [UserRole.OUTLET_MANAGER]: [
    Permission.OUTLET_MANAGE,
    Permission.STAFF_MANAGE,
    Permission.MENU_READ,
    Permission.MENU_CREATE,
    Permission.MENU_UPDATE,
    Permission.MENU_DELETE,
    Permission.TABLE_READ,
    Permission.TABLE_CREATE,
    Permission.TABLE_UPDATE,
    Permission.TABLE_DELETE,
    Permission.ORDER_READ,
    Permission.ORDER_CREATE,
    Permission.ORDER_UPDATE,
    Permission.ORDER_CANCEL,
    Permission.KOT_READ,
    Permission.KOT_MANAGE,
    Permission.BILLING_READ,
    Permission.BILLING_CREATE,
    Permission.BILLING_REFUND,
    Permission.INVENTORY_READ,
    Permission.INVENTORY_CREATE,
    Permission.INVENTORY_ADJUST,
    Permission.PURCHASE_MANAGE,
    Permission.SUPPLIER_MANAGE,
    Permission.HOTEL_MANAGE,
    Permission.ROOM_MANAGE,
    Permission.RESERVATION_MANAGE,
    Permission.FOLIO_MANAGE,
    Permission.REPORTS_READ,
    Permission.REPORTS_EXPORT,
    Permission.CRM_MANAGE,
    Permission.EXPENSE_MANAGE,
    Permission.SHIFT_MANAGE,
  ],
  [UserRole.CASHIER]: [
    Permission.MENU_READ,
    Permission.TABLE_READ,
    Permission.TABLE_UPDATE,
    Permission.ORDER_READ,
    Permission.ORDER_CREATE,
    Permission.ORDER_UPDATE,
    Permission.KOT_READ,
    Permission.BILLING_READ,
    Permission.BILLING_CREATE,
    Permission.CRM_MANAGE,
    Permission.SHIFT_MANAGE,
  ],
  [UserRole.WAITER]: [
    Permission.MENU_READ,
    Permission.TABLE_READ,
    Permission.TABLE_UPDATE,
    Permission.ORDER_READ,
    Permission.ORDER_CREATE,
    Permission.ORDER_UPDATE,
    Permission.KOT_READ,
    Permission.BILLING_READ,
  ],
  [UserRole.DELIVERY_BOY]: [
    Permission.ORDER_READ,
    Permission.ORDER_UPDATE,
  ],
  [UserRole.KITCHEN_STAFF]: [
    Permission.ORDER_READ,
    Permission.KOT_READ,
    Permission.KOT_MANAGE,
  ],
  [UserRole.INVENTORY_MANAGER]: [
    Permission.INVENTORY_READ,
    Permission.INVENTORY_CREATE,
    Permission.INVENTORY_ADJUST,
    Permission.PURCHASE_MANAGE,
    Permission.SUPPLIER_MANAGE,
    Permission.EXPENSE_MANAGE,
  ],
  [UserRole.ACCOUNTANT]: [
    Permission.BILLING_READ,
    Permission.REPORTS_READ,
    Permission.REPORTS_EXPORT,
    Permission.EXPENSE_MANAGE,
    Permission.INVENTORY_READ,
  ],
};

// ==========================================
// BUSINESS & OUTLET STATUSES & TYPES
// ==========================================
export enum BusinessStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  INACTIVE = 'INACTIVE',
}

export enum OutletType {
  RESTAURANT = 'RESTAURANT',
  CAFE = 'CAFE',
  HOTEL = 'HOTEL',
  CLOUD_KITCHEN = 'CLOUD_KITCHEN',
  BAKERY = 'BAKERY',
  BAR = 'BAR',
  FOOD_COURT = 'FOOD_COURT',
}

export enum OutletStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

// ==========================================
// RESTAURANT / FLOOR / TABLE
// ==========================================
export enum TableStatus {
  AVAILABLE = 'AVAILABLE',
  OCCUPIED = 'OCCUPIED',
  RESERVED = 'RESERVED',
  BILL_REQUESTED = 'BILL_REQUESTED',
  CLEANING = 'CLEANING',
  OUT_OF_SERVICE = 'OUT_OF_SERVICE',
}

// ==========================================
// ORDERS & KOT LIFECYCLE
// ==========================================
export enum OrderChannel {
  DINE_IN = 'DINE_IN',
  TAKEAWAY = 'TAKEAWAY',
  DELIVERY = 'DELIVERY',
  QR_CODE = 'QR_CODE',
  ONLINE = 'ONLINE',
  TABLET = 'TABLET',
}

export enum DeliveryStatus {
  PENDING = 'PENDING',
  ASSIGNED = 'ASSIGNED',
  OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum DeliveryPartnerStatus {
  AVAILABLE = 'AVAILABLE',     // At Restaurant / Ready for orders
  ON_DELIVERY = 'ON_DELIVERY', // Out for Delivery
  OFFLINE = 'OFFLINE',         // Off duty
}

export enum OrderStatus {
  DRAFT = 'DRAFT',
  CONFIRMED = 'CONFIRMED',
  KOT_SENT = 'KOT_SENT',
  PREPARING = 'PREPARING',
  READY = 'READY',
  SERVED = 'SERVED',
  BILL_REQUESTED = 'BILL_REQUESTED',
  PAID = 'PAID',
  CANCELLED = 'CANCELLED',
  REFUNDED = 'REFUNDED',
}

export enum KotStatus {
  NEW = 'NEW',
  ACCEPTED = 'ACCEPTED',
  PREPARING = 'PREPARING',
  READY = 'READY',
  SERVED = 'SERVED',
  CANCELLED = 'CANCELLED',
}

export enum KotPriority {
  NORMAL = 'NORMAL',
  RUSH = 'RUSH',
}

// Allowed state transitions map
export const ORDER_VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.DRAFT]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  [OrderStatus.CONFIRMED]: [OrderStatus.KOT_SENT, OrderStatus.CANCELLED],
  [OrderStatus.KOT_SENT]: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
  [OrderStatus.PREPARING]: [OrderStatus.READY, OrderStatus.CANCELLED],
  [OrderStatus.READY]: [OrderStatus.SERVED, OrderStatus.CANCELLED],
  [OrderStatus.SERVED]: [OrderStatus.BILL_REQUESTED, OrderStatus.PAID, OrderStatus.CANCELLED],
  [OrderStatus.BILL_REQUESTED]: [OrderStatus.PAID, OrderStatus.CANCELLED],
  [OrderStatus.PAID]: [OrderStatus.REFUNDED],
  [OrderStatus.CANCELLED]: [],
  [OrderStatus.REFUNDED]: [],
};

// ==========================================
// BILLING & PAYMENTS
// ==========================================
export enum PaymentMethod {
  CASH = 'CASH',
  UPI = 'UPI',
  CARD = 'CARD',
  BANK = 'BANK',
  WALLET = 'WALLET',
  ROOM_FOLIO = 'ROOM_FOLIO',
  OTHER = 'OTHER',
}

export enum PaymentStatus {
  COMPLETED = 'COMPLETED',
  REFUNDED = 'REFUNDED',
  FAILED = 'FAILED',
}

// ==========================================
// INVENTORY
// ==========================================
export enum InventoryUnit {
  KG = 'KG',
  GRAM = 'GRAM',
  LITER = 'LITER',
  ML = 'ML',
  PIECE = 'PIECE',
  BOX = 'BOX',
  PACKET = 'PACKET',
  DOZEN = 'DOZEN',
}

export enum InventoryTransactionType {
  PURCHASE = 'PURCHASE',
  CONSUMPTION_ORDER = 'CONSUMPTION_ORDER',
  CONSUMPTION = 'CONSUMPTION',
  WASTAGE = 'WASTAGE',
  ADJUSTMENT = 'ADJUSTMENT',
  TRANSFER_IN = 'TRANSFER_IN',
  TRANSFER_OUT = 'TRANSFER_OUT',
}

// ==========================================
// HOTEL
// ==========================================
export enum RoomStatus {
  AVAILABLE = 'AVAILABLE',
  OCCUPIED = 'OCCUPIED',
  FAMILY_OCCUPIED = 'FAMILY_OCCUPIED',
  RESERVED = 'RESERVED',
  FAMILY_RESERVED = 'FAMILY_RESERVED',
  CLEANING = 'CLEANING',
  MAINTENANCE = 'MAINTENANCE',
  OUT_OF_SERVICE = 'OUT_OF_SERVICE',
}

export enum GuestIdType {
  AADHAAR = 'AADHAAR',
  PASSPORT = 'PASSPORT',
  DRIVING_LICENSE = 'DRIVING_LICENSE',
  VOTER_ID = 'VOTER_ID',
  PAN_CARD = 'PAN_CARD',
  OTHER = 'OTHER',
}

export enum BookingType {
  GENERAL = 'GENERAL',
  FAMILY = 'FAMILY',
  CORPORATE = 'CORPORATE',
}

export enum ReservationStatus {
  CONFIRMED = 'CONFIRMED',
  CHECKED_IN = 'CHECKED_IN',
  CHECKED_OUT = 'CHECKED_OUT',
  CANCELLED = 'CANCELLED',
}

export enum FolioChargeType {
  ROOM = 'ROOM',
  RESTAURANT = 'RESTAURANT',
  LAUNDRY = 'LAUNDRY',
  SERVICE = 'SERVICE',
}

// ==========================================
// STAFF & SHIFTS
// ==========================================
export enum ShiftStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
}

// ==========================================
// API STANDARD ENVELOPES
// ==========================================
export interface ApiResponse<T = any> {
  success: true;
  data: T;
  message?: string;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
}

export interface TenantContext {
  businessId: string;
  outletId: string;
  userId: string;
  role: UserRole;
  permissions: string[];
  isImpersonated?: boolean;
  originalAdminId?: string;
}

export interface TokenPayload {
  sub: string; // userId
  businessId?: string;
  outletId?: string;
  role: UserRole;
  permissions: string[];
  isImpersonated?: boolean;
  impersonationSessionId?: string;
  originalAdminId?: string;
  tabletId?: string;
  tabletCode?: string;
  isTabletSession?: boolean;
}

// ==========================================
// TABLET MANAGEMENT & WAITER FLOOR POS
// ==========================================
export enum TabletStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  REVOKED = 'REVOKED',
}

export enum TabletAssignmentStatus {
  ACTIVE = 'ACTIVE',
  REASSIGNED = 'REASSIGNED',
  REVOKED = 'REVOKED',
}

export interface ITabletSummary {
  _id: string;
  businessId: string;
  outletId: string;
  name: string;
  tabletId: string;
  tabletCode: string;
  username: string;
  status: TabletStatus;
  assignedWaiterId?: string | null;
  assignedWaiterName?: string | null;
  assignedTables?: string[];
  assignedAt?: Date | string | null;
  lastLoginAt?: Date | string | null;
  lastActiveAt?: Date | string | null;
  notes?: string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ITabletActivityLogItem {
  _id: string;
  tabletId: string;
  tabletCode?: string;
  waiterId?: string;
  waiterName?: string;
  action: string;
  referenceId?: string;
  details?: string;
  createdAt: Date | string;
}

