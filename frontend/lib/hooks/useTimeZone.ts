import { useQuery } from '@tanstack/react-query';
import { getWorkspace } from '@/lib/api/workspace';
import * as session from '@/lib/auth/session';
import { isTimeZone } from '@/lib/contracts';
import { deviceZone, formatInZone, zoneName, type DateStyle } from '@/lib/time-zone';
import type { Workspace } from '@/types/api';

export const WORKSPACE_KEY = ['workspace'];

/**
 * The zone in which every time in the app is shown and chosen: the workspace's, or this
 * device's until one is chosen. Whoever asks the user for a time must also show `name`.
 */
export function useTimeZone() {
  const { data, isPending } = useQuery({ queryKey: WORKSPACE_KEY, queryFn: getWorkspace, staleTime: 5 * 60_000 });
  // The copy saved when signing in fills in until the answer arrives, or if it does not
  const workspace: Workspace | null = data ?? session.getWorkspace();
  const chosen = workspace?.timeZone;
  const isChosen = isTimeZone(chosen);
  const zone = isChosen ? chosen : deviceZone();
  return {
    zone,
    name: zoneName(zone),
    /** False if the workspace has no zone yet. */
    isChosen,
    /** False while it is still being asked, so that nobody chooses a zone twice. */
    isKnown: isChosen || !isPending,
    format: (value: string | Date, style: DateStyle = 'dateTime') => formatInZone(zone, value, style),
  };
}
