/**
 * The oldest app that still understands this server. Installed apps stay old for months, so raise
 * it only together with a change that they cannot understand: everybody below it must update.
 */
export const MINIMUM_APP_VERSION = '1.0.0';

/** Where the app can be updated. Null until it is in that store. */
export const APP_STORES: { ios: string | null; android: string | null } = {
  ios: null,
  android: null,
};
