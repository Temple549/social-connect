import { checkPost, readMp4, VIDEO_UPLOAD, type CheckedPost, type Mp4File, type PostIssue } from '@/lib/contracts';
import { PLATFORMS } from '@/lib/platforms';
import { moveIndexFirst } from './index-first';

const MB = 1024 * 1024;

export interface PreparedVideo {
  file: File;
  /** What the platforms will say, known before anything is uploaded. */
  issues: PostIssue[];
}

const readerOf = (file: File) => async (start: number, end: number) =>
  new Uint8Array(await file.slice(start, end).arrayBuffer());

/** The name Cloudinary and the server expect. MOV files are close relatives of MP4. */
function typeOf({ name, type }: File): (typeof VIDEO_UPLOAD.types)[number] {
  return type === 'video/quicktime' || /\.(mov|qt)$/i.test(name) ? 'video/quicktime' : 'video/mp4';
}

export const checkedVideo = (file: File, { width, height, video }: Mp4File): CheckedPost['media'][number] => ({
  type: 'video',
  mimeType: typeOf(file),
  size: file.size,
  width,
  height,
  video,
});

/** Make a chosen video ready to publish, or fail with a reason for the user. The file is not loaded. */
export async function prepareVideo(chosen: File): Promise<PreparedVideo> {
  if (chosen.size > VIDEO_UPLOAD.maxBytes) {
    throw new Error(
      `This video has ${Math.ceil(chosen.size / MB)} MB. At most ${VIDEO_UPLOAD.maxBytes / MB} MB are possible. Make it shorter, or export it in a smaller size.`
    );
  }
  const found = await readMp4(chosen.size, readerOf(chosen));
  if (!found) {
    throw new Error('This file could not be read as a video. Export it as an MP4 and choose it again.');
  }
  const media = [checkedVideo(chosen, found)];
  const issues = PLATFORMS.flatMap((platform) => checkPost(platform, { caption: 'Any text', media }));
  const refusals = issues.filter(({ severity }) => severity === 'stop');
  if (new Set(refusals.map(({ platform }) => platform)).size === PLATFORMS.length) {
    throw new Error(refusals.map(({ message }) => message).join(' '));
  }

  const type = typeOf(chosen);
  const file = chosen.type === type ? chosen : new File([chosen], chosen.name, { type });
  return { file: await withIndexFirst(file, found), issues };
}

/** If anything about the moved file differs, the original is used. Not every platform minds. */
async function withIndexFirst(file: File, found: Mp4File): Promise<File> {
  const moved = await moveIndexFirst(file, found);
  const again = await readMp4(moved.size, readerOf(moved));
  const isSame = moved.size === file.size && again?.isIndexFirst && JSON.stringify(again.video) === JSON.stringify(found.video);
  return isSame ? moved : file;
}
