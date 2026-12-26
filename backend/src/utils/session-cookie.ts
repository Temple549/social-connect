import type { CookieOptions, Request, Response } from 'express';
import env from '../config/env';
import type { NewSession } from '../services/session.service';

const NAME = 'sc_session';

/** Scripts cannot read it, other websites cannot use it, and only these addresses receive it. */
const options: CookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  // Browsers differ on whether this works on http://localhost
  secure: env.NODE_ENV === 'production',
  path: `/api/${env.API_VERSION}/auth`,
};

export function setSessionCookie(res: Response, { token, isKept, endsAt }: NewSession): void {
  // Without a date, the browser forgets it when it is closed
  res.cookie(NAME, token, { ...options, ...(isKept ? { expires: endsAt } : {}) });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(NAME, options);
}

export function sessionTokenOf(req: Request): string | undefined {
  return /(?:^|;\s*)sc_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
}
