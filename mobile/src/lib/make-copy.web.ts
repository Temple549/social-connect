import type { CopyRequest } from './make-copy';

/** Development preview only. Draws the plan on a canvas, as the web app does. */
export async function makeCopy({ url, plan }: CopyRequest): Promise<string> {
  const picture = new window.Image();
  picture.crossOrigin = 'anonymous';
  picture.src = url;
  await picture.decode();

  const canvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot prepare the photo.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, plan.width, plan.height);
  const { source: s, target: d } = plan;
  context.drawImage(picture, s.x, s.y, s.width, s.height, d.x, d.y, d.width, d.height);
  return canvas.toDataURL('image/jpeg', 0.9);
}
