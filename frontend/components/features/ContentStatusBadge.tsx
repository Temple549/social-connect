import type { Content } from '@/types/api';

const STATUS: Record<Content['status'], { label: string; color: string }> = {
  draft: { label: 'Draft', color: 'bg-gray-100 text-gray-800' },
  scheduled: { label: 'Scheduled', color: 'bg-blue-100 text-blue-800' },
  queued: { label: 'Queued', color: 'bg-blue-100 text-blue-800' },
  publishing: { label: 'Publishing', color: 'bg-indigo-100 text-indigo-800' },
  published: { label: 'Published', color: 'bg-green-100 text-green-800' },
  failed: { label: 'Failed', color: 'bg-red-100 text-red-800' },
  needs_review: { label: 'Needs review', color: 'bg-yellow-100 text-yellow-800' },
};

export function ContentStatusBadge({ status }: { status: Content['status'] }) {
  const { label, color } = STATUS[status];
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${color}`}>
      {label}
    </span>
  );
}
