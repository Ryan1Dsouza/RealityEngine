# RealityEngine

**Use an object on your desk as a physical control for a 3D design.**

[**Open the live demo**](https://ryan1dsouza.github.io/RealityEngine/demo/) · [Single-page version](https://ryan1dsouza.github.io/RealityEngine/) · iQOO Builders Cup · Open Innovation

Point your phone at something you can slide, like a pen or a key. The phone’s camera follows the detail you tap. Its processor turns that motion into edits to a 3D pen holder. You can try different physical controls without wiring a prototype.

### Make a pen holder

1. Choose **Open camera**. Hold the phone steady or prop it up.
2. Tap a clear detail on the object in the camera view. Keep that spot visible as you move.
3. Slide sideways to change the base diameter. Move towards the top of the camera view to make the holder taller.
4. Choose **Shape** to adjust the rim and middle, or **View** to turn the model and look inside.
5. Tap **Hold** to freeze your design. **Save STL** downloads a 3D model in millimetres.

Your object acts as the controller. The pen holder is a customisable model, so the dimensions shown describe the holder you’re designing. The phone doesn’t scan or measure your key or pen.

### Give the object another job

| Control | Try this |
| --- | --- |
| Draw | Trace a shape by moving the object. Save the lines as a PNG without the camera image. |
| Slider | Move between five levels. Try optional tones and vibration on supported phones. |
| Video | Choose a video on your device. Slide left to rewind or right to skip ahead. |

### What can a designer learn?

A team designing a physical slider could compare a pen with an eraser. Start at level 2, tap **Test slider**, then move to the highlighted level and hold it for half a second. Tap the second object and repeat from level 2. The app shows the two times together.

### What runs on the phone?

The browser tracks a single visual detail and renders the model locally. Camera frames and selected videos stay on the device. The demo needs no markers, special colours or sign-in.

A clear logo or corner works better than a blank or reflective surface. If a hand covers the detail, the app pauses and looks for it again. Tap again to select a different spot. Moving the phone can also move the control.

[Tracking and modelling](PLAN.md) · [Browser checks and phone test plan](tests/README.md)

### If GitHub Pages is unreachable

[Open the standalone file on GitHub](https://github.com/Ryan1Dsouza/RealityEngine/blob/main/index.html) and use **Download raw file**. Open the saved HTML in a browser. Some mobile file viewers restrict camera access, so use the live site when available.

Run `python build_portable.py` after editing the demo to refresh the standalone file.
