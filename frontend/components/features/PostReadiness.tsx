'use client';

import { useQuery } from '@tanstack/react-query';
import { listMedia } from '@/lib/api/media';
import { checkPost, isPublishable, type PostIssue } from '@/lib/contracts';
import { usePublishedPlatforms } from '@/lib/hooks/usePublishedPlatforms';
import { PLATFORM_ICONS, PLATFORM_NAMES, PLATFORMS } from '@/lib/platforms';
import { InstagramCopy } from './InstagramCopy';
import { PostIssues } from './PostIssues';

/** What a fitted copy solves. Too many hashtags, for example, it does not. */
const FIXED_BY_FITTING = new Set<PostIssue['code']>(['FORMAT_NOT_SUPPORTED', 'SHAPE_NOT_SUPPORTED', 'FILE_TOO_LARGE']);

interface PostReadinessProps {
  contentId: string;
  caption: string | null;
}

/** Whether the saved post fits each platform it is not on yet, and what to change if not. */
export function PostReadiness({ contentId, caption }: PostReadinessProps) {
  const published = usePublishedPlatforms(contentId);
  const { data: media } = useQuery({ queryKey: ['media', contentId], queryFn: () => listMedia(contentId) });
  if (!media || published.isLoading) return null;

  const platforms = PLATFORMS.filter((platform) => !published.platforms.includes(platform));
  return (
    <section aria-label="Ready to publish?" className="border-t border-gray-200 pt-4">
      <h3 className="mb-3 text-sm font-medium text-gray-700">Ready to publish?</h3>
      <ul className="space-y-3">
        {platforms.map((platform) => {
          const issues = checkPost(platform, { caption, media });
          const ready = isPublishable(issues);
          return (
            <li key={platform} className="flex items-start gap-3 rounded-lg bg-gray-50 p-3">
              <span aria-hidden="true" className="text-xl">{PLATFORM_ICONS[platform]}</span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900">
                  {PLATFORM_NAMES[platform]}: {ready ? 'ready' : 'not ready'}
                </p>
                <PostIssues issues={issues} />
                {platform === 'instagram' && media.length === 1 && (
                  <InstagramCopy
                    contentId={contentId}
                    media={media[0]}
                    needed={issues.some(({ code }) => FIXED_BY_FITTING.has(code))}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
