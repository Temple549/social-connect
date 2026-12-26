import { Types } from 'mongoose';
import { POST_METRICS, type Platform } from '../contracts';
import { IMetric, Metric } from '../models/Metric';
import { metaRequest, MetaRequestError, listIn } from './meta-request';
import { findPublishedPost, withAccountOf } from './published-post';

const HOUR_MS = 60 * 60_000;

/** Post totals. Meta may add the same metric counted per day, although nobody asked for it. */
const TOTAL_PERIOD = 'lifetime';

interface Reading {
  name: string;
  value: number;
}

/** Meta sends a number, or for some metrics a count per type, which is added up. */
function numberIn(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const counts = Object.values(value);
  return counts.every((count) => typeof count === 'number' && Number.isFinite(count))
    ? counts.reduce((sum: number, count: number) => sum + count, 0)
    : undefined;
}

/** Metrics Meta left out, or sent in an unknown form, are missing here. They are not zero. */
function readingsIn(body: Record<string, unknown>, asked: readonly string[]): Reading[] {
  return listIn(body).items.flatMap(({ name, period, values, total_value: total }) => {
    if (typeof name !== 'string' || !asked.includes(name)) return [];
    if (period !== undefined && period !== TOTAL_PERIOD) return [];
    const latest = Array.isArray(values) ? values[values.length - 1] : total;
    const value = numberIn((latest as { value?: unknown } | undefined)?.value);
    return value === undefined ? [] : [{ name, value }];
  });
}

async function fetchReadings(platform: Platform, postId: string, accessToken: string): Promise<Reading[]> {
  const ask = async (names: readonly string[]) =>
    readingsIn(
      await metaRequest({ path: `/${postId}/insights`, query: { metric: names.join(',') }, accessToken }),
      names
    );
  const names = POST_METRICS[platform].map(({ name }) => name);
  try {
    return await ask(names);
  } catch (error) {
    if (!(error instanceof MetaRequestError) || error.reason !== 'rejected') throw error;
  }

  // One name Meta no longer knows makes it refuse all of them, so ask one by one.
  const readings: Reading[] = [];
  let refusal: unknown;
  let accepted = 0;
  for (const name of names) {
    try {
      readings.push(...(await ask([name])));
      accepted += 1;
    } catch (error) {
      if (!(error instanceof MetaRequestError) || error.reason !== 'rejected') throw error;
      refusal = error;
    }
  }
  if (accepted === 0) throw refusal;
  return readings;
}

/** Read a post's metrics from the platform and store them, at most one reading per hour. */
export async function syncPublicationInsights(
  contentId: Types.ObjectId,
  workspaceId: Types.ObjectId,
  platform: Platform
): Promise<IMetric[]> {
  const post = await findPublishedPost(contentId, workspaceId, platform);
  const readings = await withAccountOf(post, (accessToken) =>
    fetchReadings(platform, post.platformPostId, accessToken)
  );

  const measuredAt = new Date(Math.floor(Date.now() / HOUR_MS) * HOUR_MS);
  return Promise.all(
    readings.map(async ({ name, value }) => {
      const save = () =>
        Metric.findOneAndUpdate(
          { workspace: workspaceId, publication: post._id, name, measuredAt },
          {
            $set: { content: contentId, socialAccount: post.socialAccount, platform, value, period: TOTAL_PERIOD, sourceMetric: name },
          },
          { returnDocument: 'after', upsert: true, runValidators: true }
        ).lean<IMetric>();
      // Two reads at once can both try to insert. The second time the reading exists.
      const saved = await save().catch((error: { code?: unknown }) => {
        if (error.code === 11000) return save();
        throw error;
      });
      return saved!;
    })
  );
}
