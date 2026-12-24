import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Icon, Notice, Txt } from '@/components/ui';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import { useMetaConnect } from '@/lib/use-meta-connect';

export default function Onboarding() {
  const t = useTheme();
  const { finishOnboarding } = useSession();
  const connect = useMetaConnect();

  // Shown once: leaving by any route, including the back button, counts as done.
  useEffect(() => finishOnboarding, [finishOnboarding]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: t.bg }]}>
      <View style={styles.body}>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Icon name="logo-facebook" size={48} color={t.accent} />
          <Icon name="logo-instagram" size={48} color={t.accent} />
        </View>
        <Txt variant="title">Connect your accounts</Txt>
        <Txt color={t.muted}>
          Sign in with Meta to choose the Facebook Page and Instagram professional account you want
          to post to.
        </Txt>
        {connect.error ? <Notice tone="danger" text={connect.error.message} /> : null}
      </View>
      <View style={{ gap: space.md }}>
        <Button
          title="Continue with Meta"
          loading={connect.isPending}
          onPress={() => connect.mutate({})}
        />
        <Button title="Skip for now" variant="plain" onPress={() => router.dismissTo('/')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: space.xl, width: '100%', maxWidth: 520, alignSelf: 'center' },
  body: { flex: 1, justifyContent: 'center', gap: space.lg },
});
