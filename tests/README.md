# Browser checks

Run these from the repository root with Python 3.11 or later.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/check.py
```

If Chrome is already installed, set the environment variable `BROWSER_CHANNEL` to `chrome` to use it instead of downloading Chromium.

The fan checks cover both first choices, swapping control functions and resetting. A simulated camera stream covers calibration, independent object movement, missing marks and stopping capture.

The washing machine test compares the two panels, exports a CSV and checks a hidden dial and a custom goal. It feeds known marker positions into the tracker at three brightness levels. At the darkest level the expected result is an unknown setting. A simulated video stream tests camera access, stopping capture and denied permission.

These checks cannot establish tracking accuracy on a phone. For a physical check, print both sheets, mount the phone above them and record which setting you actually chose before comparing it with the app. Include a shadow, hand obstruction and camera movement. Keep failures in your results.
