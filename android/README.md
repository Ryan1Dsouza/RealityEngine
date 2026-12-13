# RealityEngine for Android

Use a 64-bit ARM phone or x86-64 emulator with Android 8 or newer and an up-to-date WebView with WebGL 2. Set the phone in landscape, facing you. Open a new project or one of the examples. **Use hands** requests the front camera. The guided lab calls this **Use camera**. **Use touch** opens the same lesson without camera access.

## Build a debug APK

Install Node.js 22, JDK 17, Android SDK platform 35 and Build Tools 34.0.0 and 35.0.0. Set ANDROID_HOME if the SDK is outside its default location. From this folder on Windows run the following.

```powershell
.\build.ps1
```

The script builds the offline page, assembles the APK, checks the APK signature and native library zip alignment, verifies packaged files and inspects the permissions. The Gradle task verifies the model digest before packaging. Use `-UseExistingDist` to package an already built workbench.

On another OS run `npm ci && npm run build` at the project root, then `cd android && sh gradlew :app:assembleDebug`.

Find the debug APK at `app/build/outputs/apk/debug/app-debug.apk`. This package is for testing. Builds fetch dependencies. The installed app uses bundled assets and has no internet permission.

## Test on an isolated emulator

Use a test emulator with an emulated front camera. Select its serial and replace the example below. Avoid running connected tests alongside personal devices. The emulator can verify app integration, but cannot measure usability with real hands.

```powershell
$env:ANDROID_SERIAL = "emulator-5586"
.\test-image.ps1
.\gradlew.bat :app:connectedDebugAndroidTest
.\gradlew.bat :app:lintDebug
```

- **ModelTest** uses a checksum-verified [MediaPipe sample](https://storage.googleapis.com/mediapipe-assets/pointing_up.jpg) from the instrumentation APK. It checks 21 points on a hand and an empty result on blank frames.
- **BridgeTest** sends synthetic hand poses through an AndroidX WebMessageListener in the test. It checks acknowledgements and the workbench state after calibration.
- **ProjectTest** creates a named circuit, reopens it after activity recreation, and checks the running traffic light.
- **Manual camera check** asks for permission on demand. Deny it and verify touch still works. Retry with the emulator camera. Check preview, Home, resume and Back. The camera should close on Home and Back.

## Android code

- `LabActivity.kt` serves the local workbench, accepts messages only from its main frame, manages camera permission, and stops the session when the app loses focus.
- `HandPipeline.kt` uses CameraX and the MediaPipe CPU hand model. Only landmarks and timing reach the workbench. A mirrored preview appears during calibration. Camera frames stay in memory.
- The [MediaPipe hand landmark model](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) is bundled at `app/src/main/assets/hand_landmarker.task`. See the [model guide](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) for training and usage details.
