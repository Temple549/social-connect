import type { Platform } from '@/types/api';

export const PLATFORMS = ['facebook', 'instagram'] as const satisfies readonly Platform[];
export const PLATFORM_NAMES: Record<Platform, string> = { facebook: 'Facebook', instagram: 'Instagram' };
export const PLATFORM_ICONS: Record<Platform, string> = { facebook: '📘', instagram: '📷' };

/** Where a link to the comments of a post on one platform leads. */
export const commentsAnchor = (platform: Platform): string => `comments-${platform}`;
