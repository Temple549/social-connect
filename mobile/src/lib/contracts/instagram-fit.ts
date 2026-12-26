// GENERATED from frontend/lib by `npm run contracts:sync` in mobile/. Do not edit here.

import { INSTAGRAM } from './index';

/** `original` keeps the picture's own shape, and exists only when Instagram accepts it. */
export type FitShape = 'original' | 'upright' | 'square' | 'wide';

export interface FitChoice {
  shape: FitShape;
  /** Cut to fill the shape, or show everything with white beside it. */
  mode: 'crop' | 'whole';
  /** Which part to keep: 0 is the top or left, 1 the bottom or right. */
  position: number;
}

export interface Size {
  width: number;
  height: number;
}
export interface Area extends Size {
  x: number;
  y: number;
}

/** What to draw, and where. The copy measures `width` by `height`. */
export interface FitPlan extends Size {
  source: Area;
  target: Area;
  /** The direction in which another part could be chosen, if any. */
  slides: 'vertical' | 'horizontal' | null;
  /** Share of the picture that is cut off, from 0 to 1. */
  lost: number;
}

const RATIOS = { upright: INSTAGRAM.minRatio, square: 1, wide: INSTAGRAM.maxRatio } as const;
const ratioOf = ({ width, height }: Size) => width / height;

export function shapesFor(picture: Size): FitShape[] {
  const ratio = ratioOf(picture);
  const accepted = ratio >= INSTAGRAM.minRatio && ratio <= INSTAGRAM.maxRatio;
  return [...(accepted ? (['original'] as const) : []), 'upright', 'square', 'wide'];
}

/** The choice that changes the picture least. */
export function suggestedChoice(picture: Size): FitChoice {
  const shape = shapesFor(picture).includes('original')
    ? 'original'
    : ratioOf(picture) < INSTAGRAM.minRatio
      ? 'upright'
      : 'wide';
  return { shape, mode: 'crop', position: 0.5 };
}

export function planFit(picture: Size, { shape, mode, position }: FitChoice): FitPlan {
  const ratio = shape === 'original' ? ratioOf(picture) : RATIOS[shape];
  const pictureIsWider = ratioOf(picture) > ratio;

  // The largest area of the wanted shape inside the picture, or the smallest around it
  const alongWidth = mode === 'crop' ? !pictureIsWider : pictureIsWider;
  const frame: Size = alongWidth
    ? { width: picture.width, height: picture.width / ratio }
    : { width: picture.height * ratio, height: picture.height };

  const width = Math.max(1, Math.min(INSTAGRAM.maxWidth, Math.round(frame.width)));
  const height = Math.max(1, Math.round(width / ratio));

  if (mode === 'whole') {
    const scale = Math.min(width / picture.width, height / picture.height);
    const shown = { width: picture.width * scale, height: picture.height * scale };
    return {
      width,
      height,
      source: { x: 0, y: 0, ...picture },
      target: { x: (width - shown.width) / 2, y: (height - shown.height) / 2, ...shown },
      slides: null,
      lost: 0,
    };
  }

  const spare = { x: Math.max(0, picture.width - frame.width), y: Math.max(0, picture.height - frame.height) };
  const kept = Math.min(1, Math.max(0, position));
  return {
    width,
    height,
    source: { x: spare.x * kept, y: spare.y * kept, ...frame },
    target: { x: 0, y: 0, width, height },
    // Less than a pixel is only rounding
    slides: spare.y >= 1 ? 'vertical' : spare.x >= 1 ? 'horizontal' : null,
    lost: 1 - (frame.width * frame.height) / (picture.width * picture.height),
  };
}
