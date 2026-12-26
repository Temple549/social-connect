import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import {
  forgotPasswordController,
  loginController,
  logoutController,
  protectedController,
  registerController,
  renewSessionController,
  resetPasswordController,
} from '../controllers/auth.controller';
import {
  changePasswordController,
  getAccountController,
  signOutOthersController,
  updateAccountController,
} from '../controllers/account.controller';
import { verifyEmailController, resendVerificationEmailController } from '../controllers/email-verification.controller';
import { authenticate } from '../middleware/auth.middleware';
import {
	newAccountRateLimiter,
	passwordChangeRateLimiter,
	passwordResetRequestRateLimiters,
	passwordResetSubmitRateLimiter,
	renewRateLimiter,
	signInRateLimiters,
	verificationEmailRateLimiter,
} from '../middleware/rate-limit.middleware';

const authRouter = Router();

authRouter.post(
  '/register',
  newAccountRateLimiter,
  validateRequest(endpoints.register),
  registerController
);

authRouter.post('/login', signInRateLimiters, validateRequest(endpoints.login), loginController);

authRouter.post('/renew', renewRateLimiter, renewSessionController);
authRouter.post('/logout', logoutController);

authRouter.post(
  '/forgot-password',
  passwordResetRequestRateLimiters,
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

authRouter.post(
  '/resend-verification',
  authenticate,
  verificationEmailRateLimiter,
  resendVerificationEmailController
);

// Below /auth, because only these addresses receive the login cookie: it says which browser asks
authRouter.get('/account', authenticate, getAccountController);
authRouter.patch('/account', authenticate, validateRequest(endpoints.updateAccount), updateAccountController);
authRouter.post(
  '/change-password',
  authenticate,
  validateRequest(endpoints.changePassword),
  passwordChangeRateLimiter,
  changePasswordController
);
authRouter.post('/sign-out-others', authenticate, signOutOthersController);

export default authRouter;
