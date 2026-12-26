import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { prepareVideo, type Video } from './video/prepare';

/** Instagram accepts JPEG only and shows at most 1440px, so larger photos waste upload time. */
const MAX_EDGE = 2048;

export class PermissionError extends Error {}

/** A JPEG on this phone, with its size as people see it. */
export interface Photo {
  type: 'image';
  uri: string;
  width: number;
  height: number;
}

export type PickSource = 'photo' | 'film' | 'library';

/** Returns a photo or video that is ready to upload, or null if the person cancelled. */
export async function pickMedia(source: PickSource): Promise<Photo | Video | null> {
  if (source !== 'library') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new PermissionError('Allow camera access in Settings to use the camera.');
    }
  }

  const result =
    source === 'library'
      ? await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 1 })
      : await ImagePicker.launchCameraAsync({
          mediaTypes: [source === 'film' ? 'videos' : 'images'],
          quality: 1,
        });
  if (result.canceled) return null;

  const [asset] = result.assets;
  const isVideo = asset.type === 'video' || asset.mimeType?.startsWith('video/');
  return isVideo ? prepareVideo(asset) : preparePhoto(asset);
}

/** An upright, resized JPEG. */
async function preparePhoto(asset: ImagePicker.ImagePickerAsset): Promise<Photo> {
  const { uri, width, height } = asset;
  const context = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > MAX_EDGE) {
    context.resize(width >= height ? { width: MAX_EDGE } : { height: MAX_EDGE });
  }
  try {
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
    return { type: 'image', uri: saved.uri, width: saved.width, height: saved.height };
  } catch {
    throw new Error('This file could not be opened as a photo. Please choose another one.');
  }
}
