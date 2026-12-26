import { createHash, randomBytes } from 'node:crypto';
import type { ClientSession, Types } from 'mongoose';
import { AuthenticationError } from '../errors';
import { Session } from '../models/Session';
import { User } from '../models/User';
import { markOf, signedIn, type AuthResult } from './auth.service';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** How long a login lasts in total, and without being used. */
export const SESSION_LIMITS = {
  kept: { totalMs: 30 * DAY_MS, unusedMs: 7 * DAY_MS },
  /** The browser also forgets this one when it is closed. */
  brief: { totalMs: 12 * HOUR_MS, unusedMs: 12 * HOUR_MS },
} as const;

export interface NewSession {
  /** For the browser only. It cannot be read back from the database. */
  token: string;
  isKept: boolean;
  endsAt: Date;
}

const hashOf = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');

function nextExpiry(isKept: boolean, endsAt: Date): Date {
  const { unusedMs } = isKept ? SESSION_LIMITS.kept : SESSION_LIMITS.brief;
  return new Date(Math.min(Date.now() + unusedMs, endsAt.getTime()));
}

export async function startSession(
  { user, passwordMark }: Pick<AuthResult, 'user' | 'passwordMark'>,
  isKept: boolean
): Promise<NewSession> {
  const token = randomBytes(32).toString('hex');
  const { totalMs } = isKept ? SESSION_LIMITS.kept : SESSION_LIMITS.brief;
  const endsAt = new Date(Date.now() + totalMs);
  await Session.create({
    user: user.id,
    tokenHash: hashOf(token),
    passwordMark,
    isKept,
    endsAt,
    expiresAt: nextExpiry(isKept, endsAt),
  });
  return { token, isKept, endsAt };
}

/**
 * Give the browser a new access token if its login still holds. The login itself is not
 * replaced: two tabs renewing together, or a lost answer, would then sign people out.
 */
export async function renewSession(token: string | undefined): Promise<AuthResult> {
  const now = new Date();
  const session = token
    ? await Session.findOne({ tokenHash: hashOf(token), expiresAt: { $gt: now } }).lean()
    : null;
  const user = session && (await User.findById(session.user).select('+password'));
  if (!session || !user || markOf(user.password) !== session.passwordMark) {
    throw sessionEnded();
  }
  // Refuses suspended users and workspaces
  const result = await signedIn(user);

  const { matchedCount } = await Session.updateOne(
    { _id: session._id as Types.ObjectId, expiresAt: { $gt: now } },
    { $set: { expiresAt: nextExpiry(session.isKept, session.endsAt) } }
  );
  // Signed out while this was running
  if (matchedCount === 0) throw sessionEnded();
  return result;
}

/** How many logins the user has besides this one. Those made with an older password have ended. */
export async function countOtherSessions(
  userId: Types.ObjectId,
  passwordMark: string,
  token: string | undefined
): Promise<number> {
  return Session.countDocuments({
    user: userId,
    passwordMark,
    expiresAt: { $gt: new Date() },
    ...(token ? { tokenHash: { $ne: hashOf(token) } } : {}),
  });
}

/**
 * End every login of the user except the one of this browser, which gets a new secret: whoever
 * has a copy of the old one is signed out too. Resolves to null if this browser has no login.
 */
export async function keepOnlySession(
  input: { userId: Types.ObjectId; token: string | undefined; passwordMark: string; newPasswordMark: string },
  transaction: ClientSession
): Promise<NewSession | null> {
  const token = randomBytes(32).toString('hex');
  const kept = input.token
    ? await Session.findOneAndUpdate(
        {
          user: input.userId,
          tokenHash: hashOf(input.token),
          passwordMark: input.passwordMark,
          expiresAt: { $gt: new Date() },
        },
        { $set: { tokenHash: hashOf(token), passwordMark: input.newPasswordMark } },
        { returnDocument: 'after', session: transaction }
      ).lean()
    : null;
  await Session.deleteMany(
    { user: input.userId, ...(kept ? { _id: { $ne: kept._id as Types.ObjectId } } : {}) },
    { session: transaction }
  );
  return kept && { token, isKept: kept.isKept, endsAt: kept.endsAt };
}

export async function endSession(token: string | undefined): Promise<void> {
  if (token) await Session.deleteOne({ tokenHash: hashOf(token) });
}

const sessionEnded = () => new AuthenticationError('Your session has ended. Please sign in again.');
