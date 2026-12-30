import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { NotFoundError, BusinessRuleError, ConflictError } from '@hotel-pos/utils';
import {
  UserRole,
  OrderChannel,
  OrderStatus,
  DeliveryStatus,
  DeliveryPartnerStatus,
} from '@hotel-pos/shared-types';
import { CreateRiderInput, UpdateRiderInput } from '@hotel-pos/validation';
import { OrderModel } from '../../models/Order.js';
import { UserModel } from '../../models/User.js';
import { BusinessModel } from '../../models/Business.js';
import { PlanModel } from '../../models/Plan.js';
import { AuditLogModel } from '../../models/AuditLog.js';

export class DeliveryService {
  /**
   * Get all delivery riders for the given outlet with live availability and daily metrics
   */
  public static async getRiders(businessId: string, outletId?: string) {
    const query: any = {
      businessId: new mongoose.Types.ObjectId(businessId),
      role: UserRole.DELIVERY_BOY,
      status: 'ACTIVE',
    };

    if (outletId && outletId !== 'ALL') {
      query.outletIds = new mongoose.Types.ObjectId(outletId);
    }

    const riders = await UserModel.find(query)
      .select('-passwordHash')
      .populate('outletIds', 'name code')
      .populate('currentDeliveryOrderId', 'orderNumber deliveryStatus calculation customerName customerPhone')
      .sort({ name: 1 });

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const riderStats = await Promise.all(
      riders.map(async (r) => {
        // Find delivered orders today for COD reconciliation
        const todayDeliveredOrders = await OrderModel.find({
          deliveryPartnerId: r._id,
          deliveryStatus: DeliveryStatus.DELIVERED,
          deliveryCompletedAt: { $gte: todayStart },
        });

        const todayCodCashCollected = todayDeliveredOrders
          .filter((o) => o.paymentMode === 'COD')
          .reduce((sum, o) => sum + (o.calculation?.grandTotal || 0), 0);

        const outletObj = r.outletIds && r.outletIds[0] ? (r.outletIds[0] as any) : null;

        return {
          id: r._id,
          _id: r._id,
          name: r.name,
          email: r.email,
          phone: r.phone,
          vehicleNumber: r.vehicleNumber || 'Not Specified',
          vehicleType: r.vehicleType || 'Bike',
          outletId: outletObj?._id,
          outletName: outletObj?.name || 'All Branches',
          deliveryStatus: r.deliveryStatus || 'AVAILABLE',
          totalDeliveriesCompleted: r.totalDeliveriesCompleted || 0,
          todayDeliveriesCount: todayDeliveredOrders.length,
          todayCodCashCollected,
          currentDeliveryOrder: r.currentDeliveryOrderId,
          createdAt: r.createdAt,
        };
      })
    );

    return riderStats;
  }

  /**
   * Manager / Owner creates a new Delivery Boy ID strictly scoped to their business
   */
  public static async createRider(
    data: CreateRiderInput,
    businessId: string,
    outletId: string,
    actorUserId?: string
  ) {
    const cleanPhone = data.phone.trim();
    const cleanName = data.name.trim();

    // Check if phone or email already taken in this business
    const existingRider = await UserModel.findOne({
      businessId: new mongoose.Types.ObjectId(businessId),
      $or: [
        { phone: cleanPhone },
        ...(data.email ? [{ email: data.email.toLowerCase().trim() }] : []),
      ],
    });

    if (existingRider) {
      throw new ConflictError(`A delivery boy with phone "${cleanPhone}" already exists in your business.`);
    }

    // Check staff / worker limit for delivery boy
    const business = await BusinessModel.findById(businessId);
    if (business) {
      let allowedMaxStaff = business.subscription?.maxStaff;
      if (!allowedMaxStaff) {
        const planDoc = await PlanModel.findOne({ code: (business.subscription?.plan || 'STANDARD').toUpperCase() });
        if (planDoc) allowedMaxStaff = planDoc.maxStaff;
      }
      allowedMaxStaff = allowedMaxStaff || 5;
      const currentStaffCount = await UserModel.countDocuments({
        businessId: business._id,
        role: { $nin: [UserRole.SUPER_ADMIN, UserRole.BUSINESS_OWNER] },
        deletedAt: null,
        status: 'ACTIVE',
      });
      if (currentStaffCount >= allowedMaxStaff) {
        throw new ConflictError(`Aap ki maximum staff limit khatam ho gayi hai (Adhiktam: ${allowedMaxStaff} staff). Naya staff create karne ke liye kripya Super Admin se sampark karein ya apna subscription plan upgrade karein.`);
      }
    }

    // Auto-generate clean login email if omitted (e.g. rider.9876543210@biz.local)
    const riderEmail = data.email
      ? data.email.toLowerCase().trim()
      : `rider.${cleanPhone.replace(/\D/g, '')}_${Date.now().toString().slice(-4)}@${businessId.slice(-6)}.pos`;

    const passwordHash = await bcrypt.hash(data.password || '1234', 10);
    const assignedOutletId = data.outletId || outletId;
    let cleanUsername = (data.username || riderEmail.split('@')[0])
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_.-]/g, '_');

    if (data.username) {
      const existingUser = await UserModel.findOne({ username: cleanUsername });
      if (existingUser) {
        throw new ConflictError(`Username "${cleanUsername}" is already taken. Please choose a different username.`);
      }
    } else {
      let suffix = 1;
      let testUsername = cleanUsername;
      while (await UserModel.findOne({ username: testUsername })) {
        testUsername = `${cleanUsername}_${suffix++}`;
      }
      cleanUsername = testUsername;
    }

    const rider = await UserModel.create({
      businessId: new mongoose.Types.ObjectId(businessId),
      outletIds: assignedOutletId ? [new mongoose.Types.ObjectId(assignedOutletId)] : [],
      username: cleanUsername,
      name: cleanName,
      email: riderEmail,
      phone: cleanPhone,
      passwordHash,
      role: UserRole.DELIVERY_BOY,
      vehicleNumber: data.vehicleNumber?.trim() || 'Bike',
      vehicleType: data.vehicleType?.trim() || 'Bike',
      status: 'ACTIVE',
      deliveryStatus: DeliveryPartnerStatus.AVAILABLE,
      totalDeliveriesCompleted: 0,
    });

    if (actorUserId) {
      await AuditLogModel.create({
        actorUserId,
        businessId: rider.businessId,
        action: 'USER_CREATED',
        entityType: 'User',
        entityId: rider._id.toString(),
        after: {
          id: rider._id,
          name: rider.name,
          role: rider.role,
          phone: rider.phone,
          vehicleNumber: rider.vehicleNumber,
        },
      });
    }

    const riderObj = rider.toObject();
    delete (riderObj as any).passwordHash;
    return riderObj;
  }

  /**
   * Update delivery rider details or toggle active status
   */
  public static async updateRider(
    riderId: string,
    data: UpdateRiderInput,
    businessId: string
  ) {
    const rider = await UserModel.findOne({
      _id: new mongoose.Types.ObjectId(riderId),
      businessId: new mongoose.Types.ObjectId(businessId),
      role: UserRole.DELIVERY_BOY,
    });

    if (!rider) {
      throw new NotFoundError('Delivery boy not found in your business');
    }

    if (data.name) rider.name = data.name.trim();
    if (data.phone) rider.phone = data.phone.trim();
    if (data.vehicleNumber) rider.vehicleNumber = data.vehicleNumber.trim();
    if (data.vehicleType) rider.vehicleType = data.vehicleType.trim();
    if (data.deliveryStatus) rider.deliveryStatus = data.deliveryStatus;
    if (data.status) rider.status = data.status;

    await rider.save();
    return {
      id: rider._id,
      name: rider.name,
      phone: rider.phone,
      deliveryStatus: rider.deliveryStatus,
      status: rider.status,
    };
  }

  /**
   * Delete / Suspend delivery boy
   */
  public static async deleteRider(riderId: string, businessId: string) {
    const rider = await UserModel.findOne({
      _id: new mongoose.Types.ObjectId(riderId),
      businessId: new mongoose.Types.ObjectId(businessId),
      role: UserRole.DELIVERY_BOY,
    });

    if (!rider) {
      throw new NotFoundError('Delivery boy not found in your business');
    }

    if (rider.deliveryStatus === 'ON_DELIVERY') {
      throw new BusinessRuleError('Cannot remove delivery boy while currently on delivery');
    }

    rider.status = 'SUSPENDED';
    rider.deliveryStatus = 'OFFLINE';
    await rider.save();

    return { success: true };
  }

  public static async getDeliveryOrders(
    businessId: string,
    outletId: string,
    statusFilter?: string
  ) {
    const query: any = {
      businessId: new mongoose.Types.ObjectId(businessId),
      outletId: new mongoose.Types.ObjectId(outletId),
      channel: OrderChannel.DELIVERY,
    };

    if (statusFilter && statusFilter !== 'ALL') {
      query.deliveryStatus = statusFilter;
    }

    return OrderModel.find(query)
      .populate('deliveryPartnerId', 'name phone deliveryStatus')
      .sort({ createdAt: -1 })
      .limit(100);
  }

  /**
   * 1-Click Auto-Assign: finds the best available delivery boy currently 'AVAILABLE' at store
   */
  public static async autoAssignDelivery(
    orderId: string,
    businessId: string,
    outletId: string,
    actorUserId?: string
  ) {
    const order = await OrderModel.findOne({ _id: orderId, businessId, outletId });
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    if (order.deliveryStatus === DeliveryStatus.DELIVERED) {
      throw new BusinessRuleError('Order has already been delivered');
    }
    if (order.deliveryStatus === DeliveryStatus.CANCELLED) {
      throw new BusinessRuleError('Cannot assign a cancelled delivery order');
    }

    // Find active delivery boys with status AVAILABLE (At Restaurant or Business-wide)
    const availableRiders = await UserModel.find({
      businessId: new mongoose.Types.ObjectId(businessId),
      $or: [
        { outletIds: new mongoose.Types.ObjectId(outletId) },
        { outletIds: { $size: 0 } },
        { outletIds: { $exists: false } },
      ],
      role: UserRole.DELIVERY_BOY,
      status: 'ACTIVE',
      deliveryStatus: 'AVAILABLE',
    }).sort({ totalDeliveriesCompleted: 1 }); // Give priority to rider with fewer deliveries today

    if (availableRiders.length === 0) {
      throw new BusinessRuleError(
        'Koi bhi delivery boy is samay free (AVAILABLE) nahi hai. Sabhi delivery par hain ya offline hain. Kripya naya delivery boy ID banayein ya manual assign karein.'
      );
    }

    const assignedRider = availableRiders[0];

    order.deliveryPartnerId = assignedRider._id;
    order.deliveryPartnerName = assignedRider.name;
    order.deliveryPartnerPhone = assignedRider.phone;
    order.deliveryStatus = DeliveryStatus.ASSIGNED;
    order.deliveryAssignedAt = new Date();
    await order.save();

    assignedRider.deliveryStatus = 'ON_DELIVERY';
    assignedRider.currentDeliveryOrderId = order._id;
    await assignedRider.save();

    if (actorUserId) {
      await AuditLogModel.create({
        actorUserId,
        businessId,
        outletId,
        action: 'DELIVERY_AUTO_ASSIGNED',
        entityType: 'Order',
        entityId: order._id.toString(),
        after: { orderNumber: order.orderNumber, riderName: assignedRider.name },
      });
    }

    return {
      order,
      rider: {
        id: assignedRider._id,
        name: assignedRider.name,
        phone: assignedRider.phone,
      },
    };
  }

  /**
   * Manually assign order to a specific rider
   */
  public static async assignDelivery(
    orderId: string,
    deliveryPartnerId: string,
    businessId: string,
    outletId: string,
    actorUserId?: string
  ) {
    const order = await OrderModel.findOne({
      _id: new mongoose.Types.ObjectId(orderId),
      businessId: new mongoose.Types.ObjectId(businessId),
      outletId: new mongoose.Types.ObjectId(outletId),
    });
    if (!order) {
      throw new NotFoundError('Delivery order not found');
    }

    const rider = await UserModel.findOne({
      _id: new mongoose.Types.ObjectId(deliveryPartnerId),
      businessId: new mongoose.Types.ObjectId(businessId),
      role: UserRole.DELIVERY_BOY,
      status: 'ACTIVE',
    });

    if (!rider) {
      throw new NotFoundError('Delivery boy not found or inactive');
    }

    order.deliveryPartnerId = rider._id;
    order.deliveryPartnerName = rider.name;
    order.deliveryPartnerPhone = rider.phone;
    order.deliveryStatus = DeliveryStatus.ASSIGNED;
    order.deliveryAssignedAt = new Date();
    await order.save();

    rider.deliveryStatus = 'ON_DELIVERY';
    rider.currentDeliveryOrderId = order._id;
    await rider.save();

    if (actorUserId) {
      await AuditLogModel.create({
        actorUserId,
        businessId,
        outletId,
        action: 'DELIVERY_ASSIGNED',
        entityType: 'Order',
        entityId: order._id.toString(),
        after: { orderNumber: order.orderNumber, riderName: rider.name },
      });
    }

    return { order, rider };
  }

  /**
   * For Delivery Boy mobile view: get his assigned orders (active + today's completed)
   */
  public static async getMyAssignedOrders(deliveryPartnerId: string) {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const orders = await OrderModel.find({
      deliveryPartnerId: new mongoose.Types.ObjectId(deliveryPartnerId),
      $or: [
        { deliveryStatus: { $in: [DeliveryStatus.ASSIGNED, DeliveryStatus.OUT_FOR_DELIVERY] } },
        {
          deliveryStatus: DeliveryStatus.DELIVERED,
          deliveryCompletedAt: { $gte: todayStart },
        },
      ],
    }).sort({ createdAt: -1 });

    return orders;
  }

  /**
   * Update delivery progress: OUT_FOR_DELIVERY or DELIVERED
   */
  public static async updateDeliveryStatus(
    orderId: string,
    newStatus: DeliveryStatus,
    actorUserId: string,
    notes?: string
  ) {
    const order = await OrderModel.findById(orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    order.deliveryStatus = newStatus;

    if (newStatus === DeliveryStatus.OUT_FOR_DELIVERY) {
      order.deliveryDispatchedAt = new Date();
    } else if (newStatus === DeliveryStatus.DELIVERED) {
      order.deliveryCompletedAt = new Date();
      order.status = OrderStatus.PAID; // Order fulfilled & paid

      // Release rider back to AVAILABLE & increment deliveries count
      if (order.deliveryPartnerId) {
        const rider = await UserModel.findById(order.deliveryPartnerId);
        if (rider) {
          rider.deliveryStatus = 'AVAILABLE';
          rider.totalDeliveriesCompleted = (rider.totalDeliveriesCompleted || 0) + 1;
          rider.currentDeliveryOrderId = undefined;
          await rider.save();
        }
      }
    } else if (newStatus === DeliveryStatus.CANCELLED) {
      if (order.deliveryPartnerId) {
        const rider = await UserModel.findById(order.deliveryPartnerId);
        if (rider && rider.currentDeliveryOrderId?.toString() === order._id.toString()) {
          rider.deliveryStatus = 'AVAILABLE';
          rider.currentDeliveryOrderId = undefined;
          await rider.save();
        }
      }
    }

    if (notes) {
      order.notes = order.notes ? `${order.notes} | Note: ${notes}` : notes;
    }

    await order.save();

    await AuditLogModel.create({
      actorUserId,
      businessId: order.businessId,
      outletId: order.outletId,
      action: `DELIVERY_${newStatus}`,
      entityType: 'Order',
      entityId: order._id.toString(),
      after: { orderNumber: order.orderNumber, status: newStatus },
    });

    return order;
  }

  /**
   * Delivery Boy toggles availability (At Restaurant vs Offline)
   */
  public static async toggleRiderAvailability(
    riderId: string,
    newStatus: DeliveryPartnerStatus
  ) {
    const rider = await UserModel.findById(riderId);
    if (!rider) {
      throw new NotFoundError('Rider not found');
    }

    if (rider.deliveryStatus === 'ON_DELIVERY' && newStatus === 'OFFLINE') {
      throw new BusinessRuleError('Cannot go offline while currently out on a delivery!');
    }

    rider.deliveryStatus = newStatus;
    await rider.save();

    return {
      id: rider._id,
      name: rider.name,
      deliveryStatus: rider.deliveryStatus,
    };
  }
}
