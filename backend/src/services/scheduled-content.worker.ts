import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { IContent } from '../models/Content';
import { publishScheduledContent } from './publication-orchestrator.service';
import {
  claimScheduledContent,
  getDueScheduledContent,
  releaseScheduledContentClaim,
} from './scheduling.service';

export type ScheduledContent = IContent & { _id: Types.ObjectId };
export type ScheduledContentHandler = (content: ScheduledContent) => Promise<unknown>;

export class ScheduledContentWorker {
  private running = false;
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly handler: ScheduledContentHandler = publishScheduledContent,
    private readonly intervalMs = 30_000,
    private readonly workerId: string = randomUUID()
  ) {}

  async runOnce(): Promise<number> {
    if (this.running) {
      return 0;
    }

    this.running = true;
    try {
      const dueContent = await getDueScheduledContent();
      let handled = 0;

      for (const content of dueContent) {
        const contentId = (content as ScheduledContent)._id;
        const claimedContent = await claimScheduledContent({
          contentId,
          workerId: this.workerId,
        });

        if (!claimedContent) {
          continue;
        }

        try {
          await this.handler(claimedContent as ScheduledContent);
          handled += 1;
        } catch {
        } finally {
          await releaseScheduledContentClaim(contentId, this.workerId);
        }
      }

      return handled;
    } finally {
      this.running = false;
    }
  }

  start(): void {
    if (this.timer) {
      return;
    }

    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.intervalMs);
  }

  stop(): void {
    if (!this.timer) {
      return;
    }

    clearInterval(this.timer);
    this.timer = undefined;
  }
}
