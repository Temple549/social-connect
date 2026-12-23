import { Router } from 'express';
import { forgotPasswordController, loginController, protectedController, registerController, resetPasswordController } from '../controllers/auth.controller';
import { verifyEmailController, resendVerificationEmailController } from '../controllers/email-verification.controller';
import { authenticate } from '../middleware/auth.middleware';
import {
	authRateLimiter,
	passwordResetRequestRateLimiter,
	passwordResetSubmitRateLimiter,
} from '../middleware/rate-limit.middleware';
import { validateBody } from '../middleware/validation.middleware';
import { registerSchema, loginSchema } from '../schemas/auth.schema';
import { forgotPasswordSchema, resetPasswordSchema } from '../schemas/password-reset.schema';

const authRouter = Router();

/**
 * @openapi
 * /auth/register:
 *   post:
 *     tags:
 *       - Authentication
 *     summary: Register a new user and workspace
 *     description: Creates a new user account with an associated workspace. Returns JWT access token for immediate authentication.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RegisterInput'
 *     responses:
 *       201:
 *         description: User and workspace created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AuthResponse'
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       409:
 *         $ref: '#/components/responses/ConflictError'
 *       429:
 *         $ref: '#/components/responses/RateLimitError'
 *       500:
 *         $ref: '#/components/responses/InternalServerError'
 */
authRouter.post('/register', authRateLimiter, validateBody(registerSchema), registerController);

/**
 * @openapi
 * /auth/login:
 *   post:
 *     tags:
 *       - Authentication
 *     summary: Login with email and password
 *     description: Authenticates a user and returns a JWT access token. Token expires after 10 minutes.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginInput'
 *     responses:
 *       200:
 *         description: Login successful
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AuthResponse'
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 *       403:
 *         $ref: '#/components/responses/ForbiddenError'
 *       429:
 *         $ref: '#/components/responses/RateLimitError'
 *       500:
 *         $ref: '#/components/responses/InternalServerError'
 */
authRouter.post('/login', authRateLimiter, validateBody(loginSchema), loginController);

/**
 * @openapi
 * /auth/forgot-password:
 *   post:
 *     tags: [Authentication]
 *     summary: Request password reset instructions
 *     description: Always returns the same response whether or not an active account exists.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *     responses:
 *       200:
 *         description: A generic confirmation message.
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       429:
 *         $ref: '#/components/responses/RateLimitError'
 */
authRouter.post(
	'/forgot-password',
	passwordResetRequestRateLimiter,
	validateBody(forgotPasswordSchema),
	forgotPasswordController
);

/**
 * @openapi
 * /auth/reset-password:
 *   post:
 *     tags: [Authentication]
 *     summary: Set a new password using a reset token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token, password]
 *             properties:
 *               token:
 *                 type: string
 *                 pattern: '^[a-fA-F0-9]{64}$'
 *               password:
 *                 type: string
 *                 minLength: 8
 *                 maxLength: 128
 *     responses:
 *       200:
 *         description: Password reset successfully.
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 *       429:
 *         $ref: '#/components/responses/RateLimitError'
 */
authRouter.post(
	'/reset-password',
	passwordResetSubmitRateLimiter,
	validateBody(resetPasswordSchema),
	resetPasswordController
);

/**
 * @openapi
 * /auth/protected:
 *   get:
 *     tags:
 *       - Authentication
 *     summary: Test authentication endpoint
 *     description: Protected endpoint for testing JWT authentication. Returns the authenticated user ID.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Authentication successful
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 userId:
 *                   type: string
 *                   description: Authenticated user ID
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 */
authRouter.get('/protected', authenticate, protectedController);

/**
 * @openapi
 * /auth/verify-email:
 *   post:
 *     tags: [Authentication]
 *     summary: Verify email address with token
 *     description: Verifies a user's email address using the token sent via email
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token]
 *             properties:
 *               token:
 *                 type: string
 *                 description: Email verification token from email
 *     responses:
 *       200:
 *         description: Email verified successfully
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 */
authRouter.post('/verify-email', verifyEmailController);

/**
 * @openapi
 * /auth/resend-verification:
 *   post:
 *     tags: [Authentication]
 *     summary: Resend email verification email
 *     description: Sends a new verification email to the authenticated user
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Verification email sent
 *       401:
 *         $ref: '#/components/responses/UnauthorizedError'
 */
authRouter.post('/resend-verification', authenticate, resendVerificationEmailController);

export default authRouter;
