# Emily Nail Bar for iPhone and Android

One small native app (Capacitor 8) for both phones. It shows the live site with its own tab bar, and adds what a
website can't do: reminders from the phone itself, the phone's calendar, an offline screen with the coming
appointments, sharing try-on pictures, and light vibration.

- The app's layout lives in the site: `site/src/components/AppShell.tsx`, `AppReminders.tsx`, `site/src/lib/app.ts`,
  `appReminders.ts`. The site knows it is inside the app from `EmilyApp/` in the browser name. A change to the
  site reaches the app at once; only changes in this folder need a new store version.
- App id: `gr.emilynailbar.app` on both stores. It can never change after the first upload (one exception: "Before submitting" in `store/README.md`).
- `www/offline.html` is the only page inside the app itself.

## Widgets

Five for admins (Today, To look at, 7 days, Team, Website) and one for clients (next appointment), in small, wide and large.

- The website writes the words (`site/src/lib/widgets.ts`, `/api/widget`); the phones only draw a "card". A new text needs no
  new app version, a new kind of widget does.
- An admin opens the app's menu, "Staff sign-in", and connects the phone with the "Widgets" button on /admin (`WidgetSettings.tsx`). It gets a key that only
  reads these numbers (`salon.site_widget_*` in the database). The client's widget needs no key.
- Android: `WidgetDraw`, `SalonWidget`, `WidgetJob`, `SalonWidgetsPlugin`. iPhone (iOS 17 or newer): `ios/App/Widgets`,
  sharing data with the app through the App Group `group.gr.emilynailbar.app`.
- The store versions leave the admin widgets and the "Staff sign-in" link out, because a reviewer can't sign in as an admin without seeing
  real clients. To build them in: `EMILY_FLAGS=ADMIN_WIDGETS` on iPhone (TestFlight), `./gradlew bundleRelease -PadminWidgets` on Android.
  There the widgets join the phone's list when an admin connects.
- Pictures of every size land in `build/widgets`: `./gradlew testDebugUnitTest` for Android, `scripts/ios-widget-pictures.sh` on a
  Mac for iPhone. After changing the words, run `node scripts/make-widget-samples.cjs` first.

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
