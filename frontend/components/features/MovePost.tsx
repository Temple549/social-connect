'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { Modal } from '@/components/ui/Modal';
import { APIError } from '@/lib/api/client';
import { moveContent } from '@/lib/api/content';
import { useTimeZone } from '@/lib/hooks/useTimeZone';
import { chooseTime, fieldsAt, type ClockFields } from '@/lib/time-zone';
import type { CalendarPost } from '@/types/api';
import { TimeFields } from './TimeFields';

interface MovePostProps {
  post: Pick<CalendarPost, 'id' | 'caption'>;
  /** When it is waiting to go out, as shown on screen. */
  from: string;
  /** The day it was dropped on, if it was dragged. */
  toDay?: string;
  onClose: () => void;
  onMoved: (to: string) => void;
}

/** Nothing changes until Save, also after dragging. */
export function MovePost({ post, from, toDay, onClose, onMoved }: MovePostProps) {
  const queryClient = useQueryClient();
  const { zone, name, format } = useTimeZone();
  const current = fieldsAt(zone, from);
  const [edited, setEdited] = useState<ClockFields | null>(null);
  const fields = edited ?? { ...current, date: toDay ?? current.date };
  const chosen = chooseTime(zone, fields);
  const unchanged = 'moment' in chosen && chosen.moment.getTime() === Date.parse(from);

  const move = useMutation({
    mutationFn: (scheduledAt: string) => moveContent(post.id, { scheduledAt, expectedAt: from }),
    // Also after a refusal: it usually means that the post changed elsewhere.
    // Waiting for it means the post is already on its new day when the window closes.
    onSettled: () =>
      Promise.all(
        [['calendar'], ['content'], ['publications', post.id]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey })
        )
      ),
  });
  // Trying again could not succeed: the post is no longer what this window shows
  const outdated = move.error instanceof APIError && [404, 409].includes(move.error.status);

  return (
    <Modal isOpen onClose={onClose} title="Move this post?">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if ('problem' in chosen || unchanged || outdated) return;
          move.mutate(chosen.moment.toISOString(), { onSuccess: (_content, to) => onMoved(to) });
        }}
        className="space-y-4"
      >
        <p className="line-clamp-2 break-words text-sm text-gray-600">{post.caption || 'No caption'}</p>
        {!outdated && (
          <>
            <p className="text-sm text-gray-900">
              Currently scheduled for <strong className="font-medium">{format(from, 'dayTime')}</strong>
            </p>
            <TimeFields zone={zone} zoneName={name} value={fields} onChange={setEdited} chosen={chosen} />
          </>
        )}
        {move.error && (
          <div role="alert">
            <ErrorMessage title="The post was not moved" message={move.error.message} />
          </div>
        )}
        <div className="flex gap-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={move.isPending} className="flex-1">
            {outdated ? 'Close' : 'Cancel'}
          </Button>
          {!outdated && (
            <Button
              type="submit"
              isLoading={move.isPending}
              disabled={move.isPending || unchanged || 'problem' in chosen}
              className="flex-1"
            >
              Save
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
