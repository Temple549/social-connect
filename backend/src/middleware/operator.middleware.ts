import { NextFunction, Request, Response } from 'express';
import { AuthorizationError } from '../errors';

/**
 * Restrict system-wide data to users listed in OPERATOR_USER_IDS
 * (comma-separated user IDs). Nobody is an operator by default.
 */
export function requireOperator(req: Request, _res: Response, next: NextFunction): void {
  const operators = (process.env.OPERATOR_USER_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  if (!req.userId || !operators.includes(req.userId)) {
    next(new AuthorizationError('Operator access is required.'));
    return;
  }

  next();
}
