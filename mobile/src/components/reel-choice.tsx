import { Pressable, StyleSheet, View } from 'react-native';
import { REEL_LIMITS } from '@/lib/contracts';
import { radius, space, useTheme } from '@/lib/theme';
import { Icon, Txt } from './ui';

const CHOICES = [
  { asReel: false, name: 'Video', hint: 'Any shape, short or long' },
  {
    asReel: true,
    name: 'Reel',
    hint: `Upright, ${REEL_LIMITS.minSeconds} to ${REEL_LIMITS.maxSeconds} seconds`,
  },
];

/** How a video appears on Facebook. Instagram offers no choice: a video is always a Reel there. */
export function ReelChoice({
  asReel,
  onChange,
  disabled,
}: {
  asReel: boolean;
  onChange: (asReel: boolean) => void;
  disabled: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <Txt variant="caption" color={t.muted}>
        Show it on Facebook as
      </Txt>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Show it on Facebook as"
        style={styles.row}
      >
        {CHOICES.map((choice) => {
          const isChosen = choice.asReel === asReel;
          return (
            <Pressable
              key={choice.name}
              accessibilityRole="radio"
              accessibilityLabel={`${choice.name}. ${choice.hint}`}
              accessibilityState={{ checked: isChosen, disabled }}
              aria-checked={isChosen}
              disabled={disabled}
              onPress={() => onChange(choice.asReel)}
              style={[
                styles.choice,
                {
                  backgroundColor: isChosen ? t.accentBg : t.surface,
                  borderColor: isChosen ? t.primary : t.border,
                },
              ]}
            >
              <Icon
                name={isChosen ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={isChosen ? t.accent : t.muted}
              />
              <View style={{ flex: 1 }}>
                <Txt variant="label">{choice.name}</Txt>
                <Txt variant="caption" color={isChosen ? t.text : t.muted}>
                  {choice.hint}
                </Txt>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm },
  choice: {
    flex: 1,
    flexDirection: 'row',
    gap: space.sm,
    borderWidth: 1.5,
    borderRadius: radius.md,
    padding: space.md,
  },
});
