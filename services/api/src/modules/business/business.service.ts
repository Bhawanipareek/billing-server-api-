import { NotFoundError, ConflictError, AuthorizationError } from '@hotel-pos/utils';
import { CreateBusinessInput, UpdateBusinessInput } from '@hotel-pos/validation';
import { UserRole, OutletStatus } from '@hotel-pos/shared-types';
import { BusinessModel, IBusiness } from '../../models/Business.js';
import { PlanModel } from '../../models/Plan.js';
import { OutletModel } from '../../models/Outlet.js';
import { UserModel, MasterUserModel } from '../../models/User.js';
import { runWithTenantContext } from '../../db/tenant-manager.js';
import { getSupabaseClient } from '../../db/supabase.js';
import { MODEL_TABLE_MAP } from '../../db/supabase-model.js';
import { AuditLogModel } from '../../models/AuditLog.js';

export class BusinessService {
  public static async createBusiness(data: CreateBusinessInput, actorUserId: string) {
    const existing = await BusinessModel.findOne({ contactEmail: data.contactEmail.toLowerCase() });
    if (existing) {
      throw new ConflictError('A business with this contact email already exists');
    }

    let initialFeatures: string[] = [];
    let planMaxOutlets = 1;
    let planMaxStaff = 5;
    try {
      const planCode = (data.subscriptionPlan || 'STANDARD').toUpperCase();
      const planDoc = await PlanModel.findOne({ code: planCode });
      if (planDoc) {
        if (planDoc.features && planDoc.features.length > 0) {
          initialFeatures = planDoc.features;
        }
        if (planDoc.maxOutlets) planMaxOutlets = planDoc.maxOutlets;
        if (planDoc.maxStaff) planMaxStaff = planDoc.maxStaff;
      }
    } catch (_) {}

    const business = await BusinessModel.create({
      name: data.name,
      legalName: data.legalName,
      logoUrl: data.logoUrl,
      taxIdentifier: data.taxIdentifier,
      contactEmail: data.contactEmail.toLowerCase(),
      contactPhone: data.contactPhone,
      subscription: {
        plan: data.subscriptionPlan || 'STANDARD',
        status: 'ACTIVE',
        features: initialFeatures,
        maxOutlets: (data as any).maxOutlets !== undefined ? (data as any).maxOutlets : planMaxOutlets,
        maxStaff: (data as any).maxStaff !== undefined ? (data as any).maxStaff : planMaxStaff,
      },
    });

    await AuditLogModel.create({
      actorUserId,
      businessId: business._id,
      action: 'BUSINESS_CREATED',
      entityType: 'Business',
      entityId: business._id.toString(),
      after: business.toObject(),
    });

    return business;
  }

  public static async getAllBusinesses(filter: { search?: string; status?: string } = {}) {
    const query: any = {};
    if (filter.status) {
      query.status = filter.status;
    }
    if (filter.search) {
      query.$or = [
        { name: { $regex: filter.search, $options: 'i' } },
        { contactEmail: { $regex: filter.search, $options: 'i' } },
      ];
    }

    const businesses = await BusinessModel.find(query).sort({ createdAt: -1 });

    const enriched = await Promise.all(
      businesses.map(async (b) => {
        const bObj: any = b.toObject();
        const [outletsCount, staffCount] = await Promise.all([
          runWithTenantContext(b._id.toString(), () =>
            OutletModel.countDocuments({ businessId: b._id, status: { $ne: OutletStatus.INACTIVE } })
          ).catch(() => 0),
          MasterUserModel.countDocuments({
            businessId: b._id,
            role: { $nin: [UserRole.SUPER_ADMIN, UserRole.BUSINESS_OWNER] },
            deletedAt: null,
            status: 'ACTIVE',
          }),
        ]);
        bObj.activeOutletsCount = outletsCount;
        bObj.activeStaffCount = staffCount;
        return bObj;
      })
    );

    return enriched;
  }

  public static async getBusinessById(businessId: string) {
    const business = await BusinessModel.findById(businessId);
    if (!business) {
      throw new NotFoundError('Business not found');
    }
    const outlets = await runWithTenantContext(businessId, () =>
      OutletModel.find({ businessId: business._id })
    ).catch(() => []);
    const userCount = await MasterUserModel.countDocuments({ businessId: business._id });

    return {
      business,
      outlets,
      userCount,
    };
  }

  public static async updateBusiness(
    businessId: string,
    data: UpdateBusinessInput,
    actorUserId: string,
    actorRole?: UserRole,
    actorBusinessId?: string,
    isSuperAdmin = false
  ) {
    if (!isSuperAdmin && actorBusinessId && businessId !== actorBusinessId) {
      throw new AuthorizationError('You cannot modify another business');
    }

    // Protect subscription plan and quotas from non-superadmin alteration
    if (!isSuperAdmin) {
      delete (data as any).subscriptionPlan;
      delete (data as any).maxOutlets;
      delete (data as any).maxStaff;
      if (data.subscription) {
        delete (data.subscription as any).plan;
        delete (data.subscription as any).maxOutlets;
        delete (data.subscription as any).maxStaff;
        delete (data.subscription as any).features;
      }
    }

    const business = await BusinessModel.findById(businessId);
    if (!business) {
      throw new NotFoundError('Business not found');
    }

    const before = business.toObject();

    // Prepare subscription update
    const subUpdate: any = data.subscription ? { ...data.subscription } : {};
    if (data.subscriptionPlan) {
      subUpdate.plan = data.subscriptionPlan;
    }
    if (data.maxOutlets !== undefined) {
      subUpdate.maxOutlets = data.maxOutlets;
    }
    if (data.maxStaff !== undefined) {
      subUpdate.maxStaff = data.maxStaff;
    }

    // If plan is set or updated and features are not provided at all, fetch default features from Plan
    if (subUpdate.plan) {
      try {
        const planDoc = await PlanModel.findOne({ code: subUpdate.plan.toUpperCase() });
        if (planDoc) {
          if (subUpdate.features === undefined && planDoc.features && planDoc.features.length > 0) {
            subUpdate.features = planDoc.features;
          }
          if (subUpdate.maxOutlets === undefined && planDoc.maxOutlets !== undefined) {
            subUpdate.maxOutlets = planDoc.maxOutlets;
          }
          if (subUpdate.maxStaff === undefined && planDoc.maxStaff !== undefined) {
            subUpdate.maxStaff = planDoc.maxStaff;
          }
        }
      } catch (_) {}
    }

    if (Object.keys(subUpdate).length > 0) {
      business.subscription = {
        ...(business.subscription ? ((business.subscription as any).toObject ? (business.subscription as any).toObject() : business.subscription) : {}),
        ...subUpdate,
      };
      business.markModified('subscription');
    }

    const updateFields: any = { ...data };
    delete updateFields.subscription;
    delete updateFields.subscriptionPlan;
    delete updateFields.maxOutlets;
    delete updateFields.maxStaff;

    Object.assign(business, updateFields);
    await business.save();

    await AuditLogModel.create({
      actorUserId,
      businessId: business._id,
      action: 'BUSINESS_UPDATED',
      entityType: 'Business',
      entityId: business._id.toString(),
      before,
      after: business.toObject(),
    });

    return business;
  }

  public static async deleteBusiness(
    businessId: string,
    actorUserId: string,
    actorRole?: UserRole,
    actorBusinessId?: string,
    isSuperAdmin = false
  ) {
    if (!isSuperAdmin && actorBusinessId && businessId !== actorBusinessId) {
      throw new AuthorizationError('You cannot delete another business');
    }
    if (!isSuperAdmin && actorRole !== UserRole.BUSINESS_OWNER) {
      throw new AuthorizationError('Only Super Admin or Business Owner can delete this business');
    }

    const business = await BusinessModel.findById(businessId);
    if (!business) {
      throw new NotFoundError('Business not found');
    }

    const before = business.toObject();

    const supabase = getSupabaseClient();
    const tenantTables = Object.values(MODEL_TABLE_MAP).filter(
      (t) => t !== 'businesses' && t !== 'users' && t !== 'plans' && t !== 'platform_settings'
    );

    await Promise.all([
      BusinessModel.findByIdAndDelete(businessId),
      ...tenantTables.map((table) => supabase.from(table).delete().eq('business_id', businessId)),
      MasterUserModel.deleteMany({ businessId: business._id, role: { $ne: UserRole.SUPER_ADMIN } }),
    ]);

    await AuditLogModel.create({
      actorUserId,
      businessId: business._id,
      action: 'BUSINESS_DELETED',
      entityType: 'Business',
      entityId: business._id.toString(),
      before,
    });

    return { success: true, message: 'Business and associated outlets deleted successfully' };
  }
}
