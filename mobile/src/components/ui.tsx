import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps, type PropsWithChildren, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { radius, space, useTheme, type Theme } from '@/lib/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

export function toneColors(t: Theme, tone: Tone): { fg: string; bg: string } {
  if (tone === 'neutral') return { fg: t.muted, bg: t.sunken };
  return { fg: t[tone], bg: t[`${tone}Bg`] };
}

type Variant = 'title' | 'heading' | 'label' | 'body' | 'caption';

const variants: Record<Variant, TextStyle> = {
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  label: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 23 },
  caption: { fontSize: 13, lineHeight: 18 },
};

interface TxtProps extends TextProps {
  variant?: Variant;
  color?: string;
}

export function Txt({ variant = 'body', color, style, ...props }: TxtProps) {
  const t = useTheme();
  const isHeading = variant === 'title' || variant === 'heading';
  return (
    <Text
      accessibilityRole={isHeading ? 'header' : undefined}
      {...props}
      style={[variants[variant], { color: color ?? t.text }, style]}
    />
  );
}

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const t = useTheme();
  return <Ionicons name={name} size={size} color={color ?? t.text} />;
}

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'plain' | 'danger';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  style,
}: ButtonProps) {
  const t = useTheme();
  const inactive = disabled || loading;
  const color = { primary: t.onPrimary, secondary: t.text, plain: t.accent, danger: t.danger }[
    variant
  ];
  const backgroundColor = {
    primary: t.primary,
    secondary: t.surface,
    plain: 'transparent',
    danger: 'transparent',
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor, borderColor: variant === 'secondary' ? t.border : 'transparent' },
        { opacity: inactive ? 0.5 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={20} color={color} /> : null}
          <Txt variant="label" color={color}>
            {title}
          </Txt>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  name,
  label,
  onPress,
  color,
}: {
  name: IconName;
  label: string;
  color?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Icon name={name} size={24} color={color} />
    </Pressable>
  );
}

export function Card({
  children,
  onPress,
  label,
  style,
}: PropsWithChildren<{ onPress?: () => void; label?: string; style?: StyleProp<ViewStyle> }>) {
  const t = useTheme();
  const base = [styles.card, { backgroundColor: t.surface, borderColor: t.border }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [base, { opacity: pressed ? 0.75 : 1 }]}
    >
      {children}
    </Pressable>
  );
}

export function Badge({ text, tone }: { text: string; tone: Tone }) {
  const { fg, bg } = toneColors(useTheme(), tone);
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Txt variant="caption" color={fg} style={{ fontWeight: '600' }}>
        {text}
      </Txt>
    </View>
  );
}

export function Notice({
  tone,
  text,
  action,
  onPress,
}: {
  tone: Tone;
  text: string;
  action?: string;
  onPress?: () => void;
}) {
  const { fg, bg } = toneColors(useTheme(), tone);
  return (
    <View accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: bg }]}>
      <Txt variant="caption" color={fg} style={{ flex: 1, fontSize: 14 }}>
        {text}
      </Txt>
      {action && onPress ? (
        <Pressable accessibilityRole="button" onPress={onPress} hitSlop={12}>
          <Txt variant="caption" color={fg} style={{ fontSize: 14, fontWeight: '700' }}>
            {action}
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const t = useTheme();
  return (
    <View style={styles.chips} accessibilityRole="tablist">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            aria-selected={selected}
            onPress={() => onChange(option.value)}
            style={[styles.chip, { backgroundColor: selected ? t.accentBg : t.sunken }]}
          >
            <Txt
              variant="caption"
              color={selected ? t.accent : t.muted}
              style={{ fontSize: 14, fontWeight: '600' }}
            >
              {option.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

interface FieldProps extends ComponentProps<typeof TextInput> {
  label: string;
  error?: string;
}

export function Field({ label, error, style, secureTextEntry, ...props }: FieldProps) {
  const t = useTheme();
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Txt variant="caption" style={{ fontSize: 14, fontWeight: '600' }}>
        {label}
      </Txt>
      <View>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={t.muted}
          secureTextEntry={secureTextEntry && !revealed}
          {...props}
          style={[
            styles.input,
            {
              color: t.text,
              backgroundColor: t.surface,
              borderColor: error ? t.danger : t.border,
              paddingRight: secureTextEntry ? 52 : space.lg,
            },
            style,
          ]}
        />
        {secureTextEntry ? (
          <View style={styles.reveal}>
            <IconButton
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              label={revealed ? 'Hide password' : 'Show password'}
              onPress={() => setRevealed(!revealed)}
            />
          </View>
        ) : null}
      </View>
      {error ? (
        <Txt variant="caption" color={t.danger} accessibilityLiveRegion="polite">
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  children,
}: PropsWithChildren<{ icon: IconName; title: string; text?: string }>) {
  const t = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: t.sunken }]}>
        <Icon name={icon} size={28} color={t.muted} />
      </View>
      <Txt variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </Txt>
      {text ? (
        <Txt color={t.muted} style={{ textAlign: 'center' }}>
          {text}
        </Txt>
      ) : null}
      {children}
    </View>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View style={styles.section}>
      <Txt variant="heading">{title}</Txt>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: space.md },
  badge: { borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 3 },
  notice: {
    borderRadius: radius.md,
    padding: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: 14,
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    fontSize: 16,
  },
  reveal: { position: 'absolute', right: 4, top: 3 },
  empty: { alignItems: 'center', gap: space.md, paddingVertical: 48, paddingHorizontal: space.lg },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
  },
});
