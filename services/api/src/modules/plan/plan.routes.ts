import { Router, Request, Response, NextFunction } from 'express';
import { PlanController } from './plan.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { UserRole } from '@hotel-pos/shared-types';
import { AuthorizationError } from '@hotel-pos/utils';

const router = Router();

// Public endpoint for Landing Page to fetch active subscription plans
router.get('/public', PlanController.getPublic);

router.use(authenticate);

function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== UserRole.SUPER_ADMIN || req.user?.isImpersonated) {
    return next(new AuthorizationError('Only Super Admin can manage subscription plans'));
  }
  next();
}

router.get('/', PlanController.getAll);
router.get('/:id', PlanController.getById);
router.post('/', requireSuperAdmin, PlanController.create);
router.patch('/:id', requireSuperAdmin, PlanController.update);
router.delete('/:id', requireSuperAdmin, PlanController.delete);

export default router;
