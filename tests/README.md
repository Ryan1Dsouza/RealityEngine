# Testing the workbench

Use Python 3.11+, Chrome, Playwright and Pillow. Build the native page and browser version first. Run the suites separately to avoid starving the camera watchdog.

```sh
npm ci
npm run check
npm run build
npm run build:web
npm test
python -m pip install playwright pillow
python tests/bench.py
python tests/hands.py
python tests/projects.py
python tests/seated.py
python tests/pair.py
python tests/browser_camera.py
python tests/computer_camera.py
python tests/coach_ui.py
python tests/bluetooth.py
python tests/screen_touch.py
python tests/screen_camera.py
```

Set `INSPECTION=1` for `python tests/pair.py` to check that phone calibration leads straight to wiring, followed by a repair and optional 3D inspection. For the 3D pairing exercise, set the environment variable `SEATED=1` before running `python tests/pair.py`. Two Chrome sessions exchange synthetic landmarks over a real WebRTC connection using a local signalling fixture. To exercise a deployed page with mouse input, set `BENCH_URL` to its HTTPS URL before running `python tests/seated.py`.

The camera repair tests also check releasing beyond the Power button and cancelling a press by moving down to the board. The Android bridge replay injects jitter while approaching the button. The cursor tests cover synthetic motion at 12 to 60 frames per second.

The tests cover the following behaviors.

- Circuit fixtures, gesture thresholds, wiring conflicts, current, independent branches and program timing.
- Touch and mouse placement, rejection of invalid connections, repairing an open circuit, and the challenge.
- Synthetic landmark calibration, wrist rotation, board pickup, interruption recovery, wiring, LED output and clock suspension.
- New, save, reopen, changes in rotation, pin edits and visible LED brightness across the traffic sequence.
- Browser camera startup, a moving public hand sample, blank input, permission denial and releasing the camera. The test downloads a checksum-verified Google sample if the Android fixture is absent.

[Android instrumentation](../android/README.md) checks the real native model, WebView message delivery and project persistence on an emulator. These tests cannot measure physical hand stability or latency. No headsets or kits are needed.

![A simulated hand holding position above the board](../evidence/projects-hand.png)

The screenshot is from a synthetic hand test.

## Screen touch

Both tests pair two Chrome sessions over WebRTC. The simulated phone camera includes a downscaled screenshot of the actual laptop markers. Set `BENCH_URL` to test the live studio.

- `screen_touch.py` replays landmarks and checks camera shift and zoom, a covered corner, rollback on full marker loss, the 9.09 mA result, two loose pinches with fingertip drift, switching back to touch and a taller viewport.
- `screen_camera.py` runs the real MediaPipe model on a moving, scaled hand photo and checks that the wire reaches A5.

For physical testing, try hovering without touching, moving A6 to A5, and interrupting a drag by hiding the camera. Repeat from different angles and check for false grabs and missed releases. Synthetic images cannot measure contact accuracy on a real laptop.
