import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { cropForInstagram } from './publishing';

/** Instagram accepts JPEG only and shows at most 1440px, so larger photos waste upload time. */
const MAX_EDGE = 2048;

export class PermissionError extends Error {}

/** A JPEG on this phone, with its size as people see it. */
export interface Photo {
  uri: string;
  width: number;
  height: number;
}

/** Returns an upright, resized JPEG, or null if the person cancelled. */
export async function pickPhoto(source: 'camera' | 'library'): Promise<Photo | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new PermissionError('Allow camera access in Settings to take a photo.');
    }
  }

  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled) return null;

  const { uri, width, height } = result.assets[0];
  const context = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > MAX_EDGE) {
    context.resize(width >= height ? { width: MAX_EDGE } : { height: MAX_EDGE });
  }
  const image = await context.renderAsync();
  return image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
}

/** Cuts the edges off a photo that is too tall or wide for Instagram. */
export async function cropPhoto(photo: Photo): Promise<Photo> {
  const context = ImageManipulator.manipulate(photo.uri).crop(cropForInstagram(photo));
  const image = await context.renderAsync();
  return image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
}
