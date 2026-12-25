import { useQuery } from '@tanstack/react-query';
import { isTimeZone, type Content } from './contracts';
import { deviceZone, formatInZone, zoneName, type DateStyle } from './contracts/zoned-time';
import { whenIn } from './format';
import { workspace as workspaceQuery } from './queries';
import { useSession } from './session';

/**
 * The zone in which every time in the app is shown and chosen: the workspace's, or this
 * phone's until one is chosen. Whoever asks the person for a time must also show `name`.
 */
export function useTimeZone() {
  const { profile } = useSession();
  const { data, isPending, fetchStatus } = useQuery({
    ...workspaceQuery,
    enabled: profile !== null,
  });
  // The copy saved when signing in fills in until the answer arrives, or while offline.
  const chosen = (data ?? profile?.workspace)?.timeZone;
  const isChosen = isTimeZone(chosen);
  const zone = isChosen ? chosen : deviceZone();
  const when = (value: string | Date) => whenIn(zone, value);

  return {
    zone,
    name: zoneName(zone),
    /** False if the workspace has no zone yet. */
    isChosen,
    /** False while it is still being asked, so that nobody chooses a zone twice. */
    isKnown: isChosen || !isPending || fetchStatus === 'paused',
    format: (value: string | Date, style: DateStyle) => formatInZone(zone, value, style),
    /** "Today, 3:21 PM", or the date. */
    when,
    describe: (content: Content) =>
      content.scheduledAt && content.status !== 'draft'
        ? when(content.scheduledAt)
        : `Created ${when(content.createdAt).replace(/^[TY]/, (letter) => letter.toLowerCase())}`,
  };
}
