import { Types } from 'mongoose';
import { CALENDAR_CAPTION_LENGTH, MAX_CALENDAR_POSTS, type Calendar, type CalendarPost } from '../contracts';
import { Content } from '../models/Content';
import { Publication } from '../models/Publication';
import { SocialAccount } from '../models/SocialAccount';
import type { StoredPublication } from './PublicationService';

/** A post has at most one publication per platform. */
const PLATFORMS_PER_POST = 2;

/** The posts due from `from` up to, but not including, `to`, the earliest first. */
export async function getCalendar(workspaceId: string, from: Date, to: Date): Promise<Calendar> {
  const workspace = new Types.ObjectId(workspaceId);
  // Reading one more than fits shows whether something was left out
  const limit = MAX_CALENDAR_POSTS * PLATFORMS_PER_POST + 1;
  const due = await Publication.find({ workspace, dueAt: { $gte: from, $lt: to } })
    .sort({ dueAt: 1, _id: 1 })
    .limit(limit)
    .lean<StoredPublication[]>();

  const byPost = new Map<string, StoredPublication[]>();
  for (const publication of due) {
    const id = publication.content.toString();
    byPost.set(id, [...(byPost.get(id) ?? []), publication]);
  }
  const shown = [...byPost.keys()].slice(0, MAX_CALENDAR_POSTS);

  const [contents, accounts] = await Promise.all([
    Content.find({ _id: { $in: shown }, workspace }).select('caption status').lean(),
    SocialAccount.find({ _id: { $in: due.map(({ socialAccount }) => socialAccount) }, workspace })
      .select('accountName')
      .lean(),
  ]);
  const contentById = new Map(contents.map((content) => [content._id.toString(), content]));
  const nameById = new Map(accounts.map(({ _id, accountName }) => [_id.toString(), accountName]));

  const posts = shown.flatMap((id): CalendarPost[] => {
    const content = contentById.get(id);
    // Deleted between the two reads
    if (!content) return [];
    return [
      {
        id,
        // By character, so an emoji is never cut in half
        caption: content.caption ? [...content.caption].slice(0, CALENDAR_CAPTION_LENGTH).join('') : null,
        status: content.status,
        publications: byPost.get(id)!.map((publication) => ({
          id: publication._id.toString(),
          platform: publication.platform,
          accountName: nameById.get(publication.socialAccount.toString()) ?? null,
          status: publication.status,
          dueAt: publication.dueAt!.toISOString(),
        })),
      },
    ];
  });
  return { posts, complete: due.length < limit && byPost.size <= MAX_CALENDAR_POSTS };
}
