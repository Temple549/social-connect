import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import env from '../config/env';
import { AuthenticationError } from '../errors';

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const authorization = req.headers.authorization;
  const match = authorization?.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    next(new AuthenticationError('Authorization token is required.'));
    return;
  }

  try {
    const payload = jwt.verify(match[1], env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256']
    });

    if (typeof payload === 'string' || typeof (payload as JwtPayload).sub !== 'string') {
      next(new AuthenticationError('Invalid authentication token.'));
      return;
    }

    req.userId = payload.sub;
    next();
  } catch {
    next(new AuthenticationError('Invalid or expired authentication token.'));
  }
}
