import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { OnboardingRequestModel } from '../../models/OnboardingRequest.js';
import { PasswordResetRequestModel } from '../../models/PasswordResetRequest.js';
import { UserModel, MasterUserModel } from '../../models/User.js';
import { runWithTenantContext } from '../../db/tenant-manager.js';
import { UserRole } from '@hotel-pos/shared-types';
import { ValidationError, AuthorizationError, NotFoundError } from '@hotel-pos/utils';

export class RequestController {
  // Public: Submit Onboarding Lead
  public static async submitOnboarding(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessName, ownerName, username, email, phone, city, estimatedOutlets, selectedPlan, message } = req.body;
      if (!businessName || !ownerName || !username || !email || !phone) {
        throw new ValidationError('Business name, owner name, username, email, and phone are required');
      }

      const cleanUsername = String(username).toLowerCase().trim();
      if (cleanUsername.length < 3 || cleanUsername.length > 30 || !/^[a-z0-9_.-]+$/.test(cleanUsername)) {
        throw new ValidationError('Username must be 3-30 characters (letters, numbers, _, -, .)');
      }

      const existingUser = await MasterUserModel.findOne({ username: cleanUsername });
      if (existingUser) {
        throw new ValidationError(`Username "${cleanUsername}" is already taken. Please choose another.`);
      }

      const existingReq = await OnboardingRequestModel.findOne({ username: cleanUsername, status: 'PENDING' });
      if (existingReq) {
        throw new ValidationError(`Username "${cleanUsername}" has already been requested. Please choose another.`);
      }

      const request = await OnboardingRequestModel.create({
        businessName,
        ownerName,
        username: cleanUsername,
        email: email.toLowerCase(),
        phone,
        city: city || '',
        estimatedOutlets: Number(estimatedOutlets) || 1,
        selectedPlan: selectedPlan || 'PRO',
        message: message || '',
        status: 'PENDING',
      });

      res.status(201).json({
        success: true,
        data: request,
        message: 'Onboarding request submitted successfully. Our team will review and get back to you.',
      });
    } catch (error) {
      next(error);
    }
  }

  // Public: Submit Forgot Password Reset Request
  public static async submitPasswordReset(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email, phone, businessName, designation, reason } = req.body;
      if (!email || !phone || !businessName || !designation) {
        throw new ValidationError('Email, phone, business name, and designation are required');
      }

      const request = await PasswordResetRequestModel.create({
        email: email.toLowerCase(),
        phone,
        businessName,
        designation,
        reason: reason || '',
        status: 'PENDING',
      });

      res.status(201).json({
        success: true,
        data: request,
        message: 'Password reset request submitted successfully. Super Admin will verify and reset your credentials.',
      });
    } catch (error) {
      next(error);
    }
  }

  // Admin: Get All Onboarding Requests
  public static async getOnboardingRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (req.user?.role !== UserRole.SUPER_ADMIN || req.user?.isImpersonated) {
        throw new AuthorizationError('Only Super Admin can view onboarding requests');
      }

      const requests = await OnboardingRequestModel.find().sort({ createdAt: -1 });
      res.status(200).json({
        success: true,
        data: requests,
        message: 'Onboarding requests retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  // Admin: Update Onboarding Request Status
  public static async updateOnboardingRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (req.user?.role !== UserRole.SUPER_ADMIN || req.user?.isImpersonated) {
        throw new AuthorizationError('Only Super Admin can update onboarding requests');
      }

      const { id } = req.params;
      const { status, adminNotes } = req.body;

      const request = await OnboardingRequestModel.findByIdAndUpdate(
        id,
        {
          ...(status ? { status } : {}),
          ...(adminNotes !== undefined ? { adminNotes } : {}),
        },
        { new: true }
      );

      if (!request) {
        throw new NotFoundError('Onboarding request not found');
      }

      res.status(200).json({
        success: true,
        data: request,
        message: 'Onboarding request updated successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  // Admin: Delete Onboarding Request
  public static async deleteOnboardingRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (req.user?.role !== UserRole.SUPER_ADMIN || req.user?.isImpersonated) {
        throw new AuthorizationError('Only Super Admin can delete onboarding requests');
      }

      const { id } = req.params;
      const request = await OnboardingRequestModel.findByIdAndDelete(id);
      if (!request) {
        throw new NotFoundError('Onboarding request not found');
      }

      res.status(200).json({
        success: true,
        message: 'Onboarding request deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  // Admin: Get All Password Reset Requests
  public static async getPasswordResetRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (req.user?.role !== UserRole.SUPER_ADMIN || req.user?.isImpersonated) {
        throw new AuthorizationError('Only Super Admin can view password reset requests');
      }

      const requests = await PasswordResetRequestModel.find().sort({ createdAt: -1 });
      res.status(200).json({
        success: true,
        data: requests,
        message: 'Password reset requests retrieved successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  // Admin: Resolve Password Reset Request (Optionally resets password directly)
  public static async resolvePasswordResetRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (req.user?.role !== UserRole.SUPER_ADMIN || req.user?.isImpersonated) {
        throw new AuthorizationError('Only Super Admin can resolve password reset requests');
      }

      const { id } = req.params;
      const { newPassword, resolutionNotes } = req.body;

      const resetReq = await PasswordResetRequestModel.findById(id);
      if (!resetReq) {
        throw new NotFoundError('Password reset request not found');
      }

      let userUpdated = false;
      if (newPassword && newPassword.trim().length > 0) {
        const passwordHash = await bcrypt.hash(newPassword, 10);
        const user = await MasterUserModel.findOneAndUpdate(
          { email: resetReq.email },
          { passwordHash },
          { new: true }
        );
        if (user) {
          userUpdated = true;
          if (user.businessId) {
            runWithTenantContext(user.businessId.toString(), () =>
              UserModel.findByIdAndUpdate(user._id, { passwordHash })
            ).catch(() => {});
          }
        }
      }

      resetReq.status = 'RESOLVED';
      resetReq.resolutionNotes = resolutionNotes || (userUpdated ? `Password reset to new password by Super Admin` : 'Resolved by Super Admin');
      resetReq.resolvedAt = new Date();
      await resetReq.save();

      res.status(200).json({
        success: true,
        data: resetReq,
        userUpdated,
        message: userUpdated
          ? `User password for ${resetReq.email} updated and request resolved successfully!`
          : 'Password reset request marked as resolved.',
      });
    } catch (error) {
      next(error);
    }
  }

  // Admin: Delete Password Reset Request
  public static async deletePasswordResetRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (req.user?.role !== UserRole.SUPER_ADMIN || req.user?.isImpersonated) {
        throw new AuthorizationError('Only Super Admin can delete password reset requests');
      }

      const { id } = req.params;
      const request = await PasswordResetRequestModel.findByIdAndDelete(id);
      if (!request) {
        throw new NotFoundError('Password reset request not found');
      }

      res.status(200).json({
        success: true,
        message: 'Password reset request deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}
