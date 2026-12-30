import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { errorHandler } from './middlewares/errorHandler.js';
import authRoutes from './modules/auth/auth.routes.js';
import impersonateRoutes from './modules/impersonate/impersonate.routes.js';
import businessRoutes from './modules/business/business.routes.js';
import outletRoutes from './modules/outlet/outlet.routes.js';
import userRoutes from './modules/user/user.routes.js';
import menuRoutes from './modules/menu/menu.routes.js';
import tableRoutes from './modules/table/table.routes.js';
import orderRoutes from './modules/order/order.routes.js';
import billingRoutes from './modules/billing/billing.routes.js';
import kotRoutes from './modules/kot/kot.routes.js';
import inventoryRoutes from './modules/inventory/inventory.routes.js';
import hotelRoutes from './modules/hotel/hotel.routes.js';
import reportRoutes from './modules/report/report.routes.js';
import planRoutes from './modules/plan/plan.routes.js';
import uploadRoutes from './modules/upload/upload.routes.js';
import platformRoutes from './modules/platform/platform.routes.js';
import qrOrderRoutes from './modules/qr-order/qr-order.routes.js';
import { deliveryRoutes } from './modules/delivery/delivery.routes.js';
import requestRoutes from './modules/requests/request.routes.js';
import tabletRoutes from './modules/tablet/tablet.routes.js';
import { mobileRoutes } from './modules/mobile/mobile.routes.js';
import {
  authRateLimiter,
  qrOrderRateLimiter,
  generalApiRateLimiter,
} from './middlewares/rateLimiter.js';
import { config } from './config/index.js';

export function createApp() {
  const app = express();

  // Standard security headers & CORS
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginEmbedderPolicy: false,
    })
  );

  // Flexible CORS for Localhost, LAN IP (e.g. mobile QR scan), and Configured Origins
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const isLocalOrLan =
          /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(
            origin
          );
        if (isLocalOrLan || config.corsOrigins.includes(origin) || config.corsOrigins.includes('*')) {
          return callback(null, true);
        }
        if (config.env === 'production') {
          return callback(new Error('Blocked by CORS policy: Origin ' + origin + ' not allowed.'));
        }
        return callback(null, true);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'x-outlet-id', 'x-business-id', 'idempotency-key', 'x-device-id'],
    })
  );

  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  // Health and Readiness checks
  app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.get('/ready', (req, res) => {
    res.status(200).json({ status: 'ready', timestamp: new Date().toISOString() });
  });

  // Base API v1 Routing with Rate Limiting
  const apiV1 = express.Router();
  apiV1.use(generalApiRateLimiter);
  apiV1.use('/auth', authRateLimiter, authRoutes);
  apiV1.use('/impersonate', impersonateRoutes);
  apiV1.use('/businesses', businessRoutes);
  apiV1.use('/outlets', outletRoutes);
  apiV1.use('/plans', planRoutes);
  apiV1.use('/users', userRoutes);
  apiV1.use('/menu', menuRoutes);
  apiV1.use('/tables', tableRoutes);
  apiV1.use('/orders', orderRoutes);
  apiV1.use('/billing', billingRoutes);
  apiV1.use('/kots', kotRoutes);
  apiV1.use('/kot', kotRoutes);
  apiV1.use('/inventory', inventoryRoutes);
  apiV1.use('/hotel', hotelRoutes);
  apiV1.use('/reports', reportRoutes);
  apiV1.use('/upload', uploadRoutes);
  apiV1.use('/platform', platformRoutes);
  apiV1.use('/qr-order', qrOrderRateLimiter, qrOrderRoutes);
  apiV1.use('/delivery', deliveryRoutes);
  apiV1.use('/requests', requestRoutes);
  apiV1.use('/tablets', tabletRoutes);
  apiV1.use('/mobile', mobileRoutes);

  app.use('/api/v1', apiV1);

  // Centralized Error Handler (must be after all routes)
  app.use(errorHandler);

  return app;
}
