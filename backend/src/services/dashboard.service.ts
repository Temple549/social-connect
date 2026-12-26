import { Types, type PipelineStage } from 'mongoose';
import {
  DASHBOARD_LIMITS,
  DASHBOARD_METRICS,
  OPEN_COMMENT_DAYS,
  type ComingPost,
  type Dashboard,
  type Draft,
  type LatestPost,
  type OpenComment,
} from '../contracts';
import { Comment } from '../models/Comment';
import { Content } from '../models/Content';
import { Metric } from '../models/Metric';
import { Publication } from '../models/Publication';
import { SocialAccount } from '../models/SocialAccount';
import { excerptOf } from '../utils/excerpt';
import type { StoredComment } from './comment.service';
import type { StoredPublication } from './PublicationService';

type Id = Types.ObjectId;

const DAY_MS = 86_400_000;
/** A post has at most one publication per platform. */
const PLATFORMS_PER_POST = 2;

/** The publications of the first posts in a sorted list, in the order of that list. */
function firstPosts(publications: StoredPublication[], limit: number): Array<[id: string, own: StoredPublication[]]> {
  const byPost = new Map<string, StoredPublication[]>();
  for (const publication of publications) {
    const id = publication.content.toString();
    byPost.set(id, [...(byPost.get(id) ?? []), publication]);
  }
  return [...byPost].slice(0, limit);
}

/** The start of each post's text. A post that is not in the answer was deleted meanwhile. */
async function captionsOf(workspace: Id, ids: Array<string | Id>): Promise<Map<string, string | null>> {
  if (ids.length === 0) return new Map();
  const contents = await Content.find({ _id: { $in: ids }, workspace }).select('caption').lean();
  return new Map(contents.map(({ _id, caption }) => [_id.toString(), caption ? excerptOf(caption) : null]));
}

async function comingUp(workspace: Id, now: Date): Promise<ComingPost[]> {
  const waiting = await Publication.find({ workspace, status: 'pending', dueAt: { $gt: now } })
    // By post as well, so that both platforms of one post stand together
    .sort({ dueAt: 1, content: 1, platform: 1 })
    .limit(DASHBOARD_LIMITS.comingUp * PLATFORMS_PER_POST)
    .lean<StoredPublication[]>();
  const posts = firstPosts(waiting, DASHBOARD_LIMITS.comingUp);
  const captions = await captionsOf(workspace, posts.map(([id]) => id));
  return posts.flatMap(([id, own]) =>
    captions.has(id)
      ? [
          {
            id,
            caption: captions.get(id)!,
            dueAt: own[0].dueAt!.toISOString(),
            platforms: own.map(({ platform }) => platform).sort(),
          },
        ]
      : []
  );
}

/** Meta's newest total of each metric, per publication. */
async function newestReadings(workspace: Id, publications: Id[]): Promise<Map<string, Map<string, number>>> {
  const newest = await Metric.aggregate<{ _id: { publication: Id; name: string }; value: number }>([
    {
      $match: {
        workspace,
        publication: { $in: publications },
        name: { $in: Object.values(DASHBOARD_METRICS).flat() },
      },
    },
    { $sort: { measuredAt: -1 } },
    { $group: { _id: { publication: '$publication', name: '$name' }, value: { $first: '$value' } } },
  ]);
  const readings = new Map<string, Map<string, number>>();
  for (const { _id, value } of newest) {
    const id = _id.publication.toString();
    readings.set(id, (readings.get(id) ?? new Map<string, number>()).set(_id.name, value));
  }
  return readings;
}

async function latestPosts(workspace: Id): Promise<LatestPost[]> {
  const published = { workspace, status: 'published' as const };
  const latest = await Publication.find(published)
    .sort({ publishedAt: -1, _id: -1 })
    .limit(DASHBOARD_LIMITS.latestPosts * PLATFORMS_PER_POST)
    .lean<StoredPublication[]>();
  const ids = firstPosts(latest, DASHBOARD_LIMITS.latestPosts).map(([id]) => id);
  if (ids.length === 0) return [];

  // Again by post: one platform can be published long before the other
  const all = await Publication.find({ ...published, content: { $in: ids } })
    .sort({ platform: 1 })
    .lean<StoredPublication[]>();
  const [captions, readings] = await Promise.all([
    captionsOf(workspace, ids),
    newestReadings(workspace, all.map(({ _id }) => _id)),
  ]);
  return ids.flatMap((id): LatestPost[] => {
    const own = all.filter(({ content }) => content.toString() === id);
    if (!captions.has(id) || own.length === 0) return [];
    return [
      {
        id,
        caption: captions.get(id)!,
        publications: own.map(({ _id, platform, publishedAt }) => ({
          platform,
          publishedAt: publishedAt?.toISOString() ?? null,
          readings: DASHBOARD_METRICS[platform].flatMap((name) => {
            const value = readings.get(_id.toString())?.get(name);
            return value === undefined ? [] : [{ name, value }];
          }),
        })),
      },
    ];
  });
}

/**
 * Comments by others that can be answered and have no answer from the user, sent with this app
 * or on the platform itself.
 */
async function openComments(workspace: Id, now: Date): Promise<Pick<Dashboard, 'comments' | 'moreComments'>> {
  const none = { comments: [], moreComments: false };
  const accounts = await SocialAccount.find({ workspace, status: 'connected' })
    .select('platform platformAccountId accountName')
    .lean();
  if (accounts.length === 0) return none;
  const posts = await Publication.find({
    workspace,
    status: 'published',
    publishedAt: { $gte: new Date(now.getTime() - OPEN_COMMENT_DAYS * DAY_MS) },
    // Connecting an account again makes a new record, so Meta's own ID counts as well
    $or: accounts.flatMap(({ _id, platform, platformAccountId }) => [
      { socialAccount: _id },
      { platform, platformAccountId },
    ]),
  })
    .select('_id')
    .lean();
  if (posts.length === 0) return none;

  const pages = accounts.filter(({ platform }) => platform === 'facebook').map((account) => account.platformAccountId);
  const usernames = accounts.filter(({ platform }) => platform === 'instagram').map(({ accountName }) => accountName);
  const byUser = [
    { platform: 'facebook', authorPlatformId: { $in: pages } },
    // Instagram gives authors another kind of ID than accounts, so only the username can be compared
    { platform: 'instagram', authorName: { $in: usernames } },
  ];
  const pipeline: PipelineStage[] = [
    {
      $match: {
        workspace,
        publication: { $in: posts.map(({ _id }) => _id) },
        status: 'active',
        canReply: true,
        parentComment: null,
        $nor: byUser,
      },
    },
    { $sort: { postedAt: -1, _id: -1 } },
    {
      $lookup: {
        from: Comment.collection.name,
        localField: '_id',
        foreignField: 'parentComment',
        pipeline: [
          { $match: { workspace, status: 'active', $or: [{ repliedAt: { $exists: true } }, ...byUser] } },
          { $limit: 1 },
          { $project: { _id: 1 } },
        ],
        as: 'answers',
      },
    },
    { $match: { answers: { $size: 0 } } },
    // One more than is shown tells whether there are more. Counting all of them takes seconds.
    { $limit: DASHBOARD_LIMITS.comments + 1 },
  ];
  const open = await Comment.aggregate<StoredComment>(pipeline);
  const shown = open.slice(0, DASHBOARD_LIMITS.comments);
  const captions = await captionsOf(workspace, shown.map(({ content }) => content));
  return {
    comments: shown.map(
      (comment): OpenComment => ({
        id: comment._id.toString(),
        contentId: comment.content.toString(),
        platform: comment.platform,
        authorName: comment.authorName ?? null,
        message: excerptOf(comment.message),
        postedAt: comment.postedAt?.toISOString() ?? null,
        caption: captions.get(comment.content.toString()) ?? null,
      })
    ),
    moreComments: open.length > shown.length,
  };
}

async function latestDrafts(workspace: Id): Promise<Draft[]> {
  const drafts = await Content.find({ workspace, status: 'draft' })
    .sort({ updatedAt: -1, _id: -1 })
    .limit(DASHBOARD_LIMITS.drafts)
    .select('caption updatedAt')
    .lean();
  return drafts.map(({ _id, caption, updatedAt }) => ({
    id: _id.toString(),
    caption: caption ? excerptOf(caption) : null,
    updatedAt: updatedAt.toISOString(),
  }));
}

/** What the home page shows, from what the app already knows. Nothing is asked of Meta. */
export async function getDashboard(workspaceId: string, now = new Date()): Promise<Dashboard> {
  const workspace = new Types.ObjectId(workspaceId);
  const [coming, latest, comments, drafts, anyPost] = await Promise.all([
    comingUp(workspace, now),
    latestPosts(workspace),
    openComments(workspace, now),
    latestDrafts(workspace),
    Content.exists({ workspace }),
  ]);
  return { comingUp: coming, latestPosts: latest, ...comments, drafts, hasPosts: anyPost !== null };
}
