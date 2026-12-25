import type { PostIssue } from '@/lib/contracts';
import { kindOf, prepareImage } from '@/lib/image/prepare';
import { prepareVideo } from '@/lib/video/prepare';

export interface PreparedFile {
  file: File;
  isVideo: boolean;
  /** The picture could not be published as it was, so it is now a JPEG. */
  isConverted: boolean;
  /** For videos: what the platforms will say, known before the long upload. */
  issues: PostIssue[];
}

/** Make a chosen picture or video ready to publish, or fail with a reason for the user. */
export async function prepareFile(file: File): Promise<PreparedFile> {
  const kind = await kindOf(file);
  if (kind === 'webm') {
    throw new Error('WebM videos cannot be published. Export it as an MP4 and choose it again.');
  }
  return kind === 'video'
    ? { ...(await prepareVideo(file)), isVideo: true, isConverted: false }
    : { ...(await prepareImage(file)), isVideo: false, issues: [] };
}
