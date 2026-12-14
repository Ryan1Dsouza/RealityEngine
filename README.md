# RealityEngine · Electronics studio

Build a circuit with your hands in front of a camera. Grab a virtual breadboard, add components, wire the pins and see what lights up. Switch to touch or mouse at any time.

**[Open the studio](https://realityengine-studio.vercel.app/)** · [Android test build](https://github.com/Ryan1Dsouza/RealityEngine/releases/tag/v0.2.0)

![A three-LED traffic light running on the virtual breadboard](evidence/projects-traffic.png)

## Look inside the breadboard

Open **Use phone camera** on your laptop and scan the QR code. After calibration, move an open hand sideways to orbit the bench and up to raise the board's cover. The exposed copper strips show why the blue GND wire on A6 misses the LED's return lead on E5.

Choose **Back to wiring**, switch the power off, and move the GND wire to A5. Power the circuit and check the meter. **Inspect in 3D** reopens the same circuit with its connections visible. The mouse and touchscreen can also move the view.

## Wire a light on the 3D bench

Choose **3D bench** in the web studio. The blue rings show the next suggested sockets.

**Pinch twice to place a part.** Pinch and open over the tray or a terminal. Move with your fingers apart. Check the highlighted hole in the enlarged grid, then pinch and open again to place it. You can also tap twice or drag. Pinch outside the board or press Escape to cancel.

1. Pick up the striped resistor and aim at **C2**. The second lead fits C4. Put the red LED at **E4** and E5.
2. Connect the red terminal to **A2** and GND to **A5**. Turn on the power. With a 5 V source, a 2 V LED model and 330 Ω in series, the meter reads **9.09 mA**.
3. Switch off and move the A5 plug to A6. Power on again. Why is the LED dark? Each row connects A through E internally, so A6 misses the LED's return path.
4. With the power off, grab the centre groove to lift the board. The wires follow it. Twist your wrist while holding the LED to swap the leads or use **Flip LED**.

![An LED on the 3D workbench](evidence/bench-lit.png)

This exercise lasts until you reset or reload the page. Use **New project** for saved circuits and programmable outputs.

## Try a working project

Open **Traffic light** and press **Run**. Watch red for two seconds, green for two, then amber for one. Each active branch should draw about 9.09 mA. Press **Stop**, pull the wire from E1 back to the parts box, and run again. Only red should stop lighting up. Undo restores the wire after you stop.

Open **Blink an LED** for a simpler circuit. **Edit program** lets you switch pins on and off, set the time for each step and change the number of steps. Try doubling the first 500 ms delay. The red LED will stay on longer.

## Use your phone with a laptop

1. Open the studio on your laptop and enter a project. Choose **Pair phone**.
2. Scan the QR code with your phone and open the link in its browser. Use **Start camera**. The rear camera is the default for a phone mounted over the desk. Flip, rotate or mirror the preview if needed.
3. With one hand, set the four corners shown on the laptop. Hold the hand still at each corner with your fingers apart, then pinch and release.
4. Pick up the centre of the board and roll your wrist to turn it. Move your hand closer to the camera to raise the board. Bring in a second pinch while you hold the board to turn it with both hands. The board settles flat when you release.
5. Switch to **Use mouse** for fine wiring. **Use phone** returns to your calibrated hand controls. Use **Unlink** when you're done.

Both devices need access to the pairing page. Start on the same Wi-Fi or hotspot. The pairing service handles encrypted connection setup. The phone processes the camera locally and streams the 21 hand landmarks per visible hand over WebRTC. There is no video call or Bluetooth connection.

A rotated or bumped phone can require recalibration. The apparent height comes from the hand's size in the camera image, so it is approximate. Live performance on a physical phone has yet to be measured.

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
