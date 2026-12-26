import { useMutation } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { startMetaConnect, type ConnectOptions } from './api';

/** Must match the address in the backend's meta-callback controller. */
const CALLBACK_URL = 'socialconnect://auth/callback';

/**
 * Opens Meta's sign-in in the system browser. Meta returns to the backend, which sends the
 * browser on to this app. On iOS the result arrives here; on Android the link may also open
 * /auth/callback directly, which is why that screen dedupes by `state`.
 */
export function useMetaConnect() {
  return useMutation({
    mutationFn: async (options: ConnectOptions) => {
      const url = await startMetaConnect(options);
      const result = await WebBrowser.openAuthSessionAsync(url, CALLBACK_URL);
      if (result.type !== 'success') return;

      const { queryParams } = Linking.parse(result.url);
      const param = (name: string) => {
        const value = queryParams?.[name];
        return typeof value === 'string' ? value : '';
      };
      router.navigate({
        pathname: '/auth/callback',
        params: { code: param('code'), state: param('state'), error: param('error') },
      });
    },
  });
}
