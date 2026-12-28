import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Request, Response } from 'express';
import { ValidationException } from './validation.exception';

const CODES = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHENTICATED',
  404: 'NOT_FOUND',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'TOO_MANY_REQUESTS',
};

/**
 * Gives every error under /api the same shape. Other routes keep the default
 * NestJS errors.
 */
@Catch()
export class ApiExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest<Request>();
    if (!request.path.startsWith('/api/')) {
      return super.catch(exception, host);
    }

    const response = host.switchToHttp().getResponse<Response>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.path} failed`,
        describe(exception),
      );
      return response.status(status).json({
        error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
      });
    }

    response.status(status).json({
      error: {
        code: CODES[status] ?? 'REQUEST_FAILED',
        message: (exception as HttpException).message,
        ...(exception instanceof ValidationException && {
          fields: exception.fields,
        }),
      },
    });
  }
}

/** Includes the cause, which is where Drizzle keeps the database's own error. */
function describe(exception: unknown): string {
  if (!(exception instanceof Error)) {
    return String(exception);
  }
  const { cause } = exception as { cause?: unknown };
  return cause
    ? `${exception.stack}\nCaused by: ${describe(cause)}`
    : exception.stack;
}
