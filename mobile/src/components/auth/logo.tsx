import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Stop } from 'react-native-svg';
import { APP_NAME } from '@/lib/contracts';
import { font } from './look';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedLine = Animated.createAnimatedComponent(Line);

const MARK = 60;
const GAP = 12;
/** In the corner the logo is half as large as in the opening. */
const SMALL = 0.5;
const ease = Easing.inOut(Easing.cubic);

/** The three points of the app's icon, and where each comes from. */
const HUB = { x: 13, y: 30, fromX: -14, fromY: 48 };
const POINTS = [
  { x: 45, y: 12, fromX: 74, fromY: -8 },
  { x: 45, y: 48, fromX: 70, fromY: 70 },
];

/** 0 to 1 while `time` goes from `start` to `end`. */
function between(time: number, start: number, end: number): number {
  'worklet';
  return ease(Math.min(Math.max((time - start) / (end - start), 0), 1));
}

function Point({ at, fill, time }: { at: typeof HUB; fill: string; time: SharedValue<number> }) {
  const { x, y, fromX, fromY } = at;
  const animatedProps = useAnimatedProps(() => {
    const share = between(time.get(), 0, 0.45);
    return {
      cx: fromX + (x - fromX) * share,
      cy: fromY + (y - fromY) * share,
      opacity: share,
    };
  });
  return <AnimatedCircle r={11} fill={fill} animatedProps={animatedProps} />;
}

function Connection({ to, time }: { to: typeof HUB; time: SharedValue<number> }) {
  const { x, y } = to;
  const animatedProps = useAnimatedProps(() => {
    const share = between(time.get(), 0.4, 0.6);
    return { x2: HUB.x + (x - HUB.x) * share, y2: HUB.y + (y - HUB.y) * share, opacity: share };
  });
  return (
    <AnimatedLine
      x1={HUB.x}
      y1={HUB.y}
      stroke="#FFFFFF"
      strokeWidth={6}
      animatedProps={animatedProps}
    />
  );
}

interface LogoProps {
  width: number;
  screen: number;
  /** Its place in the corner. */
  left: number;
  top: number;
  /** The points come together, then the name appears. */
  intro: SharedValue<number>;
  /** From the middle of the screen to the corner. */
  open: SharedValue<number>;
  /** Hidden while another form shows a way back. */
  hidden: SharedValue<number>;
}

export function Logo({ width, screen, left, top, intro, open, hidden }: LogoProps) {
  const [nameWidth, setNameWidth] = useState(142);
  const place = useAnimatedStyle(() => {
    const way = between(open.get(), 0.05, 0.6);
    const shown = MARK + (GAP + nameWidth) * between(intro.get(), 0.6, 0.9);
    return {
      // Gone before the way back appears in the same place
      opacity: Math.max(1 - hidden.get() * 3, 0),
      transform: [
        { translateX: interpolate(way, [0, 1], [(width - shown) / 2, left]) },
        { translateY: interpolate(way, [0, 1], [(screen - MARK) / 2, top]) },
        { scale: interpolate(way, [0, 1], [1, SMALL]) },
      ],
    };
  });
  const name = useAnimatedStyle(() => ({
    width: (GAP + nameWidth) * between(intro.get(), 0.6, 0.9),
  }));

  return (
    <Animated.View style={[styles.logo, place]} pointerEvents="none">
      <Svg width={MARK} height={MARK} style={{ overflow: 'visible' }}>
        <Defs>
          <LinearGradient id="point" x1={0} y1={0} x2={1} y2={1}>
            <Stop offset={0} stopColor="#8EDBFF" />
            <Stop offset={1} stopColor="#F3A6F3" />
          </LinearGradient>
        </Defs>
        {POINTS.map((point) => (
          <Connection key={point.y} to={point} time={intro} />
        ))}
        <Point at={HUB} fill="#FFFFFF" time={intro} />
        <Point at={POINTS[0]} fill="#FFFFFF" time={intro} />
        <Point at={POINTS[1]} fill="url(#point)" time={intro} />
      </Svg>
      <Animated.View style={[styles.name, name]}>
        <View
          style={styles.nameText}
          onLayout={({ nativeEvent }) => setNameWidth(Math.ceil(nativeEvent.layout.width))}
        >
          <Text style={styles.text} numberOfLines={1} maxFontSizeMultiplier={1}>
            {APP_NAME}
          </Text>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  logo: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: MARK,
    flexDirection: 'row',
    transformOrigin: 'left top',
  },
  name: { height: MARK, overflow: 'hidden' },
  nameText: { position: 'absolute', left: GAP, height: MARK, justifyContent: 'center' },
  text: { fontFamily: font.regular, fontSize: 32, color: '#FFFFFF' },
});
