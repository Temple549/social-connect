'use client';

import { Suspense } from 'react';
import { Calendar } from '@/components/features/Calendar';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';

// Dashboard pages require authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

export default function CalendarPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <LoadingSpinner size="lg" />
        </div>
      }
    >
      <Calendar />
    </Suspense>
  );
}
