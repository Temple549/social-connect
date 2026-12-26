/**
 * What each feature needs from Meta. Source and access date: .agent/rea/META_SETUP.md
 */
import type { Capabilities, Platform } from '../contracts';

const PAGE_ACCESS = ['pages_show_list', 'pages_read_engagement'];
const INSTAGRAM_ACCESS = [...PAGE_ACCESS, 'pages_read_user_content', 'instagram_basic'];

const REQUIRED: Record<Platform, Record<keyof Capabilities, string[]>> = {
  facebook: {
    publish: [...PAGE_ACCESS, 'pages_manage_posts'],
    comments: [...PAGE_ACCESS, 'pages_read_user_content', 'pages_manage_engagement'],
    insights: [...PAGE_ACCESS, 'read_insights'],
  },
  instagram: {
    publish: [...INSTAGRAM_ACCESS, 'instagram_content_publish'],
    comments: [...INSTAGRAM_ACCESS, 'instagram_manage_comments'],
    insights: [...INSTAGRAM_ACCESS, 'instagram_manage_insights'],
  },
};

export const META_OAUTH_PERMISSIONS: string[] = [
  ...new Set(Object.values(REQUIRED).flatMap((features) => Object.values(features).flat())),
];
export const META_ADS_OAUTH_PERMISSIONS = ['ads_read'];

/** A granted permission. With targetIds it covers only those Pages or accounts. */
export interface MetaGrant {
  permission: string;
  targetIds?: string[];
}

/** Permissions that apply to at least one of the given Meta IDs. */
export function permissionsFor(grants: MetaGrant[], ids: string[]): string[] {
  return grants
    .filter(({ targetIds }) => !targetIds?.length || targetIds.some((id) => ids.includes(id)))
    .map(({ permission }) => permission);
}

/** Whether a Page role allows creating posts. Newer Pages prefix their task names. */
export function canCreateContent(tasks: string[] | undefined): boolean {
  return (tasks ?? []).some((task) =>
    ['CREATE_CONTENT', 'MANAGE', 'FULL_CONTROL'].includes(task.replace('PROFILE_PLUS_', ''))
  );
}

export function describeAccess(
  platform: Platform,
  granted: string[],
  tasks: string[] | undefined
): { capabilities: Capabilities; missingPermissions: string[] } {
  const features = REQUIRED[platform];
  const allows = (feature: keyof Capabilities) =>
    features[feature].every((permission) => granted.includes(permission));

  return {
    capabilities: {
      publish: allows('publish') && canCreateContent(tasks),
      comments: allows('comments'),
      insights: allows('insights'),
    },
    missingPermissions: [...new Set(Object.values(features).flat())].filter(
      (permission) => !granted.includes(permission)
    ),
  };
}
