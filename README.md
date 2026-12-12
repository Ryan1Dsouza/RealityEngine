# RealityEngine

**Turn a nearby object into a digital control with your phone camera.**

[**Open the live demo**](https://ryan1dsouza.github.io/RealityEngine/demo/) · iQOO Builders Cup · Open Innovation

1. Choose **Open camera**. Point your phone at a key, a pen or something else you can slide.
2. Tap a clear detail on the object in the camera view.
3. Keep the phone steady and move the object. A line follows it on the screen.

The phone does the sensing and processing. No markers, special colours or calibration steps. The camera starts only when you ask. Frames stay in your browser.

## What could a designer test?

Imagine designing a physical slider for a video editor. Would a long, narrow control feel easier to position than a small, flat one? Try a pen and an eraser before building the electronics.

Choose **Slider**. Move the object to level 2, tap **Test slider** and slide to the highlighted level. Hold it there for half a second. Tap a second object and repeat from level 2. The phone shows the two times together. You can enable tones and feel a short vibration on supported devices.

## Three ways to use one object

| Control | What your movement does |
| --- | --- |
| Draw | Trace a line over the camera view. Save the drawing as a PNG without the camera image. |
| Slider | Change levels and test how quickly you can reach a target. |
| Video | Pick a local video. Slide left to rewind and right to skip ahead. |

## What works today

The browser follows one visible detail at a time. A textured corner or logo works best. Covering it, turning the object or moving the phone can interrupt tracking. Tap again to select a new detail.

The prototype uses image matching. On-device AI for selecting and tracking a whole object is planned for Android. Automated checks use simulated camera feeds. Physical phone performance still needs testing.

[How tracking works](PLAN.md) · [Run the tests](tests/README.md)
