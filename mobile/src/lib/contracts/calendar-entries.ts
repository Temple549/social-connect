// GENERATED from frontend/lib by `npm run contracts:sync` in mobile/. Do not edit here.

import { contentStatusFrom } from './index';
import type { CalendarPost, Content } from './index';
import { dayIn } from './zoned-time';

/** A post on one day. If its platforms are due on different days, it has an entry on each. */
export interface CalendarEntry {
  post: CalendarPost;
  publications: CalendarPost['publications'];
  day: string;
  /** The earliest of its times on this day. */
  at: string;
  status: Content['status'];
  /** When it waits to go out, if it can be moved. */
  waitsUntil?: string;
}

export function entriesByDay(posts: CalendarPost[], zone: string): Map<string, CalendarEntry[]> {
  const days = new Map<string, CalendarEntry[]>();
  for (const post of posts) {
    const ownDays = new Map<string, CalendarPost['publications']>();
    for (const publication of post.publications) {
      const day = dayIn(zone, publication.dueAt);
      ownDays.set(day, [...(ownDays.get(day) ?? []), publication]);
    }
    for (const [day, publications] of ownDays) {
      const status = contentStatusFrom(publications.map((publication) => publication.status));
      const entry: CalendarEntry = {
        post,
        publications,
        day,
        at: publications.map(({ dueAt }) => dueAt).sort()[0],
        status,
        // "Scheduled" means that one is waiting and none has started
        waitsUntil:
          status === 'scheduled' ? publications.find((publication) => publication.status === 'pending')?.dueAt : undefined,
      };
      days.set(day, [...(days.get(day) ?? []), entry]);
    }
  }
  for (const entries of days.values()) entries.sort((a, b) => a.at.localeCompare(b.at));
  return days;
}
