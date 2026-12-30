import { Request, Response, NextFunction } from 'express';
import { CLOUDINARY_ROOT_FOLDER } from '../../config/cloudinary.js';
import { UploadService } from './upload.service.js';

export class UploadController {
  public static async upload(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { file, folder } = req.body;
      if (!file) {
        res.status(400).json({
          success: false,
          error: { message: 'Image file data is required' },
        });
        return;
      }

      const rawFolder = typeof folder === 'string' ? folder.trim().replace(/^\/+|\/+$/g, '') : '';
      const cleanFolder = rawFolder
        .replace(/^pinakin-os\/?/i, '')
        .replace(new RegExp(`^${CLOUDINARY_ROOT_FOLDER}/?`, 'i'), '')
        .replace(/^\/+|\/+$/g, '');
      const targetFolder = cleanFolder
        ? `${CLOUDINARY_ROOT_FOLDER}/${cleanFolder}`
        : `${CLOUDINARY_ROOT_FOLDER}/uploads`;

      const result = await UploadService.uploadImage(file, targetFolder);

      res.status(200).json({
        success: true,
        data: result,
        url: result.url,
        message: 'Image uploaded successfully to Cloudinary',
      });
    } catch (error) {
      next(error);
    }
  }
}
