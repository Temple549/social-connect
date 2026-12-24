import assert from 'node:assert/strict';
import { test } from 'node:test';
import { totalsByLabel } from './metrics.ts';

const metric = (publication: string, name: string, value: number, measuredAt: string) => ({
  _id: `${publication}-${name}-${measuredAt}`,
  content: 'c',
  platform: 'facebook' as const,
  publication,
  name,
  value,
  measuredAt,
});

test('repeated snapshots of one post count once, using the newest', () => {
  assert.deepEqual(
    totalsByLabel([
      metric('p1', 'reach', 10, '2026-12-01T00:00:00Z'),
      metric('p1', 'reach', 25, '2026-12-03T00:00:00Z'),
      metric('p1', 'reach', 20, '2026-12-02T00:00:00Z'),
    ]),
    [{ label: 'Reach', value: 25 }]
  );
});

test('different posts add up, and unknown names get a readable label', () => {
  assert.deepEqual(
    totalsByLabel([
      metric('p1', 'post_video_views', 3, '2026-12-01T00:00:00Z'),
      metric('p2', 'post_video_views', 4, '2026-12-01T00:00:00Z'),
    ]),
    [{ label: 'Video views', value: 7 }]
  );
});
