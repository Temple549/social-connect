import type { Pagination } from '@/types/api';
import { Button } from './Button';

interface PagerProps {
  pagination: Pagination;
  onPageChange: (page: number) => void;
}

/** Previous and next controls. Renders nothing when everything fits on one page. */
export function Pager({ pagination, onPageChange }: PagerProps) {
  const { page, totalPages, total } = pagination;
  if (totalPages <= 1) return null;

  return (
    <nav aria-label="Pagination" className="mt-4 flex items-center justify-between">
      <Button
        variant="secondary"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        Previous
      </Button>
      <p className="text-sm text-gray-600">
        Page {page} of {totalPages} ({total} total)
      </p>
      <Button
        variant="secondary"
        size="sm"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}
