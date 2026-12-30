import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { NotFoundError, BusinessRuleError, AuthenticationError } from '@hotel-pos/utils';
import {
  TabletStatus,
  TabletAssignmentStatus,
  UserRole,
  OrderStatus,
  OrderChannel,
  TableStatus,
  KotStatus,
  KotPriority,
} from '@hotel-pos/shared-types';
import { config } from '../../config/index.js';
import { TabletModel, ITablet } from '../../models/Tablet.js';
import { TabletAssignmentModel } from '../../models/TabletAssignment.js';
import { TabletActivityLogModel } from '../../models/TabletActivityLog.js';
import { UserModel } from '../../models/User.js';
import { OutletModel } from '../../models/Outlet.js';
import { TableModel } from '../../models/Table.js';
import { FloorModel } from '../../models/Floor.js';
import { MenuItemModel } from '../../models/MenuItem.js';
import { CategoryModel } from '../../models/Category.js';
import { OrderModel, IOrderItem } from '../../models/Order.js';
import { KOTModel } from '../../models/KOT.js';
import { RecipeModel } from '../../models/Recipe.js';
import { InventoryItemModel } from '../../models/InventoryItem.js';
import { BusinessModel } from '../../models/Business.js';
import { PlanModel } from '../../models/Plan.js';

export interface CreateTabletInput {
  name: string;
  tabletId?: string;
  tabletCode?: string;
  username: string;
  password: string;
  assignedWaiterId?: string;
  assignedTables?: string[];
  notes?: string;
}

export class TabletService {
  /**
   * Check if TABLET_ORDERING feature is active / assigned on business subscription
   */
  public static async checkTabletFeature(businessId: mongoose.Types.ObjectId | string): Promise<boolean> {
    const business = await BusinessModel.findById(businessId);
    if (!business) return false;

    const isPlanExpired =
      business.subscription?.status === 'EXPIRED' || business.subscription?.status === 'SUSPENDED';
    if (isPlanExpired) return false;

    let features = business.subscription?.features;
    if (!Array.isArray(features) || features.length === 0) {
      if (business.subscription?.plan) {
        try {
          const planDoc = await PlanModel.findOne({ code: business.subscription.plan.toUpperCase() });
          if (planDoc?.features) features = planDoc.features;
        } catch (_) {}
      }
    }

    return Array.isArray(features) && features.includes('TABLET_ORDERING');
  }

  /**
   * Helper to generate a unique random 6-character Tablet Code (e.g. "8F4K92")
   */
  public static async generateUniqueCode(): Promise<string> {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    for (let attempt = 0; attempt < 10; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      const existing = await TabletModel.findOne({ tabletCode: code });
      if (!existing) return code;
    }
    return `TAB${Date.now().toString().slice(-4)}`;
  }

  /**
   * Helper to generate a unique sequential Tablet ID (e.g. "TAB-OUT01-0001")
   */
  public static async generateUniqueTabletId(outletId: string): Promise<string> {
    const outlet = await OutletModel.findById(outletId);
    const outletCode = (outlet?.code || 'OUT').toUpperCase();
    const count = await TabletModel.countDocuments({ outletId });
    const seq = String(count + 1).padStart(4, '0');
    let candidate = `TAB-${outletCode}-${seq}`;
    let existing = await TabletModel.findOne({ tabletId: candidate });
    let extra = 1;
    while (existing) {
      candidate = `TAB-${outletCode}-${String(count + 1 + extra).padStart(4, '0')}`;
      existing = await TabletModel.findOne({ tabletId: candidate });
      extra++;
    }
    return candidate;
  }

  /**
   * Create a new Tablet in an outlet
   */
  public static async createTablet(
    data: CreateTabletInput,
    businessId: string,
    outletId: string,
    creatorId?: string
  ) {
    // 1. Enforce TABLET_ORDERING feature flag
    const hasFeature = await this.checkTabletFeature(businessId);
    if (!hasFeature) {
      throw new BusinessRuleError(
        'Tablet Order Management feature is currently disabled or not included in your subscription plan. Contact Super Admin to enable.'
      );
    }

    // 2. Validate uniqueness of username
    const cleanUsername = data.username.trim().toLowerCase();
    const existingUsername = await TabletModel.findOne({ username: cleanUsername });
    if (existingUsername) {
      throw new BusinessRuleError(`Tablet username '${cleanUsername}' already exists. Please choose a different username.`);
    }

    // 3. Generate tabletId and tabletCode if not provided
    const tabletId = data.tabletId ? data.tabletId.trim().toUpperCase() : await this.generateUniqueTabletId(outletId);
    const existingTabletId = await TabletModel.findOne({ tabletId });
    if (existingTabletId) {
      throw new BusinessRuleError(`Tablet ID '${tabletId}' already exists.`);
    }

    const tabletCode = data.tabletCode ? data.tabletCode.trim().toUpperCase() : await this.generateUniqueCode();
    const existingCode = await TabletModel.findOne({ tabletCode });
    if (existingCode) {
      throw new BusinessRuleError(`Tablet Code '${tabletCode}' already exists.`);
    }

    // 4. Hash password
    const passwordHash = await bcrypt.hash(data.password.trim(), 10);

    // 5. Check if initial waiter assignment is provided
    let assignedWaiterName: string | undefined;
    let assignedWaiterId: mongoose.Types.ObjectId | undefined;
    if (data.assignedWaiterId) {
      const waiter = await UserModel.findById(data.assignedWaiterId);
      if (waiter) {
        assignedWaiterId = waiter._id as mongoose.Types.ObjectId;
        assignedWaiterName = waiter.name;
      }
    }

    const assignedTables = (data.assignedTables || []).map((id) => new mongoose.Types.ObjectId(id));

    const tablet = await TabletModel.create({
      businessId: new mongoose.Types.ObjectId(businessId),
      outletId: new mongoose.Types.ObjectId(outletId),
      name: data.name.trim(),
      tabletId,
      tabletCode,
      username: cleanUsername,
      passwordHash,
      status: TabletStatus.ACTIVE,
      assignedWaiterId,
      assignedWaiterName,
      assignedTables,
      assignedAt: assignedWaiterId ? new Date() : undefined,
      notes: data.notes?.trim(),
    });

    // Record assignment history if waiter assigned
    if (assignedWaiterId) {
      await TabletAssignmentModel.create({
        tabletId: tablet._id,
        waiterId: assignedWaiterId,
        waiterName: assignedWaiterName || 'Waiter',
        outletId: new mongoose.Types.ObjectId(outletId),
        businessId: new mongoose.Types.ObjectId(businessId),
        assignedTables,
        status: TabletAssignmentStatus.ACTIVE,
        createdBy: creatorId ? new mongoose.Types.ObjectId(creatorId) : undefined,
      });
    }

    // Audit log
    await TabletActivityLogModel.create({
      tabletId: tablet._id,
      tabletCode,
      waiterId: assignedWaiterId,
      waiterName: assignedWaiterName,
      outletId: new mongoose.Types.ObjectId(outletId),
      businessId: new mongoose.Types.ObjectId(businessId),
      action: 'TABLET_CREATED',
      referenceId: tabletId,
      details: `Tablet ${tablet.name} (${tabletId}) registered.${assignedWaiterName ? ` Initial waiter: ${assignedWaiterName}.` : ''}`,
    });

    return tablet;
  }

  /**
   * List tablets for an outlet with statistics
   */
  public static async listTablets(outletId: string) {
    const tablets = await TabletModel.find({ outletId })
      .populate('assignedWaiterId', 'name username phone role status')
      .populate('assignedTables', 'tableNumber capacity status floorId')
      .sort({ createdAt: -1 });

    const total = tablets.length;
    const active = tablets.filter((t: any) => t.status === TabletStatus.ACTIVE).length;
    const assigned = tablets.filter((t: any) => t.assignedWaiterId && t.status === TabletStatus.ACTIVE).length;
    const unassigned = tablets.filter((t: any) => !t.assignedWaiterId && t.status === TabletStatus.ACTIVE).length;
    const inactive = tablets.filter((t: any) => t.status === TabletStatus.INACTIVE || t.status === TabletStatus.REVOKED).length;

    return {
      stats: { total, active, assigned, unassigned, inactive },
      tablets,
    };
  }

  /**
   * Get single tablet details with recent activity
   */
  public static async getTablet(tabletId: string, outletId: string) {
    const tablet = await TabletModel.findOne({ _id: tabletId, outletId })
      .populate('assignedWaiterId', 'name username phone role status')
      .populate('assignedTables', 'tableNumber capacity status floorId');
    if (!tablet) throw new NotFoundError('Tablet not found');

    const recentLogs = await TabletActivityLogModel.find({ tabletId: tablet._id })
      .sort({ createdAt: -1 })
      .limit(30);

    const activeAssignment = await TabletAssignmentModel.findOne({
      tabletId: tablet._id,
      status: TabletAssignmentStatus.ACTIVE,
    }).populate('waiterId', 'name username phone');

    return { tablet, recentLogs, activeAssignment };
  }

  /**
   * Assign Tablet to a Waiter with optional Tables
   */
  public static async assignTablet(
    tabletId: string,
    waiterId: string,
    tableIds: string[] = [],
    managerId?: string
  ) {
    const tablet = await TabletModel.findById(tabletId);
    if (!tablet) throw new NotFoundError('Tablet not found');

    const waiter = await UserModel.findById(waiterId);
    if (!waiter || waiter.status !== 'ACTIVE') {
      throw new BusinessRuleError('Selected waiter is invalid or not active');
    }

    // Close any previous active assignment on this tablet
    await TabletAssignmentModel.updateMany(
      { tabletId: tablet._id, status: TabletAssignmentStatus.ACTIVE },
      { status: TabletAssignmentStatus.REASSIGNED, revokedAt: new Date() }
    );

    const assignedTableObjectIds = tableIds.map((id) => new mongoose.Types.ObjectId(id));

    tablet.assignedWaiterId = waiter._id as mongoose.Types.ObjectId;
    tablet.assignedWaiterName = waiter.name;
    tablet.assignedTables = assignedTableObjectIds;
    tablet.assignedAt = new Date();
    tablet.status = TabletStatus.ACTIVE;
    await tablet.save();

    // Create new assignment history record
    await TabletAssignmentModel.create({
      tabletId: tablet._id,
      waiterId: waiter._id,
      waiterName: waiter.name,
      outletId: tablet.outletId,
      businessId: tablet.businessId,
      assignedTables: assignedTableObjectIds,
      status: TabletAssignmentStatus.ACTIVE,
      createdBy: managerId ? new mongoose.Types.ObjectId(managerId) : undefined,
    });

    // Audit log
    await TabletActivityLogModel.create({
      tabletId: tablet._id,
      tabletCode: tablet.tabletCode,
      waiterId: waiter._id as mongoose.Types.ObjectId,
      waiterName: waiter.name,
      outletId: tablet.outletId,
      businessId: tablet.businessId,
      action: 'TABLET_ASSIGNED',
      referenceId: tablet.tabletId,
      details: `Tablet ${tablet.tabletId} assigned to ${waiter.name} with ${tableIds.length} tables.`,
    });

    return tablet;
  }

  /**
   * Reassign Tablet to another Waiter
   */
  public static async reassignTablet(
    tabletId: string,
    newWaiterId: string,
    tableIds: string[] = [],
    managerId?: string
  ) {
    const tablet = await TabletModel.findById(tabletId);
    if (!tablet) throw new NotFoundError('Tablet not found');

    const previousWaiterName = tablet.assignedWaiterName || 'Previous Waiter';

    const newWaiter = await UserModel.findById(newWaiterId);
    if (!newWaiter || newWaiter.status !== 'ACTIVE') {
      throw new BusinessRuleError('Selected new waiter is invalid or not active');
    }

    // Close existing assignment
    await TabletAssignmentModel.updateMany(
      { tabletId: tablet._id, status: TabletAssignmentStatus.ACTIVE },
      { status: TabletAssignmentStatus.REASSIGNED, revokedAt: new Date() }
    );

    const assignedTableObjectIds =
      tableIds.length > 0
        ? tableIds.map((id) => new mongoose.Types.ObjectId(id))
        : tablet.assignedTables;

    tablet.assignedWaiterId = newWaiter._id as mongoose.Types.ObjectId;
    tablet.assignedWaiterName = newWaiter.name;
    tablet.assignedTables = assignedTableObjectIds;
    tablet.assignedAt = new Date();
    tablet.status = TabletStatus.ACTIVE;
    await tablet.save();

    // Create new assignment
    await TabletAssignmentModel.create({
      tabletId: tablet._id,
      waiterId: newWaiter._id,
      waiterName: newWaiter.name,
      outletId: tablet.outletId,
      businessId: tablet.businessId,
      assignedTables: assignedTableObjectIds,
      status: TabletAssignmentStatus.ACTIVE,
      createdBy: managerId ? new mongoose.Types.ObjectId(managerId) : undefined,
    });

    // Audit log
    await TabletActivityLogModel.create({
      tabletId: tablet._id,
      tabletCode: tablet.tabletCode,
      waiterId: newWaiter._id as mongoose.Types.ObjectId,
      waiterName: newWaiter.name,
      outletId: tablet.outletId,
      businessId: tablet.businessId,
      action: 'TABLET_REASSIGNED',
      referenceId: tablet.tabletId,
      details: `Tablet reassigned from ${previousWaiterName} to ${newWaiter.name}.`,
    });

    return tablet;
  }

  /**
   * Revoke Tablet Assignment
   */
  public static async revokeTablet(tabletId: string, managerId?: string) {
    const tablet = await TabletModel.findById(tabletId);
    if (!tablet) throw new NotFoundError('Tablet not found');

    const previousWaiter = tablet.assignedWaiterName || 'Waiter';

    // Close any active assignment
    await TabletAssignmentModel.updateMany(
      { tabletId: tablet._id, status: TabletAssignmentStatus.ACTIVE },
      { status: TabletAssignmentStatus.REVOKED, revokedAt: new Date() }
    );

    tablet.assignedWaiterId = undefined;
    tablet.assignedWaiterName = undefined;
    tablet.assignedTables = [];
    tablet.assignedAt = undefined;
    tablet.status = TabletStatus.ACTIVE; // Tablet itself remains active hardware, but unassigned
    await tablet.save();

    // Audit log
    await TabletActivityLogModel.create({
      tabletId: tablet._id,
      tabletCode: tablet.tabletCode,
      outletId: tablet.outletId,
      businessId: tablet.businessId,
      action: 'TABLET_REVOKED',
      referenceId: tablet.tabletId,
      details: `Tablet assignment for ${previousWaiter} was revoked. Status is now Unassigned.`,
    });

    return tablet;
  }

  /**
   * Update assigned tables for a tablet
   */
  public static async assignTables(tabletId: string, tableIds: string[], managerId?: string) {
    const tablet = await TabletModel.findById(tabletId);
    if (!tablet) throw new NotFoundError('Tablet not found');

    const assignedTableObjectIds = tableIds.map((id) => new mongoose.Types.ObjectId(id));
    tablet.assignedTables = assignedTableObjectIds;
    await tablet.save();

    // Update active assignment
    await TabletAssignmentModel.updateOne(
      { tabletId: tablet._id, status: TabletAssignmentStatus.ACTIVE },
      { assignedTables: assignedTableObjectIds }
    );

    // Audit log
    await TabletActivityLogModel.create({
      tabletId: tablet._id,
      tabletCode: tablet.tabletCode,
      waiterId: tablet.assignedWaiterId,
      waiterName: tablet.assignedWaiterName,
      outletId: tablet.outletId,
      businessId: tablet.businessId,
      action: 'TABLES_ASSIGNED',
      referenceId: tablet.tabletId,
      details: `${tableIds.length} tables assigned to tablet ${tablet.tabletId}.`,
    });

    return tablet;
  }

  /**
   * Toggle tablet active / inactive status
   */
  public static async toggleStatus(tabletId: string, status: TabletStatus, managerId?: string) {
    const tablet = await TabletModel.findById(tabletId);
    if (!tablet) throw new NotFoundError('Tablet not found');

    tablet.status = status;
    await tablet.save();

    await TabletActivityLogModel.create({
      tabletId: tablet._id,
      tabletCode: tablet.tabletCode,
      outletId: tablet.outletId,
      businessId: tablet.businessId,
      action: status === TabletStatus.ACTIVE ? 'TABLET_ACTIVATED' : 'TABLET_DEACTIVATED',
      referenceId: tablet.tabletId,
      details: `Tablet status changed to ${status}.`,
    });

    return tablet;
  }

  /**
   * Get audit activity logs for a tablet
   */
  public static async getActivityLogs(tabletId: string) {
    return TabletActivityLogModel.find({ tabletId }).sort({ createdAt: -1 }).limit(100);
  }

  /**
   * Get orders placed through this tablet
   */
  public static async getTabletOrders(tabletId: string) {
    return OrderModel.find({ tabletId })
      .populate('tableId', 'tableNumber')
      .sort({ createdAt: -1 })
      .limit(50);
  }

  // ==========================================
  // TABLET FLOOR DEVICE API (WAITER LOGIN & POS)
  // ==========================================

  /**
   * Tablet login with Username & Password
   */
  public static async tabletLogin(username: string, password: string, clientIp?: string) {
    const cleanUsername = username.trim().toLowerCase();
    const tablet = await TabletModel.findOne({ username: cleanUsername });
    if (!tablet) {
      throw new AuthenticationError('Invalid Tablet username or password');
    }

    const isMatch = await tablet.comparePassword(password.trim());
    if (!isMatch) {
      throw new AuthenticationError('Invalid Tablet username or password');
    }

    // 1. Is the tablet active?
    if (tablet.status !== TabletStatus.ACTIVE) {
      throw new BusinessRuleError('This tablet is currently deactivated or suspended. Please contact the manager.');
    }

    // 2. Is the tablet assigned to a waiter?
    if (!tablet.assignedWaiterId) {
      throw new BusinessRuleError(
        'This tablet has not been assigned to any waiter. Manager must assign a waiter before use.'
      );
    }

    // 3. Is the assigned waiter active?
    const waiter = await UserModel.findById(tablet.assignedWaiterId);
    if (!waiter || waiter.status !== 'ACTIVE') {
      throw new BusinessRuleError('Assigned waiter account is inactive or not found.');
    }

    // 4. Is the restaurant subscription active & TABLET_ORDERING enabled?
    const hasFeature = await this.checkTabletFeature(tablet.businessId);
    if (!hasFeature) {
      throw new BusinessRuleError(
        'Tablet Order Management feature is currently disabled or revoked for this restaurant.'
      );
    }

    const outlet = await OutletModel.findById(tablet.outletId);
    if (!outlet) throw new NotFoundError('Outlet not found');

    // Update last login
    tablet.lastLoginAt = new Date();
    tablet.lastActiveAt = new Date();
    await tablet.save();

    // Generate JWT access token with tablet claims
    const payload = {
      sub: waiter._id.toString(),
      businessId: tablet.businessId.toString(),
      outletId: tablet.outletId.toString(),
      role: UserRole.WAITER,
      permissions: waiter.getAllPermissions(),
      tabletId: tablet._id.toString(),
      tabletCode: tablet.tabletCode,
      isTabletSession: true,
    };

    const token = jwt.sign(payload, config.jwt.accessSecret, {
      expiresIn: (config.jwt.accessExpiry || '12h') as any,
    });

    // Log waiter login
    await TabletActivityLogModel.create({
      tabletId: tablet._id,
      tabletCode: tablet.tabletCode,
      waiterId: waiter._id as mongoose.Types.ObjectId,
      waiterName: waiter.name,
      outletId: tablet.outletId,
      businessId: tablet.businessId,
      action: 'WAITER_LOGIN',
      referenceId: tablet.tabletId,
      details: `${waiter.name} logged into tablet ${tablet.tabletId}.`,
    });

    return {
      token,
      tablet: {
        _id: tablet._id,
        name: tablet.name,
        tabletId: tablet.tabletId,
        tabletCode: tablet.tabletCode,
        username: tablet.username,
        status: tablet.status,
        assignedTables: tablet.assignedTables,
      },
      waiter: {
        _id: waiter._id,
        name: waiter.name,
        username: waiter.username,
        phone: waiter.phone,
        role: waiter.role,
      },
      outlet: {
        _id: outlet._id,
        name: outlet.name,
        currency: outlet.currency || 'INR',
        taxSettings: outlet.taxSettings,
      },
    };
  }

  /**
   * Fetch live floors and tables for tablet floor view
   */
  public static async getTabletFloorAndTables(tabletId: string, outletId: string) {
    const tablet = await TabletModel.findById(tabletId);
    if (!tablet) throw new NotFoundError('Tablet not found');

    const floors = await FloorModel.find({ outletId }).sort({ sortOrder: 1, name: 1 });
    const tables = await TableModel.find({ outletId })
      .populate('floorId', 'name')
      .sort({ tableNumber: 1 });

    const assignedTableStrings = new Set((tablet.assignedTables || []).map((t: any) => t.toString()));

    // Active orders map for running table bills
    const activeOrders = await OrderModel.find({
      outletId,
      status: { $nin: [OrderStatus.PAID, OrderStatus.CANCELLED] },
    }).select('orderNumber status calculation items tableId customerName createdAt');

    const activeOrderMap = new Map<string, any>();
    for (const order of activeOrders) {
      if (order.tableId) {
        activeOrderMap.set(order.tableId.toString(), order);
      }
    }

    const tableItems = tables.map((t) => {
      const activeOrder = activeOrderMap.get(t._id.toString()) || null;
      return {
        _id: t._id,
        tableNumber: t.tableNumber,
        capacity: t.capacity,
        status: t.status,
        floorId: t.floorId,
        isAssignedToTablet: assignedTableStrings.has(t._id.toString()),
        activeOrder: activeOrder
          ? {
              _id: activeOrder._id,
              orderNumber: activeOrder.orderNumber,
              status: activeOrder.status,
              itemsCount: activeOrder.items?.length || 0,
              grandTotal: activeOrder.calculation?.grandTotal || 0,
              customerName: activeOrder.customerName,
              createdAt: activeOrder.createdAt,
            }
          : null,
      };
    });

    return {
      floors,
      tables: tableItems,
      assignedTableCount: assignedTableStrings.size,
    };
  }

  /**
   * Fetch menu catalog for tablet order taking
   */
  public static async getTabletMenu(outletId: string) {
    const categories = await CategoryModel.find({ outletId, isActive: true }).sort({
      sortOrder: 1,
      name: 1,
    });
    const menuItems = await MenuItemModel.find({ outletId, isAvailable: true }).sort({
      name: 1,
    });

    return { categories, menuItems };
  }

  /**
   * Place or Append Order from Tablet (Creates Order + Instant KOT)
   */
  public static async placeTabletOrder(
    data: {
      tableId: string;
      customerName?: string;
      customerPhone?: string;
      notes?: string;
      items: Array<{
        menuItemId: string;
        name?: string;
        price?: number;
        unitPrice?: number;
        isCustom?: boolean;
        variantName?: string;
        addonNames?: string[];
        addons?: Array<{ name: string; price: number }>;
        quantity: number;
        notes?: string;
      }>;
    },
    tabletId: string,
    waiterId: string
  ) {
    const tablet = await TabletModel.findById(tabletId);
    if (!tablet || tablet.status !== TabletStatus.ACTIVE) {
      throw new BusinessRuleError('Tablet is not active or unauthorized');
    }

    if (!tablet.assignedWaiterId) {
      throw new BusinessRuleError('Tablet assignment has been revoked or is unassigned. Please contact the manager.');
    }

    if (tablet.assignedWaiterId.toString() !== waiterId.toString()) {
      throw new BusinessRuleError('This tablet is currently assigned to a different waiter.');
    }

    const waiter = await UserModel.findById(waiterId);
    if (!waiter) throw new NotFoundError('Waiter not found');

    const table = await TableModel.findById(data.tableId);
    if (!table) throw new NotFoundError('Table not found');

    const outlet = await OutletModel.findById(table.outletId);
    if (!outlet) throw new NotFoundError('Outlet not found');

    const outletId = table.outletId;
    const businessId = table.businessId;

    if (!data.items || data.items.length === 0) {
      throw new BusinessRuleError('At least one item is required to place an order');
    }

    // Validate items and calculate prices
    const validatedItems: IOrderItem[] = [];
    const kotItems: any[] = [];
    let subtotal = 0;
    let addonTotal = 0;
    let taxTotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let vatTotal = 0;

    for (const input of data.items) {
      // 1. Support Custom / Extra items (e.g. Extra Butter, Extra Roti, Special off-menu request)
      if (input.isCustom || input.menuItemId === 'custom' || !mongoose.isValidObjectId(input.menuItemId)) {
        const customName = (input.name || 'Extra Item').trim();
        const customUnitPrice = Math.max(0, Math.round(Number(input.unitPrice ?? input.price ?? 0)));
        const itemSubtotal = customUnitPrice * input.quantity;
        subtotal += itemSubtotal;

        const taxRate = outlet.taxSettings?.defaultTaxRate || 5;
        const itemGst = Math.round((itemSubtotal * taxRate) / 100);
        cgstTotal += Math.round(itemGst / 2);
        sgstTotal += Math.round(itemGst / 2);
        taxTotal += itemGst;

        const customObjId = new mongoose.Types.ObjectId();
        validatedItems.push({
          menuItemId: customObjId,
          name: customName,
          variantName: input.variantName,
          addons: [],
          quantity: input.quantity,
          unitPrice: customUnitPrice,
          subtotal: itemSubtotal,
          taxRate,
          taxAmount: itemGst,
          notes: input.notes?.trim() || undefined,
          status: 'ORDERED',
        });

        kotItems.push({
          menuItemId: customObjId,
          name: `[EXTRA] ${customName}`,
          quantity: input.quantity,
          notes: input.notes?.trim(),
        });
        continue;
      }

      // 2. Standard Catalog Menu Item
      const menuItem = await MenuItemModel.findOne({
        _id: input.menuItemId,
        outletId,
        isAvailable: true,
      });

      if (!menuItem) {
        throw new NotFoundError(`Menu item '${input.menuItemId}' not found or currently unavailable`);
      }

      let unitPrice = menuItem.price;
      let variantName = input.variantName;
      if (variantName) {
        const variant = menuItem.variants.find((v) => v.name === variantName);
        if (variant) unitPrice = variant.price;
      }

      const addons: Array<{ name: string; price: number }> = [];
      if (input.addons && Array.isArray(input.addons)) {
        for (const ad of input.addons) {
          if (ad && ad.name) {
            const adPrice = Math.max(0, Math.round(Number(ad.price || 0)));
            addons.push({ name: ad.name, price: adPrice });
            addonTotal += adPrice * input.quantity;
          }
        }
      } else if (input.addonNames && input.addonNames.length > 0) {
        for (const aName of input.addonNames) {
          const addonDef = menuItem.addons.find((a) => a.name === aName);
          if (addonDef) {
            addons.push({ name: addonDef.name, price: addonDef.price });
            addonTotal += addonDef.price * input.quantity;
          } else {
            addons.push({ name: aName, price: 0 });
          }
        }
      }

      const itemSubtotal = unitPrice * input.quantity + addons.reduce((sum, a) => sum + a.price, 0) * input.quantity;
      subtotal += unitPrice * input.quantity;

      const taxRate = menuItem.taxRate || outlet.taxSettings?.defaultTaxRate || 5;
      const taxApplicable = (menuItem as any).taxApplicable || 'GST';
      const vatRate = (menuItem as any).vatRate ?? outlet.taxSettings?.vatRate ?? 0;

      let itemGst = 0;
      let itemVat = 0;

      if (taxApplicable === 'GST' || taxApplicable === 'BOTH') {
        itemGst = Math.round((itemSubtotal * taxRate) / 100);
        cgstTotal += Math.round(itemGst / 2);
        sgstTotal += Math.round(itemGst / 2);
      }
      if (taxApplicable === 'VAT' || taxApplicable === 'BOTH') {
        itemVat = Math.round((itemSubtotal * vatRate) / 100);
        vatTotal += itemVat;
      }
      const itemTax = itemGst + itemVat;
      taxTotal += itemTax;

      validatedItems.push({
        menuItemId: menuItem._id as mongoose.Types.ObjectId,
        name: menuItem.name,
        variantName,
        addons,
        quantity: input.quantity,
        unitPrice,
        subtotal: itemSubtotal,
        taxRate,
        taxApplicable,
        vatRate,
        taxAmount: itemGst,
        vatAmount: itemVat,
        notes: input.notes,
        status: 'ORDERED',
      });

      kotItems.push({
        menuItemId: menuItem._id,
        name: menuItem.name,
        variantName,
        addons: addons.map((a) => a.name),
        quantity: input.quantity,
        notes: input.notes,
      });
    }

    // Check if table already has an active order
    let finalOrder: any = null;
    let isAppended = false;

    if (table.activeOrderId) {
      const existing = await OrderModel.findOne({
        _id: table.activeOrderId,
        status: { $nin: [OrderStatus.PAID, OrderStatus.CANCELLED] },
      });

      if (existing) {
        existing.items.push(...validatedItems);
        existing.calculation.subtotal += subtotal;
        existing.calculation.addonTotal = (existing.calculation.addonTotal || 0) + addonTotal;
        existing.calculation.taxAmount += taxTotal;
        existing.calculation.cgstAmount = (existing.calculation.cgstAmount || 0) + cgstTotal;
        existing.calculation.sgstAmount = (existing.calculation.sgstAmount || 0) + sgstTotal;
        existing.calculation.vatAmount = (existing.calculation.vatAmount || 0) + vatTotal;
        existing.calculation.grandTotal += subtotal + addonTotal + taxTotal;
        existing.tabletId = tablet._id;
        existing.tabletCode = tablet.tabletCode;
        existing.waiterId = waiter._id;

        await existing.save();
        finalOrder = existing;
        isAppended = true;
      }
    }

    if (!finalOrder) {
      const count = await OrderModel.countDocuments({ outletId });
      const orderNumber = `ORD-${Date.now().toString().slice(-4)}${count + 1}`;

      const calculation = {
        subtotal,
        addonTotal,
        discountAmount: 0,
        serviceChargeAmount: 0,
        taxAmount: taxTotal,
        cgstAmount: cgstTotal,
        sgstAmount: sgstTotal,
        vatAmount: vatTotal,
        cgstRate: (outlet.taxSettings?.cgstRate || 2.5),
        sgstRate: (outlet.taxSettings?.sgstRate || 2.5),
        vatRate: (outlet.taxSettings?.vatRate || 0),
        grandTotal: subtotal + addonTotal + taxTotal,
      };

      finalOrder = await OrderModel.create({
        businessId,
        outletId,
        orderNumber,
        channel: OrderChannel.TABLET,
        tableId: table._id,
        customerName: data.customerName?.trim() || `Guest (T-${table.tableNumber})`,
        customerPhone: data.customerPhone?.trim() || '',
        waiterId: waiter._id,
        tabletId: tablet._id,
        tabletCode: tablet.tabletCode,
        items: validatedItems,
        status: OrderStatus.KOT_SENT,
        calculation,
        notes: data.notes?.trim(),
      });

      table.status = TableStatus.OCCUPIED;
      table.activeOrderId = finalOrder._id;
      await table.save();
    }

    // Auto-Inventory stock deduction
    const autoInventory = (outlet as any).inventorySettings?.autoInventory ?? false;
    if (autoInventory) {
      try {
        const recipes = await RecipeModel.find({ outletId });
        for (const item of validatedItems) {
          const recipe = recipes.find((r: any) => r.menuItemId.toString() === item.menuItemId.toString());
          if (recipe && recipe.ingredients) {
            for (const ing of recipe.ingredients) {
              const neededQty = ing.quantity * item.quantity;
              await InventoryItemModel.updateOne(
                { _id: ing.inventoryItemId, outletId },
                { $inc: { currentStock: -neededQty } }
              );
            }
          }
        }
      } catch (_) {}
    }

    // Create Instant Kitchen KOT
    const kotNumber = `KOT-${Date.now().toString().slice(-6)}`;
    const kot = await KOTModel.create({
      businessId,
      outletId,
      kotNumber,
      orderId: finalOrder._id,
      tableNumber: table.tableNumber,
      waiterName: `${waiter.name} (${tablet.tabletCode})`,
      tabletId: tablet._id,
      tabletCode: tablet.tabletCode,
      items: kotItems,
      priority: KotPriority.NORMAL,
      status: KotStatus.NEW,
    });

    // Audit log
    await TabletActivityLogModel.create({
      tabletId: tablet._id,
      tabletCode: tablet.tabletCode,
      waiterId: waiter._id as mongoose.Types.ObjectId,
      waiterName: waiter.name,
      outletId,
      businessId,
      action: isAppended ? 'ORDER_MODIFIED' : 'ORDER_CREATED',
      referenceId: finalOrder.orderNumber,
      details: `${isAppended ? 'Extra dishes added to' : 'New order placed for'} Table ${table.tableNumber} (Order #${finalOrder.orderNumber}, KOT #${kotNumber}).`,
    });

    // Update tablet active timestamp
    tablet.lastActiveAt = new Date();
    await tablet.save();

    return {
      order: finalOrder,
      kot,
      isAppended,
      message: isAppended ? 'Extra dishes added to table order!' : 'Order sent to Kitchen successfully!',
    };
  }

  /**
   * Request bill from tablet
   */
  public static async requestBill(tableId: string, tabletId: string) {
    const table = await TableModel.findById(tableId);
    if (!table) throw new NotFoundError('Table not found');

    const tablet = await TabletModel.findById(tabletId);

    table.status = TableStatus.BILL_REQUESTED;
    await table.save();

    if (table.activeOrderId) {
      await OrderModel.updateOne({ _id: table.activeOrderId }, { status: OrderStatus.BILL_REQUESTED });
    }

    if (tablet) {
      await TabletActivityLogModel.create({
        tabletId: tablet._id,
        tabletCode: tablet.tabletCode,
        waiterId: tablet.assignedWaiterId,
        waiterName: tablet.assignedWaiterName,
        outletId: table.outletId,
        businessId: table.businessId,
        action: 'BILL_REQUESTED',
        referenceId: `Table-${table.tableNumber}`,
        details: `Bill requested for Table ${table.tableNumber}.`,
      });
    }

    return {
      success: true,
      message: `Bill has been requested for Table ${table.tableNumber}! Cashier has been notified.`,
    };
  }
}
