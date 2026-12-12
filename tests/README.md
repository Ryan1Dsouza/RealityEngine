# Testing RealityEngine

From the repository root, run the following with Python 3.11 or later.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/motion.py
python tests/sync.py
python tests/desk.py
```

Set `BROWSER_CHANNEL` to `chrome` for installed Chrome. Set `TEST_VIDEO` to a short local video file to exercise seeking and removal. For the two camera tests, set `DEMO_URL` to the full HTTPS demo URL to check a deployment.

## What the checks cover

- **motion.py** generates a fob, pen and cap with known positions, rotation, scale changes, brightness changes, noise and occlusion. The score counts visible frames within four pixels of the target on the 256 × 192 tracking image. Fully hidden frames are evaluated separately.
- **sync.py** supplies a moving camera stream in portrait and landscape. It locates the target in the actual preview pixels and compares it with the on-screen marker, using tracking-image coordinates. It also checks that the model changes and tests the animation-frame fallback.
- **desk.py** covers selection, 3D editing, Hold, Reset, mesh download and edge continuity, drawing, PNG export, slider timing, repeated trials, cancellation, recovery, camera shutdown and denied access.

The motion test recorded 395 out of 399 visible frames within four pixels, compared with 120 for the earlier tracker in commit `65d7a73`. No match was reported on the 24 fully hidden frames. These results describe the generated sequences alone.

## Physical phone checks

Try a key, a mouse and a plain box in two lighting conditions. Keep the phone still. Move each object across the desk. Check that the marker stays on the selected detail and the holder changes in the intended direction. Cover the spot, uncover it and check for a sudden change in shape. Count wrong matches and times you need to tap again.

Try the same slider task with two objects. Confirm that the second result includes the previous time. Check tones and vibration where supported. Verify that Stop camera releases the camera. Physical phone performance is still unverified.
