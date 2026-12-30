import mongoose from 'mongoose';
import { NotFoundError, BusinessRuleError } from '@hotel-pos/utils';
import { TableStatus, OrderStatus, OrderChannel, KotStatus, KotPriority } from '@hotel-pos/shared-types';
import { TableModel } from '../../models/Table.js';
import { FloorModel } from '../../models/Floor.js';
import { OutletModel } from '../../models/Outlet.js';
import { MenuItemModel } from '../../models/MenuItem.js';
import { CategoryModel } from '../../models/Category.js';
import { OrderModel, IOrderItem } from '../../models/Order.js';
import { KOTModel } from '../../models/KOT.js';
import { RecipeModel } from '../../models/Recipe.js';
import { InventoryItemModel } from '../../models/InventoryItem.js';
import { AuditLogModel } from '../../models/AuditLog.js';
import { BusinessModel } from '../../models/Business.js';
import { PlanModel } from '../../models/Plan.js';
import { runWithTenantContext } from '../../db/tenant-manager.js';

const tableTenantCache = new Map<string, string>();
const orderTenantCache = new Map<string, string>();

export interface QrOrderItemInput {
  menuItemId: string;
  variantName?: string;
  addonNames?: string[];
  quantity: number;
  notes?: string;
}

export interface PlaceQrOrderInput {
  tableId: string;
  customerName: string;
  customerPhone: string;
  items: QrOrderItemInput[];
  notes?: string;
}

export class QrOrderService {
  /**
   * Helper to check whether Contactless Table QR Ordering is active/assigned for the business.
   */
  public static async checkQrOrderingFeature(businessId: mongoose.Types.ObjectId | string): Promise<{
    isEnabled: boolean;
    reason: string | null;
  }> {
    const business = await BusinessModel.findById(businessId);
    if (!business) {
      return { isEnabled: false, reason: 'Business account not found' };
    }

    const isPlanExpired =
      business.subscription?.status === 'EXPIRED' || business.subscription?.status === 'SUSPENDED';
    if (isPlanExpired) {
      return {
        isEnabled: false,
        reason: 'Restaurant subscription plan is currently expired or inactive. Table QR ordering is temporarily paused.',
      };
    }

    let features = business.subscription?.features;
    if (!Array.isArray(features) || features.length === 0) {
      if (business.subscription?.plan) {
        try {
          const planDoc = await PlanModel.findOne({ code: business.subscription.plan.toUpperCase() });
          if (planDoc?.features && planDoc.features.length > 0) {
            features = planDoc.features;
          }
        } catch (_) {}
      }
    }

    const isEnabled = Array.isArray(features) && features.includes('QR_ORDERING');
    return {
      isEnabled,
      reason: isEnabled
        ? null
        : 'Contactless Table QR Ordering feature is currently revoked or not enabled for this restaurant. Please place your order directly with restaurant staff.',
    };
  }
  public static async resolveTableAndTenant(tableIdOrToken: string): Promise<{ table: any; businessId: string }> {
    const cachedBizId = tableTenantCache.get(tableIdOrToken);
    if (cachedBizId) {
      const table = await runWithTenantContext(cachedBizId, () => {
        if (mongoose.Types.ObjectId.isValid(tableIdOrToken)) {
          return TableModel.findById(tableIdOrToken);
        }
        return TableModel.findOne({ qrCodeToken: tableIdOrToken });
      });
      if (table) {
        return { table, businessId: cachedBizId };
      }
    }

    const businesses = await BusinessModel.find({}, '_id');
    for (const b of businesses) {
      const bizId = b._id.toString();
      const table = await runWithTenantContext(bizId, () => {
        if (mongoose.Types.ObjectId.isValid(tableIdOrToken)) {
          return TableModel.findById(tableIdOrToken);
        }
        return TableModel.findOne({ qrCodeToken: tableIdOrToken });
      });

      if (table) {
        tableTenantCache.set(table._id.toString(), bizId);
        if (table.qrCodeToken) {
          tableTenantCache.set(table.qrCodeToken, bizId);
        }
        return { table, businessId: bizId };
      }
    }

    throw new NotFoundError('Invalid Table or QR Code');
  }

  /**
   * Fetch table information, outlet branding, available tables for switching,
   * categories, menu items, and any existing active order on that table.
   */
  public static async getTableAndMenu(
    tableIdOrToken: string,
    customerName?: string,
    customerPhone?: string
  ) {
    const { table, businessId } = await this.resolveTableAndTenant(tableIdOrToken);

    return runWithTenantContext(businessId, async () => {
      const outlet = await OutletModel.findById(table.outletId);
      if (!outlet) {
        throw new NotFoundError('Outlet not found');
      }

      // Check if QR_ORDERING feature is active / assigned for this business
      const qrFeature = await this.checkQrOrderingFeature(table.businessId);

      // Available tables in the same outlet for table switching
      const availableTables = await TableModel.find({ outletId: table.outletId })
        .select('tableNumber capacity status floorId qrCodeToken')
        .populate('floorId', 'name')
        .sort({ tableNumber: 1 });

      // Active Categories
      const categories = await CategoryModel.find({
        outletId: table.outletId,
        isActive: true,
      }).sort({ sortOrder: 1, name: 1 });

      // Active Menu Items
      const menuItems = await MenuItemModel.find({
        outletId: table.outletId,
        isAvailable: true,
      }).sort({ name: 1 });

      // Check inventory stock status if autoInventory is enabled
      const autoInventory = (outlet as any).inventorySettings?.autoInventory ?? false;
      const stockMap: Record<string, boolean> = {};

      if (autoInventory) {
        const recipes = await RecipeModel.find({ outletId: table.outletId });
        const invItems = await InventoryItemModel.find({ outletId: table.outletId });
        const invQtyMap = new Map<string, number>();
        for (const it of invItems) {
          invQtyMap.set(it._id.toString(), it.currentStock);
        }

        for (const item of menuItems) {
          const recipe = recipes.find((r: any) => r.menuItemId.toString() === item._id.toString());
          if (recipe && recipe.ingredients?.length > 0) {
            let hasSufficient = true;
            for (const ing of recipe.ingredients) {
              const avail = invQtyMap.get(ing.inventoryItemId.toString()) ?? 0;
              if (avail < ing.quantity) {
                hasSufficient = false;
                break;
              }
            }
            stockMap[item._id.toString()] = hasSufficient;
          } else {
            stockMap[item._id.toString()] = true;
          }
        }
      }

      // Active Order on this table (if any)
      let activeOrder: any = null;
      let isTableOccupied = false;
      let occupiedReason: string | null = null;

      if (table.activeOrderId) {
        activeOrder = await OrderModel.findOne({
          _id: table.activeOrderId,
          status: { $nin: [OrderStatus.PAID, OrderStatus.CANCELLED] },
        }).select('orderNumber status items calculation customerName customerPhone createdAt notes');
      }

      // Check if table is occupied by an active running order
      const hasActiveRunningOrder = Boolean(activeOrder);
      const isTableStatusOccupied = table.status === TableStatus.OCCUPIED || table.status === TableStatus.BILL_REQUESTED;

      if (hasActiveRunningOrder || isTableStatusOccupied) {
        if (activeOrder) {
          const existingPhone = (activeOrder.customerPhone || '').replace(/\D/g, '');
          const inputPhone = (customerPhone || '').replace(/\D/g, '');
          const existingName = (activeOrder.customerName || '').trim().toLowerCase();
          const inputName = (customerName || '').trim().toLowerCase();

          // Customer matches ONLY if both same name and same phone number are provided
          const isSameCustomer = Boolean(
            inputPhone &&
            existingPhone &&
            inputPhone === existingPhone &&
            inputName &&
            existingName &&
            inputName === existingName
          );

          if (!isSameCustomer) {
            isTableOccupied = true;
            occupiedReason = `Table ${table.tableNumber} is currently occupied with an active order.`;
            // Privacy protection: do not leak existing customer's items or bill to strangers
            activeOrder = null;
          }
        } else {
          isTableOccupied = true;
          occupiedReason = `Table ${table.tableNumber} is currently occupied.`;
        }
      }

      return {
        table: {
          _id: table._id,
          tableNumber: table.tableNumber,
          capacity: table.capacity,
          status: isTableOccupied ? TableStatus.OCCUPIED : table.status,
          qrCodeToken: table.qrCodeToken,
        },
        outlet: {
          _id: outlet._id,
          name: outlet.name,
          address: outlet.address,
          phone: outlet.phone,
          logoUrl: (outlet as any).branding?.logoUrl || (outlet as any).logoUrl,
          currency: (outlet as any).currency || 'INR',
          taxSettings: outlet.taxSettings,
        },
        availableTables,
        categories,
        menuItems: menuItems.map((m) => ({
          ...m.toObject(),
          isInStock: stockMap[m._id.toString()] ?? true,
        })),
        activeOrder,
        isTableOccupied,
        occupiedReason,
        isFeatureDisabled: !qrFeature.isEnabled,
        featureDisabledReason: qrFeature.reason,
      };
    });
  }

  /**
   * Place an order from customer's phone via QR code.
   * If table already has an active order, append items & trigger KOT!
   * If table is available, create order & set table to occupied!
   */
  public static async placeOrder(data: PlaceQrOrderInput) {
    if (!data.tableId) throw new BusinessRuleError('Table ID is required');
    if (!data.customerName || !data.customerName.trim()) throw new BusinessRuleError('Customer Name is required');
    if (!data.customerPhone || !data.customerPhone.trim()) throw new BusinessRuleError('Customer Mobile Number is required');
    if (!data.items || data.items.length === 0) throw new BusinessRuleError('At least one item is required');

    const { table, businessId } = await this.resolveTableAndTenant(data.tableId);

    return runWithTenantContext(businessId, async () => {
      const outlet = await OutletModel.findById(table.outletId);
      if (!outlet) throw new NotFoundError('Outlet not found');

      const outletId = table.outletId;

      // Validate QR_ORDERING feature flag
      const qrFeature = await this.checkQrOrderingFeature(businessId);
      if (!qrFeature.isEnabled) {
        throw new BusinessRuleError(
          qrFeature.reason ||
            'Table QR Ordering feature is currently disabled or revoked for this restaurant. Please place your order directly with restaurant staff.'
        );
      }

    // Validate and price items from database
    const validatedItems: IOrderItem[] = [];
    const kotItems: any[] = [];
    let subtotal = 0;
    let addonTotal = 0;
    let taxTotal = 0;

    for (const input of data.items) {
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
        const variant = menuItem.variants?.find((v) => v.name === variantName);
        if (variant) {
          unitPrice = variant.price;
        }
      }

      const selectedAddons: Array<{ name: string; price: number }> = [];
      let itemAddonSum = 0;
      if (input.addonNames && input.addonNames.length > 0) {
        for (const aName of input.addonNames) {
          const addon = menuItem.addons?.find((a) => a.name === aName && a.isAvailable);
          if (addon) {
            selectedAddons.push({ name: addon.name, price: addon.price });
            itemAddonSum += addon.price;
          }
        }
      }

      const qty = Math.max(1, Math.min(100, Math.floor(Number(input.quantity) || 1)));
      const itemSubtotal = (unitPrice + itemAddonSum) * qty;
      const taxRate = menuItem.taxRate || outlet.taxSettings?.defaultTaxRate || 5;
      const taxAmount = Math.round((itemSubtotal * taxRate) / 100);

      subtotal += unitPrice * qty;
      addonTotal += itemAddonSum * qty;
      taxTotal += taxAmount;

      validatedItems.push({
        menuItemId: menuItem._id,
        name: menuItem.name,
        variantName,
        addons: selectedAddons,
        quantity: qty,
        unitPrice,
        subtotal: itemSubtotal,
        taxRate,
        taxAmount,
        notes: input.notes,
        status: 'ORDERED',
      });

      kotItems.push({
        menuItemId: menuItem._id,
        name: menuItem.name,
        variantName,
        addons: selectedAddons.map((a) => a.name),
        quantity: qty,
        notes: input.notes,
      });
    }

    const cgstRate = (outlet.taxSettings as any)?.cgstRate ?? ((outlet.taxSettings?.defaultTaxRate ?? 5) / 2);
    const sgstRate = (outlet.taxSettings as any)?.sgstRate ?? ((outlet.taxSettings?.defaultTaxRate ?? 5) / 2);
    const cgstAmount = Math.round(((subtotal + addonTotal) * cgstRate) / 100);
    const sgstAmount = Math.round(((subtotal + addonTotal) * sgstRate) / 100);
    const grandTotal = subtotal + addonTotal + taxTotal;

    // Check if table already has an active order
    let activeOrder: any = null;
    if (table.activeOrderId) {
      activeOrder = await OrderModel.findOne({
        _id: table.activeOrderId,
        status: { $nin: [OrderStatus.PAID, OrderStatus.CANCELLED] },
      });
    }

    let finalOrder: any = null;
    let isAppended = false;

    if (activeOrder) {
      const existingPhone = (activeOrder.customerPhone || '').replace(/\D/g, '');
      const inputPhone = (data.customerPhone || '').replace(/\D/g, '');
      const existingName = (activeOrder.customerName || '').trim().toLowerCase();
      const inputName = (data.customerName || '').trim().toLowerCase();

      const isSameCustomer = Boolean(
        inputPhone &&
        existingPhone &&
        inputPhone === existingPhone &&
        inputName &&
        existingName &&
        inputName === existingName
      );

      if (!isSameCustomer) {
        throw new BusinessRuleError(
          `Table ${table.tableNumber} par pehle se order chal raha hai! Yeh table occupied hai. Kewal wahi customer (${activeOrder.customerName}) is table par naye items add kar sakta hai.`
        );
      }

      // 1. Append to existing active order!
      isAppended = true;
      activeOrder.items.push(...validatedItems);

      const prevCalc = activeOrder.calculation || {
        subtotal: 0,
        addonTotal: 0,
        taxAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        cgstRate,
        sgstRate,
        grandTotal: 0,
      };

      activeOrder.calculation = {
        subtotal: prevCalc.subtotal + subtotal,
        addonTotal: prevCalc.addonTotal + addonTotal,
        discountAmount: prevCalc.discountAmount || 0,
        serviceChargeAmount: prevCalc.serviceChargeAmount || 0,
        taxAmount: prevCalc.taxAmount + taxTotal,
        cgstAmount: (prevCalc.cgstAmount || 0) + cgstAmount,
        sgstAmount: (prevCalc.sgstAmount || 0) + sgstAmount,
        cgstRate,
        sgstRate,
        grandTotal: prevCalc.grandTotal + grandTotal,
      };

      if (!activeOrder.customerName && data.customerName) {
        activeOrder.customerName = data.customerName.trim();
      }
      if (!activeOrder.customerPhone && data.customerPhone) {
        activeOrder.customerPhone = data.customerPhone.trim();
      }

      await activeOrder.save();
      finalOrder = activeOrder;
    } else {
      // 2. Create brand new order
      const orderNumber = `ORD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;

      finalOrder = await OrderModel.create({
        businessId,
        outletId,
        orderNumber,
        channel: OrderChannel.QR_CODE,
        tableId: table._id,
        customerName: data.customerName.trim(),
        customerPhone: data.customerPhone.trim(),
        items: validatedItems,
        status: OrderStatus.CONFIRMED,
        calculation: {
          subtotal,
          addonTotal,
          discountAmount: 0,
          serviceChargeAmount: 0,
          taxAmount: taxTotal,
          cgstAmount,
          sgstAmount,
          cgstRate,
          sgstRate,
          grandTotal,
        },
        notes: data.notes,
      });

      table.status = TableStatus.OCCUPIED;
      table.activeOrderId = finalOrder._id;
      await table.save();
    }

    // 3. Create KOT for the kitchen
    const kotNumber = `KOT-${Date.now().toString().slice(-6)}`;
    await KOTModel.create({
      businessId,
      outletId,
      kotNumber,
      orderId: finalOrder._id,
      tableNumber: table.tableNumber,
      waiterName: 'QR Self-Order (Mobile)',
      items: kotItems,
      priority: KotPriority.NORMAL,
      status: KotStatus.NEW,
    });

      orderTenantCache.set(finalOrder._id.toString(), businessId);

      return {
        order: finalOrder,
        isAppended,
        message: isAppended ? 'Extra dishes added to your table order!' : 'Order placed successfully!',
      };
    });
  }

  /**
   * Request bill from phone for the table
   */
  public static async requestBill(tableId: string) {
    const { table, businessId } = await this.resolveTableAndTenant(tableId);

    return runWithTenantContext(businessId, async () => {
      table.status = TableStatus.BILL_REQUESTED;
      await table.save();

      if (table.activeOrderId) {
        await OrderModel.updateOne(
          { _id: table.activeOrderId },
          { status: OrderStatus.BILL_REQUESTED }
        );
      }

      return {
        success: true,
        message: 'Bill has been requested! Staff will arrive with your invoice shortly.',
      };
    });
  }

  /**
   * Live status tracking for customer
   */
  public static async getOrderStatus(orderId: string) {
    const cachedBizId = orderTenantCache.get(orderId);
    if (cachedBizId) {
      const order = await runWithTenantContext(cachedBizId, () =>
        OrderModel.findById(orderId).select(
          'orderNumber status items calculation customerName customerPhone createdAt notes'
        )
      );
      if (order) return order;
    }

    const businesses = await BusinessModel.find({}, '_id');
    for (const b of businesses) {
      const bizId = b._id.toString();
      const order = await runWithTenantContext(bizId, () =>
        OrderModel.findById(orderId).select(
          'orderNumber status items calculation customerName customerPhone createdAt notes'
        )
      );
      if (order) {
        orderTenantCache.set(orderId, bizId);
        return order;
      }
    }

    throw new NotFoundError('Order not found');
  }
}
