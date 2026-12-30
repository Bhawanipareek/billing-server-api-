import { PlanModel, IPlan } from '../../models/Plan.js';
import { BusinessModel } from '../../models/Business.js';
import { AuditLogModel } from '../../models/AuditLog.js';
import { NotFoundError, ConflictError, BusinessRuleError } from '@hotel-pos/utils';

export interface CreatePlanData {
  name: string;
  code: string;
  description?: string;
  price: number;
  billingCycle?: 'MONTHLY' | 'ANNUAL';
  maxOutlets: number;
  maxStaff: number;
  features?: string[];
  isActive?: boolean;
}

export class PlanService {
  public static async getAllPlans(includeInactive = false): Promise<IPlan[]> {
    const filter = includeInactive ? {} : { isActive: true };
    let plans = await PlanModel.find(filter).sort({ price: 1 });

    // Auto-seed defaults if database is fresh
    if (plans.length === 0) {
      await this.seedDefaults();
      plans = await PlanModel.find(filter).sort({ price: 1 });
    }

    return plans;
  }

  public static async getPlanById(id: string): Promise<IPlan> {
    const plan = await PlanModel.findById(id);
    if (!plan) {
      throw new NotFoundError('Subscription Plan not found');
    }
    return plan;
  }

  public static async createPlan(data: CreatePlanData, actorUserId: string): Promise<IPlan> {
    const existing = await PlanModel.findOne({ code: data.code.toUpperCase() });
    if (existing) {
      throw new ConflictError(`Plan code '${data.code.toUpperCase()}' already exists`);
    }

    const plan = await PlanModel.create({
      name: data.name,
      code: data.code.toUpperCase(),
      description: data.description,
      price: Number(data.price),
      billingCycle: data.billingCycle || 'MONTHLY',
      maxOutlets: Number(data.maxOutlets) || 1,
      maxStaff: Number(data.maxStaff) || 5,
      features: data.features || ['POS_BILLING', 'TABLE_MANAGEMENT', 'MENU_CATALOG'],
      isActive: data.isActive !== undefined ? data.isActive : true,
    });

    await AuditLogModel.create({
      actorUserId,
      action: 'PLAN_CREATED',
      entityType: 'Plan',
      entityId: plan._id.toString(),
      after: plan.toObject(),
    });

    return plan;
  }

  public static async updatePlan(id: string, data: Partial<CreatePlanData>, actorUserId: string): Promise<IPlan> {
    const plan = await PlanModel.findById(id);
    if (!plan) {
      throw new NotFoundError('Subscription Plan not found');
    }

    const before = plan.toObject();
    if (data.name) plan.name = data.name;
    if (data.code) plan.code = data.code.toUpperCase();
    if (data.description !== undefined) plan.description = data.description;
    if (data.price !== undefined) plan.price = Number(data.price);
    if (data.billingCycle) plan.billingCycle = data.billingCycle;
    if (data.maxOutlets !== undefined) plan.maxOutlets = Number(data.maxOutlets);
    if (data.maxStaff !== undefined) plan.maxStaff = Number(data.maxStaff);
    if (data.features) plan.features = data.features;
    if (data.isActive !== undefined) plan.isActive = data.isActive;

    await plan.save();

    await AuditLogModel.create({
      actorUserId,
      action: 'PLAN_UPDATED',
      entityType: 'Plan',
      entityId: plan._id.toString(),
      before,
      after: plan.toObject(),
    });

    return plan;
  }

  public static async deletePlan(id: string, actorUserId: string, permanent = false): Promise<{ deleted: boolean; deactivated: boolean; plan: IPlan }> {
    const plan = await PlanModel.findById(id);
    if (!plan) {
      throw new NotFoundError('Subscription Plan not found');
    }

    if (permanent) {
      // Check if any businesses are currently using this plan
      const linkedBusinesses = await BusinessModel.countDocuments({ 'subscription.plan': plan.code });
      if (linkedBusinesses > 0) {
        throw new BusinessRuleError(
          `Cannot delete plan "${plan.name}" because ${linkedBusinesses} restaurant business(es) are currently subscribed to it. Please reassign those businesses to another plan first, or deactivate this plan instead.`
        );
      }

      await PlanModel.findByIdAndDelete(id);

      await AuditLogModel.create({
        actorUserId,
        action: 'PLAN_DELETED',
        entityType: 'Plan',
        entityId: id,
        before: plan.toObject(),
      });

      return { deleted: true, deactivated: false, plan };
    } else {
      plan.isActive = false;
      await plan.save();

      await AuditLogModel.create({
        actorUserId,
        action: 'PLAN_DEACTIVATED',
        entityType: 'Plan',
        entityId: plan._id.toString(),
        before: plan.toObject(),
      });

      return { deleted: false, deactivated: true, plan };
    }
  }

  public static async seedDefaults(): Promise<void> {
    const defaults = [
      {
        name: 'Starter Plan (स्टार्टर)',
        code: 'STARTER',
        description: 'Single outlet setup for small cafes, kiosks & quick-service food outlets.',
        price: 2999,
        billingCycle: 'MONTHLY' as const,
        maxOutlets: 1,
        maxStaff: 5,
        features: ['POS_BILLING', 'TABLE_MANAGEMENT', 'MENU_CATALOG', 'BASIC_REPORTS', 'CUSTOMER_CRM'],
        isActive: true,
      },
      {
        name: 'Growth Pro (ग्रोथ प्रो)',
        code: 'PRO',
        description: 'Multi-outlet setup for growing casual & fine-dining restaurants and hotels.',
        price: 5999,
        billingCycle: 'MONTHLY' as const,
        maxOutlets: 5,
        maxStaff: 25,
        features: [
          'POS_BILLING',
          'TABLE_MANAGEMENT',
          'MENU_CATALOG',
          'QR_ORDERING',
          'TABLET_ORDERING',
          'AUTO_INVENTORY',
          'KOT_KDS',
          'CUSTOMER_CRM',
          'HOTEL_ROOMS',
          'ADVANCED_REPORTS',
        ],
        isActive: true,
      },
      {
        name: 'Enterprise Elite (एंटरप्राइज)',
        code: 'ENTERPRISE',
        description: 'Unlimited outlets, resort chains, multi-property hotels and franchise brands.',
        price: 12999,
        billingCycle: 'MONTHLY' as const,
        maxOutlets: 999,
        maxStaff: 999,
        features: [
          'POS_BILLING',
          'TABLE_MANAGEMENT',
          'MENU_CATALOG',
          'QR_ORDERING',
          'TABLET_ORDERING',
          'AUTO_INVENTORY',
          'KOT_KDS',
          'CUSTOMER_CRM',
          'HOTEL_ROOMS',
          'ADVANCED_REPORTS',
          'MULTI_BRANCH_ANALYTICS',
          'AUDIT_LOGS',
          'PRIORITY_SUPPORT',
        ],
        isActive: true,
      },
    ];

    for (const d of defaults) {
      await PlanModel.findOneAndUpdate({ code: d.code }, d, { upsert: true });
    }
  }
}
