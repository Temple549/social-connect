import { resend } from '../config/resend';
import env from '../config/env';
import { APP_NAME } from '../contracts';

export interface PasswordResetEmail {
	to: string;
	token: string;
	expiresInMinutes: number;
}

export interface PasswordResetEmailMessage {
	to: string;
	subject: string;
	text: string;
	html: string;
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

function createResetUrl(token: string): string {
	if (!env.FRONTEND_URL) {
		throw new Error('FRONTEND_URL is not configured.');
	}

	const configuredUrl = new URL(env.FRONTEND_URL);
	if (
		(configuredUrl.protocol !== 'https:' && configuredUrl.protocol !== 'http:') ||
		configuredUrl.username ||
		configuredUrl.password ||
		(env.NODE_ENV === 'production' && configuredUrl.protocol !== 'https:')
	) {
		throw new Error('FRONTEND_URL must be an HTTP(S) URL and HTTPS in production.');
	}

	const resetUrl = new URL('/auth/reset-password', configuredUrl.origin);
	resetUrl.hash = token;
	return resetUrl.toString();
}

async function sendPasswordResetEmail(email: PasswordResetEmail): Promise<void> {
	const message = buildPasswordResetEmailMessage(email);
	
	await resend.send({
		to: [{ email: message.to }],
		subject: message.subject,
		text: message.text,
		html: message.html,
	});
}

export function buildPasswordResetEmailMessage(
	email: PasswordResetEmail
): PasswordResetEmailMessage {
	const resetUrl = createResetUrl(email.token);
	const safeResetUrl = escapeHtml(resetUrl);
	const expiration = `${email.expiresInMinutes} minutes`;

	return {
		to: email.to,
		subject: `Reset your ${APP_NAME} password`,
		text: [
			`We received a request to reset your ${APP_NAME} password.`,
			`Use this link within ${expiration}: ${resetUrl}`,
			'If you did not request this reset, you can ignore this email.',
		].join('\n\n'),
		html: [
			'<div style="font-family:Arial,sans-serif;color:#1f2937;line-height:1.6">',
				`<h1 style="font-size:22px">${APP_NAME}</h1>`,
				`<p>We received a request to reset your ${APP_NAME} password.</p>`,
				`<p><a href="${safeResetUrl}" style="color:#2563eb">Reset your password</a></p>`,
				`<p>This link expires in ${expiration}.</p>`,
				'<p>If you did not request this reset, you can ignore this email.</p>',
			'</div>',
		].join(''),
	};
}

export const passwordResetEmailSender = {
	send: sendPasswordResetEmail,
};