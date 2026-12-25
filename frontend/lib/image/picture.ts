import type { FitPlan } from './instagram-fit';

const JPEG_QUALITY = 0.9;

/** Load a stored image so that it can be drawn. Browsers apply the rotation phones record. */
export async function loadPicture(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  // Without this the browser would show the image but refuse to export it
  image.crossOrigin = 'anonymous';
  image.src = url;
  await image.decode();
  return image;
}

export function drawFit(
  canvas: HTMLCanvasElement,
  picture: HTMLImageElement,
  plan: Pick<FitPlan, 'width' | 'height' | 'source' | 'target'>
): void {
  canvas.width = plan.width;
  canvas.height = plan.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot prepare the image.');
  // JPEG has no transparency, so transparent parts of a PNG become white, not black
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, plan.width, plan.height);
  context.imageSmoothingQuality = 'high';
  const { source, target } = plan;
  context.drawImage(
    picture,
    source.x, source.y, source.width, source.height,
    target.x, target.y, target.width, target.height
  );
}

/** Exactly what the canvas shows, as a JPEG without location or camera data. */
export function toJpeg(canvas: HTMLCanvasElement, name = 'instagram.jpg'): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(new File([blob], name, { type: 'image/jpeg' }))
          : reject(new Error('The image could not be prepared. Try a smaller one.')),
      'image/jpeg',
      JPEG_QUALITY
    );
  });
}
