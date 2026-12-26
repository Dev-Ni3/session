import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthenticatedRequest } from '../auth/auth.guard';

/** Limits requests per user. It must run after AuthGuard. */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(request: AuthenticatedRequest): Promise<string> {
    return request.userId;
  }

  // The default key counts each route separately. The limit covers them all.
  protected generateKey(
    _context: ExecutionContext,
    userId: string,
    name: string,
  ): string {
    return `${name}-${userId}`;
  }

  protected async getErrorMessage(): Promise<string> {
    return 'Too many requests. Wait a minute, then try again';
  }
}
