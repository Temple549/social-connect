import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Icon, Notice, Txt, type IconName } from '@/components/ui';
import { useSession } from '@/lib/session';
import { radius, space, useTheme } from '@/lib/theme';

const POINTS: { icon: IconName; text: string }[] = [
  { icon: 'calendar-outline', text: 'Plan and schedule posts for Facebook and Instagram' },
  { icon: 'chatbubbles-outline', text: 'Reply to comments in one place' },
  { icon: 'stats-chart-outline', text: 'See how your posts and ads perform' },
];

export default function Welcome() {
  const t = useTheme();
  const { hasEnded } = useSession();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: t.bg }]}>
      <View style={styles.body}>
        <View style={[styles.logo, { backgroundColor: t.primary }]}>
          <Icon name="share-social" size={36} color={t.onPrimary} />
        </View>
        <Txt variant="title">Social Connect</Txt>
        <View style={{ gap: space.lg, marginTop: space.sm }}>
          {POINTS.map((point) => (
            <View key={point.icon} style={styles.point}>
              <Icon name={point.icon} color={t.accent} />
              <Txt style={{ flex: 1 }}>{point.text}</Txt>
            </View>
          ))}
        </View>
      </View>
      <View style={{ gap: space.md }}>
        {hasEnded ? (
          <Notice tone="warning" text="Your login has ended. Please sign in again." />
        ) : null}
        <Button title="Create account" onPress={() => router.push('/register')} />
        <Button title="Sign in" variant="secondary" onPress={() => router.push('/login')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: space.xl, width: '100%', maxWidth: 520, alignSelf: 'center' },
  body: { flex: 1, justifyContent: 'center', gap: space.lg },
  logo: {
    width: 72,
    height: 72,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  point: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
