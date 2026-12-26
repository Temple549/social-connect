import { memo, useId } from 'react';

/** Surface, front edge and shadow. */
const TABLE = ['#7c4427', '#a9643c', '#5c3019'] as const;

/** Drawn, because the business in the example does not exist and has no photos. */
const PICTURES = {
  bread: {
    label: 'Two loaves of bread',
    wall: ['#ffe0ae', '#ffb870'],
    ground: TABLE,
    shapes: (
      <>
        <path d="M168 176c-8-50 22-74 62-74s72 24 64 74z" fill="#c06f2c" />
        <path d="M250 104c26 8 50 30 44 72h-30c6-30 2-54-14-72z" fill="#a4591f" />
        <path d="M30 188c-14-66 32-100 92-100s110 34 96 100z" fill="#e39a45" />
        <path d="M156 94c42 12 74 42 62 94h-42c10-38 4-68-20-94z" fill="#c9782f" />
        <path d="M72 116c18 10 26 30 22 54-16-12-26-32-22-54zM112 106c18 12 26 34 22 60-16-14-26-36-22-60zM152 112c18 12 24 32 20 54-14-12-22-32-20-54z" fill="#ffe3b0" />
      </>
    ),
  },
  cake: {
    label: 'A birthday cake',
    wall: ['#ffd3e4', '#f7a8cf'],
    ground: TABLE,
    shapes: (
      <>
        <path d="M84 116h152v72H84z" fill="#fff4e6" />
        <path d="M196 116h40v72h-40z" fill="#f0d9c0" />
        <path d="M84 116h152v22c-8 14-18 14-26 0-8 18-20 18-28 0-8 14-18 14-26 0-8 18-18 18-26 0-8 14-20 14-46 0z" fill="#d9447f" />
        <path d="M84 158h152v8H84z" fill="#d9447f" />
        <path d="M118 84h8v32h-8zM156 84h8v32h-8zM194 84h8v32h-8z" fill="#5b86ff" />
        <path d="M122 60c8 10 8 20 0 22-8-2-8-12 0-22zM160 60c8 10 8 20 0 22-8-2-8-12 0-22zM198 60c8 10 8 20 0 22-8-2-8-12 0-22z" fill="#ffb02e" />
      </>
    ),
  },
  shop: {
    label: 'A shop with a striped awning',
    wall: ['#bfe6ff', '#8cc8f5'],
    ground: ['#8f96a8', '#b9bfcd', '#6e7588'],
    shapes: (
      <>
        <path d="M66 96h188v92H66z" fill="#fff7ea" />
        <path d="M84 118h84v44H84z" fill="#3d48de" />
        <path d="M84 118h40l-40 34z" fill="#7f9bff" />
        <path d="M188 118h46v70h-46z" fill="#c9782f" />
        <path d="M56 64h208l12 40H44z" fill="#fff" />
        <path d="M56 64h30l-8 40H44zM116 64h30l-2 40h-34zM176 64h30l8 40h-34zM236 64h28l12 40h-34z" fill="#e2504c" />
      </>
    ),
  },
} as const;

export type PictureName = keyof typeof PICTURES;

/** Remembered, because the text beside it changes with every letter. */
export const Picture = memo(function Picture({ name, className }: { name: PictureName; className?: string }) {
  const id = useId();
  const { label, wall, ground, shapes } = PICTURES[name];
  return (
    <svg viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" role="img" aria-label={label} className={className}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={wall[0]} />
          <stop offset="1" stopColor={wall[1]} />
        </linearGradient>
      </defs>
      <rect width="320" height="240" fill={`url(#${id})`} />
      <rect y="180" width="320" height="60" fill={ground[0]} />
      <rect y="180" width="320" height="7" fill={ground[1]} />
      <ellipse cx="160" cy="192" rx="130" ry="7" fill={ground[2]} />
      {shapes}
    </svg>
  );
});
