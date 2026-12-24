/**
 * A separate process that starts publishing and then hangs, so a test can kill it.
 * argv: publicationId workspaceId operationId stage(before|after) databaseName
 */
import './own-redis-db';
import { Types } from 'mongoose';
import { runPublication } from '../../services/publication-orchestrator.service';
import { connectTestDatabase } from './test-environment';
import { publishingConfig } from '../../config/publishing';

const [publicationId, workspaceId, operationId, stage, database] = process.argv.slice(2);
const hang = () => new Promise<never>(() => setInterval(() => undefined, 1_000));

async function main(): Promise<void> {
  Object.assign(publishingConfig, { leaseMs: 1_500, heartbeatMs: 300 });
  global.fetch = (async (_url: unknown, init?: RequestInit) => {
    const submits = init?.method === 'POST' && new URL(String(_url)).pathname.endsWith('/feed');
    if (stage === 'after' ? submits : true) {
      process.send!('hanging');
      return hang();
    }
    return new Response('{}');
  }) as typeof fetch;
  await connectTestDatabase(database as `${string}_test`);
  if (stage === 'before') {
    // Stop between taking the publication and sending it
    const provider = require('../../services/publishing/provider') as typeof import('../../services/publishing/provider');
    (provider as { accessTokenFor: unknown }).accessTokenFor = async () => {
      process.send!('hanging');
      return hang();
    };
  }
  await runPublication({
    publicationId: new Types.ObjectId(publicationId),
    workspaceId: new Types.ObjectId(workspaceId),
    operationId,
  });
}

void main();
