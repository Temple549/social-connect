import { useQuery } from '@tanstack/react-query';
import { getNotifications } from '@/lib/api/notifications';

export const NOTIFICATIONS_KEY = ['notifications'];

/** Read once for the bell and the home page together, so the two never disagree. */
export function useNotifications() {
  return useQuery({
    queryKey: NOTIFICATIONS_KEY,
    queryFn: getNotifications,
    refetchInterval: 60_000,
    refetchOnWindowFocus: 'always',
  });
}
