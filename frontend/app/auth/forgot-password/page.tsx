'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { apiRequest, APIError } from '@/lib/api/client';

export default function ForgotPasswordPage() {
	const [email, setEmail] = useState('');
	const [error, setError] = useState('');
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isSubmitted, setIsSubmitted] = useState(false);

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setError('');
		setIsSubmitting(true);

		try {
			await apiRequest<{ message: string }>('/auth/forgot-password', {
				method: 'POST',
				body: JSON.stringify({ email }),
			});
			setIsSubmitted(true);
		} catch (requestError) {
			setError(
				requestError instanceof APIError && requestError.status === 429
					? requestError.message
					: 'We could not process that request right now. Please try again.'
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<main className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
			<div className="max-w-md w-full space-y-8">
				<header>
					<h1 className="text-center text-3xl font-bold text-gray-900">Forgot password?</h1>
					<p className="mt-2 text-center text-sm text-gray-600">
						Enter the email address associated with your account.
					</p>
				</header>

				{isSubmitted ? (
					<div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800" role="status">
						If an account exists for this email, we&apos;ve sent instructions to reset your password.
					</div>
				) : (
					<form className="space-y-6" onSubmit={handleSubmit}>
						{error && (
							<p className="text-sm text-red-700" role="alert">{error}</p>
						)}
						<Input
							label="Email"
							type="email"
							name="email"
							value={email}
							onChange={(event) => setEmail(event.target.value)}
							autoComplete="email"
							required
						/>
						<Button type="submit" className="w-full" isLoading={isSubmitting} disabled={isSubmitting}>
							Send reset instructions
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