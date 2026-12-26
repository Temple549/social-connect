import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import cloudinary from '../config/cloudinary';
import env from '../config/env';
import { log } from '../config/logger';
import { readMp4, VIDEO_UPLOAD, type Mp4File, type ReadBytes, type StartVideoUploadInput } from '../contracts';
import { ExternalServiceError, NotFoundError, ValidationError } from '../errors';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import { IVideoUpload, VideoUpload } from '../models/VideoUpload';
import { deleteMediaAsset } from './cloudinary.service';
import { createMedia, findMedia, type MediaResult } from './media.service';
import { assertEditable } from './publishing/state';

type StoredUpload = IVideoUpload & { _id: Types.ObjectId };

/** Cloudinary accepts a signature for one hour. A slow upload may need all of it. */
const LIFETIME_MS = 2 * 60 * 60_000;
/** So that a file is never removed while it is being finished. */
const REMOVAL_GRACE_MS = 10 * 60_000;
const REMOVAL_INTERVAL_MS = 10 * 60_000;
const READ_TIMEOUT_MS = 20_000;
/** The index stands at the front and is much smaller than this for the videos allowed here. */
const READ_AHEAD_BYTES = 256 * 1024;

export interface UploadPermission {
  uploadId: Types.ObjectId;
  url: string;
  fields: Record<string, string>;
  expiresAt: Date;
}

/** Let the browser send one video straight to Cloudinary, under a name chosen here. */
export async function startVideoUpload(
  owner: { contentId: Types.ObjectId; workspaceId: Types.ObjectId; userId: Types.ObjectId },
  file: StartVideoUploadInput
): Promise<UploadPermission> {
  const content = await Content.findOne({ _id: owner.contentId, workspace: owner.workspaceId }).select('status').lean();
  if (!content) throw new NotFoundError('Content not found or does not belong to this workspace.', 'Content');
  assertEditable(content.status);

  const publicId = `social-connect/media/${randomUUID()}`;
  const expiresAt = new Date(Date.now() + LIFETIME_MS);
  const upload = await VideoUpload.create({
    workspace: owner.workspaceId,
    content: owner.contentId,
    user: owner.userId,
    publicId,
    fileName: file.fileName,
    mimeType: file.mimeType,
    expiresAt,
  });

  // Everything that is signed cannot be changed by the browser
  const signed = {
    allowed_formats: 'mp4,mov',
    overwrite: 'false',
    public_id: publicId,
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  return {
    uploadId: upload._id,
    url: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/video/upload`,
    fields: {
      ...signed,
      api_key: env.CLOUDINARY_API_KEY!,
      signature: cloudinary.utils.api_sign_request(signed, env.CLOUDINARY_API_SECRET!),
    },
    expiresAt,
  };
}

interface Arrived {
  url: string;
  size: number;
  file: Mp4File;
}

/** Read parts of a file at Cloudinary. Neighbouring small reads share one request. */
function remoteReader(url: string, size: number): ReadBytes {
  let held = { start: 0, bytes: new Uint8Array(0) };
  return async (start, end) => {
    if (start < held.start || end > held.start + held.bytes.length) {
      const until = Math.min(Math.max(end, start + READ_AHEAD_BYTES), size);
      const response = await fetch(url, {
        headers: { Range: `bytes=${start}-${until - 1}` },
        redirect: 'error',
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      });
      // 200 would be the whole file
      if (response.status !== 206) {
        await response.body?.cancel();
        throw new Error(`Reading a part of the video answered ${response.status}.`);
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length !== until - start) throw new Error('A part of the video was incomplete.');
      held = { start, bytes };
    }
    return held.bytes.subarray(start - held.start, end - held.start);
  };
}

const httpCodeOf = (error: unknown): unknown => {
  const { http_code: own, error: inner } = (error ?? {}) as { http_code?: unknown; error?: { http_code?: unknown } };
  return own ?? inner?.http_code;
};

/** Find out from Cloudinary, not from the browser, what has arrived. */
async function inspect({ publicId }: StoredUpload): Promise<Arrived> {
  let asset: { bytes?: unknown; secure_url?: unknown };
  try {
    asset = await cloudinary.api.resource(publicId, { resource_type: 'video' });
  } catch (error) {
    if (httpCodeOf(error) === 404) throw new ValidationError('The video did not arrive. Please add it again.');
    throw unavailable(error);
  }
  const { bytes: size, secure_url: url } = asset;
  if (typeof size !== 'number' || typeof url !== 'string' || !url.startsWith('https://res.cloudinary.com/')) {
    throw unavailable(new Error('Cloudinary described the video in an unknown way.'));
  }
  if (size > VIDEO_UPLOAD.maxBytes) {
    throw new UnusableVideoError(`Videos can be at most ${VIDEO_UPLOAD.maxBytes / 1024 / 1024} MB.`);
  }
  let file: Mp4File | null;
  try {
    file = await readMp4(size, remoteReader(url, size));
  } catch (error) {
    throw unavailable(error);
  }
  if (!file) throw new UnusableVideoError('This file could not be read as a video. Export it as an MP4 and add it again.');
  return { url, size, file };
}

/** What arrived can never be used, so it is removed at once. */
class UnusableVideoError extends ValidationError {}

/** The upload stays, so that asking again can still succeed. */
function unavailable(error: unknown): ExternalServiceError {
  log.warn('An uploaded video could not be checked', {
    error: error instanceof Error ? error.message : 'Unknown error',
  });
  return new ExternalServiceError('The video could not be checked right now. Please try again.');
}

class AlreadyFinishedError extends Error {}

/**
 * Check a video that was sent and make it part of its post. The browser may ask again when an
 * answer was lost; the post still gets the video once.
 */
export async function finishVideoUpload(reference: {
  uploadId: Types.ObjectId;
  contentId: Types.ObjectId;
  workspaceId: Types.ObjectId;
}): Promise<MediaResult> {
  const { uploadId, contentId, workspaceId } = reference;
  const own = { _id: uploadId, content: contentId, workspace: workspaceId };
  const find = () => VideoUpload.findOne(own).lean<StoredUpload>();
  const upload = await find();
  if (upload?.media) return findMedia({ contentId, workspaceId, mediaId: upload.media });
  if (!upload || upload.expiresAt <= new Date()) {
    throw new NotFoundError('This upload has expired. Please add the video again.', 'VideoUpload');
  }

  try {
    const { url, size, file } = await inspect(upload);
    return await createMedia(
      {
        contentId,
        workspaceId,
        uploadedBy: upload.user,
        type: 'video',
        url,
        publicId: upload.publicId,
        fileName: upload.fileName,
        mimeType: upload.mimeType,
        size,
        width: file.width,
        height: file.height,
        video: file.video,
      },
      async (media, session) => {
        const { modifiedCount } = await VideoUpload.updateOne(
          { ...own, media: { $exists: false } },
          { $set: { media } },
          { session }
        );
        if (modifiedCount !== 1) throw new AlreadyFinishedError();
      }
    );
  } catch (error) {
    if (error instanceof AlreadyFinishedError) {
      const { media } = (await find())!;
      return findMedia({ contentId, workspaceId, mediaId: media! });
    }
    if (error instanceof UnusableVideoError) await remove(upload);
    throw error;
  }
}

/** Remove an upload with its file, unless a post uses the file. */
async function remove(upload: StoredUpload): Promise<void> {
  try {
    if (!upload.media && !(await Media.exists({ publicId: upload.publicId }))) {
      await deleteMediaAsset(upload.publicId, 'video');
    }
    await VideoUpload.deleteOne({ _id: upload._id });
  } catch (error) {
    // It is tried again with the next pass
    log.warn('An unused video could not be removed', {
      publicId: upload.publicId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
}

/** Forget finished uploads, and remove the files of those that were broken off. */
export async function removeOldUploads(now = new Date()): Promise<number> {
  const old = await VideoUpload.find({ expiresAt: { $lte: new Date(now.getTime() - REMOVAL_GRACE_MS) } })
    .sort({ expiresAt: 1 })
    .limit(100)
    .lean<StoredUpload[]>();
  for (const upload of old) await remove(upload);
  return old.length;
}

let timer: NodeJS.Timeout | undefined;

function runPass(): void {
  removeOldUploads().catch((error: unknown) => {
    log.warn('Old uploads were not looked through and will be next time', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  });
}

export function startUploadCleaning(): void {
  if (timer) return;
  timer = setInterval(runPass, REMOVAL_INTERVAL_MS);
  runPass();
}

export function stopUploadCleaning(): void {
  clearInterval(timer);
  timer = undefined;
}
