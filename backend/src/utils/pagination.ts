import type { Pagination } from '../contracts';

export interface PageRequest {
  page: number;
  limit: number;
}

export interface Page<T> {
  items: T[];
  pagination: Pagination;
}

export function describePage({ page, limit }: PageRequest, total: number): Pagination {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

/** Page through a list that is already in memory. */
export function pageOfArray<T>(items: T[], request: PageRequest): Page<T> {
  const start = (request.page - 1) * request.limit;
  return {
    items: items.slice(start, start + request.limit),
    pagination: describePage(request, items.length),
  };
}
