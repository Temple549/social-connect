import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ComponentRef, RefObject } from 'react';
import { PixelRatio, type View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import type { FitPlan } from './contracts/instagram-fit';

export interface CopyRequest {
  url: string;
  mimeType: string;
  plan: FitPlan;
  /** The preview on screen: the photo on white, in the shape of the plan. */
  preview: RefObject<ComponentRef<typeof View> | null>;
}

const JPEG = { format: SaveFormat.JPEG, compress: 0.9 };
/** A captured preview is about as sharp as the screen, so a larger file would only be bigger. */
const MAX_CAPTURE_WIDTH = 1080;

/** Makes the JPEG that a fitting plan describes and returns its address on this phone. */
export async function makeCopy({ url, mimeType, plan, preview }: CopyRequest): Promise<string> {
  const { source, target } = plan;
  const fillsShape = target.width === plan.width && target.height === plan.height;

  // Cutting works on the original pixels. JPEGs only: transparent parts would turn black.
  if (fillsShape && mimeType === 'image/jpeg') {
    const context = ImageManipulator.manipulate(url)
      .crop({
        originX: Math.floor(source.x),
        originY: Math.floor(source.y),
        width: Math.floor(source.width),
        height: Math.floor(source.height),
      })
      .resize({ width: plan.width, height: plan.height });
    return (await (await context.renderAsync()).saveAsync(JPEG)).uri;
  }

  // Phones cannot add borders to a picture directly, so the preview itself is saved.
  const width = Math.min(plan.width, MAX_CAPTURE_WIDTH);
  const height = Math.round((width * plan.height) / plan.width);
  const captured = await captureRef(preview, {
    result: 'tmpfile',
    format: 'png',
    width: width / PixelRatio.get(),
    height: height / PixelRatio.get(),
  });
  // Screens differ in density; this makes the size exact.
  const context = ImageManipulator.manipulate(captured).resize({ width, height });
  return (await (await context.renderAsync()).saveAsync(JPEG)).uri;
}
