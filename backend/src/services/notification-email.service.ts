import { resend } from '../config/resend';
import env from '../config/env';
import { APP_NAME } from '../contracts';

/**
 * Example service demonstrating various Resend email capabilities
 * This can be used for user notifications, welcome emails, etc.
 */

export interface WelcomeEmail {
	to: string;
	userName: string;
}

export interface NotificationEmail {
	to: string;
	subject: string;
	message: string;
}

/**
 * Send a welcome email to a new user
 */
export async function sendWelcomeEmail(options: WelcomeEmail): Promise<void> {
	await resend.send({
		to: [{ email: options.to }],
		subject: `Welcome to ${APP_NAME}!`,
		text: `Hi ${options.userName},\n\nWelcome to ${APP_NAME}! We're excited to have you on board.\n\nGet started by connecting your social media accounts and scheduling your first post.\n\nBest regards,\nThe ${APP_NAME} Team`,
		html: `
			<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
				<div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
					<h1 style="color: white; margin: 0; font-size: 28px;">Welcome to ${APP_NAME}!</h1>
				</div>
				<div style="background: #f7fafc; padding: 30px; border-radius: 0 0 10px 10px;">
					<p style="font-size: 16px; color: #2d3748; line-height: 1.6;">
						Hi <strong>${escapeHtml(options.userName)}</strong>,
					</p>
					<p style="font-size: 16px; color: #2d3748; line-height: 1.6;">
						Welcome to ${APP_NAME}! We're excited to have you on board.
					</p>
					<div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #667eea;">
						<h3 style="margin-top: 0; color: #2d3748;">Get started:</h3>
						<ul style="color: #4a5568; line-height: 1.8;">
							<li>Connect your Facebook and Instagram accounts</li>
							<li>Upload your first media</li>
							<li>Schedule your first post</li>
						</ul>
					</div>
					<div style="text-align: center; margin-top: 30px;">
						<a href="${escapeHtml(env.FRONTEND_URL || 'http://localhost:3000')}/dashboard" 
							style="background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">
							Go to Dashboard
						</a>
					</div>
					<p style="font-size: 14px; color: #718096; margin-top: 30px; text-align: center;">
						Best regards,<br/>
						The ${APP_NAME} Team
					</p>
				</div>
			</div>
		`,
	});
}

/**
 * Send a generic notification email
 */
export async function sendNotificationEmail(options: NotificationEmail): Promise<void> {
	await resend.send({
		to: [{ email: options.to }],
		subject: options.subject,
		text: options.message,
		html: `
			<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
				<div style="background: #f7fafc; padding: 30px; border-radius: 10px; border-left: 4px solid #667eea;">
					<h2 style="color: #2d3748; margin-top: 0;">${escapeHtml(options.subject)}</h2>
					<p style="color: #4a5568; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(options.message)}</p>
				</div>
			</div>
		`,
	});
}

export interface PublicationSuccessEmail {
	to: string;
	platform: string;
	postUrl?: string;
	scheduledFor?: Date;
}

/**
 * Send notification when a post is successfully published
 */
export async function sendPublicationSuccessEmail(options: PublicationSuccessEmail): Promise<void> {
	const wasScheduled = Boolean(options.scheduledFor);
	const subject = wasScheduled
		? `Your scheduled ${options.platform} post has been published!`
		: `Your ${options.platform} post was published successfully!`;

	const scheduledText = wasScheduled
		? `\n\nIt was scheduled for ${options.scheduledFor!.toLocaleString()}.`
		: '';

	const viewPostLink = options.postUrl
		? `\n\nView your post: ${options.postUrl}`
		: '';

	await resend.send({
		to: [{ email: options.to }],
		subject,
		text: `Your post has been successfully published to ${options.platform}!${scheduledText}${viewPostLink}\n\nThank you for using ${APP_NAME}.`,
		html: `
			<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
				<div style="background: #f0fdf4; padding: 30px; border-radius: 10px; border-left: 4px solid #10b981;">
					<h2 style="color: #065f46; margin-top: 0;">✅ Post Published Successfully!</h2>
					<p style="color: #047857; font-size: 16px;">
						Your post has been successfully published to <strong>${escapeHtml(options.platform)}</strong>!
					</p>
					${wasScheduled ? `
						<p style="color: #047857; font-size: 14px;">
							It was scheduled for ${escapeHtml(options.scheduledFor!.toLocaleString())}.
						</p>
					` : ''}
					${options.postUrl ? `
						<div style="text-align: center; margin-top: 20px;">
							<a href="${escapeHtml(options.postUrl)}" 
								style="background: #10b981; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">
								View Your Post
							</a>
						</div>
					` : ''}
					<p style="color: #6b7280; font-size: 14px; margin-top: 20px; text-align: center;">
						Thank you for using ${APP_NAME}.
					</p>
				</div>
			</div>
		`,
	});
}

export interface PublicationFailureEmail {
	to: string;
	platform: string;
	errorMessage: string;
}

/**
 * Send notification when a post fails to publish
 */
export async function sendPublicationFailureEmail(options: PublicationFailureEmail): Promise<void> {
	await resend.send({
		to: [{ email: options.to }],
		subject: `Failed to publish your ${options.platform} post`,
		text: `Unfortunately, we couldn't publish your post to ${options.platform}.\n\nError: ${options.errorMessage}\n\nPlease check your account connection and try again. If the problem persists, contact support.`,
		html: `
			<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
				<div style="background: #fef2f2; padding: 30px; border-radius: 10px; border-left: 4px solid #ef4444;">
					<h2 style="color: #991b1b; margin-top: 0;">❌ Publication Failed</h2>
					<p style="color: #7f1d1d; font-size: 16px;">
						Unfortunately, we couldn't publish your post to <strong>${escapeHtml(options.platform)}</strong>.
					</p>
					<div style="background: white; padding: 15px; border-radius: 5px; margin: 15px 0;">
						<p style="color: #6b7280; font-size: 14px; margin: 0;">
							<strong>Error:</strong><br/>
							${escapeHtml(options.errorMessage)}
						</p>
					</div>
					<p style="color: #7f1d1d; font-size: 14px;">
						Please check your account connection and try again. If the problem persists, contact support.
					</p>
					<div style="text-align: center; margin-top: 20px;">
						<a href="${escapeHtml(env.FRONTEND_URL || 'http://localhost:3000')}/social-accounts" 
							style="background: #ef4444; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">
							Check Account Connection
						</a>
					</div>
				</div>
			</div>
		`,
	});
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

export const notificationEmailSender = {
	sendWelcome: sendWelcomeEmail,
	sendNotification: sendNotificationEmail,
	sendPublicationSuccess: sendPublicationSuccessEmail,
	sendPublicationFailure: sendPublicationFailureEmail,
};
