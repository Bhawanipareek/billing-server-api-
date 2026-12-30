import { CLOUDINARY_ROOT_FOLDER, getCloudinaryClient } from '../../config/cloudinary.js';

export class UploadService {
  public static async uploadImage(
    fileData: string,
    folder = `${CLOUDINARY_ROOT_FOLDER}/uploads`,
    options?: { publicId?: string; overwrite?: boolean }
  ): Promise<{ url: string; publicId: string }> {
    if (!fileData) {
      throw new Error('No image file data provided');
    }

    const cloudinary = getCloudinaryClient();
    const cleanFolder = folder.replace(/^\/+|\/+$/g, '') || `${CLOUDINARY_ROOT_FOLDER}/uploads`;

    const uploadOptions: Record<string, any> = {
      folder: cleanFolder,
      resource_type: 'image',
    };

    if (options?.publicId) {
      uploadOptions.public_id = options.publicId;
    }
    if (options?.overwrite !== undefined) {
      uploadOptions.overwrite = options.overwrite;
    }

    const result = await cloudinary.uploader.upload(fileData, uploadOptions);
    if (!result?.secure_url) {
      throw new Error('Failed to upload image to Cloudinary');
    }

    return {
      url: result.secure_url,
      publicId: result.public_id,
    };
  }
}
