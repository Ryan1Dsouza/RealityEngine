# RealityEngine · Electronics studio

Build a circuit with your hands in front of a camera. Grab a virtual breadboard, add components, wire the pins and see what lights up. Switch to touch or mouse at any time.

**[Open the studio](https://realityengine-studio.vercel.app/)** · [Android test build](https://github.com/Ryan1Dsouza/RealityEngine/releases/tag/v0.2.0)

![A three-LED traffic light running on the virtual breadboard](evidence/projects-traffic.png)

## Try a working project

Open **Traffic light** and press **Run**. Watch red for two seconds, green for two, then amber for one. Each active branch should draw about 9.09 mA. Press **Stop**, pull the wire from E1 back to the parts box, and run again. Only red should stop lighting up. Undo restores the wire after you stop.

Open **Blink an LED** for a simpler circuit. **Edit program** lets you switch pins on and off, set the time for each step and change the number of steps. Try doubling the first 500 ms delay. The red LED will stay on longer.

## Make your own

1. Choose **New project**, name it and drag in a board and controller. Select **Use hands** for camera controls. Keep the whole hand in view. Pinch once to practise, then set two comfortable corners of your reach.
2. Pinch to pick up a part. Move it over a hole, hold briefly and release. Grab the board by the centre gap and twist your wrist to turn it, or use **Rotate**.
3. For a steady LED, put a resistor at C1 and a red LED at A3. Connect **5V to E1** and **E4 to GND**. Run the simulation. A–E form one connected strip in each row. F–J form another.
4. Stop before editing. Tap an LED to select it, then flip its polarity. Drag a part or board-side wire end back to the box to remove it. **Wiring guide** lists the three traffic light branches.
5. **Save** keeps the project on this device. **Projects** saves edits on the way back to the library. Saved projects live in the current browser or Android app. Clearing its storage removes them.

The guided lab on the home screen has a separate exercise. Wire its return to E7, inspect the open circuit, then move the wire to E6. Its resistor spans three rows between leads. In project mode the span is two.

## What is simulated

The board has 80 sockets. The controller has a fixed 5 V supply, ground and three programmable digital outputs. A repeating sequence of one to four steps drives D2, D3 and D4. The solver joins connected strips and jumpers, then calculates DC currents using 330 Ω or 1 kΩ resistors and an approximate 2 V drop for each LED. The display sums LED currents. Conflicting pins and LED overcurrent produce warnings.

This prototype has no Arduino firmware execution, analog sensors or physical hardware interface. The board lifts in a bounded workspace and turns in 90° steps. One tracked hand controls a projected work surface. A phone can run it without a headset or external kit.

Camera processing runs on your device. The web version downloads the model on first camera use. The Android APK bundles it for offline use. The hand tests used replayed landmarks, sample images and simulated cameras. Tracking accuracy and latency on a physical phone still need live validation.

## Development

Use Node 22.18+ with npm. From the project root run the following.

```sh
npm ci
npm run check
npm test
npm run build
npm run build:web
python -m http.server 8080 --directory web --bind 127.0.0.1
```

Open [localhost](http://127.0.0.1:8080) on that computer. Camera access on another device needs HTTPS. The web build goes into `web/`. Android uses `dist/` and its own CameraX bridge. See the [Android build guide](android/README.md).

[Project interactions](bench/projects.ts) · [3D parts](bench/kit.ts) · [Circuit model](bench/circuit.ts) · [Hand tracking](bench/input.ts) · [Tests](tests/README.md)

Uses [Three.js](https://github.com/mrdoob/three.js/blob/dev/LICENSE), [AndroidX](https://android.googlesource.com/platform/frameworks/support/) and [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker).
