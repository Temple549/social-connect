import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import { forgotPasswordController, loginController, protectedController, registerController, resetPasswordController } from '../controllers/auth.controller';
import { verifyEmailController, resendVerificationEmailController } from '../controllers/email-verification.controller';
import { authenticate } from '../middleware/auth.middleware';
import {
	authRateLimiter,
	passwordResetRequestRateLimiter,
	passwordResetSubmitRateLimiter,
} from '../middleware/rate-limit.middleware';

const authRouter = Router();

authRouter.post(
  '/register',
  authRateLimiter,
  validateRequest(endpoints.register),
  registerController
);

authRouter.post('/login', authRateLimiter, validateRequest(endpoints.login), loginController);

authRouter.post(
  '/forgot-password',
  passwordResetRequestRateLimiter,
  validateRequest(endpoints.forgotPassword),
  forgotPasswordController
);

authRouter.post(
  '/reset-password',
  passwordResetSubmitRateLimiter,
  validateRequest(endpoints.resetPassword),
  resetPasswordController
);

authRouter.get('/protected', authenticate, protectedController);

authRouter.post('/verify-email', validateRequest(endpoints.verifyEmail), verifyEmailController);

authRouter.post('/resend-verification', authenticate, resendVerificationEmailController);

export default authRouter;
