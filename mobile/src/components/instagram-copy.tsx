import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';
import { removeInstagramCopy } from '@/lib/api';
import {
  canHaveInstagramCopy,
  checkPost,
  type CheckedPost,
  type Content,
  type Media,
  type PostIssue,
} from '@/lib/contracts';
import { invalidateContent } from '@/lib/queries';
import { space, useTheme } from '@/lib/theme';
import { Button, Notice, Txt } from './ui';

/** What a fitted copy solves. Too many hashtags, for example, it does not. */
const FIXED_BY_FITTING = new Set<PostIssue['code']>([
  'FORMAT_NOT_SUPPORTED',
  'SHAPE_NOT_SUPPORTED',
  'FILE_TOO_LARGE',
]);

function canBeFitted(post: CheckedPost): boolean {
  return (
    post.media.length === 1 &&
    canHaveInstagramCopy(post.media[0]) &&
    checkPost('instagram', post).some(({ code }) => FIXED_BY_FITTING.has(code))
  );
}

/** Shown only while fitting the photo would help. */
export function FitButton({
  post,
  onPress,
  disabled,
}: {
  post: CheckedPost;
  onPress: () => void;
  disabled?: boolean;
}) {
  if (!canBeFitted(post)) return null;
  return (
    <Button
      title="Fit for Instagram"
      icon="crop-outline"
      disabled={disabled}
      onPress={onPress}
      style={{ marginTop: space.sm }}
    />
  );
}

/** Offers to fit a photo that Instagram refuses, and to change or remove the copy that was made. */
export function InstagramCopy({ post, media }: { post: Content; media: Media[] }) {
  const t = useTheme();
  const client = useQueryClient();
  const remove = useMutation({
    mutationFn: (mediaId: string) => removeInstagramCopy(post.id, mediaId),
    onSettled: () => invalidateContent(client, post.id),
  });
  const openFit = () => router.push(`/fit/${post.id}`);
  const photo = media.length === 1 ? media[0] : undefined;
  if (!photo?.instagram) {
    return <FitButton post={{ caption: post.caption, media }} onPress={openFit} />;
  }

  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="caption" color={t.muted}>
        {`Uses a fitted copy, ${photo.instagram.width} \u00d7 ${photo.instagram.height}.`}
      </Txt>
      {remove.error ? <Notice tone="danger" text={remove.error.message} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button
          title="Change"
          variant="secondary"
          disabled={remove.isPending}
          onPress={openFit}
          style={{ flexGrow: 1 }}
        />
        <Button
          title="Remove copy"
          variant="secondary"
          loading={remove.isPending}
          onPress={() => remove.mutate(photo.id)}
          style={{ flexGrow: 1 }}
        />
      </View>
    </View>
  );
}
