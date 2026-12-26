import { publishingConfig } from '../config/publishing';
import { graphRequest, letFacebookLoadReel } from './publishing/graph-request';
import type { PublishHooks, PublishResult, ReconcileResult } from './publishing/provider';
import { PublishError, unclearOutcome } from './publishing/publish-error';

interface VideoToSend {
  pageId: string;
  /** Public address of the file. Facebook loads it from there. */
  url: string;
  text: string;
  accessToken: string;
}

/**
 * Facebook loads the video from its address and answers with an ID before the video can be
 * watched. Whether it was published is asked later; see `outcomeOfVideo`.
 */
export async function sendVideo({ pageId, url, text, accessToken }: VideoToSend, hooks: PublishHooks): Promise<PublishResult> {
  await hooks.beforeSubmit(text);
  // A video that was accepted before must not be sent a second time
  if (hooks.containerId) return { isPreparing: true };
  const { id } = await graphRequest({
    stage: 'submit',
    method: 'POST',
    path: `/${pageId}/videos`,
    accessToken,
    fields: { file_url: url, description: text, access_token: accessToken },
    timeoutMs: publishingConfig.videoRequestTimeoutMs,
  });
  if (typeof id !== 'string' || !id) throw unclearOutcome();
  await hooks.saveAcceptedVideo(id);
  return { isPreparing: true };
}

/** How often Facebook is asked, within one attempt, whether it has the whole file. */
const LOAD_CHECKS = 6;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A Reel has its own ID before anything is public: get an ID, let Facebook load the file, publish.
 * Whatever happens after the last step, exactly this Reel can be asked about.
 */
export async function sendReel({ pageId, url, text, accessToken }: VideoToSend, hooks: PublishHooks): Promise<PublishResult> {
  const path = `/${pageId}/video_reels`;

  // Continue with the Reel of an earlier attempt if Facebook has its file
  let reelId = hooks.containerId;
  let reel = reelId ? await askAbout(reelId, accessToken) : undefined;
  if (reel?.isPublished || reel?.isPublishing) {
    // Only possible if an earlier attempt did succeed. Let the outcome check settle it
    await hooks.beforeSubmit(text);
    return { isPreparing: true };
  }
  if (!reelId || !reel || reel.problem || !(reel.isLoaded || reel.isLoading)) {
    const started = await graphRequest({
      stage: 'prepare',
      method: 'POST',
      path,
      accessToken,
      fields: { upload_phase: 'start', access_token: accessToken },
    });
    if (typeof started.video_id !== 'string' || !started.video_id) {
      throw new PublishError('retry', 'META_UNAVAILABLE', 'Facebook returned an unreadable response.');
    }
    reelId = started.video_id;
    await hooks.saveContainer(reelId);
    try {
      await letFacebookLoadReel(reelId, url, accessToken);
    } catch (error) {
      await hooks.saveContainer(null);
      throw error;
    }
    reel = await askAbout(reelId, accessToken);
  }

  for (let check = 1; reel.isLoading && !reel.problem && check < LOAD_CHECKS; check += 1) {
    await pause(publishingConfig.containerPollMs);
    reel = await askAbout(reelId, accessToken);
  }
  if (reel.problem === 'file') throw new PublishError('rejected', FILE_PROBLEM.code, FILE_PROBLEM.message);
  if (reel.problem === 'loading') {
    throw new PublishError('retry', 'VIDEO_NOT_LOADED', 'Facebook could not load the video.');
  }
  if (reel.isLoading) {
    // It gets a second attempt to arrive. After that a new Reel is more likely to succeed
    if (hooks.containerId === reelId) await hooks.saveContainer(null);
    throw new PublishError('retry', 'MEDIA_PROCESSING', 'Facebook is still loading the video.');
  }

  await hooks.beforeSubmit(text);
  await graphRequest({
    stage: 'submit',
    method: 'POST',
    path,
    accessToken,
    fields: {
      upload_phase: 'finish',
      video_id: reelId,
      video_state: 'PUBLISHED',
      description: text,
      access_token: accessToken,
    },
  });
  return { isPreparing: true };
}

const FILE_PROBLEM = {
  code: 'MEDIA_REJECTED',
  message: 'Facebook could not prepare this video, so it was not published. Export it as an MP4, or use another one.',
};

/** Meta's guide has both spellings. */
const isDone = (status: unknown) => status === 'complete' || status === 'completed';
const VIDEO_IN_PROGRESS = new Set(['uploading', 'upload_complete', 'processing']);

interface VideoState {
  /** Facebook's own word, from its Video API guides. */
  state: string;
  isLoading: boolean;
  isLoaded: boolean;
  /** The Reel was told to go public, and Facebook is at it. */
  isPublishing: boolean;
  isPublished: boolean;
  /** `loading`: the file did not arrive, and a new Reel can succeed. `file`: it cannot be used. */
  problem?: 'loading' | 'file';
}

async function askAbout(videoId: string, accessToken: string): Promise<VideoState> {
  const { status } = await graphRequest({
    stage: 'prepare',
    method: 'GET',
    path: `/${encodeURIComponent(videoId)}?fields=status`,
    accessToken,
  });
  type Phase = { status?: unknown; error?: { message?: unknown } | null; publish_status?: unknown } | null | undefined;
  const { video_status, uploading_phase, processing_phase, publishing_phase } = (status ?? {}) as Record<string, unknown>;
  const [uploading, processing, publishing] = [uploading_phase, processing_phase, publishing_phase] as Phase[];
  const state = String(video_status);
  // In Meta's example a phase that failed still says "not_started", but has a message
  const failed = (phase: Phase) => phase?.status === 'error' || !!phase?.error?.message;

  // A draft or a planned Reel has a finished publishing phase too, and is not public
  const isPublished = isDone(publishing?.status) && ['published', undefined].includes(publishing?.publish_status as undefined);
  const didNotArrive = state === 'upload_failed' || state === 'expired' || uploading?.status === 'error';
  const cannotBeUsed = state === 'error' || failed(processing) || failed(publishing);
  return {
    state,
    isLoading: uploading?.status === 'in_progress' || (state === 'uploading' && uploading?.status === undefined),
    isLoaded: isDone(uploading?.status) || state === 'upload_complete' || state === 'ready',
    isPublishing: publishing?.status === 'in_progress',
    isPublished,
    problem: cannotBeUsed ? 'file' : didNotArrive ? 'loading' : undefined,
  };
}

/** Ask about exactly the video that was accepted, or the Reel that was told to go public. */
export async function outcomeOfVideo(
  { videoId, asReel, accessToken }: { videoId: string; asReel: boolean; accessToken: string },
  findPost: () => Promise<string | null>
): Promise<ReconcileResult> {
  const video = await askAbout(videoId, accessToken);
  // "Ready" means that a video can be watched. A Reel can be ready and still not be public
  const isPublic = asReel ? video.isPublished : video.state === 'ready' && !video.problem;
  if (isPublic) {
    // Comments and numbers belong to the post that shows the video. If it cannot be found by its
    // text, the video itself still leads there
    return { outcome: 'published', platformPostId: (await findPost().catch(() => null)) ?? videoId };
  }
  if (video.problem) return { outcome: 'not_published', canRetry: false, reason: FILE_PROBLEM };
  return { outcome: video.isPublishing || VIDEO_IN_PROGRESS.has(video.state) ? 'preparing' : 'unknown' };
}
