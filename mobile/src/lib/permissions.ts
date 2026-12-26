/** Meta permission names in plain words. Same wording as the web app. */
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

export const describePermission = (name: string) => DESCRIPTIONS[name] ?? name;
