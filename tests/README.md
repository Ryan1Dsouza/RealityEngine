# Testing RealityEngine

From the repository root, run the following with Python 3.11 or later.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/edges.py
python tests/case.py
python tests/motion.py
python tests/sync.py
python tests/desk.py
```

Set `BROWSER_CHANNEL` to `chrome` for installed Chrome. Set `TEST_VIDEO` to a short local video file to exercise seeking and removal. For the camera tests, set `DEMO_URL` to the full HTTPS demo URL to check a deployment.

## What the checks cover

- **edges.py** starts at the centre, crosses each border partway, follows the perimeter and checks taps near each side. It tests three case sizes and a small detail, all five slider levels, and two handheld sweeps with a simulated finger and glare.
- **case.py** uses generated light and dark cases at six sizes, a moving reflection, a finger, a similar object, a brief disappearance and optional motion blur. It measures marker error and slider travel separately as the background shifts. A simulated camera stream checks touch selection, 3D profile changes, the ink under the dot and slider position.
- **motion.py** generates a fob, pen and cap with known positions, rotation, scale changes, brightness changes, noise and occlusion. The score counts visible frames within four pixels of the target on the 256 × 192 tracking image. Fully hidden frames are evaluated separately.
- **sync.py** supplies a moving camera stream in portrait and landscape. It locates the target in the actual preview pixels and compares it with the on-screen marker, using tracking-image coordinates. It checks the animation-frame fallback too. A rapid motion pass compares the live marker to the model profile, drawing pixels at endpoints and midpoints, and the continuous slider pointer.
- **desk.py** covers selection, 3D editing, Hold, Reset, mesh download and edge continuity, drawing, PNG export, slider timing, repeated trials, cancellation, recovery, camera shutdown and denied access.

## Fast-motion regression for the detail tracker

The rapid sequence adds sweeps that cross most of the frame in six camera frames, direction reversals and simulated exposure blur. Re-run the previous implementation by passing its saved `match.js` path as an argument to `tests/motion.py`.

| Generated sequence | Prior version (d83d5ab) | Current |
| --- | ---: | ---: |
| Regular, within four pixels | 395 / 399 | 399 / 399 |
| Rapid with blur, within four pixels | 171 / 399 | 381 / 399 |

On the rapid run the current version missed 16 visible frames. Another two had more than four pixels of error. No match was reported in the 24 fully covered frames. These are repeatable browser test cases used in development. They do not measure real phone latency or accuracy.

## Physical phone checks

Start with an earbud charging case and hold the phone in one hand. Tap its centre and check for a green outline. Keep the case still and move the phone slightly. With visible desk texture, the slider should stay near its starting level. Push the case from the side, reverse quickly and cover it briefly. Check for jumps to another object, stray lines and missed motion. Repeat on a plain desk to check the limits of camera compensation.

Try a key, a mouse and a plain box in two lighting conditions. Keep the phone still. Move each object across the desk. Check that the marker stays on the selected detail and the holder changes in the intended direction. Cover the spot, uncover it and check for a sudden change in shape. Count wrong matches and times you need to tap again.

Try the same slider task with two objects. Confirm that the second result includes the previous time. Check tones and vibration where supported. Verify that Stop camera releases the camera. Physical phone performance is still unverified.
