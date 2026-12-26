import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Keychain (iOS) / Keystore-backed storage (Android). The web target exists only to
 * preview the app during development, so it keeps the session for the tab's lifetime.
 */
const isWeb = Platform.OS === 'web';

export async function readItem(key: string): Promise<string | null> {
  if (isWeb) return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(key);
  return SecureStore.getItemAsync(key);
}

export async function writeItem(key: string, value: string): Promise<void> {
  if (isWeb) sessionStorage.setItem(key, value);
  else {
    await SecureStore.setItemAsync(key, value, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  }
}

export async function deleteItem(key: string): Promise<void> {
  if (isWeb) sessionStorage.removeItem(key);
  else await SecureStore.deleteItemAsync(key);
}
