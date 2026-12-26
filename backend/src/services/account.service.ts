import mongoose, { Types } from 'mongoose';
import type { ChangePasswordInput, UpdateAccountInput } from '../contracts';
import { AuthorizationError, ConflictError, ValidationError } from '../errors';
import { PasswordResetToken } from '../models/PasswordResetToken';
import { IUser, User } from '../models/User';
import { hashPassword, isPasswordOf, markOf } from './auth.service';
import { countOtherSessions, keepOnlySession, type NewSession } from './session.service';

export type StoredUser = IUser & { _id: Types.ObjectId };

const notActive = () => new AuthorizationError('This account is not active.');

/** The signed-in user with the stored password, which must never leave the server. */
async function activeUser(userId: string): Promise<StoredUser> {
  const user = await User.findOne({ _id: userId, status: 'active' }).select('+password').lean<StoredUser>();
  if (!user) throw notActive();
  return user;
}

/** `token` is the login of the browser that asks, so that it does not count itself. */
export async function getAccount(
  userId: string,
  token: string | undefined
): Promise<{ user: StoredUser; otherLogins: number }> {
  const user = await activeUser(userId);
  return { user, otherLogins: await countOtherSessions(user._id, markOf(user.password), token) };
}

export async function updateAccount(userId: string, { firstName, lastName }: UpdateAccountInput): Promise<StoredUser> {
  const user = await User.findOneAndUpdate(
    { _id: userId, status: 'active' },
    { $set: { firstName, lastName } },
    { returnDocument: 'after', runValidators: true }
  ).lean<StoredUser>();
  if (!user) throw notActive();
  return user;
}

/**
 * Change the password, end all other logins and keep the one of this browser, all together or not
 * at all. Resolves to the new secret of that login.
 */
export async function changePassword(
  userId: string,
  { currentPassword, newPassword }: ChangePasswordInput,
  token: string | undefined
): Promise<NewSession | null> {
  const user = await activeUser(userId);
  if (!(await isPasswordOf(user, currentPassword))) {
    // Not a 401: the website would take that for the end of the login
    throw new ValidationError('Your current password is not right.', {
      fields: { currentPassword: 'This is not your current password.' },
    });
  }

  const passwordHash = await hashPassword(newPassword);
  return mongoose.connection.transaction(async (transaction) => {
    // Only if it is still the password that was checked
    const { modifiedCount } = await User.updateOne(
      { _id: user._id, status: 'active', password: user.password },
      { $set: { password: passwordHash } },
      { session: transaction }
    );
    if (modifiedCount !== 1) {
      throw new ConflictError('Your password was changed somewhere else meanwhile. Sign in with the new one.');
    }
    // A link from "Forgot password" that was not used
    await PasswordResetToken.updateMany(
      { userId: user._id, usedAt: null },
      { $set: { usedAt: new Date() } },
      { session: transaction }
    );
    return keepOnlySession(
      { userId: user._id, token, passwordMark: markOf(user.password), newPasswordMark: markOf(passwordHash) },
      transaction
    );
  });
}

/** Resolves to the new secret of this browser's login. */
export async function signOutOthers(userId: string, token: string | undefined): Promise<NewSession | null> {
  const user = await activeUser(userId);
  const passwordMark = markOf(user.password);
  return mongoose.connection.transaction((transaction) =>
    keepOnlySession({ userId: user._id, token, passwordMark, newPasswordMark: passwordMark }, transaction)
  );
}
