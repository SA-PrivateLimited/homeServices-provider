# Android compatibility audit — Akansho Partner

Package `com.akansho.partner`. Native namespace `com.homeservices.providerapp`. Audit date 29 Nov 2026. This build was not uploaded.

This is the Partner app, inspected on its own. It is not a copy of the customer app's configuration.

## Current build (16 KB launch passes)

React Native is **0.77.3** (React 18.3.1). That is the first stable line whose published Hermes and React Android binaries are aligned for 16 KB pages. The app stays on the old architecture. Gradle is 8.10.2. The React Native plugin catalog supplies Android Gradle Plugin 8.7.2 and Kotlin 2.0.21. NDK for locally compiled code is 27.1.12297006. `minSdk` 24, `compileSdk` and `targetSdk` 36. The OneSignal dependency pin still holds Kotlin, OkHttp, and Okio to versions this app can compile.

Native libraries that no longer compiled against 0.77 were moved to versions that do, and that keep the Android 11 `removeLast` fix:

- `react-native-screens` 4.10.0. Its `ScreenStack` already uses `removeAt(lastIndex)` instead of `ArrayList.removeLast()`.
- `react-native-safe-area-context` 5.1.0
- `react-native-svg` 15.11.2
- `@react-native-community/cli` 15.0.1, required by the 0.77 release bundle task

Job-card PDFs stay on `react-native-html-to-pdf`. Keychain still uses RSA storage, with Conceal removed.

| Check | Result |
|---|---|
| versionName / versionCode | 1.0.12 / 13 |
| ELF alignment | Pass. Every arm64-v8a and x86_64 `.so` in the release APK has `PT_LOAD` alignment of at least 16384. 20 libraries, 0 failures. |
| Zip alignment | Pass. `zipalign -c -P 16 -v 4` on the release APK. |
| 16 KB launch | Pass. Emulator `Medium_Phone_API_36.1`, API 36, `getconf PAGE_SIZE` 16384. `pageSizeCompat=0`. Two cold starts left `com.akansho.partner` running. Logcat showed `Running "HomeServicesProvider"`. No `FATAL`, `InflateException`, or `removeLast`. |
| Android 11 | Pass. Emulator `Api30_compat`, SDK 30, `PAGE_SIZE` 4096. Two cold starts stayed up. JavaScript started. No splash `InflateException` and no `removeLast`. |
| Uploaded | No |

Sections below record the earlier React Native 0.73.2 investigation. The release table in section G describes that earlier build. This section is the one to ship.

## A. Original findings

Play Console, production partner 1, version 1.0.10 (version code 11), target SDK 35:

- App could crash on 16 KB devices.
- Native libraries are not 16 KB aligned.
- Android 15 edge-to-edge warning.
- Deprecated window APIs.
- R8 / AGP recommendation.

Play named:

| Library | ABIs | Source in this app |
|---|---|---|
| `libconceal.so` | arm64-v8a | `react-native-keychain` 8.2.0 → `com.facebook.conceal:conceal:1.1.3` |
| `libjniPdfium.so` | arm64-v8a, x86_64 | `react-native-pdf` 6.7.3 → `AndroidPdfViewer` 3.1.0-beta.3 (Pdfium) |
| `libmodpdfium.so` | arm64-v8a | same Pdfium package |
| `libmodpng.so` | arm64-v8a | same Pdfium package |

Confirmed production crash, separate from the 16 KB issue:

```
java.lang.RuntimeException
Caused by android.view.InflateException
  at TypedArray.getLayoutDimension
  at FrameLayout$LayoutParams.<init>
  at SplashScreenViewProvider$ViewImpl.createSplashScreenView
  at SplashScreen.setOnExitAnimationListener
  at com.homeservices.providerapp.MainActivity.onCreate
```

Device: Realme Narzo 20A, Android 11 (SDK 30). Version 1.0.10, version code 11.

Versions before this work:

| Item | Version |
|---|---|
| React Native | 0.73.2 |
| React | 18.2.0 |
| react-native-screens | 3.35.0 |
| React Navigation | native 6.1.9, native-stack 6.9.17, bottom-tabs 6.5.11 |
| Android Gradle Plugin | 8.1.1 |
| Gradle | 8.3 |
| NDK | 25.1.8937393 |
| Kotlin | 1.8.22 |
| AndroidX splashscreen | 1.0.1 |
| minSdk / compileSdk / targetSdk | 24 / 36 / 36 |
| Play targetSdk for 1.0.10 | 35 |
| version | 1.0.10 (11) |
| R8 | already on (`minifyEnabled true`, resource shrinking on) |
| ABIs | armeabi-v7a, arm64-v8a, x86, x86_64 |
| applicationId | `com.akansho.partner` |

## B. Root cause

**Splash crash.** `androidx.core.splashscreen` 1.0.1 layout `res/layout/splash_screen_view.xml` sets the icon `ImageView` to:

```
android:layout_width="?attr/splashScreenIconSize"
android:layout_height="?attr/splashScreenIconSize"
```

`setOnExitAnimationListener` inflates that layout on Android 11 and older. Partner `AppTheme` parents `Theme.AppCompat.DayNight.NoActionBar` and did not set `splashScreenIconSize`. `TypedArray.getLayoutDimension` then throws, wrapped as `InflateException`. The app drawables (`boot_splash.xml`, `boot_splash_art.webp`, `boot_splash_icon_hidden.xml`) have valid sizes. The missing value is the theme attribute, not a bitmap. Android 12+ uses the platform splash view and does not inflate this layout, which matches a crash seen on SDK 30 and not as an Android 12 problem.

**Screens restoration.** Not reported by Play for Partner. The installed screens version is 3.35.0, which has no `RNScreensFragmentFactory`. `ScreenFragment`'s empty constructor throws `Screen fragments should never be restored` if Android restores the activity. `MainActivity` was passing `savedInstanceState` through. Same code path as the customer crash, confirmed in this repo's screens source.

**16 KB libraries.** Conceal is constructed by keychain 8.2.0 even though Partner biometrics set `STORAGE_TYPE.RSA`. Pdfium is autolinked from `react-native-pdf`, which no Partner screen imports. Job-card PDFs are built by `react-native-html-to-pdf` (`src/services/pdfService.ts`), which uses Java PDFBox, not Pdfium. That package also set `abiFilters` to only `armeabi-v7a` and `x86`, and pinned AGP 3.3.1 in its own buildscript.

Every remaining `.so` is a React Native 0.73.2 prebuilt (Hermes, Yoga, Fresco, libc++_shared, and the rest) with ELF `PT_LOAD` alignment 4096. NDK flags do not relink those AARs. NDK r28 is not installed here. The newest local NDK is 27.1.

**Install filtering.** Fine location implies GPS. Bluetooth permissions imply Bluetooth. NetInfo adds `ACCESS_WIFI_STATE`, which implies Wi-Fi. Camera, autofocus, microphone, and fingerprint were already optional.

**Deprecated window APIs.** Still inside React Native `StatusBarModule`, react-native-screens `ScreenWindowTraits` (`window.navigationBarColor`), and Material datepicker from `@react-native-community/datetimepicker` 7.6.2. No app-owned copies.

**AGP 9.** The React Native 0.73.4 Gradle plugin does not build on AGP 9. AGP 8.5.2 is the upgrade that still compiles this app and enables 16 KB zip alignment.

## C. Implemented fixes

- `AppTheme` now sets `splashScreenIconSize` to `108dp` in `values`, `values-v31`, and `values-v35`. That is the dimension `splash_screen_view.xml` reads. Splash background stays `#9DD2FE`. The poster `ImageView` and `installSplashScreen()` order are unchanged. `setOnExitAnimationListener` still removes the splash view immediately.
- `super.onCreate(null)` so screens 3.35.0 cannot restore fragments. The launch `Intent` is unchanged.
- On API 35+, the window opts into edge-to-edge and the content view is padded by the IME inset. Partner screens already read safe-area insets for headers and the tab bar.
- Conceal is no longer a keychain dependency and `CipherStorageFacebookConceal` is not registered. RSA keystore storage stays. Patch: `patches/react-native-keychain+8.2.0.patch`.
- Removed unused `react-native-pdf`. Kept `react-native-html-to-pdf` because `PDFService` generates job cards with it. Removed its AGP 3.3.1 buildscript, its armeabi/x86-only ABI filter, and set namespace `com.christopherdro.htmltopdf`. Patch: `patches/react-native-html-to-pdf+0.12.0.patch`.
- AGP 8.5.2, Gradle 8.7, NDK 27.1.12297006 for code this project compiles. The React Native plugin catalog is patched to AGP 8.5.2. Kotlin stays 1.8.22 because OneSignal was already pinned to that compiler line. `useLegacyPackaging` stays false.
- Manifest marks location, GPS, network location, Bluetooth, Bluetooth LE, Wi-Fi, and telephony as not required.
- versionName **1.0.11**, versionCode **12**. `applicationId` is still `com.akansho.partner`. Signing was not changed.

## D. Device compatibility

| Check | Result |
|---|---|
| Minimum Android | API 24 (Android 7.0) |
| ABIs in this release | arm64-v8a, armeabi-v7a, x86, x86_64 |
| Optional hardware | camera, autofocus, microphone, fingerprint, location, GPS, network location, Bluetooth, Bluetooth LE, Wi-Fi, telephony |
| Still required | `android.hardware.faketouch` |
| 16 KB devices | Not compatible yet. ELF alignment is 4096. |
| Country, rollout, Play device catalog | Not visible from the repo |

`aapt dump badging` confirms those features are `uses-feature-not-required`.

## E. Native library verification

ELF `PT_LOAD` alignment was read from the release APK. `zipalign -c -P 16` from build-tools 36.1.0 succeeded. `bundletool dump config` reports `uncompressNativeLibraries.alignment = PAGE_ALIGNMENT_16K`.

`libconceal.so`, `libjniPdfium.so`, `libmodpdfium.so`, and `libmodpng.so` are not in the APK.

59 libraries × 4 ABIs = 236 copies. Every one has ELF alignment 4096. Zip alignment of the universal APK is 16 KB. That is a failed 16 KB ELF check.

| Library | Architecture | ELF alignment | ZIP alignment | Result |
|---|---|---|---|---|
| `libc++_shared.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libfabricjni.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libfb.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libfbjni.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libfolly_runtime.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libglog.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libglog_init.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libhermes.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libhermes_executor.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libhermesinstancejni.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libimagepipeline.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libjscinstance.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libjserrorhandler.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libjsi.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libjsijniprofiler.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libjsinspector.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `liblogger.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libmapbufferjni.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libnative-filters.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libnative-imagetranscoder.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_codegen_rncore.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_config.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_debug.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_nativemodule_core.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_newarchdefaults.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_animations.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_attributedstring.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_componentregistry.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_core.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_debug.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_graphics.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_imagemanager.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_leakchecker.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_mapbuffer.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_mounting.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_runtimescheduler.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_scheduler.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_telemetry.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_templateprocessor.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_textlayoutmanager.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_render_uimanager.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreact_utils.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreactnativeblob.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreactnativejni.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libreactperfloggerjni.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `librninstance.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `librrc_image.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `librrc_legacyviewmanagerinterop.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `librrc_native.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `librrc_root.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `librrc_scrollview.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `librrc_text.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `librrc_textinput.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `librrc_unimplementedview.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `librrc_view.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libruntimeexecutor.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libturbomodulejsijni.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libuimanagerjni.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |
| `libyoga.so` | arm64-v8a, armeabi-v7a, x86, x86_64 | 4096 | 16384 (APK) | ELF fail |


## F. Testing

| Check | Result |
|---|---|
| Release R8 build | `bundleRelease` and `assembleRelease` succeeded. `mapping.txt` was produced. |
| Biometric unit tests | 9 passed (`jest --config jest.config.js`). They mock keychain and do not load Conceal. |
| API 35, 4 KB pages | Emulator `Medium_Tablet`, `PAGE_SIZE` 4096. Release APK installed. Cold start left process `com.akansho.partner` running. No `InflateException`, `getLayoutDimension`, or `Screen fragments` crash in logcat. |
| Android 11 (SDK 30) | Emulator `Api30_compat`, `PAGE_SIZE` 4096. The rebuilt release cold-started and the process stayed up. No `InflateException`. The first build of this version died in `ScreenStack.drawChild` with `ArrayList.removeLast`. That call is patched to `removeAt(lastIndex)`. |
| 16 KB emulator | `Medium_Phone_API_36.1`, API 36, `PAGE_SIZE` 16384. Both APKs installed. Package Manager set `pageSizeCompat=4` and `enabled=0`. The activity did not start. |
| Android 12, 13, 14 | Not booted. No matching emulator was started. |
| Login, OTP, onboarding, bookings, uploads, maps, FCM | Not run. No physical device was attached, and those flows need a signed-in partner. |
| Process death | Not forced. The release build is not debuggable and this Play image does not allow `kill -9`. |

## G. Release details

| Item | Value |
|---|---|
| versionName | 1.0.11 |
| versionCode | 12 |
| applicationId | `com.akansho.partner` |
| AAB | `homeServices-provider/android/app/build/outputs/bundle/release/app-release.aab` |
| APK | `homeServices-provider/android/app/build/outputs/apk/release/app-release.apk` |
| R8 mapping | `homeServices-provider/android/app/build/outputs/mapping/release/mapping.txt` |
| Zip alignment | Pass |
| ELF alignment | Fail. React Native 0.73.2 libraries are 4096. |
| Android 11 splash launch | Pass on `Api30_compat` after the `removeLast` patch. Process stayed up. |
| API 35 launch | Process started. No splash inflate crash. |
| 16 KB launch | Fail. Package installed and was left disabled (`pageSizeCompat=4`). |
| Uploaded | No |

The table above is the React Native 0.73.2 build (1.0.11 / 12). It is not the build to ship. The 16 KB launch is fixed on 1.0.12 / 13, recorded at the top of this file.
