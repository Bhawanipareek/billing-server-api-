import mongoose from 'mongoose';
import { NotFoundError, ConflictError, AuthorizationError } from '@hotel-pos/utils';
import { CreateOutletInput, UpdateOutletInput } from '@hotel-pos/validation';
import { UserRole, OutletStatus } from '@hotel-pos/shared-types';
import { OutletModel } from '../../models/Outlet.js';
import { BusinessModel } from '../../models/Business.js';
import { PlanModel } from '../../models/Plan.js';
import { UserModel, MasterUserModel } from '../../models/User.js';
import { AuditLogModel } from '../../models/AuditLog.js';
import { runWithTenantContext, tenantContextStorage } from '../../db/tenant-manager.js';

export class OutletService {
  public static async createOutlet(data: CreateOutletInput, actorUserId: string, actorBusinessId?: string, actorRole?: UserRole): Promise<any> {
    if (data.businessId && tenantContextStorage.getStore()?.businessId !== data.businessId) {
      return runWithTenantContext(data.businessId, () =>
        this.createOutlet(data, actorUserId, actorBusinessId, actorRole)
      );
    }
    // Check business permission
    if (actorRole !== UserRole.SUPER_ADMIN && actorBusinessId !== data.businessId) {
      throw new AuthorizationError('You cannot create an outlet for another business');
    }

    const business = await BusinessModel.findById(data.businessId);
    if (!business) {
      throw new NotFoundError('Business not found');
    }

    // Check outlet limit for non-superadmin
    if (actorRole !== UserRole.SUPER_ADMIN) {
      let allowedMaxOutlets = business.subscription?.maxOutlets;
      if (!allowedMaxOutlets) {
        const planDoc = await PlanModel.findOne({ code: (business.subscription?.plan || 'STANDARD').toUpperCase() });
        if (planDoc) allowedMaxOutlets = planDoc.maxOutlets;
      }
      allowedMaxOutlets = allowedMaxOutlets || 1;
      const currentCount = await OutletModel.countDocuments({
        businessId: data.businessId,
        status: { $ne: OutletStatus.INACTIVE },
      });
      if (currentCount >= allowedMaxOutlets) {
        throw new ConflictError(`Aap ki maximum outlet limit khatam ho gayi hai (Adhiktam: ${allowedMaxOutlets} outlet). Naya outlet create karne ke liye kripya Super Admin se sampark karein ya apna subscription plan upgrade karein.`);
      }
    }

    const existingCode = await OutletModel.findOne({
      businessId: data.businessId,
      code: data.code.toUpperCase(),
    });
    if (existingCode) {
      throw new ConflictError(`Outlet code '${data.code.toUpperCase()}' is already taken in this business`);
    }

    const outlet = await OutletModel.create({
      businessId: data.businessId,
      name: data.name,
      code: data.code.toUpperCase(),
      type: data.type,
      logoUrl: data.logoUrl,
      address: data.address,
      phone: data.phone,
      email: data.email.toLowerCase(),
      timezone: data.timezone,
      currency: data.currency,
      taxSettings: data.taxSettings,
      invoiceSettings: data.invoiceSettings,
    });

    await AuditLogModel.create({
      actorUserId,
      businessId: business._id,
      outletId: outlet._id,
      action: 'OUTLET_CREATED',
      entityType: 'Outlet',
      entityId: outlet._id.toString(),
      after: outlet.toObject(),
    });

    return outlet;
  }

  public static async getOutlets(businessId?: string, actorBusinessId?: string, isSuperAdmin = false): Promise<any> {
    if (!isSuperAdmin && (!businessId || actorBusinessId !== businessId)) {
      throw new AuthorizationError('You cannot access outlets belonging to another business');
    }

    const filter = businessId ? { businessId } : {};
    return OutletModel.find(filter).sort({ createdAt: -1 });
  }

  public static async getOutletById(outletId: string, actorBusinessId?: string, isSuperAdmin = false) {
    const outlet = await OutletModel.findById(outletId);
    if (!outlet) {
      throw new NotFoundError('Outlet not found');
    }

    if (!isSuperAdmin && actorBusinessId && outlet.businessId.toString() !== actorBusinessId) {
      throw new AuthorizationError('You cannot access this outlet');
    }

    return outlet;
  }

  public static async updateOutlet(outletId: string, data: UpdateOutletInput, actorUserId: string, actorBusinessId?: string, isSuperAdmin = false) {
    const outlet = await OutletModel.findById(outletId);
    if (!outlet) {
      throw new NotFoundError('Outlet not found');
    }

    if (!isSuperAdmin && actorBusinessId && outlet.businessId.toString() !== actorBusinessId) {
      throw new AuthorizationError('You cannot modify this outlet');
    }

    const before = outlet.toObject();
    Object.assign(outlet, data);
    if (data.code) {
      outlet.code = data.code.toUpperCase();
    }
    if (data.billingLimits) {
      outlet.billingLimits = {
        daily: Number(data.billingLimits.daily) || 0,
        monthly: Number(data.billingLimits.monthly) || 0,
        yearly: Number(data.billingLimits.yearly) || 0,
      };
    }
    await outlet.save();

    await AuditLogModel.create({
      actorUserId,
      businessId: outlet.businessId,
      outletId: outlet._id,
      action: 'OUTLET_UPDATED',
      entityType: 'Outlet',
      entityId: outlet._id.toString(),
      before,
      after: outlet.toObject(),
    });

    return outlet;
  }

  public static async deleteOutlet(outletId: string, actorUserId: string, actorBusinessId?: string, isSuperAdmin = false) {
    const outlet = await OutletModel.findById(outletId);
    if (!outlet) {
      throw new NotFoundError('Outlet not found');
    }

    if (!isSuperAdmin && actorBusinessId && outlet.businessId.toString() !== actorBusinessId) {
      throw new AuthorizationError('You cannot delete this outlet');
    }

    // Safety: ensure business has at least one outlet remaining
    const totalOutlets = await OutletModel.countDocuments({ businessId: outlet.businessId });
    if (totalOutlets <= 1) {
      throw new ConflictError('Aap business ka aakhri (last) outlet delete nahi kar sakte. Kam se kam ek outlet hona anivarya hai.');
    }

    const before = outlet.toObject();
    await OutletModel.findByIdAndDelete(outletId);

    // Remove this outlet from all users assigned to it
    await Promise.all([
      UserModel.updateMany(
        { businessId: outlet.businessId, outletIds: outlet._id },
        { $pull: { outletIds: outlet._id } }
      ),
      MasterUserModel.updateMany(
        { businessId: outlet.businessId, outletIds: outlet._id },
        { $pull: { outletIds: outlet._id } }
      ),
    ]);

    await AuditLogModel.create({
      actorUserId,
      businessId: outlet.businessId,
      outletId: outlet._id,
      action: 'OUTLET_DELETED',
      entityType: 'Outlet',
      entityId: outlet._id.toString(),
      before,
    });

    return { success: true, message: 'Outlet deleted successfully' };
  }
}
