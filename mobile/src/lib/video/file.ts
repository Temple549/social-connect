import { File, FileMode, Paths } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';
import type { Bytes } from './index-first';

/** Read a chosen video from the phone's storage. */
export async function openVideo({ uri }: ImagePickerAsset): Promise<Bytes> {
  const file = new File(uri);
  const withHandle = async <T>(action: (handle: ReturnType<File['open']>) => T | Promise<T>) => {
    const handle = file.open(FileMode.ReadOnly);
    try {
      return await action(handle);
    } finally {
      handle.close();
    }
  };
  return {
    size: await withHandle((handle) => handle.size ?? 0),
    read: (start, end) =>
      withHandle(async (handle) => {
        handle.offset = start;
        const bytes = await handle.readBytes(end - start);
        if (bytes.length !== end - start) throw new Error('The video could not be read completely.');
        return bytes;
      }),
  };
}

export interface FormPart {
  value: Blob;
  discard: () => void;
}

/** React Native sends files, not bytes, so each part becomes a small temporary file. */
export async function toFormPart(bytes: Uint8Array, name: string, type: string): Promise<FormPart> {
  const file = new File(Paths.cache, `part-of-${name}`);
  file.create({ overwrite: true });
  await file.write(bytes);
  return {
    value: { uri: file.uri, name, type } as unknown as Blob,
    discard: () => {
      try {
        file.delete();
      } catch {
        // The next part overwrites it, and phones clear this folder themselves.
      }
    },
  };
}
