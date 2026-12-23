import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { after, afterEach, before, test } from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import env from '../config/env';
import { AuthenticationError } from '../errors';
import { errorHandler } from '../middleware/error-handler.middleware';
import { PasswordResetToken } from '../models/PasswordResetToken';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import { resetPasswordSchema } from '../contracts';
import { hashPassword, login, register } from '../services/auth.service';
import { buildPasswordResetEmailMessage, passwordResetEmailSender, PasswordResetEmail } from '../services/password-reset-email.service';
import { requestPasswordReset, resetPassword } from '../services/password-reset.service';
import authRouter from '../routes/auth.routes';
import { connectTestDatabase } from './support/test-environment';

const capturedEmails: PasswordResetEmail[] = [];
const originalSend = passwordResetEmailSender.send;
const testUsers: mongoose.Types.ObjectId[] = [];
let server: Server;
let baseUrl: string;

before(async () => {
	await connectTestDatabase();
	await PasswordResetToken.init();
	const app = express();
	app.set('trust proxy', true);
	app.use(express.json());
	app.use('/auth', authRouter);
	app.use(errorHandler);
	server = await new Promise<Server>((resolve, reject) => {
		const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
		instance.once('error', reject);
	});
	const address = server.address();
	assert.ok(address && typeof address === 'object');
	baseUrl = `http://127.0.0.1:${address.port}/auth`;
});

afterEach(async () => {
	passwordResetEmailSender.send = originalSend;
	await Promise.all(
		testUsers.splice(0).map(async (userId) => {
			await PasswordResetToken.deleteMany({ userId });
			await Workspace.deleteMany({ owner: userId });
			await User.deleteOne({ _id: userId });
		})
	);
	capturedEmails.length = 0;
});

after(async () => {
	await new Promise<void>((resolve, reject) => {
		server.close((error) => error ? reject(error) : resolve());
	});
	await mongoose.disconnect();
});

async function createTestUser(status: 'active' | 'suspended' = 'active') {
	const email = `password-reset-${randomUUID()}@example.test`;
	const user = await User.create({
		email,
		password: await hashPassword('OldPassword123'),
		firstName: 'Reset',
		lastName: 'Test',
		status,
	});
	testUsers.push(user._id);
	return user;
}

function capturePasswordResetEmails(): void {
	passwordResetEmailSender.send = async (email) => {
		capturedEmails.push(email);
	};
}

async function waitForCapturedEmail(count: number): Promise<void> {
	const timeoutAt = Date.now() + 5000;
	while (capturedEmails.length < count && Date.now() < timeoutAt) {
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
	assert.equal(capturedEmails.length, count);
}

test('normalizes email and stores only a hashed, expiring token', async () => {
	const user = await createTestUser();
	capturePasswordResetEmails();

	await requestPasswordReset({ email: `  ${user.email.toUpperCase()}  ` });

	assert.equal(capturedEmails.length, 1);
	assert.equal(capturedEmails[0].to, user.email);
	const resetRecord = await PasswordResetToken.findOne({ userId: user._id }).select('+tokenHash');
	assert.ok(resetRecord);
	assert.equal(resetRecord.tokenHash, createHash('sha256').update(capturedEmails[0].token).digest('hex'));
	assert.notEqual(resetRecord.tokenHash, capturedEmails[0].token);
	assert.equal(resetRecord.usedAt, null);
	assert.ok(resetRecord.expiresAt.getTime() > Date.now());
	assert.ok(resetRecord.expiresAt.getTime() <= Date.now() + 31 * 60 * 1000);
	assert.equal('token' in resetRecord.toObject(), false);
});

test('new requests invalidate earlier links and a reset can only be used once', async () => {
	const user = await createTestUser();
	capturePasswordResetEmails();

	await requestPasswordReset({ email: user.email });
	await requestPasswordReset({ email: user.email });
	assert.equal(capturedEmails.length, 2);

	await assert.rejects(
		resetPassword({ token: capturedEmails[0].token, password: 'NewPassword123' }),
		(error: unknown) => error instanceof AuthenticationError
	);

	const currentToken = capturedEmails[1].token;
	const concurrentResets = await Promise.allSettled([
		resetPassword({ token: currentToken, password: 'NewPassword123' }),
		resetPassword({ token: currentToken, password: 'NewPassword123' }),
	]);
	assert.equal(concurrentResets.filter((result) => result.status === 'fulfilled').length, 1);
	await assert.rejects(
		resetPassword({ token: currentToken, password: 'AnotherPassword123' }),
		(error: unknown) => error instanceof AuthenticationError
	);

	await Workspace.create({ name: 'Reset Test Workspace', owner: user._id });
	const loginResult = await login({ email: user.email, password: 'NewPassword123' });
	assert.equal(loginResult.user.id.toString(), user._id.toString());
	await assert.rejects(
		login({ email: user.email, password: 'OldPassword123' }),
		(error: unknown) => error instanceof AuthenticationError
	);
});

test('expired, unknown, and suspended-account tokens are not accepted or emailed', async () => {
	const user = await createTestUser();
	const suspendedUser = await createTestUser('suspended');
	capturePasswordResetEmails();

	await requestPasswordReset({ email: 'missing@example.test' });
	await requestPasswordReset({ email: suspendedUser.email });
	assert.equal(capturedEmails.length, 0);

	await requestPasswordReset({ email: user.email });
	const token = capturedEmails[0].token;
	await PasswordResetToken.updateOne(
		{ userId: user._id },
		{ $set: { expiresAt: new Date(Date.now() - 1000) } }
	);
	await assert.rejects(
		resetPassword({ token, password: 'NewPassword123' }),
		(error: unknown) => error instanceof AuthenticationError
	);
	await assert.rejects(
		resetPassword({ token: randomUUID().replace(/-/g, '').padEnd(64, 'a').slice(0, 64), password: 'NewPassword123' }),
		(error: unknown) => error instanceof AuthenticationError
	);
	assert.equal(resetPasswordSchema.safeParse({ token: 'malformed', password: 'NewPassword123' }).success, false);
	assert.equal(resetPasswordSchema.safeParse({ token, password: 'weak' }).success, false);
});

test('forgot-password responses do not reveal whether an account exists', async () => {
	const user = await createTestUser();
	capturePasswordResetEmails();
	const headers = { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.10' };
	const existingResponse = await fetch(`${baseUrl}/forgot-password`, {
		method: 'POST',
		headers,
		body: JSON.stringify({ email: `  ${user.email.toUpperCase()}  ` }),
	});
	const existingBody = await existingResponse.text();
	const unknownResponse = await fetch(`${baseUrl}/forgot-password`, {
		method: 'POST',
		headers,
		body: JSON.stringify({ email: 'unknown@example.test' }),
	});
	const unknownBody = await unknownResponse.text();

	assert.equal(existingResponse.status, 200);
	assert.equal(unknownResponse.status, 200);
	assert.equal(existingBody, unknownBody);
	assert.equal(JSON.parse(existingBody).data.message, "If an account exists for this email, we've sent instructions to reset your password.");
	await waitForCapturedEmail(1);
	assert.equal(capturedEmails[0].to, user.email);
});

test('HTTP reset flow updates the password and preserves JWT authentication', async () => {
	const user = await createTestUser();
	await Workspace.create({ name: 'Reset Route Workspace', owner: user._id });
	capturePasswordResetEmails();
	const headers = { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.11' };
	const forgotResponse = await fetch(`${baseUrl}/forgot-password`, {
		method: 'POST',
		headers,
		body: JSON.stringify({ email: user.email }),
	});
	assert.equal(forgotResponse.status, 200);
	await waitForCapturedEmail(1);
	const token = capturedEmails[0].token;

	const resetResponse = await fetch(`${baseUrl}/reset-password`, {
		method: 'POST',
		headers,
		body: JSON.stringify({ token, password: 'NewPassword123' }),
	});
	assert.equal(resetResponse.status, 200);
	const { data: resetResponseBody, ...rest } = await resetResponse.json() as { data: Record<string, unknown> };
	assert.deepEqual(rest, {});
	assert.deepEqual(Object.keys(resetResponseBody), ['message']);
	assert.equal(resetResponseBody.token, undefined);
	assert.equal(resetResponseBody.password, undefined);
	assert.equal(resetResponseBody.passwordHash, undefined);

	const reuseResponse = await fetch(`${baseUrl}/reset-password`, {
		method: 'POST',
		headers,
		body: JSON.stringify({ token, password: 'AnotherPassword123' }),
	});
	assert.equal(reuseResponse.status, 401);

	const loginResponse = await fetch(`${baseUrl}/login`, {
		method: 'POST',
		headers,
		body: JSON.stringify({ email: user.email, password: 'NewPassword123' }),
	});
	assert.equal(loginResponse.status, 200);
	const { data: loginBody } = await loginResponse.json() as { data: { accessToken: string } };
	const protectedResponse = await fetch(`${baseUrl}/protected`, {
		headers: { ...headers, Authorization: `Bearer ${loginBody.accessToken}` },
	});
	assert.equal(protectedResponse.status, 200);

	const oldPasswordResponse = await fetch(`${baseUrl}/login`, {
		method: 'POST',
		headers,
		body: JSON.stringify({ email: user.email, password: 'OldPassword123' }),
	});
	assert.equal(oldPasswordResponse.status, 401);
});

test('HTTP endpoints reject missing and malformed inputs before processing', async () => {
	const headers = { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.12' };
	const requests = [
		fetch(`${baseUrl}/forgot-password`, {
			method: 'POST',
			headers,
			body: JSON.stringify({}),
		}),
		fetch(`${baseUrl}/forgot-password`, {
			method: 'POST',
			headers,
			body: JSON.stringify({ email: 'not-an-email' }),
		}),
		fetch(`${baseUrl}/reset-password`, {
			method: 'POST',
			headers,
			body: JSON.stringify({}),
		}),
		fetch(`${baseUrl}/reset-password`, {
			method: 'POST',
			headers,
			body: JSON.stringify({ token: 'a'.repeat(64), password: 'weak' }),
		}),
	];
	const responses = await Promise.all(requests);
	assert.deepEqual(responses.map((response) => response.status), [400, 400, 400, 400]);
});

test('builds a branded reset email from configured HTTPS frontend URLs in production', () => {
	const originalFrontendUrl = env.FRONTEND_URL;
	const originalMailFrom = env.MAIL_FROM;
	const originalNodeEnv = env.NODE_ENV;
	try {
		env.FRONTEND_URL = 'https://social.example.test';
		env.MAIL_FROM = 'Social Connect <no-reply@example.test>';
		env.NODE_ENV = 'production';
		const token = '0123456789abcdef'.repeat(4);
		const message = buildPasswordResetEmailMessage({
			to: 'user@example.test',
			token,
			expiresInMinutes: 30,
		});
		const resetUrl = new URL(message.text.match(/https:\/\/\S+/)?.[0] || '');
		// Note: 'from' field is set by mailtrap config, not in message interface
		assert.equal(message.to, 'user@example.test');
		assert.equal(resetUrl.protocol, 'https:');
		assert.equal(resetUrl.pathname, '/auth/reset-password');
		assert.equal(resetUrl.hash.slice(1), token);
		assert.match(message.html, /Social Connect/);
		assert.match(message.html, /30 minutes/);
		assert.match(message.text, /ignore this email/);
		assert.equal(message.text.includes('password hash'), false);
		assert.throws(() => {
			env.FRONTEND_URL = 'http://social.example.test';
			buildPasswordResetEmailMessage({
				to: 'user@example.test',
				token,
				expiresInMinutes: 30,
			});
		}, /HTTPS in production/);
	} finally {
		env.FRONTEND_URL = originalFrontendUrl;
		env.MAIL_FROM = originalMailFrom;
		env.NODE_ENV = originalNodeEnv;
	}
});

test('registration still creates the user and workspace and allows login', async () => {
	const email = `registration-${randomUUID()}@example.test`;
	const result = await register({
		email: ` ${email.toUpperCase()} `,
		password: 'Registration123',
		firstName: 'Register',
		lastName: 'Regression',
		workspaceName: 'Registration Regression Workspace',
	});
	testUsers.push(new mongoose.Types.ObjectId(result.user.id));

	assert.equal(result.user.email, email);
	assert.equal(typeof result.accessToken, 'string');
	assert.equal((await Workspace.findById(result.workspace.id))?.owner.toString(), result.user.id.toString());
	const loginResult = await login({ email: email.toUpperCase(), password: 'Registration123' });
	assert.equal(loginResult.user.id.toString(), result.user.id.toString());
});

test('a user suspended after requesting reset cannot change the password', async () => {
	const user = await createTestUser();
	capturePasswordResetEmails();
	await requestPasswordReset({ email: user.email });
	await User.updateOne({ _id: user._id }, { $set: { status: 'suspended' } });
	await assert.rejects(
		resetPassword({ token: capturedEmails[0].token, password: 'NewPassword123' }),
		(error: unknown) => error instanceof AuthenticationError
	);
	assert.equal(await User.findById(user._id).select('status').then((record) => record?.status), 'suspended');
});