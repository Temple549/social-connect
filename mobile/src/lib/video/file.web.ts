import type { ImagePickerAsset } from 'expo-image-picker';
import type { FormPart } from './file';
import type { Bytes } from './index-first';

/** Development preview only. */
export async function openVideo({ file, uri }: ImagePickerAsset): Promise<Bytes> {
  const blob: Blob = file ?? (await (await fetch(uri)).blob());
  return {
    size: blob.size,
    read: async (start, end) => new Uint8Array(await blob.slice(start, end).arrayBuffer()),
  };
}

export async function toFormPart(bytes: Uint8Array, _name: string, type: string): Promise<FormPart> {
  return { value: new Blob([bytes.slice()], { type }), discard: () => {} };
}
