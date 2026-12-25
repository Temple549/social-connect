import { createHash } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import { IUser, User } from '../models/User';
import { IWorkspace, Workspace } from '../models/Workspace';
import env from '../config/env';
import { isTimeZone, type LoginInput, type RegisterInput } from '../contracts';
import {
  ConflictError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
} from '../errors';
import { log } from '../config/logger';
import { sendVerificationEmail } from './email-verification.service';

export interface AuthResult {
  accessToken: string;
  /** Seconds until the access token ends. */
  expiresIn: number;
  /** Ties a session to the password in use now. For the server only. */
  passwordMark: string;
  user: {
    id: Types.ObjectId;
    email: string;
    firstName: string;
    lastName: string;
    status: 'active' | 'suspended';
  };
  workspace: {
    id: Types.ObjectId;
    name: string;
    status: 'active' | 'suspended';
    timeZone: string | null;
  };
}

const SALT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

/** Recognises a password hash without storing it a second time. Every new password has another. */
export function markOf(passwordHash: string): string {
  return createHash('sha256').update(passwordHash, 'utf8').digest('hex');
}

function generateAccessToken(userId: Types.ObjectId): Pick<AuthResult, 'accessToken' | 'expiresIn'> {
  const accessToken = jwt.sign(
    { sub: userId.toString() },
    env.JWT_ACCESS_SECRET,
    { 
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
      algorithm: 'HS256'
    }
  );
  const { exp, iat } = jwt.decode(accessToken) as JwtPayload;
  return { accessToken, expiresIn: exp! - iat! };
}

export async function register(input: RegisterInput): Promise<AuthResult> {
  const normalizedEmail = input.email.trim().toLowerCase();

  // Hash the password
  const passwordHash = await hashPassword(input.password);

  const { user, workspace } = await mongoose.connection.transaction(async (session) => {
    // Check for an existing account and create both documents in one transaction.
    const existing = await User.findOne({ email: normalizedEmail }).session(session);
    if (existing) {
      throw new ConflictError('An account with that email already exists.');
    }

    const [user] = await User.create([{
      email: normalizedEmail,
      password: passwordHash,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
    }], { session });

    const [workspace] = await Workspace.create([{
      name: input.workspaceName.trim(),
      owner: user._id,
      timeZone: isTimeZone(input.timeZone) ? input.timeZone : undefined,
    }], { session });

    return { user, workspace };
  });

  // Send verification email (don't await - don't block registration)
  sendVerificationEmail(user._id, user.email).catch((error: unknown) => {
    log.error('Could not prepare a verification email', {
      userId: user._id.toString(),
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  });

  return resultOf(user, passwordHash, workspace);
}

export async function login(input: LoginInput): Promise<AuthResult> {
  const normalizedEmail = input.email.trim().toLowerCase();

  // Passwords are excluded by default, so request it only for credential verification.
  const user = await User.findOne({ email: normalizedEmail }).select('+password');
  
  // User not found or password hash missing/invalid - return same error for both
  if (!user) {
    throw new AuthenticationError('Invalid email or password.');
  }

  // Verify password hash exists and is a non-empty string before calling bcrypt
  if (!user.password || typeof user.password !== 'string' || user.password.trim() === '') {
    // Account exists but has no usable password hash
    // Return generic auth error - don't expose internal state
    throw new AuthenticationError('Invalid email or password.');
  }

  // Safe to call bcrypt.compare now - both arguments are valid strings
  let isPasswordValid = false;
  try {
    isPasswordValid = await bcrypt.compare(input.password, user.password);
  } catch (bcryptError) {
    // Malformed hash or other bcrypt error - treat as invalid credentials
    // Log for debugging but don't expose to client
    log.warn('bcrypt comparison failed', { 
      error: bcryptError instanceof Error ? bcryptError.message : 'Unknown error',
      userId: user._id.toString()
    });
    throw new AuthenticationError('Invalid email or password.');
  }

  if (!isPasswordValid) {
    throw new AuthenticationError('Invalid email or password.');
  }

  return signedIn(user);
}

type Stored<T> = T & { _id: Types.ObjectId };

/** What a user who has proved who they are receives. Refuses suspended users and workspaces. */
export async function signedIn(user: Stored<IUser>): Promise<AuthResult> {
  if (user.status !== 'active') {
    throw new AuthorizationError('This account is not active.');
  }

  const workspace = await Workspace.findOne({ owner: user._id });
  if (!workspace) {
    throw new NotFoundError('No workspace found for this account.');
  }

  if (workspace.status !== 'active') {
    throw new AuthorizationError('This workspace is not active.');
  }

  return resultOf(user, user.password, workspace);
}

function resultOf(user: Stored<IUser>, passwordHash: string, workspace: Stored<IWorkspace>): AuthResult {
  return {
    // Only the user ID goes into the token; nothing sensitive
    ...generateAccessToken(user._id),
    passwordMark: markOf(passwordHash),
    user: {
      id: user._id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
    },
    workspace: {
      id: workspace._id,
      name: workspace.name,
      status: workspace.status,
      timeZone: workspace.timeZone ?? null,
    },
  };
}
