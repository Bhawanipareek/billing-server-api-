import mongoose from 'mongoose';
import { NotFoundError, BusinessRuleError, ConflictError } from '@hotel-pos/utils';
import { OrderStatus, ORDER_VALID_TRANSITIONS, TableStatus, KotStatus, KotPriority, InventoryTransactionType, UserRole, DeliveryStatus, OrderChannel } from '@hotel-pos/shared-types';
import { CreateOrderInput } from '@hotel-pos/validation';
import { OrderModel, IOrder, IOrderItem } from '../../models/Order.js';
import { MenuItemModel } from '../../models/MenuItem.js';
import { TableModel } from '../../models/Table.js';
import { OutletModel } from '../../models/Outlet.js';
import { UserModel } from '../../models/User.js';
import { KOTModel } from '../../models/KOT.js';
import { AuditLogModel } from '../../models/AuditLog.js';
import { RecipeModel } from '../../models/Recipe.js';
import { InventoryItemModel } from '../../models/InventoryItem.js';
import { InventoryTransactionModel } from '../../models/InventoryTransaction.js';


export class OrderService {
  public static async createOrder(data: CreateOrderInput, businessId: string, outletId: string, actorUserId: string) {
    let outlet = await OutletModel.findOne({ _id: outletId, businessId });
    if (!outlet) {
      outlet = await OutletModel.findOne({ _id: outletId });
    }
    if (!outlet) {
      outlet = await OutletModel.findById(outletId);
    }
    if (!outlet) {
      throw new NotFoundError('Outlet not found');
    }

    // Check outlet billing quota limit (Daily, Monthly, Yearly)
    const { BillingService } = await import('../billing/billing.service.js');
    const quota = await BillingService.getOutletBillingQuota(outletId);
    if (quota.isBlocked) {
      throw new ConflictError(quota.message || 'Billing limit for this outlet has been reached. Please contact Super Admin.');
    }

    if (data.channel === OrderChannel.DELIVERY) {
      if (!data.customerName || !data.customerName.trim()) {
        throw new BusinessRuleError('Customer Name is mandatory for Home Delivery');
      }
      if (!data.customerPhone || data.customerPhone.trim().length < 8) {
        throw new BusinessRuleError('Valid Customer Mobile Number (min 8 digits) is mandatory for Home Delivery');
      }
      const addressText = data.deliveryAddress?.fullAddress || data.deliveryAddress?.street || '';
      if (!data.deliveryAddress || addressText.trim().length < 5) {
        throw new BusinessRuleError('Complete Delivery Address (min 5 characters) is mandatory for Home Delivery');
      }
      if (!data.deliveryAddress.fullAddress) {
        data.deliveryAddress.fullAddress = [
          data.deliveryAddress.street,
          data.deliveryAddress.landmark ? `(Near ${data.deliveryAddress.landmark})` : '',
          data.deliveryAddress.city,
        ].filter(Boolean).join(', ');
      }
    }

    let table = null;
    if (data.tableId) {
      table = await TableModel.findOne({ _id: data.tableId, businessId, outletId });
      if (!table) {
        throw new NotFoundError('Table not found');
      }
      if (table.status === TableStatus.OCCUPIED && table.activeOrderId) {
        throw new BusinessRuleError(`Table ${table.tableNumber} is already occupied with an active order.`);
      }
    }

    // Backend price lookup & calculation (Never trust client prices)
    const items: IOrderItem[] = [];
    let subtotal = 0;
    let addonTotal = 0;
    let taxTotal = 0;

    for (const itemInput of data.items) {
      const menuItem = await MenuItemModel.findOne({
        _id: itemInput.menuItemId,
        businessId,
        outletId,
        isAvailable: true,
      });

      if (!menuItem) {
        throw new NotFoundError(`Menu item '${itemInput.menuItemId}' not found or unavailable`);
      }

      let unitPrice = menuItem.price;
      let variantName: string | undefined;

      if (itemInput.variantName) {
        const variant = menuItem.variants?.find((v) => v.name === itemInput.variantName);
        if (!variant) {
          throw new NotFoundError(`Variant '${itemInput.variantName}' not found for item '${menuItem.name}'`);
        }
        unitPrice = variant.price;
        variantName = variant.name;
      }

      // Addons
      const selectedAddons: Array<{ name: string; price: number }> = [];
      let itemAddonSum = 0;

      if (itemInput.addonNames && itemInput.addonNames.length > 0) {
        for (const addonName of itemInput.addonNames) {
          const addon = menuItem.addons?.find((a) => a.name === addonName && a.isAvailable);
          if (!addon) {
            throw new NotFoundError(`Addon '${addonName}' not found or unavailable for '${menuItem.name}'`);
          }
          selectedAddons.push({ name: addon.name, price: addon.price });
          itemAddonSum += addon.price;
        }
      }

      const itemSubtotal = (unitPrice + itemAddonSum) * itemInput.quantity;
      const taxApplicable = (menuItem as any).taxApplicable || 'GST';
      const taxRate = typeof menuItem.taxRate === 'number' ? menuItem.taxRate : (outlet.taxSettings?.defaultTaxRate ?? 5);
      const vatRate = typeof (menuItem as any).vatRate === 'number' ? (menuItem as any).vatRate : ((outlet.taxSettings as any)?.vatRate ?? 0);

      let itemGstAmount = 0;
      let itemVatAmount = 0;
      if (taxApplicable === 'GST' || taxApplicable === 'BOTH') {
        itemGstAmount = Math.round((itemSubtotal * taxRate) / 100);
      }
      if (taxApplicable === 'VAT' || taxApplicable === 'BOTH') {
        itemVatAmount = Math.round((itemSubtotal * vatRate) / 100);
      }
      const itemTaxAmount = itemGstAmount + itemVatAmount;

      subtotal += unitPrice * itemInput.quantity;
      addonTotal += itemAddonSum * itemInput.quantity;
      taxTotal += itemTaxAmount;

      items.push({
        menuItemId: menuItem._id,
        name: menuItem.name,
        variantName,
        addons: selectedAddons,
        quantity: itemInput.quantity,
        unitPrice,
        subtotal: itemSubtotal,
        taxRate,
        taxApplicable,
        vatRate,
        taxAmount: itemTaxAmount,
        vatAmount: itemVatAmount,
        notes: itemInput.notes,
        status: 'ORDERED',
      });
    }

    let packingCharge = 0;
    let deliveryCharge = 0;
    if (data.channel === OrderChannel.TAKEAWAY || data.channel === OrderChannel.DELIVERY) {
      packingCharge = data.packingCharge !== undefined ? data.packingCharge : ((outlet as any).deliverySettings?.defaultPackingCharge ?? 2000);
    }
    if (data.channel === OrderChannel.DELIVERY) {
      deliveryCharge = data.deliveryCharge !== undefined ? data.deliveryCharge : ((outlet as any).deliverySettings?.defaultDeliveryCharge ?? 4000);
    }

    const cgstRate = typeof (outlet.taxSettings as any)?.cgstRate === 'number'
      ? (outlet.taxSettings as any).cgstRate
      : ((outlet.taxSettings?.defaultTaxRate ?? 5) / 2);
    const sgstRate = typeof (outlet.taxSettings as any)?.sgstRate === 'number'
      ? (outlet.taxSettings as any).sgstRate
      : ((outlet.taxSettings?.defaultTaxRate ?? 5) / 2);
    const outletVatRate = typeof (outlet.taxSettings as any)?.vatRate === 'number'
      ? (outlet.taxSettings as any).vatRate
      : 0;

    let gstTaxableBase = 0;
    let orderVatAmount = 0;
    for (const itm of items) {
      if (itm.taxApplicable === 'GST' || itm.taxApplicable === 'BOTH') {
        gstTaxableBase += itm.subtotal;
      }
      if (itm.taxApplicable === 'VAT' || itm.taxApplicable === 'BOTH') {
        orderVatAmount += (itm.vatAmount || 0);
      }
    }
    if (gstTaxableBase === 0 && orderVatAmount === 0) {
      gstTaxableBase = subtotal + addonTotal;
      if (outletVatRate > 0) {
        orderVatAmount = Math.round(((subtotal + addonTotal) * outletVatRate) / 100);
      }
    }

    const cgstAmount = Math.round((gstTaxableBase * cgstRate) / 100);
    const sgstAmount = Math.round((gstTaxableBase * sgstRate) / 100);
    const totalOrderTax = cgstAmount + sgstAmount + orderVatAmount;
    const orderNumber = `ORD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
    const grandTotal = subtotal + addonTotal + totalOrderTax + packingCharge + deliveryCharge;

    // Validate inventory stock if autoInventory is enabled
    const stockRequirements = await OrderService.validateInventoryStock(data.items, businessId, outletId);

    let deliveryPartner = null;
    if (data.deliveryPartnerId) {
      deliveryPartner = await UserModel.findOne({
        _id: data.deliveryPartnerId,
        businessId,
        role: UserRole.DELIVERY_BOY,
        status: 'ACTIVE',
      });
      if (!deliveryPartner) {
        throw new NotFoundError('Selected delivery partner not found or inactive');
      }
    }

    const deliveryStatus = data.channel === OrderChannel.DELIVERY
      ? (deliveryPartner ? DeliveryStatus.ASSIGNED : DeliveryStatus.PENDING)
      : undefined;

    const order = await OrderModel.create({
      businessId,
      outletId,
      orderNumber,
      channel: data.channel,
      tableId: data.tableId ? new mongoose.Types.ObjectId(data.tableId) : undefined,
      customerId: data.customerId ? new mongoose.Types.ObjectId(data.customerId) : undefined,
      customerName: (data as any).customerName ? (data as any).customerName.trim() : undefined,
      customerPhone: (data as any).customerPhone ? (data as any).customerPhone.trim() : undefined,
      waiterId: data.waiterId ? new mongoose.Types.ObjectId(data.waiterId) : new mongoose.Types.ObjectId(actorUserId),
      items,
      status: OrderStatus.CONFIRMED,
      calculation: {
        subtotal,
        addonTotal,
        discountAmount: 0,
        serviceChargeAmount: 0,
        packingCharge,
        deliveryCharge,
        taxAmount: totalOrderTax,
        cgstAmount,
        sgstAmount,
        vatAmount: orderVatAmount,
        cgstRate,
        sgstRate,
        vatRate: outletVatRate,
        grandTotal,
      },
      notes: data.notes,
      deliveryAddress: data.deliveryAddress,
      deliveryStatus,
      deliveryPartnerId: deliveryPartner?._id,
      deliveryPartnerName: deliveryPartner?.name,
      deliveryPartnerPhone: deliveryPartner?.phone,
      paymentMode: data.paymentMode || 'COD',
      deliveryAssignedAt: deliveryPartner ? new Date() : undefined,
    });

    if (deliveryPartner) {
      deliveryPartner.deliveryStatus = 'ON_DELIVERY';
      deliveryPartner.currentDeliveryOrderId = order._id;
      await deliveryPartner.save();
    }

    // Deduct inventory stock if autoInventory is enabled
    await OrderService.deductInventoryStock(
      stockRequirements,
      businessId,
      outletId,
      order._id,
      order.orderNumber,
      actorUserId
    );

    // Update table status if dine-in
    if (table) {
      table.status = TableStatus.OCCUPIED;
      table.activeOrderId = order._id;
      table.assignedWaiterId = order.waiterId;
      await table.save();
    }

    await AuditLogModel.create({
      actorUserId,
      businessId,
      outletId,
      action: 'ORDER_CREATED',
      entityType: 'Order',
      entityId: order._id.toString(),
      after: { orderNumber: order.orderNumber, grandTotal: order.calculation.grandTotal },
    });

    return order;
  }

  public static async getOrders(
    businessId: string,
    outletId: string,
    filter: { status?: string; tableId?: string; channel?: string } = {}
  ) {
    const query: any = { businessId, outletId };
    if (filter.status) {
      if (filter.status.includes(',')) {
        query.status = { $in: filter.status.split(',').map((s) => s.trim()) };
      } else {
        query.status = filter.status;
      }
    }
    if (filter.tableId) query.tableId = filter.tableId;
    if (filter.channel) query.channel = filter.channel;

    return OrderModel.find(query).populate('tableId', 'tableNumber').populate('waiterId', 'name').sort({ createdAt: -1 });
  }

  public static async getOrderById(orderId: string, businessId: string, outletId: string) {
    const order = await OrderModel.findOne({ _id: orderId, businessId, outletId })
      .populate('tableId', 'tableNumber capacity')
      .populate('waiterId', 'name email');
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    return order;
  }

  public static async updateCharges(
    orderId: string,
    charges: { packingCharge?: number; deliveryCharge?: number },
    businessId: string,
    outletId: string,
    actorUserId: string
  ) {
    const order = await OrderModel.findOne({ _id: orderId, businessId, outletId });
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    if (order.status === OrderStatus.PAID || order.status === OrderStatus.CANCELLED || order.status === OrderStatus.REFUNDED) {
      throw new BusinessRuleError('Cannot update charges on a paid, refunded, or cancelled order');
    }

    if (charges.packingCharge !== undefined) {
      order.calculation.packingCharge = Math.max(0, charges.packingCharge);
    }
    if (charges.deliveryCharge !== undefined) {
      order.calculation.deliveryCharge = Math.max(0, charges.deliveryCharge);
    }

    const calc = order.calculation;
    const sub = (calc.subtotal || 0) + (calc.addonTotal || 0);
    const disc = calc.discountAmount || 0;
    const taxable = Math.max(0, sub - disc);
    const svc = calc.serviceChargeAmount || 0;
    const tax = calc.taxAmount || 0;
    const pack = calc.packingCharge || 0;
    const deliv = calc.deliveryCharge || 0;
    calc.grandTotal = taxable + svc + tax + pack + deliv;

    order.markModified('calculation');
    await order.save();

    await AuditLogModel.create({
      actorUserId,
      businessId,
      outletId,
      action: 'ORDER_CHARGES_UPDATED',
      entityType: 'Order',
      entityId: order._id.toString(),
      after: { packingCharge: pack, deliveryCharge: deliv, grandTotal: calc.grandTotal },
    });

    return order;
  }

  public static async updateOrderStatus(
    orderId: string,
    nextStatus: OrderStatus,
    businessId: string,
    outletId: string,
    actorUserId: string
  ) {
    const order = await OrderModel.findOne({ _id: orderId, businessId, outletId });
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    // Validate state transition
    const allowedTransitions = ORDER_VALID_TRANSITIONS[order.status] || [];
    if (!allowedTransitions.includes(nextStatus)) {
      throw new BusinessRuleError(
        `Invalid status transition from '${order.status}' to '${nextStatus}'. Permitted: [${allowedTransitions.join(', ')}]`
      );
    }

    const previousStatus = order.status;
    order.status = nextStatus;
    await order.save();

    await AuditLogModel.create({
      actorUserId,
      businessId,
      outletId,
      action: 'ORDER_STATUS_UPDATED',
      entityType: 'Order',
      entityId: order._id.toString(),
      before: { status: previousStatus },
      after: { status: nextStatus },
    });

    return order;
  }

  public static async sendKOT(orderId: string, businessId: string, outletId: string, actorUserId: string) {
    const order = await OrderModel.findOne({ _id: orderId, businessId, outletId });
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    let tableNumber = order.channel === 'DELIVERY' ? '🛵 DELIVERY' : order.channel === 'TAKEAWAY' ? '🛍️ TAKEAWAY' : 'N/A';
    if (order.tableId) {
      const table = await TableModel.findById(order.tableId);
      if (table) {
        tableNumber = table.tableNumber;
      }
    }

    const kotNumber = `KOT-${Date.now().toString().slice(-4)}`;
    const kotItems = order.items.map((it) => ({
      menuItemId: it.menuItemId,
      name: it.name,
      variantName: it.variantName,
      addons: it.addons.map((a) => a.name),
      quantity: it.quantity,
      notes: it.notes,
    }));

    const kot = await KOTModel.create({
      businessId,
      outletId,
      kotNumber,
      orderId: order._id,
      tableNumber,
      items: kotItems,
      priority: KotPriority.NORMAL,
      status: KotStatus.NEW,
    });

    order.status = OrderStatus.KOT_SENT;
    await order.save();

    return kot;
  }

  public static async addItemsToOrder(
    orderId: string,
    itemsInput: Array<{
      menuItemId: string;
      variantName?: string;
      addonNames?: string[];
      quantity: number;
      notes?: string;
    }>,
    businessId: string,
    outletId: string,
    actorUserId: string,
    dispatchKOT: boolean = true
  ) {
    const order = await OrderModel.findOne({ _id: orderId, businessId, outletId }).populate('tableId');
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    if (order.status === OrderStatus.PAID || order.status === OrderStatus.CANCELLED) {
      throw new BusinessRuleError(`Cannot add items to an order with status '${order.status}'`);
    }

    const stockRequirements = await OrderService.validateInventoryStock(itemsInput, businessId, outletId);

    let outlet = await OutletModel.findOne({ _id: outletId, businessId });
    if (!outlet) {
      outlet = await OutletModel.findOne({ _id: outletId });
    }
    if (!outlet) {
      outlet = await OutletModel.findById(outletId);
    }
    if (!outlet) {
      throw new NotFoundError('Outlet not found');
    }

    const newOrderItems: IOrderItem[] = [];
    const kotItems: any[] = [];
    let addedSubtotal = 0;
    let addedAddonTotal = 0;
    let addedTaxTotal = 0;

    for (const itemInput of itemsInput) {
      const menuItem = await MenuItemModel.findOne({
        _id: itemInput.menuItemId,
        businessId,
        outletId,
        isAvailable: true,
      });

      if (!menuItem) {
        throw new NotFoundError(`Menu item '${itemInput.menuItemId}' not found or unavailable`);
      }

      let unitPrice = menuItem.price;
      let variantName: string | undefined;

      if (itemInput.variantName) {
        const variant = menuItem.variants?.find((v) => v.name === itemInput.variantName);
        if (!variant) {
          throw new NotFoundError(`Variant '${itemInput.variantName}' not found for item '${menuItem.name}'`);
        }
        unitPrice = variant.price;
        variantName = variant.name;
      }

      const selectedAddons: Array<{ name: string; price: number }> = [];
      let itemAddonSum = 0;

      if (itemInput.addonNames && itemInput.addonNames.length > 0) {
        for (const addonName of itemInput.addonNames) {
          const addon = menuItem.addons?.find((a) => a.name === addonName && a.isAvailable);
          if (!addon) {
            throw new NotFoundError(`Addon '${addonName}' not found or unavailable for '${menuItem.name}'`);
          }
          selectedAddons.push({ name: addon.name, price: addon.price });
          itemAddonSum += addon.price;
        }
      }

      const itemSubtotal = (unitPrice + itemAddonSum) * itemInput.quantity;
      const taxApplicable = (menuItem as any).taxApplicable || 'GST';
      const taxRate = typeof menuItem.taxRate === 'number' ? menuItem.taxRate : (outlet.taxSettings?.defaultTaxRate ?? 5);
      const vatRate = typeof (menuItem as any).vatRate === 'number' ? (menuItem as any).vatRate : ((outlet.taxSettings as any)?.vatRate ?? 0);

      let itemGstAmount = 0;
      let itemVatAmount = 0;
      if (taxApplicable === 'GST' || taxApplicable === 'BOTH') {
        itemGstAmount = Math.round((itemSubtotal * taxRate) / 100);
      }
      if (taxApplicable === 'VAT' || taxApplicable === 'BOTH') {
        itemVatAmount = Math.round((itemSubtotal * vatRate) / 100);
      }
      const itemTaxAmount = itemGstAmount + itemVatAmount;

      addedSubtotal += unitPrice * itemInput.quantity;
      addedAddonTotal += itemAddonSum * itemInput.quantity;
      addedTaxTotal += itemTaxAmount;

      const orderItem: IOrderItem = {
        menuItemId: menuItem._id,
        name: menuItem.name,
        variantName,
        addons: selectedAddons,
        quantity: itemInput.quantity,
        unitPrice,
        subtotal: itemSubtotal,
        taxRate,
        taxApplicable,
        vatRate,
        taxAmount: itemTaxAmount,
        vatAmount: itemVatAmount,
        notes: itemInput.notes,
        status: 'ORDERED',
      };

      newOrderItems.push(orderItem);
      kotItems.push({
        menuItemId: menuItem._id,
        name: menuItem.name,
        variantName,
        addons: selectedAddons.map((a) => a.name),
        quantity: itemInput.quantity,
        notes: itemInput.notes,
      });
    }

    const cgstRate = typeof (outlet.taxSettings as any)?.cgstRate === 'number'
      ? (outlet.taxSettings as any).cgstRate
      : ((outlet.taxSettings?.defaultTaxRate ?? 5) / 2);
    const sgstRate = typeof (outlet.taxSettings as any)?.sgstRate === 'number'
      ? (outlet.taxSettings as any).sgstRate
      : ((outlet.taxSettings?.defaultTaxRate ?? 5) / 2);
    const outletVatRate = typeof (outlet.taxSettings as any)?.vatRate === 'number'
      ? (outlet.taxSettings as any).vatRate
      : 0;

    let addedGstBase = 0;
    let addedVatAmount = 0;
    for (const itm of newOrderItems) {
      if (itm.taxApplicable === 'GST' || itm.taxApplicable === 'BOTH') {
        addedGstBase += itm.subtotal;
      }
      if (itm.taxApplicable === 'VAT' || itm.taxApplicable === 'BOTH') {
        addedVatAmount += (itm.vatAmount || 0);
      }
    }
    if (addedGstBase === 0 && addedVatAmount === 0) {
      addedGstBase = addedSubtotal + addedAddonTotal;
      if (outletVatRate > 0) {
        addedVatAmount = Math.round(((addedSubtotal + addedAddonTotal) * outletVatRate) / 100);
      }
    }

    const addedCgstAmount = Math.round((addedGstBase * cgstRate) / 100);
    const addedSgstAmount = Math.round((addedGstBase * sgstRate) / 100);

    order.items.push(...newOrderItems);
    order.calculation.subtotal += addedSubtotal;
    order.calculation.addonTotal += addedAddonTotal;
    order.calculation.taxAmount += (addedCgstAmount + addedSgstAmount + addedVatAmount);
    order.calculation.cgstRate = cgstRate;
    order.calculation.sgstRate = sgstRate;
    order.calculation.vatRate = outletVatRate;
    order.calculation.cgstAmount = (order.calculation.cgstAmount || 0) + addedCgstAmount;
    order.calculation.sgstAmount = (order.calculation.sgstAmount || 0) + addedSgstAmount;
    order.calculation.vatAmount = (order.calculation.vatAmount || 0) + addedVatAmount;
    order.calculation.grandTotal =
      order.calculation.subtotal +
      order.calculation.addonTotal +
      order.calculation.serviceChargeAmount +
      order.calculation.taxAmount -
      order.calculation.discountAmount;

    let kot = null;
    if (dispatchKOT && kotItems.length > 0) {
      const kotNumber = `KOT-${Date.now().toString().slice(-4)}`;
      kot = await KOTModel.create({
        businessId,
        outletId,
        kotNumber,
        orderId: order._id,
        tableNumber: (order.tableId as any)?.tableNumber || (order.channel === 'DELIVERY' ? '🛵 DELIVERY' : order.channel === 'TAKEAWAY' ? '🛍️ TAKEAWAY' : 'N/A'),
        items: kotItems,
        priority: KotPriority.NORMAL,
        status: KotStatus.NEW,
      });
      order.status = OrderStatus.KOT_SENT;
    }

    await order.save();

    // Deduct inventory stock if autoInventory is enabled
    await OrderService.deductInventoryStock(
      stockRequirements,
      businessId,
      outletId,
      order._id,
      order.orderNumber,
      actorUserId
    );

    // If dine-in table was in BILL_REQUESTED, revert to OCCUPIED since more items were ordered
    if (order.tableId) {
      await TableModel.updateOne(
        { _id: (order.tableId as any)._id || order.tableId },
        { $set: { status: TableStatus.OCCUPIED } }
      );
    }

    await AuditLogModel.create({
      actorUserId,
      businessId,
      outletId,
      action: 'ORDER_ITEMS_ADDED',
      entityType: 'Order',
      entityId: order._id.toString(),
      after: {
        addedCount: newOrderItems.length,
        newGrandTotal: order.calculation.grandTotal,
        kotId: kot?._id?.toString(),
      },
    });

    return { order, kot };
  }

  private static async validateInventoryStock(
    itemsInput: Array<{ menuItemId: any; variantName?: string; quantity: number }>,
    businessId: string,
    outletId: string
  ): Promise<Map<string, { invItem: any; totalNeeded: number }>> {
    const outlet = await OutletModel.findOne({ _id: outletId, businessId });
    const ingredientRequirements = new Map<string, { invItem: any; totalNeeded: number }>();

    if (!outlet?.inventorySettings?.autoInventory) {
      return ingredientRequirements; // Auto inventory is OFF: return empty map
    }

    for (const itemInput of itemsInput) {
      let recipe = null;
      if (itemInput.variantName) {
        recipe = await RecipeModel.findOne({
          businessId,
          outletId,
          menuItemId: itemInput.menuItemId,
          variantName: itemInput.variantName,
        });
      }
      if (!recipe) {
        recipe = await RecipeModel.findOne({
          businessId,
          outletId,
          menuItemId: itemInput.menuItemId,
          $or: [{ variantName: { $exists: false } }, { variantName: null }, { variantName: '' }],
        });
      }

      if (recipe && recipe.ingredients && recipe.ingredients.length > 0) {
        const isHalf = itemInput.variantName?.toUpperCase().includes('HALF');
        const portionMultiplier =
          isHalf && (!recipe.variantName || !recipe.variantName.toUpperCase().includes('HALF')) ? 0.5 : 1.0;
        const multiplier = portionMultiplier * itemInput.quantity;

        for (const ing of recipe.ingredients) {
          const invItemIdStr = ing.inventoryItemId.toString();
          const needed = ing.quantity * multiplier;

          if (!ingredientRequirements.has(invItemIdStr)) {
            const invItem = await InventoryItemModel.findOne({ _id: ing.inventoryItemId, businessId, outletId });
            if (!invItem) {
              throw new BusinessRuleError(`Raw ingredient for recipe not found in inventory`);
            }
            ingredientRequirements.set(invItemIdStr, { invItem, totalNeeded: needed });
          } else {
            const entry = ingredientRequirements.get(invItemIdStr)!;
            entry.totalNeeded += needed;
          }
        }
      }
    }

    // Verify stock availability
    for (const [_, entry] of ingredientRequirements.entries()) {
      if (entry.invItem.currentStock < entry.totalNeeded) {
        throw new BusinessRuleError(
          `Cannot place order: '${entry.invItem.name}' is out of stock! Needed: ${entry.totalNeeded} ${entry.invItem.unit}, Available: ${entry.invItem.currentStock} ${entry.invItem.unit}`
        );
      }
    }

    return ingredientRequirements;
  }

  private static async deductInventoryStock(
    ingredientRequirements: Map<string, { invItem: any; totalNeeded: number }>,
    businessId: string,
    outletId: string,
    orderId: any,
    orderNumber: string,
    actorUserId: string
  ) {
    if (!ingredientRequirements || ingredientRequirements.size === 0) return;

    for (const [_, entry] of ingredientRequirements.entries()) {
      entry.invItem.currentStock -= entry.totalNeeded;
      await entry.invItem.save();

      await InventoryTransactionModel.create({
        businessId,
        outletId,
        inventoryItemId: entry.invItem._id,
        type: InventoryTransactionType.CONSUMPTION_ORDER,
        quantityChanged: -entry.totalNeeded,
        balanceAfter: entry.invItem.currentStock,
        referenceId: orderId,
        notes: `Order #${orderNumber} auto-consumption`,
        actorUserId: new mongoose.Types.ObjectId(actorUserId),
      });
    }
  }
}
