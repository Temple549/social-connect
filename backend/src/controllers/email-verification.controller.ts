import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { endpoints } from '../contracts';
import {
  emailVerificationMessages,
  resendVerificationEmail,
  verifyEmail,
} from '../services/email-verification.service';
import { respond } from '../utils/respond';

export async function verifyEmailController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { email } = await verifyEmail((req.body as { token: string }).token);
    respond(res, endpoints.verifyEmail, {
      data: { message: emailVerificationMessages.emailVerified, email },
    });
  } catch (error) {
    next(error);
  }
}

export async function resendVerificationEmailController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await resendVerificationEmail(new Types.ObjectId(req.userId));
    respond(res, endpoints.resendVerification, {
      data: { message: emailVerificationMessages.resendSuccess },
    });
  } catch (error) {
    next(error);
  }
}
