import { MAX_FILE_SIZE } from '@/lib/api/media';
import { drawFit, loadPicture, toJpeg } from './picture';

/** Larger pictures gain nothing on Facebook or Instagram and can exhaust a phone's memory. */
const LONGEST_SIDE = 4096;

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif' } as const;
type Publishable = keyof typeof EXTENSIONS;
type Kind = Publishable | 'heic' | 'video' | 'webm' | 'other';

/** How MP4 and MOV files can begin. Most begin with `ftyp`. */
const VIDEO_BOXES = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip']);

/** What a file really is, from its first bytes. Names and types are often wrong for saved web pictures. */
export async function kindOf(file: File): Promise<Kind> {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const text = String.fromCharCode(...bytes);
  if (text.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (text.startsWith('\x89PNG')) return 'image/png';
  if (text.startsWith('GIF8')) return 'image/gif';
  if (text.startsWith('\x1a\x45\xdf\xa3')) return 'webm';
  if (VIDEO_BOXES.has(text.slice(4, 8))) {
    const brand = text.slice(8, 12);
    if (/^(hei|hev|mif1|msf1)/.test(brand)) return 'heic';
    return /^avi[fs]/.test(brand) ? 'other' : 'video';
  }
  return 'other';
}

const renamed = (name: string, extension: string) => `${name.replace(/\.[^.]*$/, '') || 'image'}.${extension}`;

async function convert(file: File): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const picture = await loadPicture(url);
    const { naturalWidth: width, naturalHeight: height } = picture;
    if (!width || !height) throw new Error('The picture has no size.');
    const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
    const size = { width: Math.round(width * scale), height: Math.round(height * scale) };
    const canvas = document.createElement('canvas');
    drawFit(canvas, picture, {
      ...size,
      source: { x: 0, y: 0, width, height },
      target: { x: 0, y: 0, ...size },
    });
    return await toJpeg(canvas, renamed(file.name, 'jpg'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface PreparedImage {
  file: File;
  /** The picture could not be published as it was, so it is now a JPEG. */
  isConverted: boolean;
}

/** Make a chosen file ready to publish, or fail with a reason for the user. */
export async function prepareImage(file: File): Promise<PreparedImage> {
  const kind = await kindOf(file);
  const isTooLarge = file.size > MAX_FILE_SIZE;
  if (kind === 'image/gif' && isTooLarge) {
    // As a JPEG it would no longer move
    throw new Error('This GIF is larger than 10 MB. Please choose a smaller one.');
  }
  if (kind in EXTENSIONS && !isTooLarge) {
    const type = kind as Publishable;
    // The server refuses a file that is not what it says it is
    return {
      file: file.type === type ? file : new File([file], renamed(file.name, EXTENSIONS[type]), { type }),
      isConverted: false,
    };
  }
  try {
    return { file: await convert(file), isConverted: true };
  } catch {
    throw new Error(
      kind === 'heic'
        ? 'This is an iPhone photo (HEIC), which this browser cannot open. Save it as JPEG and choose it again.'
        : 'This file could not be opened as a picture. Please choose a JPEG, PNG or GIF image.'
    );
  }
}
