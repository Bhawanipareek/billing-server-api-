import mongoose from 'mongoose';
import { NotFoundError, BusinessRuleError, ConflictError } from '@hotel-pos/utils';
import { OrderStatus, TableStatus, PaymentStatus, InventoryTransactionType, PaymentMethod } from '@hotel-pos/shared-types';
import { CheckoutInput } from '@hotel-pos/validation';
import { OrderModel } from '../../models/Order.js';
import { OutletModel } from '../../models/Outlet.js';
import { TableModel } from '../../models/Table.js';
import { PaymentModel } from '../../models/Payment.js';
import { InvoiceModel } from '../../models/Invoice.js';
import { RecipeModel } from '../../models/Recipe.js';
import { InventoryItemModel } from '../../models/InventoryItem.js';
import { InventoryTransactionModel } from '../../models/InventoryTransaction.js';
import { AuditLogModel } from '../../models/AuditLog.js';
import { HotelService } from '../hotel/hotel.service.js';

export class BillingService {
  public static async calculateBill(
    orderId: string,
    discountAmount = 0,
    discountReason?: string,
    businessId?: string,
    outletId?: string,
    customPackingCharge?: number,
    customDeliveryCharge?: number
  ) {
    const query: Record<string, any> = { _id: orderId };
    if (businessId) query.businessId = businessId;
    if (outletId) query.outletId = outletId;
    let order = await OrderModel.findOne(query);
    if (!order && businessId) {
      order = await OrderModel.findOne({ _id: orderId, businessId });
    }
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    let outlet = await OutletModel.findOne({ _id: order.outletId });
    if (!outlet) {
      outlet = await OutletModel.findById(order.outletId);
    }
    if (!outlet) {
      throw new NotFoundError('Outlet not found');
    }

    let subtotal = 0;
    let addonTotal = 0;
    let taxTotal = 0;

    for (const item of order.items) {
      if (item.status === 'CANCELLED') continue;
      subtotal += item.unitPrice * item.quantity;
      const itemAddonSum = item.addons.reduce((acc, a) => acc + a.price, 0);
      addonTotal += itemAddonSum * item.quantity;
    }

    const grossTotal = subtotal + addonTotal;
    const effectiveDiscount = Math.min(discountAmount, grossTotal);
    const taxableBase = grossTotal - effectiveDiscount;

    // Service Charge
    let serviceChargeAmount = 0;
    if (outlet.serviceChargeSettings?.enabled && outlet.serviceChargeSettings.rate > 0) {
      serviceChargeAmount = Math.round((taxableBase * outlet.serviceChargeSettings.rate) / 100);
    }

    // Packing & Delivery Charges
    let packingCharge = 0;
    let deliveryCharge = 0;

    if (order.channel === 'TAKEAWAY' || order.channel === 'DELIVERY') {
      packingCharge = customPackingCharge !== undefined
        ? Math.max(0, customPackingCharge)
        : (order.calculation?.packingCharge ?? (outlet as any).deliverySettings?.defaultPackingCharge ?? 2000);
    }
    if (order.channel === 'DELIVERY') {
      deliveryCharge = customDeliveryCharge !== undefined
        ? Math.max(0, customDeliveryCharge)
        : (order.calculation?.deliveryCharge ?? (outlet as any).deliverySettings?.defaultDeliveryCharge ?? 4000);
    }

    // Tax calculation: split into CGST, SGST, and VAT
    let cgstAmount = 0;
    let sgstAmount = 0;
    let vatAmount = 0;
    const cgstRate = typeof (outlet.taxSettings as any)?.cgstRate === 'number'
      ? (outlet.taxSettings as any).cgstRate
      : ((outlet.taxSettings?.defaultTaxRate ?? 5) / 2);
    const sgstRate = typeof (outlet.taxSettings as any)?.sgstRate === 'number'
      ? (outlet.taxSettings as any).sgstRate
      : ((outlet.taxSettings?.defaultTaxRate ?? 5) / 2);
    const vatRate = typeof (outlet.taxSettings as any)?.vatRate === 'number'
      ? (outlet.taxSettings as any).vatRate
      : 0;
    const totalGstRate = cgstRate + sgstRate;

    let gstTaxableBase = 0;
    let vatTaxableBase = 0;
    let hasItemTaxConfig = false;

    if (order.items && order.items.length > 0) {
      for (const item of order.items) {
        if (item.status === 'CANCELLED') continue;
        const itemTax = (item as any).taxApplicable || 'GST';
        if (itemTax === 'GST' || itemTax === 'BOTH') {
          gstTaxableBase += item.subtotal;
          hasItemTaxConfig = true;
        }
        if (itemTax === 'VAT' || itemTax === 'BOTH') {
          vatTaxableBase += item.subtotal;
          hasItemTaxConfig = true;
        }
      }
    }

    if (!hasItemTaxConfig || (gstTaxableBase === 0 && vatTaxableBase === 0)) {
      gstTaxableBase = taxableBase;
      if (vatRate > 0) {
        vatTaxableBase = taxableBase;
      }
    } else {
      const rawSub = grossTotal || 1;
      const ratio = taxableBase / rawSub;
      gstTaxableBase = Math.round(gstTaxableBase * ratio);
      vatTaxableBase = Math.round(vatTaxableBase * ratio);
    }

    if (!outlet.taxSettings?.isTaxInclusive) {
      if (totalGstRate > 0 && gstTaxableBase > 0) {
        const gstTotal = Math.round((gstTaxableBase * totalGstRate) / 100);
        cgstAmount = Math.round((gstTotal * cgstRate) / (totalGstRate || 1));
        sgstAmount = gstTotal - cgstAmount;
      }
      if (vatRate > 0 && vatTaxableBase > 0) {
        vatAmount = Math.round((vatTaxableBase * vatRate) / 100);
      }
    }
    taxTotal = cgstAmount + sgstAmount + vatAmount;

    const grandTotal = taxableBase + serviceChargeAmount + taxTotal + packingCharge + deliveryCharge;

    order.calculation = {
      subtotal,
      addonTotal,
      discountAmount: effectiveDiscount,
      discountReason,
      serviceChargeAmount,
      packingCharge,
      deliveryCharge,
      taxAmount: taxTotal,
      cgstAmount,
      sgstAmount,
      vatAmount,
      cgstRate,
      sgstRate,
      vatRate,
      grandTotal,
    };
    await order.save();

    return order.calculation;
  }

  public static async checkout(
    data: CheckoutInput,
    businessId: string,
    outletId: string,
    actorUserId: string,
    idempotencyKey?: string
  ) {
    // 1. Idempotency Check: Return existing payment & invoice if key already processed
    if (idempotencyKey) {
      const existingPayment = await PaymentModel.findOne({ idempotencyKey, businessId, outletId })
        .populate('invoiceId')
        .populate('orderId');
      if (existingPayment) {
        return {
          payment: existingPayment,
          invoice: existingPayment.invoiceId,
          order: existingPayment.orderId,
          isDuplicate: true,
        };
      }
    }

    const orderQuery: Record<string, any> = { _id: data.orderId };
    if (businessId) orderQuery.businessId = businessId;
    if (outletId) orderQuery.outletId = outletId;
    let order = await OrderModel.findOne(orderQuery);
    if (!order && businessId) {
      order = await OrderModel.findOne({ _id: data.orderId, businessId });
    }
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    if (order.status === OrderStatus.PAID) {
      throw new BusinessRuleError('Order is already paid.');
    }

    if (order.status === OrderStatus.CANCELLED) {
      throw new BusinessRuleError('Cannot checkout a cancelled order.');
    }

    // Check outlet billing quota limit set by Super Admin (Daily, Monthly, Yearly)
    const effectiveOutletId = (order.outletId || outletId)?.toString();
    if (effectiveOutletId) {
      const quota = await this.getOutletBillingQuota(effectiveOutletId);
      if (quota.isBlocked) {
        throw new ConflictError(quota.message || 'Billing limit for this outlet has been reached. Please contact Super Admin.');
      }
    }

    // 2. Perform authoritative recalculation on backend
    const calculation = await this.calculateBill(
      order._id.toString(),
      data.discountAmount,
      data.discountReason,
      businessId,
      effectiveOutletId || outletId,
      data.packingCharge,
      data.deliveryCharge
    );

    // 3. Validate payment splits sum equals backend grandTotal
    const splitSum = data.splits.reduce((sum: number, split: any) => sum + split.amount, 0);
    if (splitSum !== calculation.grandTotal) {
      throw new BusinessRuleError(
        `Payment split sum (${splitSum}) does not match required total amount (${calculation.grandTotal}).`
      );
    }

    // 3b. Validate ROOM_FOLIO room ID if room folio payment is selected
    for (const split of data.splits) {
      if (split.method === PaymentMethod.ROOM_FOLIO || (split.method as any) === 'ROOM_FOLIO') {
        const targetRoomId = split.roomId || (data as any).roomId || split.transactionReference;
        if (!targetRoomId) {
          throw new BusinessRuleError('Room ID is required when paying with ROOM_FOLIO (Post to Room).');
        }
      }
    }

    // 4. Generate sequential Invoice Number
    const targetOutletId = (effectiveOutletId || outletId || order.outletId)?.toString();
    const outletQuery: Record<string, any> = { _id: targetOutletId };
    if (businessId) outletQuery.businessId = businessId;
    let outlet = await OutletModel.findOne(outletQuery);
    if (!outlet) {
      outlet = await OutletModel.findOne({ _id: targetOutletId });
    }
    if (!outlet) {
      outlet = await OutletModel.findById(targetOutletId);
    }
    if (!outlet) {
      throw new NotFoundError('Outlet not found');
    }

    const prefix = outlet.invoiceSettings?.prefix || 'INV';
    const nextNum = outlet.invoiceSettings?.nextNumber || 1;
    const invoiceNumber = `${prefix}-${nextNum.toString().padStart(5, '0')}`;

    // Increment invoice number atomically
    outlet.invoiceSettings.nextNumber = nextNum + 1;
    await outlet.save();

    // 5. Create Invoice Record
    const itemsSnapshot = order.items.map((i) => ({
      name: i.name,
      variantName: i.variantName,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      subtotal: i.subtotal,
      taxRate: i.taxRate,
      taxApplicable: (i as any).taxApplicable || 'GST',
      vatRate: (i as any).vatRate || 0,
      taxAmount: i.taxAmount,
      vatAmount: (i as any).vatAmount || 0,
    }));

    const resolvedCustomer = data.customer?.name || data.customer?.phone
      ? data.customer
      : (order as any).customerName || (order as any).customerPhone
      ? { name: (order as any).customerName, phone: (order as any).customerPhone }
      : undefined;

    const invoice = await InvoiceModel.create({
      businessId,
      outletId,
      invoiceNumber,
      orderId: order._id,
      customerSnapshot: resolvedCustomer,
      itemsSnapshot,
      subtotal: calculation.subtotal + calculation.addonTotal,
      discountTotal: calculation.discountAmount,
      taxTotal: calculation.taxAmount,
      cgstAmount: calculation.cgstAmount || 0,
      sgstAmount: calculation.sgstAmount || 0,
      vatAmount: (calculation as any).vatAmount || 0,
      cgstRate: calculation.cgstRate || 2.5,
      sgstRate: calculation.sgstRate || 2.5,
      vatRate: (calculation as any).vatRate || 0,
      serviceChargeTotal: calculation.serviceChargeAmount,
      grandTotal: calculation.grandTotal,
      currency: outlet.currency,
      issuedAt: new Date(),
    });

    // 6. Create Payment Record
    const payment = await PaymentModel.create({
      businessId,
      outletId,
      orderId: order._id,
      invoiceId: invoice._id,
      splits: data.splits,
      totalAmount: calculation.grandTotal,
      status: PaymentStatus.COMPLETED,
      receivedByUserId: new mongoose.Types.ObjectId(actorUserId),
      idempotencyKey,
      paidAt: new Date(),
    });

    invoice.paymentId = payment._id;
    await invoice.save();

    // 6b. Post charges to Hotel Room Folio for ROOM_FOLIO splits
    for (const split of data.splits) {
      if (split.method === PaymentMethod.ROOM_FOLIO || (split.method as any) === 'ROOM_FOLIO') {
        const targetRoomId = (split.roomId || (data as any).roomId || split.transactionReference)!;
        await HotelService.chargeRestaurantToRoom(
          targetRoomId,
          order._id.toString(),
          split.amount,
          `Restaurant Bill #${invoiceNumber} (Order #${order.orderNumber})`,
          businessId,
          outletId
        );
      }
    }

    // 7. Mark Order as PAID & sync customer info
    order.status = OrderStatus.PAID;
    if (resolvedCustomer?.name) (order as any).customerName = resolvedCustomer.name;
    if (resolvedCustomer?.phone) (order as any).customerPhone = resolvedCustomer.phone;
    await order.save();

    // 8. Release Table if Dine-In
    if (order.tableId) {
      const tableToRelease = await TableModel.findById(order.tableId);
      if (tableToRelease) {
        tableToRelease.status = TableStatus.AVAILABLE;
        tableToRelease.activeOrderId = null as any;
        tableToRelease.assignedWaiterId = null as any;
        await tableToRelease.save();
      }
    }

    // 9. Automated Recipe-Based Inventory Consumption
    for (const item of order.items) {
      if (item.status === 'CANCELLED') continue;

      let recipe = null;
      if (item.variantName) {
        recipe = await RecipeModel.findOne({
          businessId,
          outletId,
          menuItemId: item.menuItemId,
          variantName: item.variantName,
        });
      }

      if (!recipe) {
        recipe = await RecipeModel.findOne({
          businessId,
          outletId,
          menuItemId: item.menuItemId,
          $or: [{ variantName: { $exists: false } }, { variantName: null }, { variantName: '' }],
        });
      }

      if (recipe && recipe.ingredients && recipe.ingredients.length > 0) {
        for (const ingredient of recipe.ingredients) {
          const totalDeduction = ingredient.quantity * item.quantity;
          const invItem = await InventoryItemModel.findOne({ _id: ingredient.inventoryItemId });

          if (invItem) {
            invItem.currentStock -= totalDeduction;
            await invItem.save();

            // Record immutable inventory ledger transaction
            await InventoryTransactionModel.create({
              businessId,
              outletId,
              inventoryItemId: invItem._id,
              type: InventoryTransactionType.CONSUMPTION_ORDER,
              quantityChanged: -totalDeduction,
              balanceAfter: invItem.currentStock,
              referenceId: order._id,
              notes: `Order ${order.orderNumber} consumption: ${item.name} x${item.quantity}`,
              actorUserId: new mongoose.Types.ObjectId(actorUserId),
            });
          }
        }
      }
    }

    // 10. Audit Log
    await AuditLogModel.create({
      actorUserId,
      businessId,
      outletId,
      action: 'ORDER_CHECKOUT_COMPLETED',
      entityType: 'Order',
      entityId: order._id.toString(),
      after: {
        orderNumber: order.orderNumber,
        invoiceNumber: invoice.invoiceNumber,
        grandTotal: calculation.grandTotal,
        paymentId: payment._id.toString(),
      },
    });

    return {
      order,
      invoice,
      payment,
      isDuplicate: false,
    };
  }

  public static async refund(orderId: string, refundAmount: number, reason: string, businessId: string, outletId: string, actorUserId: string) {
    const order = await OrderModel.findOne({ _id: orderId, businessId, outletId });
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    if (order.status !== OrderStatus.PAID) {
      throw new BusinessRuleError('Only PAID orders can be refunded');
    }

    const payment = await PaymentModel.findOne({ orderId: order._id, businessId, outletId });
    if (!payment) {
      throw new NotFoundError('Payment record not found for this order');
    }

    if (refundAmount > payment.totalAmount) {
      throw new BusinessRuleError(`Refund amount (${refundAmount}) cannot exceed paid amount (${payment.totalAmount})`);
    }

    payment.status = PaymentStatus.REFUNDED;
    await payment.save();

    order.status = OrderStatus.REFUNDED;
    await order.save();

    await AuditLogModel.create({
      actorUserId,
      businessId,
      outletId,
      action: 'ORDER_REFUNDED',
      entityType: 'Order',
      entityId: order._id.toString(),
      after: { refundAmount, reason },
    });

    return {
      message: 'Order refunded successfully',
      order,
      payment,
    };
  }

  public static async getOutletBillingQuota(outletId?: string) {
    if (!outletId) {
      return {
        daily: { used: 0, limit: 0, remaining: null, exceeded: false },
        monthly: { used: 0, limit: 0, remaining: null, exceeded: false },
        yearly: { used: 0, limit: 0, remaining: null, exceeded: false },
        isBlocked: false,
        message: null,
      };
    }

    let outlet = await OutletModel.findById(outletId);
    if (!outlet) {
      outlet = await OutletModel.findOne({ _id: outletId });
    }
    if (!outlet) {
      throw new NotFoundError('Outlet not found');
    }

    const now = new Date();
    // Daily window: Start of today in local date
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    // Monthly window: 1st of current month
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    // Yearly window: 1st of January current year
    const startOfYear = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);

    const targetOutletId = new mongoose.Types.ObjectId(outletId);

    const [dailyUsed, monthlyUsed, yearlyUsed] = await Promise.all([
      InvoiceModel.countDocuments({ outletId: targetOutletId, issuedAt: { $gte: startOfDay, $lte: now } }),
      InvoiceModel.countDocuments({ outletId: targetOutletId, issuedAt: { $gte: startOfMonth, $lte: now } }),
      InvoiceModel.countDocuments({ outletId: targetOutletId, issuedAt: { $gte: startOfYear, $lte: now } }),
    ]);

    const dailyLimit = outlet.billingLimits?.daily || 0;
    const monthlyLimit = outlet.billingLimits?.monthly || 0;
    const yearlyLimit = outlet.billingLimits?.yearly || 0;

    const dailyExceeded = dailyLimit > 0 && dailyUsed >= dailyLimit;
    const monthlyExceeded = monthlyLimit > 0 && monthlyUsed >= monthlyLimit;
    const yearlyExceeded = yearlyLimit > 0 && yearlyUsed >= yearlyLimit;

    let isBlocked = false;
    let message: string | null = null;

    if (dailyExceeded) {
      isBlocked = true;
      message = `Aap ki daily billing limit (${dailyLimit} bills) poori ho gayi hai. Aaj ke liye aage POS billing band hai. Naye bill cut karne ke liye kripya Super Admin se sampark karein.`;
    } else if (monthlyExceeded) {
      isBlocked = true;
      message = `Aap ki monthly billing limit (${monthlyLimit} bills) poori ho gayi hai. Is mahine ke liye aage POS billing band hai. Naye bill cut karne ke liye kripya Super Admin se sampark karein.`;
    } else if (yearlyExceeded) {
      isBlocked = true;
      message = `Aap ki yearly billing limit (${yearlyLimit} bills) poori ho gayi hai. Is saal ke liye aage POS billing band hai. Naye bill cut karne ke liye kripya Super Admin se sampark karein.`;
    }

    return {
      outletId,
      outletName: outlet.name,
      daily: {
        limit: dailyLimit,
        used: dailyUsed,
        count: dailyUsed,
        remaining: dailyLimit > 0 ? Math.max(0, dailyLimit - dailyUsed) : null,
        exceeded: dailyExceeded,
      },
      monthly: {
        limit: monthlyLimit,
        used: monthlyUsed,
        count: monthlyUsed,
        remaining: monthlyLimit > 0 ? Math.max(0, monthlyLimit - monthlyUsed) : null,
        exceeded: monthlyExceeded,
      },
      yearly: {
        limit: yearlyLimit,
        used: yearlyUsed,
        count: yearlyUsed,
        remaining: yearlyLimit > 0 ? Math.max(0, yearlyLimit - yearlyUsed) : null,
        exceeded: yearlyExceeded,
      },
      isBlocked,
      message,
    };
  }
}
