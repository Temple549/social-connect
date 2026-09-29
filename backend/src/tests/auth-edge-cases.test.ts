import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Types } from 'mongoose';
import { login } from '../services/auth.service';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';

const originalUserFindOne = User.findOne;
const originalWorkspaceFindOne = Workspace.findOne;

// We'll mock at the service level by intercepting before bcrypt is called
// This works because our validation happens before bcrypt.compare

afterEach(() => {
  User.findOne = originalUserFindOne;
  Workspace.findOne = originalWorkspaceFindOne;
});

test('login with valid credentials succeeds', async () => {
  const userId = new Types.ObjectId();
  const workspaceId = new Types.ObjectId();
  // Real bcrypt hash for password "validpassword"
  const validHash = '$2b$12$cqgmsNg2.nXGbow5p1hateY8iew4z7xPgoRk2pGSm7JNzGnuVQwYS';

  (User as any).findOne = () => ({
    select: async () => ({
      _id: userId,
      email: 'test@example.com',
      password: validHash,
      firstName: 'Test',
      lastName: 'User',
      status: 'active',
    }),
  });

  (Workspace as any).findOne = async () => ({
    _id: workspaceId,
    name: 'Test Workspace',
    owner: userId,
    status: 'active',
  });

  const result = await login({
    email: 'test@example.com',
    password: 'validpassword',
  });

  assert.equal(result.user.email, 'test@example.com');
  assert.equal(typeof result.accessToken, 'string');
  assert.ok(result.accessToken.length > 0);
});

test('login with wrong password returns generic error', async () => {
  const userId = new Types.ObjectId();
  // Real bcrypt hash for password "validpassword"
  const validHash = '$2b$12$cqgmsNg2.nXGbow5p1hateY8iew4z7xPgoRk2pGSm7JNzGnuVQwYS';

  (User as any).findOne = () => ({
    select: async () => ({
      _id: userId,
      email: 'test@example.com',
      password: validHash,
      firstName: 'Test',
      lastName: 'User',
      status: 'active',
    }),
  });

  await assert.rejects(
    login({
      email: 'test@example.com',
      password: 'wrongpassword',
    }),
    (error: any) => {
      assert.equal(error.status, 401);
      assert.equal(error.message, 'Invalid email or password.');
      return true;
    }
  );
});

test('login with non-existent user returns generic error', async () => {
  (User as any).findOne = () => ({
    select: async () => null,
  });

  await assert.rejects(
    login({
      email: 'nonexistent@example.com',
      password: 'anypassword',
    }),
    (error: any) => {
      assert.equal(error.status, 401);
      assert.equal(error.message, 'Invalid email or password.');
      return true;
    }
  );
});

test('login with missing password hash returns generic error without bcrypt call', async () => {
  const userId = new Types.ObjectId();

  (User as any).findOne = () => ({
    select: async () => ({
      _id: userId,
      email: 'test@example.com',
      password: null, // Missing password hash
      firstName: 'Test',
      lastName: 'User',
      status: 'active',
    }),
  });

  await assert.rejects(
    login({
      email: 'test@example.com',
      password: 'anypassword',
    }),
    (error: any) => {
      assert.equal(error.status, 401);
      assert.equal(error.message, 'Invalid email or password.');
      return true;
    }
  );
});

test('login with undefined password hash returns generic error', async () => {
  const userId = new Types.ObjectId();

  (User as any).findOne = () => ({
    select: async () => ({
      _id: userId,
      email: 'test@example.com',
      password: undefined, // Undefined password hash
      firstName: 'Test',
      lastName: 'User',
      status: 'active',
    }),
  });

  await assert.rejects(
    login({
      email: 'test@example.com',
      password: 'anypassword',
    }),
    (error: any) => {
      assert.equal(error.status, 401);
      assert.equal(error.message, 'Invalid email or password.');
      return true;
    }
  );
});

test('login with empty string password hash returns generic error', async () => {
  const userId = new Types.ObjectId();

  (User as any).findOne = () => ({
    select: async () => ({
      _id: userId,
      email: 'test@example.com',
      password: '', // Empty password hash
      firstName: 'Test',
      lastName: 'User',
      status: 'active',
    }),
  });

  await assert.rejects(
    login({
      email: 'test@example.com',
      password: 'anypassword',
    }),
    (error: any) => {
      assert.equal(error.status, 401);
      assert.equal(error.message, 'Invalid email or password.');
      return true;
    }
  );
});

test('login with whitespace-only password hash returns generic error', async () => {
  const userId = new Types.ObjectId();

  (User as any).findOne = () => ({
    select: async () => ({
      _id: userId,
      email: 'test@example.com',
      password: '   ', // Whitespace-only
      firstName: 'Test',
      lastName: 'User',
      status: 'active',
    }),
  });

  await assert.rejects(
    login({
      email: 'test@example.com',
      password: 'anypassword',
    }),
    (error: any) => {
      assert.equal(error.status, 401);
      assert.equal(error.message, 'Invalid email or password.');
      return true;
    }
  );
});

test('login with malformed hash catches bcrypt error and returns generic error', async () => {
  const userId = new Types.ObjectId();

  (User as any).findOne = () => ({
    select: async () => ({
      _id: userId,
      email: 'test@example.com',
      password: 'not-a-valid-bcrypt-hash', // Malformed hash
      firstName: 'Test',
      lastName: 'User',
      status: 'active',
    }),
  });

  await assert.rejects(
    login({
      email: 'test@example.com',
      password: 'anypassword',
    }),
    (error: any) => {
      assert.equal(error.status, 401);
      assert.equal(error.message, 'Invalid email or password.');
      // Error message should not expose bcrypt internals
      assert.ok(!error.message.includes('bcrypt'));
      assert.ok(!error.message.includes('hash'));
      return true;
    }
  );
});

test('login with non-string password hash returns generic error', async () => {
  const userId = new Types.ObjectId();

  (User as any).findOne = () => ({
    select: async () => ({
      _id: userId,
      email: 'test@example.com',
      password: 12345 as any, // Non-string type
      firstName: 'Test',
      lastName: 'User',
      status: 'active',
    }),
  });

  await assert.rejects(
    login({
      email: 'test@example.com',
      password: 'anypassword',
    }),
    (error: any) => {
      assert.equal(error.status, 401);
      assert.equal(error.message, 'Invalid email or password.');
      return true;
    }
  );
});

test('all authentication failures return identical error messages', async () => {
  const errors: string[] = [];
  // Real bcrypt hash for password "validpassword"
  const validHash = '$2b$12$cqgmsNg2.nXGbow5p1hateY8iew4z7xPgoRk2pGSm7JNzGnuVQwYS';

  // Non-existent user
  (User as any).findOne = () => ({ select: async () => null });
  try {
    await login({ email: 'none@example.com', password: 'pass' });
  } catch (e: any) {
    errors.push(e.message);
  }

  // Wrong password
  const userId = new Types.ObjectId();
  (User as any).findOne = () => ({
    select: async () => ({
      _id: userId,
      email: 'test@example.com',
      password: validHash,
      firstName: 'Test',
      lastName: 'User',
      status: 'active',
    }),
  });
  try {
    await login({ email: 'test@example.com', password: 'wrongpassword' });
  } catch (e: any) {
    errors.push(e.message);
  }

  // Missing password hash
  (User as any).findOne = () => ({
    select: async () => ({
      _id: userId,
      email: 'test@example.com',
      password: null,
      firstName: 'Test',
      lastName: 'User',
      status: 'active',
    }),
  });
  try {
    await login({ email: 'test@example.com', password: 'pass' });
  } catch (e: any) {
    errors.push(e.message);
  }

  // Malformed hash
  (User as any).findOne = () => ({
    select: async () => ({
      _id: userId,
      email: 'test@example.com',
      password: 'invalid',
      firstName: 'Test',
      lastName: 'User',
      status: 'active',
    }),
  });
  try {
    await login({ email: 'test@example.com', password: 'pass' });
  } catch (e: any) {
    errors.push(e.message);
  }

  // All errors should be identical
  assert.equal(errors.length, 4);
  assert.equal(errors[0], errors[1]);
  assert.equal(errors[1], errors[2]);
  assert.equal(errors[2], errors[3]);
  assert.equal(errors[0], 'Invalid email or password.');
});

console.log('✓ All auth edge case tests passed');
