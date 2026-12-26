'use client';

import { useId, useRef } from 'react';
import { BRAND } from '@/theme/colors';
import { useOnScreen } from './motion';
import { step } from './step';

const HEIGHT = 420;
/** One repetition. Every layer holds two and moves by one, so the end never shows. */
const PERIOD = 1440;

type Fill = string | readonly [string, string];
interface Layer {
  fill: Fill;
  /** The middle of its upper edge, and how far it swings to each side: four turns in one repetition. */
  middle: number;
  swings: [number, number, number, number];
  seconds: number;
}

const PAGE = 'rgb(var(--bg-white))';
/** From back to front. What is nearer moves faster. */
const swingsOf = (size: number, n: number): Layer['swings'] =>
  n % 2 ? [-size, size * 0.7, -size * 0.45, size] : [-size * 0.6, size, -size, size * 0.4];
const layersOf = (fills: Fill[], first: number, gap: number): Layer[] =>
  fills.map((fill, n) => ({ fill, middle: first + gap * n, swings: swingsOf(34 - n * 2, n), seconds: 27 - n * 2.6 }));

const VARIANTS = {
  /** From the dark blue of the first screen to the page below it. */
  down: { layers: layersOf([BRAND.deep, BRAND.indigo, BRAND.sky, BRAND.lilac, BRAND.pink, PAGE], 70, 54), below: PAGE },
  /** From the page back to the dark blue at the end. */
  end: { layers: layersOf([BRAND.pink, BRAND.lilac, BRAND.sky, BRAND.indigo, BRAND.deep, BRAND.navy], 70, 54), below: BRAND.navy },
};

/** Every turn is level, so that the pieces join without a corner. */
function edgeOf({ middle, swings }: Layer): string {
  const turns = [0, 0.27, 0.52, 0.78].map((share, n) => ({ x: share * PERIOD, y: middle + swings[n] }));
  const all = [...turns, ...turns.map(({ x, y }) => ({ x: x + PERIOD, y })), { x: 2 * PERIOD, y: turns[0].y }];
  return all
    .map(({ x, y }, n) => {
      if (n === 0) return `M${x} ${y}`;
      const half = (all[n - 1].x + x) / 2;
      return `C${half} ${all[n - 1].y} ${half} ${y} ${x} ${y}`;
    })
    .join('');
}

/** The picture of the page. It flows as long as somebody looks at it. */
export function Waves({ variant, className = '' }: { variant: keyof typeof VARIANTS; className?: string }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const isOnScreen = useOnScreen(ref);
  const { layers, below } = VARIANTS[variant];
  return (
    <div ref={ref} aria-hidden data-moving={isOnScreen} className={`waves ${className}`}>
      <div className="waves-slope">
        {layers.map((layer, n) => (
          // The nearest wave is there from the start, and the others rise from behind it
          <div key={n} className={n < layers.length - 1 ? 'waves-layer waves-rise' : 'waves-layer'} style={step(n)}>
            {/* The box moves, not the drawing: only a box can be moved by the graphics chip alone */}
            <div className="waves-flow" style={{ animationDuration: `${layer.seconds}s` }}>
              <svg viewBox={`0 0 ${2 * PERIOD} ${HEIGHT}`} preserveAspectRatio="none" className="block h-full w-full">
                {typeof layer.fill !== 'string' && (
                  <linearGradient id={`${id}${n}`} x1="0" y1="0" x2="1" y2="0" spreadMethod="reflect">
                    {/* The same colour at both ends of a repetition */}
                    {[0, 0.25, 0.5, 0.75, 1].map((offset, at) => (
                      <stop key={offset} offset={offset} stopColor={(layer.fill as readonly string[])[at % 2]} />
                    ))}
                  </linearGradient>
                )}
                <path fill={typeof layer.fill === 'string' ? layer.fill : `url(#${id}${n})`} d={`${edgeOf(layer)}V${HEIGHT}H0Z`} />
              </svg>
            </div>
          </div>
        ))}
        <div className="waves-below" style={{ background: below }} />
      </div>
    </div>
  );
}
