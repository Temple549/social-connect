import { BRAND } from '@/theme/colors';

const HEIGHT = 420;
/** Heights at the left, at one third, at two thirds and at the right, as in the mobile app. The last one is the page below. */
const WAVES: Array<{ fill: string; edge: [number, number, number, number] }> = [
  { fill: BRAND.deep, edge: [120, 250, 30, 0] },
  { fill: BRAND.indigo, edge: [165, 290, 85, 55] },
  { fill: 'url(#wave-sky)', edge: [210, 325, 125, 112] },
  { fill: 'url(#wave-lilac)', edge: [246, 348, 180, 166] },
  { fill: 'url(#wave-pink)', edge: [280, 366, 232, 216] },
  { fill: 'rgb(var(--bg-white))', edge: [318, 390, 290, 266] },
];
const GRADIENTS = { sky: BRAND.sky, lilac: BRAND.lilac, pink: BRAND.pink };

/** The one picture of the page. The waves rise once and then rest. */
export function Waves({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox={`0 0 1440 ${HEIGHT}`} preserveAspectRatio="none" className={`pointer-events-none overflow-visible ${className}`}>
      <defs>
        {Object.entries(GRADIENTS).map(([name, [from, to]]) => (
          <linearGradient key={name} id={`wave-${name}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        ))}
      </defs>
      {WAVES.map(({ fill, edge: [left, first, second, right] }, index) => (
        <path
          key={fill}
          className="wave"
          style={{ animationDelay: `${index * 70}ms` }}
          fill={fill}
          // Much deeper than the picture, so that the page goes on below it
          d={`M0 ${left}C480 ${first} 960 ${second} 1440 ${right}V${HEIGHT * 8}H0Z`}
        />
      ))}
    </svg>
  );
}
