import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { Platform } from './contracts';
import { publicationsFor } from './queries';

/** The platforms a post is public on, and which of them the person is looking at. A new post has none. */
export function usePublishedPlatforms(contentId: string | undefined, first?: Platform) {
  const [choice, setChoice] = useState<Platform | null>(first ?? null);
  const query = useQuery({ ...publicationsFor(contentId ?? ''), enabled: Boolean(contentId) });
  const platforms = (query.data ?? [])
    .filter(({ status }) => status === 'published')
    .map(({ platform }) => platform);
  const selected: Platform | undefined =
    choice && platforms.includes(choice) ? choice : platforms[0];
  return { query, platforms, selected, select: setChoice };
}
