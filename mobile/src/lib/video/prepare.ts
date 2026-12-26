import type { ImagePickerAsset } from 'expo-image-picker';
import {
  checkPost,
  platformSchema,
  readMp4,
  VIDEO_UPLOAD,
  type Mp4File,
  type VideoFacts,
} from '../contracts';
import { openVideo } from './file';
import { moveIndexFirst, type Bytes } from './index-first';

const MB = 1024 * 1024;

/** A video on this phone, ready to upload. */
export interface Video {
  type: 'video';
  uri: string;
  name: string;
  mimeType: (typeof VIDEO_UPLOAD.types)[number];
  size: number;
  width: number;
  height: number;
  video: VideoFacts;
  /** The file as it is sent, which may be in another order than on the phone. */
  bytes: Bytes;
}

/** If anything about the moved file differs, the original is used. Not every platform minds. */
async function withIndexFirst(file: Bytes, found: Mp4File): Promise<Bytes> {
  const moved = await moveIndexFirst(file, found);
  const again = await readMp4(moved.size, moved.read);
  const isSame = again?.isIndexFirst && JSON.stringify(again.video) === JSON.stringify(found.video);
  return isSame ? moved : file;
}

/** Make a chosen video ready to publish, or fail with a reason for the person. */
export async function prepareVideo(asset: ImagePickerAsset): Promise<Video> {
  const file = await openVideo(asset);
  if (file.size > VIDEO_UPLOAD.maxBytes) {
    throw new Error(
      `This video has ${Math.ceil(file.size / MB)} MB. At most ${VIDEO_UPLOAD.maxBytes / MB} MB are possible. Make it shorter, or film in Full HD (1080p).`
    );
  }
  const found = await readMp4(file.size, file.read);
  if (!found) {
    throw new Error('This file could not be read as a video. Please choose an MP4 or MOV.');
  }

  const name = (asset.fileName ?? asset.uri.split('/').pop() ?? '').slice(-200) || 'video.mp4';
  const isMov = asset.mimeType === 'video/quicktime' || /\.(mov|qt)$/i.test(name);
  const video: Video = {
    type: 'video',
    uri: asset.uri,
    name,
    mimeType: isMov ? 'video/quicktime' : 'video/mp4',
    size: file.size,
    width: found.width,
    height: found.height,
    video: found.video,
    bytes: file,
  };

  // If only one platform refuses it, the screen says so and the other can still have it.
  const refusals = platformSchema.options.map((platform) =>
    checkPost(platform, { caption: 'Any text', media: [video] }).find(
      ({ severity }) => severity === 'stop'
    )
  );
  if (refusals.every((refusal) => refusal !== undefined)) {
    throw new Error(refusals.map(({ message }) => message).join(' '));
  }
  return { ...video, bytes: await withIndexFirst(file, found) };
}
