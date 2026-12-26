import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import type { PropsWithChildren } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isTooOld } from '@/lib/app-version';
import { APP_NAME } from '@/lib/contracts';
import { appRequirements } from '@/lib/queries';
import { space, useTheme } from '@/lib/theme';
import { Button, EmptyState } from './ui';

/**
 * Covers the app when the server no longer understands it. What was open stays open behind it. If
 * the server cannot be asked, nobody is stopped.
 */
export function UpdateGate({ children }: PropsWithChildren) {
  const t = useTheme();
  const { data, isFetching, refetch } = useQuery(appRequirements);
  const mustUpdate = isTooOld(Constants.expoConfig?.version, data?.minimumVersion);
  const store = Platform.OS === 'ios' ? data?.stores?.ios : data?.stores?.android;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View
        style={{ flex: 1 }}
        accessibilityElementsHidden={mustUpdate}
        importantForAccessibility={mustUpdate ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {mustUpdate ? (
        <SafeAreaView style={[StyleSheet.absoluteFill, { backgroundColor: t.bg }]}>
          <ScrollView contentContainerStyle={styles.body}>
            <EmptyState
              icon="arrow-up-circle-outline"
              title="Please update"
              text={`This version of ${APP_NAME} is too old to work properly. Your posts are safe, and planned ones still go out.`}
            >
              <View style={{ alignSelf: 'stretch', gap: space.md, marginTop: space.md }}>
                {store ? <Button title="Update" onPress={() => Linking.openURL(store)} /> : null}
                <Button
                  title="Check again"
                  variant="secondary"
                  loading={isFetching}
                  onPress={() => refetch()}
                />
              </View>
            </EmptyState>
          </ScrollView>
        </SafeAreaView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: space.xl,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
});
