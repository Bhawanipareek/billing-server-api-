import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load backend environment variables from services/api/.env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function verifyCloudinary() {
  const { isCloudinaryConfigured, getCloudinaryConfigStatus, getCloudinaryClient } = await import(
    '../config/cloudinary.js'
  );

  if (!isCloudinaryConfigured()) {
    console.error('Cloudinary credentials are not configured.');
    console.error('Please update your backend environment variables.');
    process.exit(1);
  }

  const status = getCloudinaryConfigStatus();
  console.log('Cloudinary configuration loaded successfully.');
  console.log(
    `Cloud Name: ${status.cloudName} | Root Folder: ${status.rootFolder} | API Secret Configured: ${status.apiSecretConfigured}`
  );

  try {
    const client = getCloudinaryClient();
    const result = await client.api.ping();
    if (result && result.status === 'ok') {
      console.log('Cloudinary connection verified successfully.');
      process.exit(0);
    }
    console.error('Cloudinary ping returned unexpected response:', result);
    process.exit(1);
  } catch (err: any) {
    const message = err?.error?.message || err?.message || 'Unknown Cloudinary verification error';
    console.error(`Cloudinary connection verification failed: ${message}`);
    process.exit(1);
  }
}

verifyCloudinary();
