'use client';

import { Button } from '@/components/ui/Button';
import { Logo } from '@/components/ui/Logo';

/** Shown when a page fails in a way nobody planned for. What was saved on the server is safe. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main role="alert" className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-4 text-center">
      <Logo className="h-12 w-12" />
      <h1 className="mt-6 text-2xl font-bold text-gray-900">Something went wrong</h1>
      <p className="mt-2 max-w-md text-gray-600">
        This page could not be shown. Your posts and accounts are not affected. If you just published something, look at
        the post before you publish it again.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button onClick={reset}>Try again</Button>
        <Button variant="secondary" onClick={() => window.location.assign('/dashboard')}>
          Go to the dashboard
        </Button>
      </div>
    </main>
  );
}
