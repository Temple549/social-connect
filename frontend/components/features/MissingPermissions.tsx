const DESCRIPTIONS: Record<string, string> = {
  pages_show_list: 'See your list of Pages',
  pages_read_engagement: 'Read Page content',
  pages_manage_posts: 'Publish to your Page',
  pages_read_user_content: 'Read comments on your Page',
  pages_manage_engagement: 'Reply to comments on your Page',
  read_insights: 'Read Page insights',
  instagram_basic: 'See your Instagram account',
  instagram_content_publish: 'Publish to Instagram',
  instagram_manage_comments: 'Read and reply to Instagram comments',
  instagram_manage_insights: 'Read Instagram insights',
  ads_read: 'Read your ad performance',
};

/** Permissions that were not granted, in plain words. */
export function MissingPermissions({ permissions }: { permissions: string[] }) {
  if (permissions.length === 0) return null;
  return (
    <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-lg text-sm text-yellow-800">
      <p className="font-medium">Some permissions were not granted:</p>
      <ul className="list-disc list-inside mt-1">
        {permissions.map((permission) => (
          <li key={permission}>{DESCRIPTIONS[permission] ?? permission}</li>
        ))}
      </ul>
    </div>
  );
}
