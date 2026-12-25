import { Types } from 'mongoose';
import {
  CALENDAR_CAPTION_LENGTH,
  ENDING_NOTICE_DAYS,
  MAX_NOTIFICATIONS,
  PUBLISHED_NEWS_DAYS,
  type Notification,
  type Notifications,
} from '../contracts';
import { Content } from '../models/Content';
import { Publication } from '../models/Publication';
import { ISocialAccount, SocialAccount } from '../models/SocialAccount';
import { User } from '../models/User';
import type { StoredPublication } from './PublicationService';

const DAY_MS = 86_400_000;
/** A post has at most one publication per platform. */
const PLATFORMS_PER_POST = 2;

type Line = Omit<Notification, 'isNew'>;
type StoredAccount = ISocialAccount & { _id: Types.ObjectId };

const EMPTY = { accountName: null, contentId: null, caption: null, reason: null, endsAt: null, waitingPosts: null };
const KINDS = { failed: 'post_failed', needs_review: 'post_unclear', published: 'post_published' } as const;
type Settled = keyof typeof KINDS;

/** The latest posts with one of these results. Results from before `settledAt` existed have no time and are left out. */
async function postLines(
  workspace: Types.ObjectId,
  statuses: Settled[],
  since?: Date
): Promise<{ lines: Line[]; complete: boolean }> {
  // Reading one more than fits shows whether something was left out
  const limit = MAX_NOTIFICATIONS * PLATFORMS_PER_POST + 1;
  const results = await Publication.find({
    workspace,
    status: { $in: statuses },
    settledAt: since ? { $gte: since } : { $exists: true },
  })
    .sort({ settledAt: -1, _id: -1 })
    .limit(limit)
    .lean<StoredPublication[]>();

  // The same result on both platforms is one line
  const groups = new Map<string, StoredPublication[]>();
  for (const result of results) {
    const reason = result.status === 'failed' ? (result.error?.message ?? '') : '';
    const key = `${result.content}:${result.status}:${reason}`;
    groups.set(key, [...(groups.get(key) ?? []), result]);
  }
  const shown = [...groups.values()].slice(0, MAX_NOTIFICATIONS);
  const contents = await Content.find({ _id: { $in: shown.map(([first]) => first.content) }, workspace })
    .select('caption')
    .lean();
  const captions = new Map(contents.map(({ _id, caption }) => [_id.toString(), caption]));

  const lines = shown.flatMap((group): Line[] => {
    const [latest] = group;
    const contentId = latest.content.toString();
    // Deleted between the two reads
    if (!captions.has(contentId)) return [];
    const caption = captions.get(contentId);
    return [
      {
        ...EMPTY,
        id: group.map(({ _id, status }) => `${_id}:${status}`).sort().join('+'),
        kind: KINDS[latest.status as Settled],
        at: latest.settledAt!.toISOString(),
        platforms: group.map(({ platform }) => platform).sort(),
        contentId,
        caption: caption ? [...caption].slice(0, CALENDAR_CAPTION_LENGTH).join('') : null,
        reason: latest.status === 'failed' ? (latest.error?.message ?? null) : null,
      },
    ];
  });
  return { lines, complete: results.length < limit && groups.size <= MAX_NOTIFICATIONS };
}

/** Since when an account does not work, or when its access ends if that is near. */
function troubleOf(account: StoredAccount, now: Date): { since: Date; endsAt?: Date } | null {
  if (account.status === 'expired' || account.status === 'error') {
    return { since: account.problemSince ?? account.updatedAt };
  }
  if (account.status !== 'connected') return null;
  const ends = [account.tokenExpiresAt, account.dataAccessExpiresAt].filter((date) => !!date);
  if (ends.length === 0) return null;
  const endsAt = new Date(Math.min(...ends.map((date) => date.getTime())));
  const since = new Date(endsAt.getTime() - ENDING_NOTICE_DAYS * DAY_MS);
  if (since > now) return null;
  return endsAt > now ? { since, endsAt } : { since: endsAt };
}

async function accountLines(workspace: Types.ObjectId, now: Date): Promise<Line[]> {
  const accounts = await SocialAccount.find({ workspace }).lean<StoredAccount[]>();
  const troubled = accounts.flatMap((account) => {
    const trouble = troubleOf(account, now);
    return trouble ? [{ account, ...trouble }] : [];
  });
  if (troubled.length === 0) return [];

  const waiting = await Publication.aggregate<{ _id: Types.ObjectId; posts: number }>([
    { $match: { workspace, status: 'pending', socialAccount: { $in: troubled.map(({ account }) => account._id) } } },
    { $group: { _id: '$socialAccount', posts: { $sum: 1 } } },
  ]);
  const postsOf = new Map(waiting.map(({ _id, posts }) => [_id.toString(), posts]));

  return troubled.map(({ account, since, endsAt }) => ({
    ...EMPTY,
    id: `${account._id}:${endsAt ? 'ending' : 'ended'}`,
    kind: endsAt ? 'account_ending' : 'account_ended',
    at: since.toISOString(),
    platforms: [account.platform],
    accountName: account.accountName,
    endsAt: endsAt?.toISOString() ?? null,
    waitingPosts: postsOf.get(account._id.toString()) ?? 0,
  }));
}

/**
 * What happened, read from the posts and accounts themselves. There is no second list that could
 * miss something, repeat it, or disagree: a problem is here exactly for as long as it exists.
 */
export async function getNotifications(workspaceId: string, userId: string, now = new Date()): Promise<Notifications> {
  const workspace = new Types.ObjectId(workspaceId);
  const [user, problems, published, accounts] = await Promise.all([
    User.findById(userId).select('notificationsSeenAt').lean(),
    postLines(workspace, ['failed', 'needs_review']),
    postLines(workspace, ['published'], new Date(now.getTime() - PUBLISHED_NEWS_DAYS * DAY_MS)),
    accountLines(workspace, now),
  ]);
  const seenAt = user?.notificationsSeenAt?.getTime() ?? 0;
  const withNew = (lines: Line[]): Notification[] =>
    lines
      .map((line) => ({ ...line, isNew: Date.parse(line.at) > seenAt }))
      .sort((a, b) => b.at.localeCompare(a.at));

  const needsYou = withNew([...accounts, ...problems.lines]);
  const news = withNew(published.lines);
  return {
    needsYou,
    published: news,
    newCount: [...needsYou, ...news].filter(({ isNew }) => isNew).length,
    complete: problems.complete && published.complete,
  };
}

/** Remember what was shown. It never goes back, and never covers what is still to come. */
export async function markNotificationsSeen(userId: string, upTo: Date): Promise<void> {
  const time = new Date(Math.min(upTo.getTime(), Date.now()));
  await User.updateOne({ _id: userId }, { $max: { notificationsSeenAt: time } }, { timestamps: false });
}
