import dotenv from 'dotenv';
dotenv.config();

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '4000', 10),
  apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:4000/api/v1',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(','),
  supabase: {
    url: process.env.SUPABASE_URL || '',
    anonKey: process.env.SUPABASE_ANON_KEY || '',
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'default_access_secret_key_change_me_in_prod_123',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'default_refresh_secret_key_change_me_in_prod_456',
    accessExpiry: process.env.JWT_ACCESS_EXPIRY || '24h',
    refreshExpiry: process.env.JWT_REFRESH_EXPIRY || '7d',
  },
  impersonation: {
    secret: process.env.IMPERSONATION_JWT_SECRET || 'default_impersonate_secret_key_change_me_in_prod_789',
    expiry: '15m',
  },
  defaults: {
    currency: process.env.DEFAULT_CURRENCY || 'INR',
    timezone: process.env.DEFAULT_TIMEZONE || 'Asia/Kolkata',
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    rootFolder: process.env.CLOUDINARY_ROOT_FOLDER || 'billing_server',
  },
};
