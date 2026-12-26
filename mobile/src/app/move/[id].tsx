import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScreenScroll } from '@/components/screen';
import { TimeFields } from '@/components/time-fields';
import { Button, Card, Notice, Txt } from '@/components/ui';
import { moveContent } from '@/lib/api';
import { ApiError } from '@/lib/client';
import { chooseTime, fieldsAt, type ClockFields } from '@/lib/contracts/zoned-time';
import { captionPreview } from '@/lib/format';
import { contentDetail, invalidateContent } from '@/lib/queries';
import { useTheme } from '@/lib/theme';
import { useTimeZone } from '@/lib/use-time-zone';

/** Moves a waiting post. `from` is the time the person was looking at. Nothing changes until Save. */
export default function MovePost() {
  const { id, from } = useLocalSearchParams<{ id: string; from: string }>();
  const t = useTheme();
  const client = useQueryClient();
  const { zone, name, format } = useTimeZone();
  const post = useQuery(contentDetail(id));
  const [edited, setEdited] = useState<ClockFields | null>(null);
  const fields = edited ?? fieldsAt(zone, from);
  const chosen = chooseTime(zone, fields);
  const unchanged = 'moment' in chosen && chosen.moment.getTime() === Date.parse(from);

  const move = useMutation({
    mutationFn: (scheduledAt: string) => moveContent(id, { scheduledAt, expectedAt: from }),
    onSuccess: () => router.back(),
    // Also after a refusal: it usually means that the post changed somewhere else.
    onSettled: () => invalidateContent(client, id),
  });
  // Trying again could not succeed: the post is no longer what this screen shows.
  const outdated = move.error instanceof ApiError && [404, 409].includes(move.error.status);

  return (
    <ScreenScroll>
      <Card>
        <Txt variant="label" numberOfLines={2}>
          {post.data ? captionPreview(post.data) : ' '}
        </Txt>
        {outdated ? null : (
          <Txt color={t.muted}>{`Currently scheduled for ${format(from, 'dayTime')}`}</Txt>
        )}
      </Card>
      {outdated ? null : (
        <TimeFields zoneName={name} value={fields} onChange={setEdited} chosen={chosen} />
      )}
      {move.error ? <Notice tone="danger" text={move.error.message} /> : null}
      {outdated ? (
        <Button title="Close" onPress={() => router.back()} />
      ) : (
        <Button
          title="Save"
          loading={move.isPending}
          disabled={unchanged || 'problem' in chosen}
          onPress={() => {
            if ('moment' in chosen) move.mutate(chosen.moment.toISOString());
          }}
        />
      )}
    </ScreenScroll>
  );
}
