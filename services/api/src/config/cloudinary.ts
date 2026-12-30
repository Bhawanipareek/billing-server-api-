import { v2 as cloudinary } from 'cloudinary';
import { config } from './index.js';

export const CLOUDINARY_ROOT_FOLDER = config.cloudinary.rootFolder || 'billing_server';

const PLACEHOLDER_VALUES = new Set([
  'your_cloud_name',
  'your_api_key',
  'your_api_secret',
]);

function getCredentials() {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || config.cloudinary.cloudName || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || config.cloudinary.apiKey || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || config.cloudinary.apiSecret || '').trim();
  const rootFolder = (process.env.CLOUDINARY_ROOT_FOLDER || config.cloudinary.rootFolder || 'billing_server').trim();

  return { cloudName, apiKey, apiSecret, rootFolder };
}

function isPresent(value: string): boolean {
  return Boolean(value) && !PLACEHOLDER_VALUES.has(value);
}

export function isCloudinaryConfigured(): boolean {
  const { cloudName, apiKey, apiSecret } = getCredentials();
  return isPresent(cloudName) && isPresent(apiKey) && isPresent(apiSecret);
}

export function getCloudinaryConfigStatus() {
  const { cloudName, apiKey, apiSecret, rootFolder } = getCredentials();
  return {
    configured: isPresent(cloudName) && isPresent(apiKey) && isPresent(apiSecret),
    cloudName: isPresent(cloudName) ? cloudName : null,
    apiKeyConfigured: isPresent(apiKey),
    apiSecretConfigured: isPresent(apiSecret),
    rootFolder,
  };
}

let configuredSignature = '';

export function getCloudinaryClient(): typeof cloudinary {
  if (!isCloudinaryConfigured()) {
    throw new Error(
      'Cloudinary credentials are not configured. Please update your backend environment variables.'
    );
  }

  const { cloudName, apiKey, apiSecret } = getCredentials();
  const nextSignature = `${cloudName}:${apiKey}:${apiSecret.length}`;

  if (configuredSignature !== nextSignature) {
    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
    configuredSignature = nextSignature;
  }

  return cloudinary;
}
