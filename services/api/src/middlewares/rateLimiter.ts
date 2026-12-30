import { Request, Response, NextFunction } from 'express';

interface RateLimitOptions {
  windowMs: number; // Time window in milliseconds
  max: number; // Max requests per windowMs
  message?: string;
  statusCode?: number;
  skipFailedRequests?: boolean;
}

interface ClientRecord {
  count: number;
  resetTime: number;
}

export function createRateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    max,
    message = 'Too many requests from this IP, please try again later.',
    statusCode = 429,
  } = options;

  const hits = new Map<string, ClientRecord>();

  // Periodically clean up expired records every 2 minutes
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [ip, record] of hits.entries()) {
      if (now > record.resetTime) {
        hits.delete(ip);
      }
    }
  }, 2 * 60 * 1000);

  if (cleanupInterval.unref) {
    cleanupInterval.unref();
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    // Determine client IP
    const clientIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
      req.socket.remoteAddress ||
      'unknown';

    // Allow unlimited / high-throughput access on local dev & loopback to prevent polling lockouts
    const isLocalhost =
      clientIp === '127.0.0.1' ||
      clientIp === '::1' ||
      clientIp === '::ffff:127.0.0.1' ||
      clientIp === 'localhost';

    if (isLocalhost && process.env.NODE_ENV !== 'production') {
      next();
      return;
    }

    const now = Date.now();
    let record = hits.get(clientIp);

    if (!record || now > record.resetTime) {
      record = { count: 1, resetTime: now + windowMs };
      hits.set(clientIp, record);
    } else {
      record.count += 1;
    }

    const remaining = Math.max(0, max - record.count);
    const resetSeconds = Math.ceil((record.resetTime - now) / 1000);

    res.setHeader('RateLimit-Limit', max.toString());
    res.setHeader('RateLimit-Remaining', remaining.toString());
    res.setHeader('RateLimit-Reset', resetSeconds.toString());

    if (record.count > max) {
      res.setHeader('Retry-After', resetSeconds.toString());
      res.status(statusCode).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message,
          retryAfterSeconds: resetSeconds,
        },
      });
      return;
    }

    next();
  };
}

// 1. Strict Limiter for Auth login & refresh (30 attempts per minute)
export const authRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Too many login attempts. Please wait 1 minute before trying again.',
});

// 2. Rate Limiter for QR Order Placement (60 orders per 5 minutes per IP)
export const qrOrderRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 60,
  message: 'Order submission limit reached. Please wait a few moments.',
});

// 3. General API Limiter (3,000 requests per minute for active multi-device POS operations)
export const generalApiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 3000,
  message: 'API rate limit exceeded. Please slow down your requests.',
});
