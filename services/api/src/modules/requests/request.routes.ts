import { Router } from 'express';
import { RequestController } from './request.controller.js';
import { authenticate } from '../../middlewares/auth.js';

const router = Router();

// Public routes (no auth required)
router.post('/onboarding', RequestController.submitOnboarding);
router.post('/password-reset', RequestController.submitPasswordReset);

// Admin routes (requires authentication & Super Admin role checked in controller)
router.get('/onboarding', authenticate, RequestController.getOnboardingRequests);
router.patch('/onboarding/:id', authenticate, RequestController.updateOnboardingRequest);
router.delete('/onboarding/:id', authenticate, RequestController.deleteOnboardingRequest);

router.get('/password-reset', authenticate, RequestController.getPasswordResetRequests);
router.patch('/password-reset/:id/resolve', authenticate, RequestController.resolvePasswordResetRequest);
router.delete('/password-reset/:id', authenticate, RequestController.deletePasswordResetRequest);

export default router;
