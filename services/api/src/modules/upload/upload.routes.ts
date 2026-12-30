import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import { UploadController } from './upload.controller.js';

const router = Router();

router.post('/', authenticate, UploadController.upload);

export default router;
