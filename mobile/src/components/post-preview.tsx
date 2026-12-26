import { Image } from 'expo-image';
import { View } from 'react-native';
import type { Media, SocialAccount } from '@/lib/contracts';
import { platformName } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { Card, Txt } from './ui';
import { VideoPlayer } from './video-player';

/** Roughly how a post will look. Nothing is imitated that the platforms do not document. */
export function PostPreview({
  account,
  caption,
  media,
  asReel = false,
}: {
  account: Pick<SocialAccount, 'platform' | 'accountName'>;
  caption: string | null;
  media: Media[];
  /** Whether a video goes to Facebook as a Reel. */
  asReel?: boolean;
}) {
  const t = useTheme();
  const [only] = media.length === 1 ? media : [];
  const original = only?.type === 'image' ? only : undefined;
  const video = only?.type === 'video' ? only : undefined;
  const image = (account.platform === 'instagram' && original?.instagram) || original;
  const reelNote =
    video && account.platform === 'instagram'
      ? 'Instagram shows videos as Reels. '
      : video && asReel
        ? 'Facebook shows it as a Reel. '
        : '';
  const text = caption ? <Txt style={{ padding: space.md }}>{caption}</Txt> : null;
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <Txt variant="label" style={{ padding: space.md }}>
        {account.accountName}
      </Txt>
      {account.platform === 'facebook' ? text : null}
      {image ? (
        <Image
          source={image.url}
          accessibilityLabel="The photo of this post"
          contentFit="contain"
          style={{
            width: '100%',
            aspectRatio: image.width && image.height ? image.width / image.height : 1,
            backgroundColor: t.sunken,
          }}
        />
      ) : null}
      {video ? (
        <VideoPlayer uri={video.url} label="The video of this post" style={{ borderRadius: 0 }} />
      ) : null}
      {account.platform === 'instagram' ? text : null}
      <View style={{ borderTopWidth: 1, borderTopColor: t.border, padding: space.md }}>
        <Txt variant="caption" color={t.muted}>
          {`${reelNote}Approximate. ${platformName[account.platform]} may show it slightly differently.`}
        </Txt>
      </View>
    </Card>
  );
}
