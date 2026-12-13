# @resonate/mobile

Expo SDK 52 + expo-router + TypeScript (strict).

## Run
    cp .env.example .env
    pnpm --filter @resonate/mobile start

## Expo Go vs dev build
- **Expo Go**: works today for auth, navigation, API calls and UI. Audio is not wired yet.
- **Dev build** (`expo prebuild` / EAS): required in Phase 7 for `react-native-track-player`
  (background audio, lock-screen controls). The player store in `src/stores/player.ts` is pure logic
  and will be bridged to it. iOS `UIBackgroundModes: audio` is already set in `app.json`.

On a physical device set `EXPO_PUBLIC_API_URL` to your LAN IP.
