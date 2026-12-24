import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import env from '../config/env';

export interface RegisterInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  workspaceName: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AuthResult {
  accessToken: string;
  user: {
    id: Types.ObjectId;
    email: string;
    firstName: string;
    lastName: string;
    status: string;
  };
  workspace: {
    id: Types.ObjectId;
    name: string;
    status: string;
  };
}

const SALT_ROUNDS = 12;

function createAuthError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

export function generateAccessToken(userId: Types.ObjectId): string {
  return jwt.sign(
    { sub: userId.toString() },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN }
  );
}

export async function register(input: RegisterInput): Promise<AuthResult> {
  const normalizedEmail = input.email.trim().toLowerCase();

  // Hash the password
  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);

  const { user, workspace } = await mongoose.connection.transaction(async (session) => {
    // Check for an existing account and create both documents in one transaction.
    const existing = await User.findOne({ email: normalizedEmail }).session(session);
    if (existing) {
      throw createAuthError('An account with that email already exists.', 409);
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
    }], { session });

    return { user, workspace };
  });

  // Sign a JWT — only the user ID goes in; nothing sensitive
  const accessToken = generateAccessToken(user._id);

  return {
    accessToken,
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
    },
  };
}

export async function login(input: LoginInput): Promise<AuthResult> {
  const normalizedEmail = input.email.trim().toLowerCase();

  // Passwords are excluded by default, so request it only for credential verification.
  const user = await User.findOne({ email: normalizedEmail }).select('+password');
  
  // User not found or password hash missing/invalid - return same error for both
  if (!user) {
    throw createAuthError('Invalid email or password.', 401);
  }

  // Verify password hash exists and is a non-empty string before calling bcrypt
  if (!user.password || typeof user.password !== 'string' || user.password.trim() === '') {
    // Account exists but has no usable password hash
    // Return generic auth error - don't expose internal state
    throw createAuthError('Invalid email or password.', 401);
  }

  // Safe to call bcrypt.compare now - both arguments are valid strings
  let isPasswordValid = false;
  try {
    isPasswordValid = await bcrypt.compare(input.password, user.password);
  } catch (bcryptError) {
    // Malformed hash or other bcrypt error - treat as invalid credentials
    // Log for debugging but don't expose to client
    console.error('bcrypt comparison failed:', bcryptError instanceof Error ? bcryptError.message : 'Unknown error');
    throw createAuthError('Invalid email or password.', 401);
  }

  if (!isPasswordValid) {
    throw createAuthError('Invalid email or password.', 401);
  }

  if (user.status !== 'active') {
    throw createAuthError('This account is not active.', 403);
  }

  const workspace = await Workspace.findOne({ owner: user._id });
  if (!workspace) {
    throw createAuthError('No workspace found for this account.', 404);
  }

  if (workspace.status !== 'active') {
    throw createAuthError('This workspace is not active.', 403);
  }

  const accessToken = generateAccessToken(user._id);

  return {
    accessToken,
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
    },
  };
}
