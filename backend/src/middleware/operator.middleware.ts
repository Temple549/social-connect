import { NextFunction, Request, Response } from 'express';

/**
 * Restrict system-wide data to users listed in OPERATOR_USER_IDS
 * (comma-separated user IDs). Nobody is an operator by default.
 */
export function requireOperator(req: Request, res: Response, next: NextFunction): void {
  const operators = (process.env.OPERATOR_USER_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  if (!req.userId || !operators.includes(req.userId)) {
    res.status(403).json({ message: 'Operator access is required.' });
    return;
  }

  next();
}
