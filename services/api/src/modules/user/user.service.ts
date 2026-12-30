import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { NotFoundError, ConflictError, AuthorizationError } from '@hotel-pos/utils';
import { CreateUserInput, UpdateUserInput } from '@hotel-pos/validation';
import { UserRole } from '@hotel-pos/shared-types';
import { UserModel, MasterUserModel } from '../../models/User.js';
import { BusinessModel } from '../../models/Business.js';
import { PlanModel } from '../../models/Plan.js';
import { AuditLogModel } from '../../models/AuditLog.js';
import { runWithTenantContext } from '../../db/tenant-manager.js';

export class UserService {
  public static async createUser(data: CreateUserInput, actorUserId: string, actorRole: UserRole, actorBusinessId?: string) {
    // Permission checks on role assignment
    if (data.role === UserRole.SUPER_ADMIN && actorRole !== UserRole.SUPER_ADMIN) {
      throw new AuthorizationError('Only existing Super Admins can create another Super Admin');
    }
    if (data.role === UserRole.BUSINESS_OWNER && actorRole !== UserRole.SUPER_ADMIN) {
      throw new AuthorizationError('Only Super Admin can assign Business Owner role');
    }

    const businessId = data.businessId || actorBusinessId;
    if (data.role !== UserRole.SUPER_ADMIN && !businessId) {
      throw new AuthorizationError('Business ID is required for staff members');
    }

    if (actorRole !== UserRole.SUPER_ADMIN && businessId !== actorBusinessId) {
      throw new AuthorizationError('Cannot create staff for another business');
    }

    // Enforce Staff / Worker limit
    if (businessId && data.role !== UserRole.SUPER_ADMIN && data.role !== UserRole.BUSINESS_OWNER && actorRole !== UserRole.SUPER_ADMIN) {
      const business = await BusinessModel.findById(businessId);
      if (business) {
        let allowedMaxStaff = business.subscription?.maxStaff;
        if (!allowedMaxStaff) {
          const planDoc = await PlanModel.findOne({ code: (business.subscription?.plan || 'STANDARD').toUpperCase() });
          if (planDoc) allowedMaxStaff = planDoc.maxStaff;
        }
        allowedMaxStaff = allowedMaxStaff || 5;
        const currentStaffCount = await MasterUserModel.countDocuments({
          businessId: business._id,
          role: { $nin: [UserRole.SUPER_ADMIN, UserRole.BUSINESS_OWNER] },
          deletedAt: null,
          status: 'ACTIVE',
        });
        if (currentStaffCount >= allowedMaxStaff) {
          throw new ConflictError(`Aap ki maximum staff limit khatam ho gayi hai (Adhiktam: ${allowedMaxStaff} staff). Naya staff create karne ke liye kripya Super Admin se sampark karein ya apna subscription plan upgrade karein.`);
        }
      }
    }

    let cleanUsername = (data.username || data.email?.split('@')[0] || '').toLowerCase().trim();
    if (!cleanUsername || cleanUsername.length < 3) {
      throw new ConflictError('Username must be at least 3 characters');
    }
    const cleanEmail = data.email.toLowerCase().trim();

    const existingUsername = await MasterUserModel.findOne({ username: cleanUsername });
    if (existingUsername) {
      throw new ConflictError(`A user with username "${cleanUsername}" already exists. Please choose a different username.`);
    }
    const existingEmail = await MasterUserModel.findOne({ email: cleanEmail });
    if (existingEmail) {
      throw new ConflictError(`A user with email "${cleanEmail}" already exists.`);
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    const user = await MasterUserModel.create({
      businessId: businessId ? new mongoose.Types.ObjectId(businessId) : undefined,
      outletIds: data.outletIds.map((id) => new mongoose.Types.ObjectId(id)),
      username: cleanUsername,
      name: data.name,
      email: data.email.toLowerCase(),
      phone: data.phone,
      passwordHash,
      role: data.role,
      customPermissions: data.customPermissions || [],
      status: 'ACTIVE',
    });

    await AuditLogModel.create({
      actorUserId,
      businessId: user.businessId,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: user._id.toString(),
      after: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        outletIds: user.outletIds,
      },
    });

    const userObj = user.toObject();
    delete (userObj as any).passwordHash;
    return userObj;
  }

  public static async getUsers(businessId?: string, outletId?: string, actorRole?: UserRole, actorBusinessId?: string) {
    const targetBusinessId = actorRole !== UserRole.SUPER_ADMIN ? actorBusinessId : (businessId || actorBusinessId);
    const query: any = {};
    if (targetBusinessId) {
      query.businessId = targetBusinessId;
    }
    if (outletId) {
      query.outletIds = outletId;
    }

    if (targetBusinessId) {
      return runWithTenantContext(targetBusinessId, () =>
        UserModel.find(query).select('-passwordHash').sort({ createdAt: -1 })
      );
    }

    return MasterUserModel.find(query).select('-passwordHash').sort({ createdAt: -1 });
  }

  public static async getUserById(userId: string, actorRole?: UserRole, actorBusinessId?: string) {
    const user = await MasterUserModel.findById(userId).select('-passwordHash');
    if (!user) {
      throw new NotFoundError('User not found');
    }

    if (actorRole !== UserRole.SUPER_ADMIN && actorBusinessId && user.businessId?.toString() !== actorBusinessId) {
      throw new AuthorizationError('You do not have access to this user');
    }

    return user;
  }

  public static async updateUser(userId: string, data: UpdateUserInput, actorUserId: string, actorRole?: UserRole, actorBusinessId?: string) {
    const user = await MasterUserModel.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    if (actorRole !== UserRole.SUPER_ADMIN && actorBusinessId && user.businessId?.toString() !== actorBusinessId) {
      throw new AuthorizationError('You cannot modify this user');
    }

    const before = user.toObject();
    delete (before as any).passwordHash;

    if (data.name) user.name = data.name;
    if (data.phone) user.phone = data.phone;
    if (data.email) {
      const cleanEmail = data.email.toLowerCase().trim();
      if (cleanEmail !== user.email) {
        const existingEmail = await MasterUserModel.findOne({ email: cleanEmail, _id: { $ne: user._id } });
        if (existingEmail) {
          throw new ConflictError(`Email "${cleanEmail}" is already registered by another user`);
        }
        user.email = cleanEmail;
      }
    }
    if (data.username) {
      const cleanUsername = data.username.toLowerCase().trim();
      if (cleanUsername !== user.username) {
        const existingUsername = await MasterUserModel.findOne({ username: cleanUsername, _id: { $ne: user._id } });
        if (existingUsername) {
          throw new ConflictError(`Username "${cleanUsername}" is already taken`);
        }
        user.username = cleanUsername;
      }
    }
    if (data.role && (actorRole === UserRole.SUPER_ADMIN || actorRole === UserRole.BUSINESS_OWNER || actorRole === UserRole.OUTLET_MANAGER)) {
      if (data.role === UserRole.SUPER_ADMIN && actorRole !== UserRole.SUPER_ADMIN) {
        throw new AuthorizationError('Only Super Admin can assign Super Admin role');
      }
      if (data.role === UserRole.BUSINESS_OWNER && actorRole !== UserRole.SUPER_ADMIN) {
        throw new AuthorizationError('Only Super Admin can assign Business Owner role');
      }
      user.role = data.role;
    }
    if (data.outletIds) {
      user.outletIds = data.outletIds.map((id) => new mongoose.Types.ObjectId(id));
    }
    if (data.customPermissions) user.customPermissions = data.customPermissions;
    if (data.status) user.status = data.status;
    if (data.password && data.password.trim().length > 0) {
      user.passwordHash = await bcrypt.hash(data.password.trim(), 10);
    }

    await user.save();

    if (user.businessId) {
      runWithTenantContext(user.businessId.toString(), async () => {
        const tenantUser = await UserModel.findById(user._id);
        if (tenantUser) {
          Object.assign(tenantUser, {
            name: user.name,
            phone: user.phone,
            email: user.email,
            username: user.username,
            role: user.role,
            outletIds: user.outletIds,
            customPermissions: user.customPermissions,
            status: user.status,
            passwordHash: user.passwordHash,
          });
          await tenantUser.save();
        } else {
          await UserModel.create({
            _id: user._id,
            businessId: user.businessId,
            outletIds: user.outletIds,
            username: user.username,
            name: user.name,
            email: user.email,
            phone: user.phone,
            passwordHash: user.passwordHash,
            role: user.role,
            customPermissions: user.customPermissions,
            status: user.status,
          });
        }
      }).catch(() => {});
    }

    await AuditLogModel.create({
      actorUserId,
      businessId: user.businessId,
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: user._id.toString(),
      before,
      after: {
        name: user.name,
        email: user.email,
        username: user.username,
        role: user.role,
        status: user.status,
      },
    });

    const userObj = user.toObject();
    delete (userObj as any).passwordHash;
    return userObj;
  }

  public static async deleteUser(userId: string, actorUserId: string, actorRole?: UserRole, actorBusinessId?: string) {
    if (userId === actorUserId) {
      throw new ConflictError('Aap apna khud ka account delete nahi kar sakte');
    }

    const user = await MasterUserModel.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    if (user.role === UserRole.SUPER_ADMIN && actorRole !== UserRole.SUPER_ADMIN) {
      throw new AuthorizationError('Super Admin ko delete karne ki anumati nahi hai');
    }

    if (actorRole !== UserRole.SUPER_ADMIN && actorBusinessId && user.businessId?.toString() !== actorBusinessId) {
      throw new AuthorizationError('Aap doosre business ke staff ko delete nahi kar sakte');
    }

    const before = user.toObject();
    delete (before as any).passwordHash;

    await MasterUserModel.findByIdAndDelete(userId);

    if (user.businessId) {
      runWithTenantContext(user.businessId.toString(), () =>
        UserModel.findByIdAndDelete(userId)
      ).catch(() => {});
    }

    await AuditLogModel.create({
      actorUserId,
      businessId: user.businessId,
      action: 'USER_DELETED',
      entityType: 'User',
      entityId: user._id.toString(),
      before,
    });

    return { success: true, message: 'User deleted successfully' };
  }
}

