# Emily Nail Bar for iPhone and Android

One small native app (Capacitor 8) for both phones. It shows the live site with its own tab bar, and adds what a
website can't do: reminders from the phone itself, the phone's calendar, an offline screen with the coming
appointments, sharing try-on pictures, and light vibration.

- The app's layout lives in the site: `site/src/components/AppShell.tsx`, `AppReminders.tsx`, `site/src/lib/app.ts`,
  `appReminders.ts`. The site knows it is inside the app from `EmilyApp/` in the browser name. A change to the
  site reaches the app at once; only changes in this folder need a new store version.
- App id: `gr.emilynailbar.app` on both stores. It can never change after the first upload.
- `www/offline.html` is the only page inside the app itself.

## Build

```bash
cd mobile && npm ci && npx cap sync
(cd android && ./gradlew bundleRelease)    # app/build/outputs/bundle/release/app-release.aab
open ios/App/App.xcodeproj                 # needs Xcode 26 or newer
```

GitHub Actions (`.github/workflows/mobile-ci.yml`) builds both on every change and opens the iPhone app in a simulator and the Android app in an emulator.

The Android upload key is not in this repository. Put `keystore.properties` (storeFile, storePassword, keyAlias,
keyPassword) in `mobile/android/` to sign a release.

## New version

Raise `versionCode` and `versionName` in `android/app/build.gradle`, `CURRENT_PROJECT_VERSION` and
`MARKETING_VERSION` in the Xcode project, and `appendUserAgent` in `capacitor.config.json`.

## Store pages

Texts, form answers and pictures are in `store/`. `npm run assets` redraws the icons (needs Playwright on the computer).
