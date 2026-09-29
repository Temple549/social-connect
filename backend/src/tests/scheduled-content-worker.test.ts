import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { IContent } from '../models/Content';
import * as schedulingService from '../services/scheduling.service';
import { ScheduledContentWorker } from '../services/scheduled-content.worker';

const originalGetDueContent = schedulingService.getDueScheduledContent;
const originalClaimContent = schedulingService.claimScheduledContent;
const originalReleaseClaim = schedulingService.releaseScheduledContentClaim;

afterEach(() => {
  (schedulingService as any).getDueScheduledContent = originalGetDueContent;
  (schedulingService as any).claimScheduledContent = originalClaimContent;
  (schedulingService as any).releaseScheduledContentClaim = originalReleaseClaim;
});

function content(id: string): IContent {
  return {
    _id: id,
    workspace: id,
    createdBy: id,
    status: 'scheduled',
    createdAt: new Date(),
    updatedAt: new Date(),
  } as unknown as IContent;
}

test('handles each due content independently', async () => {
  const handled: string[] = [];
  (schedulingService as any).getDueScheduledContent = async () => [content('one'), content('two')];
  (schedulingService as any).claimScheduledContent = async ({ contentId }: { contentId: string }) => content(contentId);
  (schedulingService as any).releaseScheduledContentClaim = async () => true;

  const worker = new ScheduledContentWorker(async (dueContent) => {
    handled.push(dueContent.workspace.toString());
    if (handled.length === 1) {
      throw new Error('one provider failed');
    }
  });

  const count = await worker.runOnce();

  assert.equal(count, 1);
  assert.deepEqual(handled, ['one', 'two']);
});

test('does not overlap concurrent runs', async () => {
  let release: (() => void) | undefined;
  (schedulingService as any).getDueScheduledContent = async () => [content('one')];
  (schedulingService as any).claimScheduledContent = async ({ contentId }: { contentId: string }) => content(contentId);
  (schedulingService as any).releaseScheduledContentClaim = async () => true;
  const worker = new ScheduledContentWorker(async () => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
  });

  const firstRun = worker.runOnce();
  await new Promise((resolve) => setImmediate(resolve));
  const secondRun = await worker.runOnce();
  release?.();
  await firstRun;

  assert.equal(secondRun, 0);
});

test('allows only one of two workers to handle the same content', async () => {
  let claimed = false;
  let handled = 0;
  (schedulingService as any).getDueScheduledContent = async () => [content('one')];
  (schedulingService as any).claimScheduledContent = async ({ contentId }: { contentId: string }) => {
    if (claimed) {
      return null;
    }

    claimed = true;
    return content(contentId);
  };
  (schedulingService as any).releaseScheduledContentClaim = async () => true;

  const firstWorker = new ScheduledContentWorker(async () => {
    handled += 1;
  }, 30_000, 'worker-a');
  const secondWorker = new ScheduledContentWorker(async () => {
    handled += 1;
  }, 30_000, 'worker-b');

  await Promise.all([firstWorker.runOnce(), secondWorker.runOnce()]);

  assert.equal(handled, 1);
});

test('start and stop are idempotent', () => {
  const worker = new ScheduledContentWorker(async () => undefined, 60_000);
  worker.start();
  worker.start();
  worker.stop();
  worker.stop();
});
