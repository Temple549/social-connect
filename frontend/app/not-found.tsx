import Link from 'next/link';
import { Logo } from '@/components/ui/Logo';

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-4 text-center">
      <Logo className="h-12 w-12" />
      <h1 className="mt-6 text-2xl font-bold text-gray-900">This page does not exist</h1>
      <p className="mt-2 text-gray-600">The address may be mistyped, or the page was removed.</p>
      <Link href="/dashboard" className="mt-6 rounded font-medium text-blue-600 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500">
        Go to the dashboard
      </Link>
    </main>
  );
}
