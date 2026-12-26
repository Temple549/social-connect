import type { CSSProperties } from 'react';

/** Tells a movement its place in the row: every step waits a little longer. See app/landing.css. */
export const step = (n: number) => ({ '--step': n }) as CSSProperties;
