import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { art } from './look';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** The upper edge of a wave: heights at the left, one third, two thirds and right, in screens. */
export type Edge = readonly [number, number, number, number];

/** Where the white sheet starts. */
export const SHEET = {
  login: [0.46, 0.475, 0.385, 0.41],
  signUp: [0.42, 0.42, 0.42, 0.42],
} as const;
const SHEET_RADIUS = 28;

const BELOW: Edge = [1.2, 1.2, 1.2, 1.2];
/** Behind the sheet of the forms. */
const HIDDEN: Edge = [0.62, 0.62, 0.62, 0.62];
/** The left side of a wave moves first and the right side follows. */
const LAG = 0.07;
const SPAN = 0.32;

const ease = Easing.inOut(Easing.cubic);

/** The edge at `time`, on its way from one place to another. */
function edgeAt(
  time: number,
  delay: number,
  from: Edge,
  to: Edge
): [number, number, number, number] {
  'worklet';
  const at = (n: 0 | 1 | 2 | 3) => {
    const part = Math.min(Math.max((time - delay - n * LAG) / SPAN, 0), 1);
    return from[n] + (to[n] - from[n]) * ease(part);
  };
  return [at(0), at(1), at(2), at(3)];
}

/** Everything below the edge, with rounded upper corners if there is a radius. */
function areaBelow(
  edge: readonly number[],
  width: number,
  screen: number,
  bottom: number,
  radius = 0
) {
  'worklet';
  const [left, first, second, right] = edge.map((height) => height * screen);
  return (
    `M0 ${bottom} L0 ${left + radius} Q0 ${left} ${radius} ${left} ` +
    `C${width / 3} ${first} ${(width * 2) / 3} ${second} ${width - radius} ${right} ` +
    `Q${width} ${right} ${width} ${right + radius} L${width} ${bottom} Z`
  );
}

interface Size {
  width: number;
  /** Height of the screen, which places the waves. */
  screen: number;
  /** Height of everything, which can be more when a form is long. */
  total: number;
}

interface WaveProps extends Size {
  time: SharedValue<number>;
  /** Goes round from 0 to 1, so that the waves are never quite still. */
  drift: SharedValue<number>;
  fill: string;
  delay: number;
  from: Edge;
  to: Edge;
  phase?: number;
}

function Wave({ width, screen, total, time, drift, fill, delay, from, to, phase = 0 }: WaveProps) {
  const animatedProps = useAnimatedProps(() => {
    const [left, first, second, right] = edgeAt(time.get(), delay, from, to);
    const swing = Math.sin((drift.get() + phase) * 2 * Math.PI) * 0.018;
    const edge = [left, first + swing, second - swing, right + swing / 3];
    // Before its time a wave waits behind the sheet, which may not be there yet
    return { d: areaBelow(edge, width, screen, total), opacity: time.get() > 0 ? 1 : 0 };
  });
  return <AnimatedPath animatedProps={animatedProps} fill={fill} />;
}

/** The first screen: from the upper left, dark to pink, and dark again behind the title. */
const LOGIN: { fill: string; delay: number; to: Edge }[] = [
  { fill: art.navy, delay: 0, to: [-0.2, -0.2, -0.2, -0.2] },
  { fill: art.deep, delay: 0.09, to: [0.18, 0.3, 0.04, -0.12] },
  { fill: art.indigo, delay: 0.15, to: [0.195, 0.325, 0.07, 0.0] },
  { fill: 'url(#sky)', delay: 0.21, to: [0.21, 0.35, 0.06, 0.1] },
  { fill: 'url(#lilac)', delay: 0.27, to: [0.23, 0.36, 0.12, 0.16] },
  { fill: 'url(#pink)', delay: 0.32, to: [0.25, 0.375, 0.17, 0.23] },
  { fill: art.navy, delay: 0.38, to: [0.265, 0.38, 0.25, 0.3] },
];

/** Sweeps over the first one, and ends in the upper right corner. */
const SIGN_UP: { fill: string; delay: number; to: Edge }[] = [
  { fill: art.indigo, delay: 0, to: [-1, -0.6, -0.5, -0.3] },
  { fill: 'url(#sky)', delay: 0.1, to: [-0.62, 0.1, -0.02, 0.17] },
  { fill: 'url(#lilac)', delay: 0.18, to: [-0.45, 0.13, 0.03, 0.26] },
  { fill: 'url(#pink)', delay: 0.26, to: [-0.32, 0.18, 0.06, 0.35] },
  { fill: 'url(#violet)', delay: 0.36, to: [-0.16, 0.24, 0.1, 0.45] },
];

export interface WavesProps extends Size {
  open: SharedValue<number>;
  signUp: SharedValue<number>;
  drift: SharedValue<number>;
  sheet: string;
}

export function Waves({ width, screen, total, open, signUp, drift, sheet }: WavesProps) {
  const size = { width, screen, total };
  const sheetProps = useAnimatedProps(() => {
    const share = ease(signUp.get());
    const target = SHEET.login.map((height, n) => height + (SHEET.signUp[n] - height) * share);
    const edge = edgeAt(open.get(), 0.47, BELOW, target as unknown as Edge);
    return { d: areaBelow(edge, width, screen, total, SHEET_RADIUS * share) };
  });
  // Diagonal over the upper half, so that a colour does not change while its wave moves
  const line = {
    x1: 0,
    y1: 0,
    x2: width,
    y2: screen * 0.35,
    gradientUnits: 'userSpaceOnUse',
  } as const;

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={width} height={total}>
        <Defs>
          {(['sky', 'lilac', 'pink', 'violet'] as const).map((name) => (
            <LinearGradient key={name} id={name} {...line}>
              <Stop offset={0} stopColor={art[name][0]} />
              <Stop offset={1} stopColor={art[name][1]} />
            </LinearGradient>
          ))}
        </Defs>
        {LOGIN.map((wave, n) => (
          <Wave
            key={n}
            {...size}
            {...wave}
            time={open}
            drift={drift}
            from={BELOW}
            phase={n * 0.06}
          />
        ))}
        {SIGN_UP.map((wave, n) => (
          <Wave
            key={n}
            {...size}
            {...wave}
            time={signUp}
            drift={drift}
            from={HIDDEN}
            phase={n * 0.05}
          />
        ))}
        {/* Two thin waves run ahead of the sheet and disappear behind it */}
        <Wave
          {...size}
          time={open}
          drift={drift}
          fill="url(#sky)"
          delay={0.4}
          from={BELOW}
          to={HIDDEN}
        />
        <Wave
          {...size}
          time={open}
          drift={drift}
          fill="url(#pink)"
          delay={0.44}
          from={BELOW}
          to={HIDDEN}
        />
        <AnimatedPath animatedProps={sheetProps} fill={sheet} />
      </Svg>
    </View>
  );
}
