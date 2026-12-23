import { Resend } from 'resend';
import env from './env';

let client: Resend | undefined;

/**
 * Get the configured Resend client instance
 * @returns {Resend} Resend client
 */
export function getResendClient(): Resend {
	if (!env.RESEND_API_KEY) {
		throw new Error('Resend is not configured. Set RESEND_API_KEY in environment variables.');
	}

	if (!client) {
		client = new Resend(env.RESEND_API_KEY);
	}

	return client;
}

export interface EmailAddress {
	email: string;
	name?: string;
}

export interface SendEmailOptions {
	to: EmailAddress[];
	subject: string;
	text: string;
	html: string;
	from?: EmailAddress;
	cc?: EmailAddress[];
	bcc?: EmailAddress[];
	attachments?: Array<{
		filename: string;
		content: string | Buffer;
	}>;
}

/**
 * Send an email using Resend
 * @param {SendEmailOptions} options - Email sending options
 * @returns {Promise<void>}
 */
export async function sendEmail(options: SendEmailOptions): Promise<void> {
	if (!env.MAIL_FROM) {
		throw new Error('MAIL_FROM is not configured.');
	}

	const client = getResendClient();

	// Parse MAIL_FROM if it contains a name (e.g., "Social Connect <hello@domain.com>")
	const fromAddress = options.from || parseEmailAddress(env.MAIL_FROM);

	// Format addresses for Resend
	const from = fromAddress.name 
		? `${fromAddress.name} <${fromAddress.email}>` 
		: fromAddress.email;

	const to = options.to.map(addr => 
		addr.name ? `${addr.name} <${addr.email}>` : addr.email
	);

	const { data, error } = await client.emails.send({
		from,
		to,
		subject: options.subject,
		text: options.text,
		html: options.html,
		...(options.cc && { 
			cc: options.cc.map(addr => addr.name ? `${addr.name} <${addr.email}>` : addr.email) 
		}),
		...(options.bcc && { 
			bcc: options.bcc.map(addr => addr.name ? `${addr.name} <${addr.email}>` : addr.email) 
		}),
		...(options.attachments && { attachments: options.attachments }),
	});

	if (error) {
		throw new Error(`Failed to send email: ${error.message}`);
	}
}

/**
 * Parse an email address string that may contain a name
 * Examples:
 *   "hello@example.com" -> { email: "hello@example.com" }
 *   "Social Connect <hello@example.com>" -> { email: "hello@example.com", name: "Social Connect" }
 */
function parseEmailAddress(emailString: string): EmailAddress {
	const match = emailString.match(/^(.+?)\s*<(.+?)>$/);
	if (match) {
		return {
			name: match[1].trim(),
			email: match[2].trim(),
		};
	}
	return { email: emailString.trim() };
}

export const resend = {
	send: sendEmail,
	getClient: getResendClient,
};
