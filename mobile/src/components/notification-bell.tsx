import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { notifications } from '@/lib/queries';
import { useTheme } from '@/lib/theme';
import { Icon, Txt } from './ui';

/** The number of new things, on every main screen. A problem loading it never disturbs the screen. */
export function NotificationBell() {
  const t = useTheme();
  const { data } = useQuery(notifications);
  const count = data?.newCount ?? 0;
  const hasProblem = data?.needsYou.some(({ isNew }) => isNew) ?? false;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `Notifications, ${count} new` : 'Notifications'}
      onPress={() => router.push('/notifications')}
      style={({ pressed }) => [styles.button, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Icon name="notifications-outline" size={24} />
      {count > 0 ? (
        <View style={[styles.badge, { backgroundColor: hasProblem ? '#B42318' : t.primary }]}>
          <Txt variant="caption" color="#FFFFFF" style={styles.count} maxFontSizeMultiplier={1.2}>
            {count > 9 ? '9+' : count}
          </Txt>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 2,
    right: 0,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
});
