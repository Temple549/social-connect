import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getContentPublications } from '@/lib/api/content';
import { getToken } from '@/lib/auth/session';
import type { Platform } from '@/types/api';

/** The platforms a post is public on, and which of them the user is looking at. */
export function usePublishedPlatforms(contentId: string) {
  const token = getToken();
  const [choice, setChoice] = useState<Platform | null>(null);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['publications', contentId],
    queryFn: () => getContentPublications(contentId, token!),
    enabled: !!token,
  });
  const platforms = (data ?? []).filter(({ status }) => status === 'published').map(({ platform }) => platform);
  return {
    platforms,
    selected: choice && platforms.includes(choice) ? choice : platforms[0],
    select: setChoice,
    isLoading,
    error,
    refetch,
  };
}
