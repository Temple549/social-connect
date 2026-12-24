import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { AuthenticationError } from '../errors';
import { User } from '../models/User';
import { generateAccessToken } from '../services/auth.service';
import { RefreshToken } from './refresh-token.model';

export const REFRESH_TOKEN_TTL_MS = 60 * 24 * 60 * 60 * 1000;

/**
 * A phone can lose the response to a refresh request and retry with the token it
 * still holds. Replays inside this window are treated as that retry, not as theft.
 */
export const ROTATION_GRACE_MS = 60 * 1000;

export interface RefreshedSession {
  accessToken: string;
  refreshToken: string;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

const sessionExpiredError = () =>
  new AuthenticationError('Your session has expired. Please sign in again.');

export async function issueRefreshToken(
  userId: Types.ObjectId,
  family: string = randomUUID()
): Promise<string> {
  const token = randomBytes(32).toString('base64url');

  await RefreshToken.create({
    user: userId,
    family,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
  });

  return token;
}

async function revokeFamily(family: string): Promise<void> {
  await RefreshToken.updateMany(
    { family, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

/** Exchange a refresh token for a new access token and a replacement refresh token. */
export async function refreshSession(token: string): Promise<RefreshedSession> {
  const now = new Date();
  const tokenHash = hashToken(token);
  const usable = { tokenHash, revokedAt: null, expiresAt: { $gt: now } };

  // Claim atomically so concurrent requests cannot both perform the first rotation.
  let stored = await RefreshToken.findOneAndUpdate(
    { ...usable, rotatedAt: null },
    { $set: { rotatedAt: now } },
    { returnDocument: 'after' }
  ).lean();

  if (!stored) {
    stored = await RefreshToken.findOne(usable).lean();
    if (!stored) {
      throw sessionExpiredError();
    }

    if (!stored.rotatedAt || now.getTime() - stored.rotatedAt.getTime() > ROTATION_GRACE_MS) {
      await revokeFamily(stored.family);
      throw sessionExpiredError();
    }
  }

  const user = await User.findById(stored.user).lean();
  if (!user || user.status !== 'active') {
    await revokeFamily(stored.family);
    throw sessionExpiredError();
  }

  return {
    accessToken: generateAccessToken(stored.user),
    refreshToken: await issueRefreshToken(stored.user, stored.family),
  };
}

/** Sign out: revoke every token from the same sign-in. Unknown tokens are ignored. */
export async function revokeSession(token: string): Promise<void> {
  const stored = await RefreshToken.findOne({ tokenHash: hashToken(token) }).lean();
  if (stored) {
    await revokeFamily(stored.family);
  }
}
