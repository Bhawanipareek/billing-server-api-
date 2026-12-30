import mongoose from 'mongoose';
import { OrderModel } from '../../models/Order.js';
import { PaymentModel } from '../../models/Payment.js';
import { TableModel } from '../../models/Table.js';
import { KOTModel } from '../../models/KOT.js';
import { InventoryItemModel } from '../../models/InventoryItem.js';
import { OutletModel } from '../../models/Outlet.js';
import { InvoiceModel } from '../../models/Invoice.js';
import { BusinessModel } from '../../models/Business.js';
import { ReservationModel } from '../../models/Reservation.js';
import { RoomModel } from '../../models/Room.js';
import { FolioModel } from '../../models/Folio.js';
import { OrderStatus, KotStatus, TableStatus } from '@hotel-pos/shared-types';

export interface ExportReportOptions {
  businessId: string;
  outletId?: string;
  startDate?: Date;
  endDate?: Date;
  type?: string;
}

export class ReportService {
  public static async getDashboardStats(
    businessId: string,
    outletId?: string,
    startDate?: Date,
    endDate?: Date
  ) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    // Paid orders query with date boundary support
    const orderQuery: any = {
      businessId,
      status: OrderStatus.PAID,
    };
    if (outletId && outletId !== 'ALL') orderQuery.outletId = outletId;

    if (startDate || endDate) {
      orderQuery.createdAt = {};
      if (startDate) {
        const s = new Date(startDate);
        s.setHours(0, 0, 0, 0);
        orderQuery.createdAt.$gte = s;
      }
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        orderQuery.createdAt.$lte = e;
      }
    } else {
      orderQuery.createdAt = { $gte: startOfDay };
    }

    const todayOrders = await OrderModel.find(orderQuery);

    const todaySales = todayOrders.reduce((acc, o) => acc + (o.calculation?.grandTotal || 0), 0);
    const orderCount = todayOrders.length;
    const avgOrderValue = orderCount > 0 ? Math.round(todaySales / orderCount) : 0;

    // Active tables (OCCUPIED / BILL_REQUESTED)
    const tableQuery: any = {
      businessId,
      status: { $in: [TableStatus.OCCUPIED, TableStatus.BILL_REQUESTED] },
    };
    if (outletId && outletId !== 'ALL') tableQuery.outletId = outletId;
    const activeTables = await TableModel.countDocuments(tableQuery);

    // Pending KOTs (NEW / ACCEPTED / PREPARING)
    const kotQuery: any = {
      businessId,
      status: { $in: [KotStatus.NEW, KotStatus.ACCEPTED, KotStatus.PREPARING] },
    };
    if (outletId && outletId !== 'ALL') kotQuery.outletId = outletId;
    const pendingKots = await KOTModel.countDocuments(kotQuery);

    // Low stock items
    const invQuery: any = {
      businessId,
      $expr: { $lte: ['$currentStock', '$minimumStockAlert'] },
    };
    if (outletId && outletId !== 'ALL') invQuery.outletId = outletId;
    const lowStockCount = await InventoryItemModel.countDocuments(invQuery);

    return {
      todaySales,
      orderCount,
      avgOrderValue,
      activeTables,
      pendingKots,
      lowStockCount,
    };
  }

  public static async getSalesAnalytics(
    businessId: string,
    outletId?: string,
    startDate?: Date,
    endDate?: Date
  ) {
    const query: any = { businessId, status: OrderStatus.PAID };
    if (outletId && outletId !== 'ALL') query.outletId = outletId;
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) {
        const s = new Date(startDate);
        s.setHours(0, 0, 0, 0);
        query.createdAt.$gte = s;
      }
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        query.createdAt.$lte = e;
      }
    }

    const orders = await OrderModel.find(query).sort({ createdAt: -1 });

    // Item sales aggregation (with Half vs Full portion tracking)
    const itemMap = new Map<
      string,
      {
        menuItemId: string;
        name: string;
        quantity: number;
        halfCount: number;
        fullCount: number;
        regularCount: number;
        revenue: number;
      }
    >();

    for (const order of orders) {
      for (const item of order.items) {
        if (item.status === 'CANCELLED') continue;
        const key = item.menuItemId ? item.menuItemId.toString() : item.name;
        const existing = itemMap.get(key) || {
          menuItemId: key,
          name: item.name,
          quantity: 0,
          halfCount: 0,
          fullCount: 0,
          regularCount: 0,
          revenue: 0,
        };
        existing.quantity += item.quantity;
        existing.revenue += item.subtotal;

        const vName = (item.variantName || '').toLowerCase();
        if (vName.includes('half')) {
          existing.halfCount += item.quantity;
        } else if (vName.includes('full')) {
          existing.fullCount += item.quantity;
        } else {
          existing.regularCount += item.quantity;
        }
        itemMap.set(key, existing);
      }
    }

    const runningMenuItems = Array.from(itemMap.values()).sort((a, b) => b.revenue - a.revenue);
    const topSellingItems = runningMenuItems.slice(0, 10);

    // Payments breakdown
    const payQuery: any = { businessId, status: 'COMPLETED' };
    if (outletId && outletId !== 'ALL') payQuery.outletId = outletId;
    if (startDate || endDate) {
      payQuery.paidAt = {};
      if (startDate) {
        const s = new Date(startDate);
        s.setHours(0, 0, 0, 0);
        payQuery.paidAt.$gte = s;
      }
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        payQuery.paidAt.$lte = e;
      }
    }
    const payments = await PaymentModel.find(payQuery);
    const paymentMethodTotals: Record<string, number> = {};
    for (const p of payments) {
      for (const split of p.splits) {
        paymentMethodTotals[split.method] = (paymentMethodTotals[split.method] || 0) + split.amount;
      }
    }

    // Outlet-wise Comparison Breakdown (for Business Owners across all branches)
    const allOutlets = await OutletModel.find({ businessId });
    const outletBreakdown = allOutlets.map((out) => {
      const outOrders = orders.filter((o) => o.outletId.toString() === out._id.toString());
      const outRevenue = outOrders.reduce((sum, o) => sum + (o.calculation?.grandTotal || 0), 0);
      return {
        outletId: out._id.toString(),
        name: out.name,
        code: out.code,
        type: out.type,
        totalOrders: outOrders.length,
        totalRevenue: outRevenue,
        avgOrderValue: outOrders.length > 0 ? Math.round(outRevenue / outOrders.length) : 0,
      };
    });

    return {
      totalOrders: orders.length,
      totalRevenue: orders.reduce((sum, o) => sum + (o.calculation?.grandTotal || 0), 0),
      topSellingItems,
      runningMenuItems,
      paymentMethodTotals,
      outletBreakdown,
    };
  }

  public static async exportSalesCSV(
    optionsOrBusinessId: ExportReportOptions | string,
    maybeOutletId?: string
  ): Promise<{ csvData: string; filename: string }> {
    const options: ExportReportOptions =
      typeof optionsOrBusinessId === 'string'
        ? { businessId: optionsOrBusinessId, outletId: maybeOutletId }
        : optionsOrBusinessId;

    const { businessId, outletId, type } = options;
    const startDate = options.startDate ? new Date(options.startDate) : undefined;
    if (startDate) startDate.setHours(0, 0, 0, 0);
    const endDate = options.endDate ? new Date(options.endDate) : undefined;
    if (endDate) endDate.setHours(23, 59, 59, 999);

    const orderQuery: any = { businessId, status: OrderStatus.PAID };
    if (outletId && outletId !== 'ALL') {
      orderQuery.outletId = outletId;
    }
    if (startDate || endDate) {
      orderQuery.createdAt = {};
      if (startDate) orderQuery.createdAt.$gte = startDate;
      if (endDate) orderQuery.createdAt.$lte = endDate;
    }

    const [orders, outlets, business] = await Promise.all([
      OrderModel.find(orderQuery)
        .populate('tableId', 'tableNumber')
        .sort({ createdAt: -1 }),
      OutletModel.find({ businessId }),
      BusinessModel.findById(businessId),
    ]);

    const orderIds = orders.map((o) => o._id);
    const invoices = await InvoiceModel.find({ orderId: { $in: orderIds } }).populate('paymentId');
    const invoiceMap = new Map<string, any>();
    for (const inv of invoices) {
      invoiceMap.set(inv.orderId.toString(), inv);
    }

    const outletMap = new Map<string, { name: string; code: string }>();
    for (const out of outlets) {
      outletMap.set(out._id.toString(), { name: out.name, code: out.code });
    }

    const businessName = business?.name || 'Restaurant Business';
    const targetOutlet = outletId && outletId !== 'ALL' ? outletMap.get(outletId) : null;
    const outletLabel = targetOutlet ? `${targetOutlet.name} (${targetOutlet.code})` : 'All Outlets Combined';

    const formatDateOnly = (d?: Date) => {
      if (!d) return '';
      return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    };

    const dateRangeLabel =
      startDate && endDate
        ? `${formatDateOnly(startDate)} to ${formatDateOnly(endDate)}`
        : startDate
        ? `From ${formatDateOnly(startDate)} to Present`
        : endDate
        ? `Up to ${formatDateOnly(endDate)}`
        : 'All Time (Full Period)';

    // Financial Metrics Aggregation
    let totalGrossSubtotal = 0;
    let totalDiscountAmount = 0;
    let totalCgstAmount = 0;
    let totalSgstAmount = 0;
    let totalVatAmount = 0;
    let totalTaxCollected = 0;
    let totalGrandTotal = 0;
    let totalItemsCount = 0;
    const paymentModeTotals: Record<string, number> = {};
    const itemSalesMap = new Map<
      string,
      { name: string; variant: string; quantity: number; revenue: number }
    >();

    const rowsData: any[] = [];

    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      const inv = invoiceMap.get(o._id.toString());
      const outInfo = outletMap.get(o.outletId.toString());
      const branchName = outInfo ? outInfo.name : 'Main Branch';
      const tableName = (o.tableId as any)?.tableNumber || 'N/A';
      const orderNum = o.orderNumber || 'N/A';
      const invNum = inv?.invoiceNumber || orderNum;
      const channel = o.channel || 'DINE_IN';
      const custName = inv?.customerSnapshot?.name || (o as any).customerName || 'Walk-in Guest';
      const custPhone = inv?.customerSnapshot?.phone || (o as any).customerPhone || 'N/A';
      const orderDate = o.createdAt ? new Date(o.createdAt).toLocaleString('en-IN') : 'N/A';

      const subtotalPaise = inv?.subtotal ?? (o.calculation?.subtotal || 0);
      const discountPaise = inv?.discountTotal ?? (o.calculation?.discountAmount || 0);
      const cgstPaise = inv?.cgstAmount ?? (o.calculation?.cgstAmount || 0);
      const sgstPaise = inv?.sgstAmount ?? (o.calculation?.sgstAmount || 0);
      const vatPaise = inv?.vatAmount ?? (o.calculation?.vatAmount || 0);
      const taxPaise = inv?.taxTotal ?? (o.calculation?.taxAmount || 0);
      const grandTotalPaise = inv?.grandTotal ?? (o.calculation?.grandTotal || 0);

      totalGrossSubtotal += subtotalPaise;
      totalDiscountAmount += discountPaise;
      totalCgstAmount += cgstPaise;
      totalSgstAmount += sgstPaise;
      totalVatAmount += vatPaise;
      totalTaxCollected += taxPaise;
      totalGrandTotal += grandTotalPaise;

      // Payment splits
      let payMode = 'CASH';
      const splits = (inv?.paymentId as any)?.splits;
      if (Array.isArray(splits) && splits.length > 0) {
        payMode = splits.map((s: any) => s.method).join(' + ');
        for (const s of splits) {
          paymentModeTotals[s.method] = (paymentModeTotals[s.method] || 0) + (s.amount || 0);
        }
      } else {
        paymentModeTotals['CASH'] = (paymentModeTotals['CASH'] || 0) + grandTotalPaise;
      }

      // Items aggregation
      const itemsList = (inv?.itemsSnapshot && inv.itemsSnapshot.length > 0) ? inv.itemsSnapshot : (o.items || []);
      const itemsSummaryList: string[] = [];
      let orderItemsQty = 0;
      for (const it of itemsList) {
        const q = it.quantity || 1;
        orderItemsQty += q;
        totalItemsCount += q;
        const vName = it.variantName ? ` (${it.variantName})` : '';
        itemsSummaryList.push(`${it.name}${vName} x${q}`);

        const itemKey = `${it.name}__${it.variantName || 'Regular'}`;
        const existing = itemSalesMap.get(itemKey) || {
          name: it.name,
          variant: it.variantName || 'Regular',
          quantity: 0,
          revenue: 0,
        };
        existing.quantity += q;
        existing.revenue += (it.subtotal || 0);
        itemSalesMap.set(itemKey, existing);
      }

      rowsData.push({
        sNo: i + 1,
        orderNumber: orderNum,
        channel,
        table: tableName,
        invoiceNumber: invNum,
        branchName,
        date: orderDate,
        customerName: custName,
        customerPhone: custPhone,
        itemsSummary: itemsSummaryList.join('; '),
        itemsCount: orderItemsQty,
        subtotal: (subtotalPaise / 100).toFixed(2),
        discount: (discountPaise / 100).toFixed(2),
        cgst: (cgstPaise / 100).toFixed(2),
        sgst: (sgstPaise / 100).toFixed(2),
        vat: (vatPaise / 100).toFixed(2),
        tax: (taxPaise / 100).toFixed(2),
        grandTotal: (grandTotalPaise / 100).toFixed(2),
        paymentMode: payMode,
      });
    }

    const escapeCell = (val: any) => {
      if (val === null || val === undefined) return '';
      const str = String(val);
      if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const row = (...cells: any[]) => cells.map(escapeCell).join(',');

    const BOM = '\uFEFF';
    const lines: string[] = [];

    // Header metadata block
    lines.push(row('RESTAURANT SALES & BILLING REPORT', ''));
    lines.push(row('Business Name', businessName));
    lines.push(row('Branch / Outlet', outletLabel));
    lines.push(row('Date Range', dateRangeLabel));
    lines.push(row('Report Generated At', new Date().toLocaleString('en-IN')));
    lines.push('');

    // Executive Financial Summary
    lines.push(row('EXECUTIVE FINANCIAL SUMMARY', ''));
    lines.push(row('Total Invoices / Bills Cut', orders.length));
    lines.push(row('Total Items Quantity Sold', totalItemsCount));
    lines.push(row('Total Gross Sales (INR)', (totalGrossSubtotal / 100).toFixed(2)));
    lines.push(row('Total Discounts Given (INR)', (totalDiscountAmount / 100).toFixed(2)));
    lines.push(row('Total CGST Collected (INR)', (totalCgstAmount / 100).toFixed(2)));
    lines.push(row('Total SGST Collected (INR)', (totalSgstAmount / 100).toFixed(2)));
    lines.push(row('Total VAT Collected (INR)', (totalVatAmount / 100).toFixed(2)));
    lines.push(row('Total Tax Collected (INR)', (totalTaxCollected / 100).toFixed(2)));
    lines.push(row('Total Net Revenue (Grand Total) (INR)', (totalGrandTotal / 100).toFixed(2)));
    lines.push(row('Average Bill Value (INR)', orders.length > 0 ? (totalGrandTotal / (orders.length * 100)).toFixed(2) : '0.00'));
    lines.push('');

    // Payment breakdown
    lines.push(row('PAYMENT METHODS SUMMARY', ''));
    lines.push(row('Payment Method', 'Amount (INR)'));
    for (const [pm, amt] of Object.entries(paymentModeTotals)) {
      lines.push(row(pm, (amt / 100).toFixed(2)));
    }
    lines.push('');

    // Detailed Table: Exact 'Order Number,Channel,Table' for test and spreadsheet compatibility
    lines.push([
      'Order Number',
      'Channel',
      'Table',
      'Invoice Number',
      'Branch / Outlet',
      'Date & Time',
      'Customer Name',
      'Customer Mobile',
      'Items Summary',
      'Items Count',
      'Subtotal (INR)',
      'Discount (INR)',
      'CGST (INR)',
      'SGST (INR)',
      'VAT (INR)',
      'Tax (INR)',
      'Grand Total (INR)',
      'Payment Mode',
    ].join(','));

    for (const r of rowsData) {
      lines.push(row(
        r.orderNumber,
        r.channel,
        r.table,
        r.invoiceNumber,
        r.branchName,
        r.date,
        r.customerName,
        r.customerPhone,
        r.itemsSummary,
        r.itemsCount,
        r.subtotal,
        r.discount,
        r.cgst,
        r.sgst,
        r.vat,
        r.tax,
        r.grandTotal,
        r.paymentMode
      ));
    }
    lines.push('');

    // Section 5: Item-wise Sales Summary
    lines.push(row('ITEM-WISE SALES & PORTION QUANTITY SUMMARY', ''));
    lines.push(row('S.No', 'Item Name', 'Portion / Variant', 'Quantity Sold', 'Revenue (INR)'));
    const sortedItems = Array.from(itemSalesMap.values()).sort((a, b) => b.revenue - a.revenue);
    sortedItems.forEach((it, idx) => {
      lines.push(row(
        idx + 1,
        it.name,
        it.variant,
        it.quantity,
        (it.revenue / 100).toFixed(2)
      ));
    });

    const csvData = BOM + lines.join('\r\n');

    const formatYMD = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const sanitize = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '_');
    const outletSlug = targetOutlet ? sanitize(targetOutlet.name) : 'All_Outlets';
    const startStr = startDate ? formatYMD(startDate) : 'Start';
    const endStr = endDate ? formatYMD(endDate) : 'End';
    const filename = `SalesReport_${outletSlug}_${startStr}_to_${endStr}.csv`;

    return { csvData, filename };
  }

  public static async getCustomerReport(
    businessId: string,
    outletId?: string,
    search?: string
  ) {
    const invoiceQuery: any = { businessId };
    if (outletId && outletId !== 'ALL') {
      invoiceQuery.outletId = outletId;
    }

    const invoices = await InvoiceModel.find(invoiceQuery)
      .sort({ issuedAt: -1, createdAt: -1 });

    // Customer aggregation map keyed by normalized phone or name
    const customerMap = new Map<
      string,
      {
        name: string;
        phone: string;
        totalOrders: number;
        totalSpent: number; // minor units
        firstVisit: Date;
        lastVisit: Date;
        invoices: Array<{
          invoiceId: string;
          invoiceNumber: string;
          date: Date;
          amount: number;
          itemsCount: number;
          itemsSummary: string;
        }>;
      }
    >();

    for (const inv of invoices) {
      const name = inv.customerSnapshot?.name?.trim() || '';
      const phone = inv.customerSnapshot?.phone?.trim() || '';

      const key = phone ? `phone:${phone}` : name ? `name:${name.toLowerCase()}` : 'walk-in-guests';

      const existing = customerMap.get(key) || {
        name: name || (key === 'walk-in-guests' ? 'Walk-in Guest' : 'Customer'),
        phone: phone || 'N/A',
        totalOrders: 0,
        totalSpent: 0,
        firstVisit: inv.issuedAt || inv.createdAt,
        lastVisit: inv.issuedAt || inv.createdAt,
        invoices: [],
      };

      if (name && (existing.name === 'Customer' || existing.name === 'Walk-in Guest')) {
        existing.name = name;
      }
      if (phone && existing.phone === 'N/A') {
        existing.phone = phone;
      }

      existing.totalOrders += 1;
      existing.totalSpent += inv.grandTotal || 0;

      const invDate = inv.issuedAt || inv.createdAt;
      if (invDate > existing.lastVisit) existing.lastVisit = invDate;
      if (invDate < existing.firstVisit) existing.firstVisit = invDate;

      const itemsSummary = (inv.itemsSnapshot || [])
        .map((i) => `${i.name} (x${i.quantity})`)
        .slice(0, 3)
        .join(', ');

      existing.invoices.push({
        invoiceId: inv._id.toString(),
        invoiceNumber: inv.invoiceNumber,
        date: invDate,
        amount: inv.grandTotal,
        itemsCount: (inv.itemsSnapshot || []).length,
        itemsSummary,
      });

      customerMap.set(key, existing);
    }

    let customersList = Array.from(customerMap.values()).map((c) => ({
      ...c,
      avgOrderValue: c.totalOrders > 0 ? Math.round(c.totalSpent / c.totalOrders) : 0,
    }));

    // Filter by search term if provided
    if (search && search.trim()) {
      const term = search.toLowerCase().trim();
      customersList = customersList.filter(
        (c) => c.name.toLowerCase().includes(term) || c.phone.toLowerCase().includes(term)
      );
    }

    // Sort: most recent visit first, then highest spend
    customersList.sort((a, b) => new Date(b.lastVisit).getTime() - new Date(a.lastVisit).getTime());

    // Compute Summary KPIs for registered/identifiable customers
    const identifiable = customersList.filter((c) => c.phone !== 'N/A' || c.name !== 'Walk-in Guest');
    const totalCustomers = identifiable.length;
    const repeatCustomers = identifiable.filter((c) => c.totalOrders > 1).length;
    const repeatRate = totalCustomers > 0 ? Math.round((repeatCustomers / totalCustomers) * 100) : 0;
    const totalCustomerRevenue = identifiable.reduce((sum, c) => sum + c.totalSpent, 0);
    const avgLifetimeValue = totalCustomers > 0 ? Math.round(totalCustomerRevenue / totalCustomers) : 0;

    return {
      summary: {
        totalCustomers,
        repeatCustomers,
        repeatRate,
        totalCustomerRevenue,
        avgLifetimeValue,
      },
      customers: customersList,
    };
  }

  public static async exportCustomerCSV(businessId: string, outletId?: string): Promise<string> {
    const report = await this.getCustomerReport(businessId, outletId);
    const header = 'Customer Name,Mobile Number,Total Visits,Total Spent (INR),Avg Spend (INR),First Visit,Last Visit\n';
    const rows = report.customers.map((c) => {
      const spent = (c.totalSpent / 100).toFixed(2);
      const avg = (c.avgOrderValue / 100).toFixed(2);
      const first = new Date(c.firstVisit).toLocaleDateString();
      const last = new Date(c.lastVisit).toLocaleDateString();
      return `"${c.name}","${c.phone}",${c.totalOrders},${spent},${avg},"${first}","${last}"`;
    });
    return header + rows.join('\n');
  }

  public static async getHotelManagementReport(
    businessId: string,
    outletId?: string,
    startDate?: Date,
    endDate?: Date,
    bookingType?: string
  ) {
    const resQuery: any = { businessId };
    if (outletId && outletId !== 'ALL') resQuery.outletId = outletId;
    if (bookingType && bookingType !== 'ALL') resQuery.bookingType = bookingType;

    if (startDate || endDate) {
      resQuery.checkInDate = {};
      if (startDate) {
        const s = new Date(startDate);
        s.setHours(0, 0, 0, 0);
        resQuery.checkInDate.$gte = s;
      }
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        resQuery.checkInDate.$lte = e;
      }
    }

    const reservations = await ReservationModel.find(resQuery)
      .populate('roomId', 'roomNumber roomType basePrice status')
      .populate('folioId')
      .sort({ checkInDate: -1 });

    let totalBookings = reservations.length;
    let familyBookings = 0;
    let generalBookings = 0;
    let checkedInCount = 0;
    let checkedOutCount = 0;
    let totalRoomRevenue = 0;
    let totalRestaurantRevenue = 0;
    let totalOtherRevenue = 0;
    let totalAdvanceCollected = 0;
    let totalSettledRevenue = 0;
    let totalOutstandingBalance = 0;

    const dayMap = new Map<string, {
      date: string;
      totalBookings: number;
      familyBookings: number;
      roomRevenue: number;
      restaurantRevenue: number;
      totalRevenue: number;
      settledRevenue: number;
    }>();

    const guestLedger = reservations.map((res: any) => {
      const isFamily = res.bookingType === 'FAMILY';
      if (isFamily) familyBookings++;
      else generalBookings++;

      if (res.status === 'CHECKED_IN') checkedInCount++;
      if (res.status === 'CHECKED_OUT') checkedOutCount++;

      const advance = res.advancePaid || 0;
      totalAdvanceCollected += advance;

      let roomCharges = 0;
      let restaurantCharges = 0;
      let otherCharges = 0;

      const folio = res.folioId;
      if (folio && Array.isArray(folio.charges)) {
        for (const ch of folio.charges) {
          if (ch.type === 'ROOM') roomCharges += ch.amount;
          else if (ch.type === 'RESTAURANT') restaurantCharges += ch.amount;
          else otherCharges += ch.amount;
        }
      }

      const totalCharges = folio?.totalCharges ?? (roomCharges + restaurantCharges + otherCharges);
      const totalPaid = folio?.totalPaid ?? 0;
      const balanceDue = folio?.balanceDue ?? Math.max(0, totalCharges - totalPaid);

      totalRoomRevenue += roomCharges;
      totalRestaurantRevenue += restaurantCharges;
      totalOtherRevenue += otherCharges;
      totalSettledRevenue += totalPaid;
      totalOutstandingBalance += balanceDue;

      const dayKey = res.checkInDate ? new Date(res.checkInDate).toISOString().split('T')[0] : 'Unknown';
      if (!dayMap.has(dayKey)) {
        dayMap.set(dayKey, {
          date: dayKey,
          totalBookings: 0,
          familyBookings: 0,
          roomRevenue: 0,
          restaurantRevenue: 0,
          totalRevenue: 0,
          settledRevenue: 0,
        });
      }
      const dayStats = dayMap.get(dayKey)!;
      dayStats.totalBookings += 1;
      if (isFamily) dayStats.familyBookings += 1;
      dayStats.roomRevenue += roomCharges;
      dayStats.restaurantRevenue += restaurantCharges;
      dayStats.totalRevenue += totalCharges;
      dayStats.settledRevenue += totalPaid;

      const room = res.roomId as any;
      const nights = Math.max(
        1,
        Math.round(
          (new Date(res.checkOutDate).getTime() - new Date(res.checkInDate).getTime()) / (1000 * 60 * 60 * 24)
        )
      );

      return {
        reservationId: res._id.toString(),
        roomNumber: room?.roomNumber || 'N/A',
        roomType: room?.roomType || 'N/A',
        guestName: res.guestName,
        guestPhone: res.guestPhone,
        guestEmail: res.guestEmail || '',
        guestIdType: res.guestIdType || 'Aadhaar Card',
        guestIdNumber: res.guestIdNumber || 'N/A',
        guestIdProof: res.guestIdProof || '',
        bookingType: res.bookingType || 'GENERAL',
        checkInDate: res.checkInDate,
        checkOutDate: res.checkOutDate,
        actualCheckIn: res.actualCheckIn,
        actualCheckOut: res.actualCheckOut,
        nights,
        roomCharges,
        restaurantCharges,
        otherCharges,
        totalCharges,
        advancePaid: advance,
        totalPaid,
        balanceDue,
        status: res.status,
      };
    });

    const dailyBreakdown = Array.from(dayMap.values()).sort((a, b) => b.date.localeCompare(a.date));

    return {
      summary: {
        totalBookings,
        familyBookings,
        generalBookings,
        checkedInCount,
        checkedOutCount,
        totalRoomRevenue,
        totalRestaurantRevenue,
        totalOtherRevenue,
        totalRevenue: totalRoomRevenue + totalRestaurantRevenue + totalOtherRevenue,
        totalAdvanceCollected,
        totalSettledRevenue,
        totalOutstandingBalance,
      },
      dailyBreakdown,
      guestLedger,
    };
  }

  public static async exportHotelCSV(
    businessId: string,
    outletId?: string,
    startDate?: Date,
    endDate?: Date,
    bookingType?: string
  ): Promise<string> {
    const report = await this.getHotelManagementReport(businessId, outletId, startDate, endDate, bookingType);
    const header =
      'Reservation ID,Room Number,Room Type,Guest Name,Phone,Govt ID Type,Govt ID Number,Booking Type,Check-In,Check-Out,Nights,Room Charges (INR),Restaurant Charges (INR),Other Charges (INR),Total Charges (INR),Advance Paid (INR),Settled Total (INR),Balance Due (INR),Status\n';

    const rows = report.guestLedger.map((g) => {
      const roomAmt = (g.roomCharges / 100).toFixed(2);
      const restAmt = (g.restaurantCharges / 100).toFixed(2);
      const otherAmt = (g.otherCharges / 100).toFixed(2);
      const totalAmt = (g.totalCharges / 100).toFixed(2);
      const advAmt = (g.advancePaid / 100).toFixed(2);
      const settledAmt = (g.totalPaid / 100).toFixed(2);
      const balAmt = (g.balanceDue / 100).toFixed(2);
      const inDate = g.checkInDate ? new Date(g.checkInDate).toISOString().split('T')[0] : '';
      const outDate = g.checkOutDate ? new Date(g.checkOutDate).toISOString().split('T')[0] : '';

      return `"${g.reservationId}","${g.roomNumber}","${g.roomType}","${g.guestName}","${g.guestPhone}","${g.guestIdType}","${g.guestIdNumber}","${g.bookingType}","${inDate}","${outDate}",${g.nights},${roomAmt},${restAmt},${otherAmt},${totalAmt},${advAmt},${settledAmt},${balAmt},"${g.status}"`;
    });

    return header + rows.join('\n');
  }
}
