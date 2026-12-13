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
python tests/browser_camera.py
```

The tests cover the following behaviors.

- Circuit fixtures, gesture thresholds, wiring conflicts, current, independent branches and program timing.
- Touch and mouse placement, rejection of invalid connections, repairing an open circuit, and the challenge.
- Synthetic landmark calibration, wrist rotation, board pickup, interruption recovery, wiring, LED output and clock suspension.
- New, save, reopen, changes in rotation, pin edits and visible LED brightness across the traffic sequence.
- Browser camera startup, a moving public hand sample, blank input, permission denial and releasing the camera. The test downloads a checksum-verified Google sample if the Android fixture is absent.

[Android instrumentation](../android/README.md) checks the real native model, WebView message delivery and project persistence on an emulator. These tests cannot measure physical hand stability or latency. No headsets or kits are needed.

![A simulated hand holding position above the board](../evidence/projects-hand.png)

The screenshot is from a synthetic hand test.
