import type { PropsWithChildren } from 'react';
import { View } from 'react-native';
import { checkPost, isPublishable, platformSchema, type CheckedPost } from '@/lib/contracts';
import { platformName } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { usePublishedPlatforms } from '@/lib/use-published-platforms';
import { PostIssues } from './post-issues';
import { Card, Icon, SectionHeader, Txt } from './ui';

/** Whether a post fits each platform it is not on yet. `children` go with Instagram's reasons. */
export function PostReadiness({
  contentId,
  post,
  children,
}: PropsWithChildren<{ contentId?: string; post: CheckedPost }>) {
  const t = useTheme();
  const { platforms: published } = usePublishedPlatforms(contentId);
  const platforms = platformSchema.options.filter((platform) => !published.includes(platform));
  return (
    <View style={{ gap: space.sm }}>
      <SectionHeader title="Ready to publish?" />
      {platforms.map((platform) => {
        const issues = checkPost(platform, post);
        const ready = isPublishable(issues);
        return (
          <Card key={platform} style={{ flexDirection: 'row', gap: space.md }}>
            <Icon name={platform === 'facebook' ? 'logo-facebook' : 'logo-instagram'} />
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="label">
                {`${platformName[platform]}: ${ready ? 'ready' : 'not ready'}`}
              </Txt>
              <PostIssues issues={issues} />
              {platform === 'instagram' ? children : null}
            </View>
            <Icon
              name={ready ? 'checkmark-circle' : 'alert-circle-outline'}
              color={ready ? t.success : t.danger}
            />
          </Card>
        );
      })}
    </View>
  );
}
