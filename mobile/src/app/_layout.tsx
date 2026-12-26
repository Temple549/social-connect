import { Outfit_300Light } from '@expo-google-fonts/outfit/300Light';
import { Outfit_400Regular } from '@expo-google-fonts/outfit/400Regular';
import { Outfit_500Medium } from '@expo-google-fonts/outfit/500Medium';
import Ionicons from '@expo/vector-icons/Ionicons';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { loadAppearance } from '@/lib/appearance';
import { queryClient } from '@/lib/query';
import { SessionProvider, useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';
import { UpdateGate } from '@/components/update-gate';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <UpdateGate>
          <Navigator />
        </UpdateGate>
      </SessionProvider>
    </QueryClientProvider>
  );
}

function Navigator() {
  const t = useTheme();
  const { isLoading, profile } = useSession();
  const [iconsLoaded, iconsError] = useFonts({
    ...Ionicons.font,
    Outfit_300Light,
    Outfit_400Regular,
    Outfit_500Medium,
  });
  const [hasAppearance, setHasAppearance] = useState(false);
  const ready = !isLoading && hasAppearance && (iconsLoaded || iconsError !== null);

  useEffect(() => {
    loadAppearance().finally(() => setHasAppearance(true));
  }, []);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.bg },
          headerTintColor: t.text,
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: t.bg },
        }}
      >
        <Stack.Protected guard={profile !== null} redirectTo="welcome">
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="compose" options={{ presentation: 'modal', headerShown: false }} />
          <Stack.Screen name="post/[id]" options={{ title: 'Post' }} />
          <Stack.Screen
            name="publish/[id]"
            options={{
              presentation: 'formSheet',
              headerShown: false,
              sheetAllowedDetents: [0.7, 1],
              sheetGrabberVisible: true,
              sheetCornerRadius: 24,
            }}
          />
          <Stack.Screen name="fit/[id]" options={{ presentation: 'modal', headerShown: false }} />
          <Stack.Screen name="move/[id]" options={{ title: 'Change time' }} />
          <Stack.Screen name="time-zone" options={{ title: 'Time zone' }} />
          <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="profile" options={{ title: 'Profile' }} />
          <Stack.Screen name="auth/callback" options={{ title: 'Choose accounts' }} />
        </Stack.Protected>
        <Stack.Protected guard={profile === null} redirectTo="(tabs)">
          <Stack.Screen name="welcome" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
