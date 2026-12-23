import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import env from '../config/env';

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const authorization = req.headers.authorization;
  const match = authorization?.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    res.status(401).json({ message: 'Authorization token is required.' });
    return;
  }

  try {
    const payload = jwt.verify(match[1], env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256']
    });

    if (typeof payload === 'string' || typeof (payload as JwtPayload).sub !== 'string') {
      res.status(401).json({ message: 'Invalid authentication token.' });
      return;
    }

    req.userId = payload.sub;
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired authentication token.' });
  }
}
