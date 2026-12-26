'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { APIError, endpoints, request } from '@/lib/api/client';
import { newPasswordSchema } from '@/lib/contracts';
import { APP_NAME } from '@/lib/contracts/brand';

const invalidLinkMessage = 'This reset link is invalid or has expired. Request a new one.';

export default function ResetPasswordPage() {
	const router = useRouter();
	const [token, setToken] = useState<string | null>(null);
	const [password, setPassword] = useState('');
	const [confirmPassword, setConfirmPassword] = useState('');
	const [error, setError] = useState('');
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isComplete, setIsComplete] = useState(false);

	useEffect(() => {
		const updateToken = () => setToken(window.location.hash.slice(1));
		updateToken();
		window.addEventListener('hashchange', updateToken);
		return () => window.removeEventListener('hashchange', updateToken);
	}, []);

	useEffect(() => {
		if (!isComplete) return;
		const timeout = window.setTimeout(() => router.replace('/auth/login'), 1000);
		return () => window.clearTimeout(timeout);
	}, [isComplete, router]);

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setError('');

		if (!password || !confirmPassword) {
			setError('Enter and confirm your new password.');
			return;
		}
		const problem = newPasswordSchema.safeParse(password).error?.issues[0].message;
		if (problem) {
			setError(problem);
			return;
		}
		if (password !== confirmPassword) {
			setError('The passwords do not match.');
			return;
		}
		if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
			setError(invalidLinkMessage);
			return;
		}

		setIsSubmitting(true);
		try {
			await request(endpoints.resetPassword, { body: { token, password } });
			window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
			setIsComplete(true);
		} catch (requestError) {
			setError(
				requestError instanceof APIError && requestError.status === 429
					? requestError.message
					: invalidLinkMessage
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	if (token === null) {
		return (
			<main className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
				<p className="text-sm text-gray-600" role="status">Checking reset link...</p>
			</main>
		);
	}

	if (!/^[a-f0-9]{64}$/i.test(token)) {
		return (
			<main className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4">
				<div className="max-w-md w-full space-y-5 text-center">
					<p className="text-sm text-red-700" role="alert">{invalidLinkMessage}</p>
					<Link href="/auth/forgot-password" className="font-medium text-blue-600 hover:text-blue-500">
						Request another reset link
					</Link>
				</div>
			</main>
		);
	}

	return (
		<main className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
			<div className="max-w-md w-full space-y-8">
				<header>
					<h1 className="text-center text-3xl font-bold text-gray-900">Reset your password</h1>
					<p className="mt-2 text-center text-sm text-gray-600">
						Choose a new password for your {APP_NAME} account.
					</p>
				</header>

				{isComplete ? (
					<p className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800" role="status">
						Your password has been reset. Returning to login...
					</p>
				) : (
					<form className="space-y-6" onSubmit={handleSubmit}>
						{error && <p className="text-sm text-red-700" role="alert">{error}</p>}
						<div className="space-y-4">
							<Input
								label="New password"
								type="password"
								name="password"
								value={password}
								onChange={(event) => setPassword(event.target.value)}
								autoComplete="new-password"
								required
							/>
							<Input
								label="Confirm new password"
								type="password"
								name="confirmPassword"
								value={confirmPassword}
								onChange={(event) => setConfirmPassword(event.target.value)}
								autoComplete="new-password"
								required
							/>
						</div>
						<p className="text-xs text-gray-600">Use at least 8 characters.</p>
						<Button type="submit" className="w-full" isLoading={isSubmitting} disabled={isSubmitting}>
							Reset password
						</Button>
					</form>
				)}

				<p className="text-center text-sm">
					<Link href="/auth/login" className="font-medium text-blue-600 hover:text-blue-500">
						Back to login
					</Link>
				</p>
			</div>
		</main>
	);
}