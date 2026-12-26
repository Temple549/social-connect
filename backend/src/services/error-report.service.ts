import { resend } from '../config/resend';
import env from '../config/env';
import { log, onLoggedError } from '../config/logger';
import { getRedisClient, isRedisConnected } from '../config/redis';
import { within } from '../utils/within';
import { APP_NAME } from '../contracts';

/** Timings. Tests shorten them; nothing else should change them at run time. */
export const errorReportConfig = {
  /** Problems come in groups, so the first report waits a moment for the others. */
  collectMs: 60_000,
  /** At most one report in this time, by all servers together. */
  intervalMs: 60 * 60_000,
  /** Wait after a report that could not be sent. */
  retryMs: 10 * 60_000,
  crashTimeoutMs: 5_000,
};

const MAX_KINDS = 20;
const MAX_LENGTH = 300;
const LOCK = 'error-report:sent';

interface Problem {
  text: string;
  count: number;
  first: Date;
  last: Date;
}

const problems = new Map<string, Problem>();
let leftOut = 0;
let timer: NodeJS.Timeout | undefined;
/** For the time without Redis. */
let quietUntil = 0;
let unsubscribe: (() => void) | undefined;

/** Nothing of a person or a secret belongs into an email. IDs go too, so that the same problem counts as one. */
export function withoutDetails(text: string): string {
  return text
    .replace(/:\/\/[^\s@/]+@/g, '://…@')
    .replace(/[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+/g, '(email)')
    .replace(/\b[a-f0-9]{24}\b/gi, '(id)')
    .replace(/([?&][\w.-]+=)[^&\s]+/g, '$1…')
    .replace(/[A-Za-z0-9_+=-]{32,}/g, '…')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LENGTH);
}

function remember(message: string, meta?: Record<string, unknown>): void {
  const cause = typeof meta?.error === 'string' ? meta.error : typeof meta?.errorMessage === 'string' ? meta.errorMessage : '';
  const text = withoutDetails(cause ? `${message}: ${cause}` : message);
  const now = new Date();
  const known = problems.get(text);
  if (known) {
    known.count += 1;
    known.last = now;
  } else if (problems.size < MAX_KINDS) {
    problems.set(text, { text, count: 1, first: now, last: now });
  } else {
    leftOut += 1;
  }
}

/** True for the one server that may send now. */
async function mayReport(): Promise<boolean> {
  if (Date.now() < quietUntil) return false;
  if (!isRedisConnected()) return true;
  try {
    const redis = await getRedisClient();
    return (await within(1_000, redis.set(LOCK, '1', 'PX', errorReportConfig.intervalMs, 'NX'), 'Redis')) === 'OK';
  } catch {
    return true;
  }
}

async function allowAnother(): Promise<void> {
  if (!isRedisConnected()) return;
  await getRedisClient()
    .then((redis) => within(1_000, redis.del(LOCK), 'Redis'))
    .catch(() => undefined);
}

const time = (date: Date) => date.toISOString().slice(0, 16).replace('T', ' ');
const escaped = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Send what was collected. Problems stay on the list until a report with them was sent. */
export async function sendErrorReport(): Promise<boolean> {
  if (!env.ALERT_EMAIL || problems.size === 0) return false;
  if (!(await mayReport())) return false;
  const sent = [...problems.values()].map((problem) => ({ ...problem }));
  const lines = sent.map(
    ({ text, count, first, last }) => `${count} × ${text}\n    ${count > 1 ? `from ${time(first)} to ${time(last)}` : time(first)} (UTC)`
  );
  if (leftOut > 0) lines.push(`${leftOut} × other problems`);
  const text = `${APP_NAME} noticed problems:\n\n${lines.join('\n\n')}\n\nThe log of the server has the details. The next report comes in an hour at the earliest.`;
  try {
    await resend.send({
      to: [{ email: env.ALERT_EMAIL }],
      subject: `${APP_NAME}: ${sent.length === 1 ? 'a problem' : `${sent.length} problems`}`,
      text,
      html: `<pre style="font-family: Arial, sans-serif; white-space: pre-wrap;">${escaped(text)}</pre>`,
    });
  } catch (error) {
    await allowAnother();
    quietUntil = Date.now() + errorReportConfig.retryMs;
    // A warning, because an error would report itself for ever
    log.warn('A report about problems could not be sent', { error: error instanceof Error ? error.message : 'Unknown error' });
    return false;
  }
  quietUntil = Date.now() + errorReportConfig.intervalMs;
  // What happened while it was being sent belongs into the next one
  for (const { text: key, count } of sent) {
    const problem = problems.get(key)!;
    problem.count -= count;
    problem.first = problem.last;
    if (problem.count <= 0) problems.delete(key);
  }
  leftOut = 0;
  return true;
}

function plan(waitMs: number): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = undefined;
    void sendErrorReport().finally(() => {
      if (unsubscribe && problems.size > 0) plan(errorReportConfig.retryMs);
    });
  }, waitMs);
  timer.unref();
}

/** From now on the owner hears about errors in the log. */
export function startErrorReports(): void {
  if (unsubscribe || !env.ALERT_EMAIL) return;
  unsubscribe = onLoggedError((message, meta) => {
    remember(message, meta);
    plan(errorReportConfig.collectMs);
  });
}

export function stopErrorReports(): void {
  unsubscribe?.();
  unsubscribe = undefined;
  clearTimeout(timer);
  timer = undefined;
  problems.clear();
  leftOut = 0;
  quietUntil = 0;
}

/** The process is about to end, so this is the last chance. It never takes long and never fails. */
export async function reportBeforeEnding(): Promise<void> {
  await within(errorReportConfig.crashTimeoutMs, sendErrorReport(), 'The report').catch(() => undefined);
}
