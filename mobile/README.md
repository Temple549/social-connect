# Social Connect mobile app

Android and iOS app built with Expo (SDK 58), React Native and Expo Router. It uses the
same backend API as the web app in `../frontend`.

## Run it on your phone

1. Install **Expo Go** from the App Store or Google Play.
2. Start the backend: `npm run dev` in `../backend` (port 5000). It needs MongoDB and Redis.
3. In this folder run `npm install`, then `npm start`.
4. With the phone on the same Wi-Fi as the computer, scan the QR code.

In development the app finds the API on the computer running Expo. To use another address,
copy `.env.example` to `.env.local` and set `EXPO_PUBLIC_API_URL`. If the phone can't
connect, allow Node.js through Windows Firewall on private networks.

## Connecting Facebook and Instagram

Meta sends people back to the backend, which returns them to the app through the
`socialconnect://` link. For this to work on a phone:

- The backend must run at a public `https://` address, not `localhost`, and Meta must have its
  `/api/v1/social-accounts/meta/callback` address registered. See `.agent/rea/META_SETUP.md`.
- On Android, use an installed build. Expo Go cannot receive `socialconnect://` links there.

## API contract

`src/lib/contracts/` is a generated copy of the backend's contract. After the backend's
contract changes, run `npm run contracts:sync`, then `npm run typecheck` to see what the app
must follow. `npm run contracts:check` reports a copy that is out of date.

## Builds for the stores

Builds run in the cloud, so neither Android Studio nor a Mac is needed. An Expo account is,
plus Google Play and Apple developer accounts to publish.

```bash
npx eas-cli@latest build --platform android
npx eas-cli@latest build --platform ios
```

Set `EXPO_PUBLIC_API_URL` to the deployed `https://` API for these builds; the app refuses
to start without it. Choose the final `ios.bundleIdentifier` and `android.package` in
`app.json` before the first upload, because they can't be changed afterwards.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run contracts:check
```

## Layout

- `src/app/`: screens; the file path is the route
- `src/components/`: shared interface pieces
- `src/lib/`: API client, session, theme and other logic
