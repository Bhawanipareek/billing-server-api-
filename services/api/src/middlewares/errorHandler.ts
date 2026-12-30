import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '@hotel-pos/utils';
import { ApiErrorResponse } from '@hotel-pos/shared-types';

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // 1. AppError (ValidationError, AuthenticationError, AuthorizationError, etc.)
  if (err instanceof AppError) {
    const errorResponse: ApiErrorResponse = {
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    };
    res.status(err.statusCode).json(errorResponse);
    return;
  }

  // 2. Zod Validation Error
  if (err instanceof ZodError) {
    const details = err.errors.map((e) => ({
      field: e.path.join('.'),
      message: e.message,
    }));
    const errorResponse: ApiErrorResponse = {
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request input',
        details,
      },
    };
    res.status(400).json(errorResponse);
    return;
  }

  // 3. Mongoose Duplicate Key Error (E11000)
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    const errorResponse: ApiErrorResponse = {
      success: false,
      error: {
        code: 'CONFLICT_ERROR',
        message: `Duplicate value for ${field}. It must be unique.`,
      },
    };
    res.status(409).json(errorResponse);
    return;
  }

  // 4. Mongoose CastError / ValidationError
  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((e: any) => ({
      field: e.path,
      message: e.message,
    }));
    const errorResponse: ApiErrorResponse = {
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Database validation failed',
        details,
      },
    };
    res.status(400).json(errorResponse);
    return;
  }

  // 5. Unhandled Internal Server Error
  console.error('[UnhandledError]', err);
  const errorResponse: ApiErrorResponse = {
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: process.env.NODE_ENV === 'production' 
        ? 'An unexpected error occurred. Please try again later.' 
        : err.message || 'Internal server error',
    },
  };
  res.status(500).json(errorResponse);
}
