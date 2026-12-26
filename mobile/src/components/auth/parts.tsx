import { useState, type PropsWithChildren } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Icon, IconButton, type IconName } from '@/components/ui';
import { space } from '@/lib/theme';
import { art, font, useAuthLook } from './look';

/** A title that writes itself, letter by letter. Screen readers get it whole. */
export function Title({
  text,
  note,
  isNarrow,
}: {
  text: string;
  note?: string;
  /** Leaves room for the waves on the right. */
  isNarrow?: boolean;
}) {
  const words = text.split(' ');
  const startOf = (n: number) => words.slice(0, n).join(' ').length;
  return (
    <Animated.View exiting={FadeOut.duration(150)} style={styles.title}>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={text}
        style={[styles.words, isNarrow && { maxWidth: 230 }]}
      >
        {words.map((word, n) => (
          <View key={n} style={{ flexDirection: 'row' }}>
            {[...word].map((letter, m) => (
              <Animated.Text
                key={m}
                entering={FadeIn.delay(120 + (startOf(n) + m) * 22).duration(260)}
                style={styles.letter}
                maxFontSizeMultiplier={1.2}
              >
                {letter}
              </Animated.Text>
            ))}
          </View>
        ))}
      </View>
      {note ? (
        <Animated.Text entering={FadeIn.delay(420).duration(300)} style={styles.note}>
          {note}
        </Animated.Text>
      ) : null}
    </Animated.View>
  );
}

/** Unfolds while `shown` goes from 0 to 1. Its content can be of any height. */
export function Fold({ shown, children }: PropsWithChildren<{ shown: SharedValue<number> }>) {
  const height = useSharedValue(0);
  const style = useAnimatedStyle(() => ({
    height: height.get() * shown.get(),
    opacity: shown.get(),
  }));
  return (
    <Animated.View style={[{ overflow: 'hidden' }, style]}>
      <View
        style={styles.folded}
        onLayout={({ nativeEvent }) => height.set(nativeEvent.layout.height)}
      >
        {children}
      </View>
    </Animated.View>
  );
}

interface LineFieldProps extends TextInputProps {
  label: string;
  icon?: IconName;
  error?: string;
  /** Shares its line with another field. */
  isInRow?: boolean;
}

/** An icon and a text on a thin line. The label moves above the text once something is typed. */
export function LineField({
  isInRow = false,
  label,
  icon,
  error,
  secureTextEntry,
  value,
  ...props
}: LineFieldProps) {
  const look = useAuthLook();
  const [isRevealed, setIsRevealed] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const line = error ? look.danger : isFocused ? look.link : look.border;
  return (
    <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: isInRow ? 0 : 'auto', minWidth: 0 }}>
      <View style={styles.field}>
        {icon ? <Icon name={icon} size={20} color={look.link} /> : null}
        <View style={[styles.line, { borderBottomColor: line }]}>
          {value ? (
            <Animated.Text
              entering={FadeIn.duration(150)}
              style={[styles.label, { color: look.muted }]}
              maxFontSizeMultiplier={1.2}
            >
              {label}
            </Animated.Text>
          ) : null}
          <TextInput
            accessibilityLabel={label}
            placeholder={label}
            placeholderTextColor={look.muted}
            selectionColor={look.link}
            {...props}
            value={value}
            secureTextEntry={secureTextEntry && !isRevealed}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            style={[styles.input, { color: look.text }]}
          />
          {secureTextEntry ? (
            <IconButton
              name={isRevealed ? 'eye-outline' : 'eye-off-outline'}
              color={look.muted}
              label={isRevealed ? 'Hide password' : 'Show password'}
              onPress={() => setIsRevealed(!isRevealed)}
            />
          ) : null}
        </View>
      </View>
      {error ? (
        <Text
          style={[styles.error, { color: look.danger, marginLeft: icon ? 32 : 0 }]}
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function GradientButton({
  title,
  loading,
  onPress,
}: {
  title: string;
  loading: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: loading, busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { opacity: loading ? 0.7 : pressed ? 0.85 : 1 }]}
    >
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id="button" x1={0} y1={0} x2={1} y2={0.4}>
            <Stop offset={0} stopColor={art.button[0]} />
            <Stop offset={1} stopColor={art.button[1]} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#button)" />
      </Svg>
      {loading ? (
        <ActivityIndicator color="#FFFFFF" />
      ) : (
        <Animated.Text
          key={title}
          entering={FadeIn.delay(150).duration(300)}
          style={styles.buttonText}
        >
          {title}
        </Animated.Text>
      )}
    </Pressable>
  );
}

/** A question and its answer, such as "New here? Sign up". */
export function TextLink({
  question,
  title,
  onPress,
}: {
  question?: string;
  title: string;
  onPress: () => void;
}) {
  const look = useAuthLook();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.link, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Text style={[styles.linkText, { color: look.muted }]}>
        {question ? `${question}  ` : ''}
        <Text style={{ color: look.link, fontFamily: font.medium }}>{title}</Text>
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: { position: 'absolute', left: space.xl, right: space.xl, bottom: 0 },
  words: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 9 },
  letter: { fontFamily: font.light, fontSize: 36, lineHeight: 42, color: '#FFFFFF' },
  note: { fontFamily: font.light, fontSize: 15, lineHeight: 21, color: '#DDE0FF', marginTop: 2 },
  folded: { position: 'absolute', left: 0, right: 0, top: 0 },
  field: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60 },
  line: {
    flex: 1,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
  },
  label: { position: 'absolute', top: 0, left: 0, fontFamily: font.regular, fontSize: 12 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    paddingVertical: 8,
    paddingHorizontal: 0,
    fontFamily: font.regular,
    fontSize: 17,
    // Browsers draw their own frame; the line already shows the focus
    outlineWidth: 0,
  },
  error: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, marginTop: 4 },
  button: {
    minHeight: 54,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontFamily: font.medium, fontSize: 17, color: '#FFFFFF' },
  link: { minHeight: 36, justifyContent: 'center' },
  linkText: { fontFamily: font.regular, fontSize: 15 },
});
