import { ApiErrorDetail } from '@hotel-pos/shared-types';

// ==========================================
// CENTRALIZED CUSTOM ERROR CLASSES
// ==========================================
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: ApiErrorDetail[];

  constructor(message: string, statusCode = 500, code = 'INTERNAL_ERROR', details?: ApiErrorDetail[]) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: ApiErrorDetail[]) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401, 'AUTHENTICATION_ERROR');
  }
}

export class AuthorizationError extends AppError {
  constructor(message = 'You do not have permission to perform this action') {
    super(message, 403, 'AUTHORIZATION_ERROR');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND_ERROR');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict') {
    super(message, 409, 'CONFLICT_ERROR');
  }
}

export class BusinessRuleError extends AppError {
  constructor(message: string) {
    super(message, 422, 'BUSINESS_RULE_ERROR');
  }
}

export class DatabaseError extends AppError {
  constructor(message = 'Database operation failed') {
    super(message, 500, 'DATABASE_ERROR');
  }
}

// ==========================================
// FINANCIAL PRECISION & MONEY UTILITIES
// ==========================================
/**
 * All internal monetary calculations operate on integer minor units (paise / cents)
 * to prevent IEEE 754 floating-point inaccuracies.
 */
export class MoneyUtils {
  /**
   * Convert currency major unit (e.g. 199.50 rupees) to integer minor unit (19950 paise)
   */
  public static toMinorUnit(amountInMajor: number): number {
    return Math.round(amountInMajor * 100);
  }

  /**
   * Convert integer minor units (e.g. 19950 paise) to formatted decimal major units (199.50)
   */
  public static toMajorUnit(amountInMinor: number): number {
    return amountInMinor / 100;
  }

  /**
   * Safe percentage calculation on minor units with standard rounding
   * e.g. 5% tax on 10000 paise (?100) -> 500 paise (?5)
   */
  public static calculatePercentage(amountInMinor: number, percentageRate: number): number {
    return Math.round((amountInMinor * percentageRate) / 100);
  }

  /**
   * Format minor units to localized currency string (e.g. "₹199.50")
   */
  public static formatCurrency(amountInMinor: number, currency = 'INR'): string {
    const major = this.toMajorUnit(amountInMinor ?? 0);
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
    }).format(major);
  }

  /**
   * Format minor units to localized currency string (e.g. "₹199.50") - safe alias for formatCurrency
   */
  public static formatMinor(amountInMinor: number, currency = 'INR'): string {
    return this.formatCurrency(amountInMinor ?? 0, currency);
  }
}

