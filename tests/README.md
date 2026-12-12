# Browser tests

From the repository root, run the following with Python 3.11 or later.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/desk.py
```

Set `BROWSER_CHANNEL` to `chrome` to use installed Chrome. Set `TEST_VIDEO` to the path of a short local video to include seeking and removal.

The tests use generated portrait and landscape camera streams. They cover camera startup and shutdown, denied permission, tap selection, movement, low contrast, hiding and recovering a target, drawing, PNG export, switching controls, slider timing, repeated attempts and cancellation. The vibration call is simulated.

## Physical phone checks

Open the live demo on a phone. Try a key, a mouse and a plain box under two lighting conditions. Tap a detail and slide each object across the desk. Check that the line stays on the object and that a hand covering it pauses input. Count tracking failures and incorrect matches.

Try the same slider task with two objects. Confirm the second result includes the previous time. Check tones and vibration where supported. Verify that Stop camera turns off the camera indicator.
