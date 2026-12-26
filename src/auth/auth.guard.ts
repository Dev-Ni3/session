import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { Algorithm, JwtPayload, verify } from 'jsonwebtoken';
import { isUuid } from '../common/is-uuid';

export interface AuthenticatedRequest extends Request {
  userId: string;
}

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/**
 * Checks the token issued by the existing sign-in service and puts its user ID
 * on the request. The token comes from the Authorization header or a cookie.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const { key, algorithms } = verificationKey();

    let payload: string | JwtPayload;
    try {
      payload = verify(readToken(request), key, { algorithms });
    } catch {
      throw new UnauthorizedException('Sign in to continue');
    }

    const userId = payload[process.env.JWT_USER_ID_CLAIM || 'sub'];
    if (!isUuid(userId)) {
      throw new UnauthorizedException('Sign in to continue');
    }
    request.userId = userId.toLowerCase();
    return true;
  }
}

function verificationKey(): { key: string; algorithms: Algorithm[] } {
  if (process.env.JWT_PUBLIC_KEY) {
    return {
      key: process.env.JWT_PUBLIC_KEY.replace(/\\n/g, '\n'),
      algorithms: ['RS256', 'ES256'],
    };
  }
  if (process.env.JWT_SECRET) {
    return { key: process.env.JWT_SECRET, algorithms: ['HS256'] };
  }
  throw new Error('Set JWT_SECRET or JWT_PUBLIC_KEY to verify sign-in tokens');
}

function readToken(request: Request): string {
  const [scheme, token] = (request.headers.authorization ?? '').split(' ');
  if (scheme.toLowerCase() === 'bearer' && token) {
    return token;
  }

  // Browsers attach cookies to requests made by other sites. Those sites cannot
  // add a custom header without permission, so changes must carry one.
  if (
    !SAFE_METHODS.includes(request.method) &&
    !request.headers['x-requested-with']
  ) {
    return '';
  }
  const name = process.env.JWT_COOKIE || 'access_token';
  const cookie = (request.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return cookie ? cookie.slice(name.length + 1) : '';
}
