// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import { platformSchema, type Platform } from './common';

/**
 * Whether a post fits a platform. The publish window, the server and the worker all use
 * these rules, so they cannot disagree. Limits are Meta's, checked on 2026-12-24, plus what
 * this app cannot send yet; sources are in .agent/rea/R5.1_SPEC.md.
 *
 * Only what is certain stops a post. Everything doubtful is a warning.
 */
export const postIssueSchema = z.object({
  platform: platformSchema,
  code: z.enum([
    'EMPTY_POST',
    'IMAGE_REQUIRED',
    'TOO_MANY_FILES',
    'VIDEO_NOT_SUPPORTED',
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
    add('stop', 'TOO_MANY_FILES', `${name} posts can have one image here. Remove the others.`);
    return issues;
  }
  const [original] = media;
  if (!original) {
    if (platform === 'instagram') add('stop', 'IMAGE_REQUIRED', 'Instagram needs an image. Add a JPEG.');
    else if (!text) add('stop', 'EMPTY_POST', 'Facebook needs some text or an image.');
    return issues;
  }
  if (original.type === 'video') {
    add('stop', 'VIDEO_NOT_SUPPORTED', `Videos cannot be published to ${name} yet. Use an image.`);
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
