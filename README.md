# RealityEngine · Electronics studio

Build a circuit with your hands in front of a camera. Grab a virtual breadboard, add components, wire the pins and see what lights up. Switch to touch or mouse at any time.

**[Open the studio](https://realityengine-studio.vercel.app/)** · [Android test build](https://github.com/Ryan1Dsouza/RealityEngine/releases/tag/v0.5.2)

![A three-LED traffic light running on the virtual breadboard](evidence/projects-traffic.png)

## Drag a wire on the laptop display

1. Open **Screen touch via phone** on the laptop. Connect both devices to the same Wi-Fi, scan the QR code and tap **Start camera**.
2. Prop the phone sideways, slightly off-centre, with its rear camera facing the display. Leave room around the whole green outline for your hand. You can choose **Full screen** on the laptop.
3. Rest your index fingertip lightly on the centre dot. When prompted, lift it about 10 cm towards the phone. Keep your hand in the same pointing pose.
4. Touch the blue wire and wait for the orange dot. Slide to **A5** and lift. Choose **Power on** to light the LED.

This experimental mode works inside the web studio. The phone sends hand landmarks and marker positions over WebRTC. Contact is estimated from changes in apparent hand size. A change in hand angle can look like a touch. Small phone movements and short interruptions keep your calibration. If the camera loses sight of the screen or your hand for too long, the drag is cancelled. Show your hand again and lift to resume. Choose **Calibrate** if the touch position stays off.

If your hand blocks the wire, check the label on the other side of the screen. For easier placement, choose **Use pinch**. Point at a wire with your index finger, close your thumb towards it and open again. Move to the socket and pinch again to place. You can also drag while pinching. **Use touch** restores your previous calibration. **Exit** disconnects the phone.

## Fix the LED with your camera

On the laptop, choose **Computer camera** for the webcam or **Use phone camera** to pair a phone. For the webcam, show an open palm, try a pinch and set the top left and bottom right of your reach. A gold ring means the pinch registered.

1. The circuit opens ready to edit with power off. Point at the blue wire at A6. Pinch and open your fingers to pick it up.
2. Move to A5 with your fingers open. Pinch again to place the wire.
3. Choose **Power on**. The LED should light up and the meter should read 9.09 mA.

Choose **Inspect in 3D** to see the copper strips underneath the board. Move your hand sideways to look around and up to lift the cover. A5 shares a strip with the LED lead at E5. A6 is on a different strip. Choose **Back to wiring** to edit again.

In the Android app, the camera readout shows the processor (GPU or CPU), tracking updates per second (fps) and average model time per frame (ms). The time excludes rendering and transmission.

For the top toolbar, point at a button until it has a mint outline. Pinch to hold it (amber), then open your fingers to activate it. A small slip stays on the same button. To cancel, move down onto the board before opening your fingers.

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

Choose **Use phone camera** on the laptop. Aim the rear camera at your hand. Allow motion access if prompted. For an overhead phone, point your fingers toward the laptop and hold still briefly. Keep the phone steady while wiring. If you move the stand, use **Recalibrate** in the browser or reconnect the Bluetooth controller. If sensors are unavailable, set the four corners with the phone in position. The browser also has **Rotate** and **Mirror** controls.

- **Wi-Fi** is the quickest setup. Join the same network, scan the code and tap **Start camera**. The browser sends hand positions over WebRTC. Choose two hands on the phone for two-handed rotation.
- **Bluetooth** uses one hand. Open the studio in Chrome or Edge on a laptop with Bluetooth. Select **Bluetooth**, install the [Android test APK](https://github.com/Ryan1Dsouza/RealityEngine/releases/download/v0.5.2/RealityEngine-0.5.2.apk) and open **Bluetooth controller**. Tap **Start Bluetooth**. On the laptop choose **Find phone** and select your phone. Tap **Start camera** on Android. This requires a phone that supports Bluetooth LE advertising.

Follow the four corners on the laptop. At each corner, pause with your fingers apart, then pinch your thumb and index finger together and release. To move a wire, pinch and release over the wire, point at a socket and pinch again. **Unlink** ends the session.

Both modes process camera images on the phone and send only tracking data. Bluetooth has been tested with simulated packets. A speed comparison on real devices is still pending.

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
