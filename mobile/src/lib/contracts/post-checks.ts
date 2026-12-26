// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import { platformSchema, type Platform } from './common';
import type { VideoFacts } from './mp4';

/**
 * Whether a post fits a platform. The publish window, the server and the worker all use
 * these rules, so they cannot disagree. Limits are Meta's, checked on 2026-12-24, plus what
 * this app cannot send yet; sources are in .agent/rea/R5.1_SPEC.md and, for videos, R5.11_SPEC.md.
 *
 * Only what is certain stops a post. Everything doubtful is a warning.
 */
export const postIssueSchema = z.object({
  platform: platformSchema,
  code: z.enum([
    'EMPTY_POST',
    'IMAGE_REQUIRED',
    'TOO_MANY_FILES',
    'VIDEO_UNREADABLE',
    'VIDEO_TOO_SHORT',
    'VIDEO_TOO_LONG',
    'VIDEO_TOO_WIDE',
    'VIDEO_FORMAT_NOT_SUPPORTED',
    'VIDEO_MAY_BE_REFUSED',
    'VIDEO_NOT_UPRIGHT',
    'FORMAT_NOT_SUPPORTED',
    'FILE_TOO_LARGE',
    'SHAPE_NOT_SUPPORTED',
    'TOO_MANY_HASHTAGS',
    'TOO_MANY_MENTIONS',
    'IMAGE_WILL_BE_ENLARGED',
    'PNG_MAY_LOOK_PIXELATED',
    'IMAGE_SIZE_UNKNOWN',
  ]),
  severity: z.enum(['stop', 'warning']),
  /** Written for the user, naming the platform and what to do. */
  message: z.string(),
});
export type PostIssue = z.infer<typeof postIssueSchema>;

export interface CheckedPost {
  caption: string | null;
  media: ReadonlyArray<{
    type: 'image' | 'video';
    mimeType: string;
    /** In bytes. */
    size: number;
    /** As people see the image, with any rotation applied. Null if unknown. */
    width: number | null;
    height: number | null;
    /** The JPEG copy made for Instagram, if there is one. */
    instagram?: { size: number; width: number; height: number } | null;
    /** For videos. Null if the file could not be read. */
    video?: VideoFacts | null;
  }>;
}

const MB = 1024 * 1024;

/** Formats an Instagram copy can be made of. A GIF would lose its animation. */
export const canHaveInstagramCopy = ({ type, mimeType }: Pick<CheckedPost['media'][number], 'type' | 'mimeType'>): boolean =>
  type === 'image' && (mimeType === 'image/jpeg' || mimeType === 'image/png');

export const INSTAGRAM = {
  maxBytes: 8 * MB,
  minRatio: 4 / 5,
  maxRatio: 1.91,
  /** Common sizes are rounded: 1200 × 628 is sold as 1.91:1 but is 1.9108. */
  ratioTolerance: 0.01,
  /** Narrower images are enlarged by Instagram, wider ones reduced. */
  minWidth: 320,
  maxWidth: 1440,
  maxHashtags: 30,
  maxMentions: 20,
};
const FACEBOOK_PNG_ADVICE_BYTES = 1 * MB;

/** What can be uploaded here. Cloudinary's free plan takes no larger video. */
export const VIDEO_UPLOAD = { maxBytes: 100 * MB, types: ['video/mp4', 'video/quicktime'] } as const;

/** In seconds. Read on Meta's pages on 2026-12-25. */
export const VIDEO_LIMITS = {
  facebook: { min: 1, max: 40 * 60, /** Meta names both limits, depending on the page. */ doubtfulAbove: 20 * 60 },
  instagram: { min: 3, max: 15 * 60, maxWidth: 1920, minFrameRate: 23, maxFrameRate: 60 },
} as const;

/** The formats Meta lists that can also be uploaded here. */
const FORMATS: Record<Platform, { types: readonly string[]; advice: string }> = {
  facebook: {
    types: ['image/jpeg', 'image/png', 'image/gif'],
    advice: 'Facebook does not accept this image format. Use a JPEG, PNG or GIF.',
  },
  instagram: {
    types: ['image/jpeg'],
    advice: 'Instagram accepts only JPEG images.',
  },
};
const NAMES: Record<Platform, string> = { facebook: 'Facebook', instagram: 'Instagram' };

/*
 * Only clear cases are counted, because a wrong count would stop a good post: a tag must
 * follow a space or punctuation, a hashtag needs a letter, and an email address is not a
 * mention.
 */
const HASHTAG = /(^|[^\p{L}\p{N}_/&#@])#[\p{N}_]*\p{L}[\p{L}\p{N}_]*/gu;
const MENTION = /(^|[^\p{L}\p{N}_./@])@[A-Za-z0-9_][A-Za-z0-9._]*/gu;
const countOf = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;

type Add = (severity: PostIssue['severity'], code: PostIssue['code'], message: string) => void;

/** For example "1:05". */
export const clockLength = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function checkVideo(platform: Platform, { mimeType, width, height, video }: CheckedPost['media'][number], add: Add): void {
  const name = NAMES[platform];
  if (!(VIDEO_UPLOAD.types as readonly string[]).includes(mimeType)) {
    add('stop', 'VIDEO_FORMAT_NOT_SUPPORTED', `${name} does not accept this kind of video. Use an MP4.`);
    return;
  }
  if (!video) {
    add('stop', 'VIDEO_UNREADABLE', 'This video could not be checked. Remove it and add it again.');
    return;
  }
  const { min, max } = VIDEO_LIMITS[platform];
  if (video.duration < min) {
    add('stop', 'VIDEO_TOO_SHORT', `${name} videos must last at least ${min} ${min === 1 ? 'second' : 'seconds'}. This one lasts ${video.duration.toFixed(1)}.`);
  } else if (video.duration > max) {
    add('stop', 'VIDEO_TOO_LONG', `${name} videos can last at most ${max / 60} minutes. This one lasts ${clockLength(video.duration)}.`);
  }
  if (platform === 'facebook') {
    if (video.duration > VIDEO_LIMITS.facebook.doubtfulAbove && video.duration <= max) {
      add('warning', 'VIDEO_MAY_BE_REFUSED', 'Facebook may refuse videos over 20 minutes.');
    }
    return;
  }

  const { maxWidth, minFrameRate, maxFrameRate } = VIDEO_LIMITS.instagram;
  if (video.videoCodec !== 'h264' && video.videoCodec !== 'hevc') {
    add('stop', 'VIDEO_FORMAT_NOT_SUPPORTED', 'Instagram does not accept the way this video is stored. Export it as an MP4 with H.264.');
  }
  if (width && width > maxWidth) {
    add('stop', 'VIDEO_TOO_WIDE', `Instagram videos can be at most ${maxWidth} pixels wide. This one is ${width}. Export it in Full HD (1080p).`);
  }
  if (width && height && width > height) {
    add('warning', 'VIDEO_NOT_UPRIGHT', 'Instagram shows videos upright, as Reels. This one is wide, so it will have empty space above and below.');
  }
  // Averages and rare kinds of sound are no proof, so these only warn
  const isOddRate = video.frameRate !== null && (video.frameRate < minFrameRate || video.frameRate > maxFrameRate + 1);
  if (isOddRate || (video.audioCodec !== null && video.audioCodec !== 'aac')) {
    add('warning', 'VIDEO_MAY_BE_REFUSED', isOddRate
      ? `Instagram asks for ${minFrameRate} to ${maxFrameRate} pictures per second and may refuse this video, which has ${Math.round(video.frameRate!)}.`
      : 'Instagram asks for sound in the AAC format and may refuse this video.');
  }
}

export function checkPost(platform: Platform, { caption, media }: CheckedPost): PostIssue[] {
  const issues: PostIssue[] = [];
  const add = (severity: PostIssue['severity'], code: PostIssue['code'], message: string) =>
    issues.push({ platform, code, severity, message });
  const name = NAMES[platform];
  const text = caption?.trim() ?? '';

  if (platform === 'instagram') {
    const hashtags = countOf(text, HASHTAG);
    const mentions = countOf(text, MENTION);
    if (hashtags > INSTAGRAM.maxHashtags) {
      add('stop', 'TOO_MANY_HASHTAGS', `Instagram allows ${INSTAGRAM.maxHashtags} hashtags. This post has ${hashtags}.`);
    }
    if (mentions > INSTAGRAM.maxMentions) {
      add('stop', 'TOO_MANY_MENTIONS', `Instagram allows ${INSTAGRAM.maxMentions} mentions. This post has ${mentions}.`);
    }
  }

  if (media.length > 1) {
    add('stop', 'TOO_MANY_FILES', `${name} posts can have one image or video here. Remove the others.`);
    return issues;
  }
  const [original] = media;
  if (!original) {
    if (platform === 'instagram') add('stop', 'IMAGE_REQUIRED', 'Instagram needs an image or a video. Add a JPEG or an MP4.');
    else if (!text) add('stop', 'EMPTY_POST', 'Facebook needs some text, an image or a video.');
    return issues;
  }
  if (original.type === 'video') {
    checkVideo(platform, original, add);
    return issues;
  }
  const file =
    platform === 'instagram' && original.instagram
      ? { ...original.instagram, mimeType: 'image/jpeg' }
      : original;
  // Said only where it helps: some images cannot be fitted here
  const remedy = canHaveInstagramCopy(original)
    ? 'Use “Fit for Instagram” on the post’s page.'
    : 'Upload a JPEG instead.';
  if (!FORMATS[platform].types.includes(file.mimeType)) {
    add('stop', 'FORMAT_NOT_SUPPORTED', platform === 'instagram' ? `${FORMATS[platform].advice} ${remedy}` : FORMATS[platform].advice);
    return issues;
  }

  if (platform === 'facebook') {
    if (file.mimeType === 'image/png' && file.size > FACEBOOK_PNG_ADVICE_BYTES) {
      add('warning', 'PNG_MAY_LOOK_PIXELATED', 'Facebook may show PNG images over 1 MB less sharply. A JPEG usually looks better.');
    }
    return issues;
  }

  if (file.size > INSTAGRAM.maxBytes) {
    add('stop', 'FILE_TOO_LARGE', `Instagram images can be at most 8 MB. ${remedy}`);
  }
  if (!file.width || !file.height) {
    add('warning', 'IMAGE_SIZE_UNKNOWN', 'The shape of this image could not be checked. Instagram may refuse it if it is very tall or wide.');
    return issues;
  }
  const ratio = file.width / file.height;
  const tooTall = ratio < INSTAGRAM.minRatio - INSTAGRAM.ratioTolerance;
  const tooWide = ratio > INSTAGRAM.maxRatio + INSTAGRAM.ratioTolerance;
  if (tooTall || tooWide) {
    add(
      'stop',
      'SHAPE_NOT_SUPPORTED',
      `This image (${file.width} × ${file.height}) is too ${tooTall ? 'tall' : 'wide'} for Instagram, which accepts shapes from 4:5 (upright) to 1.91:1 (wide). ${remedy}`
    );
  } else if (file.width < INSTAGRAM.minWidth) {
    add('warning', 'IMAGE_WILL_BE_ENLARGED', `This image is ${file.width} pixels wide. Instagram enlarges images under ${INSTAGRAM.minWidth}, so it may look blurry.`);
  }
  return issues;
}

/** Whether nothing stops the post. Warnings do not. */
export const isPublishable = (issues: readonly PostIssue[]): boolean =>
  !issues.some(({ severity }) => severity === 'stop');
