# RealityEngine

**Turn an object on your desk into a control using your phone.**

[**Open the live demo**](https://ryan1dsouza.github.io/RealityEngine/demo/) · iQOO Builders Cup · Open Innovation

Imagine trying a new room layout. A mug on your desk represents a chair on the floor plan. Slide the mug towards the door. The chair follows, and the plan tells you if the door can still open.

![Desk preview with the selected mug on the left and the chair it moves on the right](demo/objects.png)

### Try it with something nearby

1. Open the demo on your phone and choose **Use my camera**.
2. Point at an object. Tap a distinctive detail on screen, like a logo on a mouse or the handle of a mug.
3. Keep the phone steady and slide the object. Tap another object whenever you want to switch.

No stickers, special colours or calibration steps. To try it without a camera, drag the illustrated mug, mouse or pencil.

### Give the same object a different job

| Choose | What happens |
| --- | --- |
| Move a chair | Explore a sample floor plan. Check for furniture overlaps and a blocked doorway. |
| Draw | Move the object like a pen. Lift it digitally between strokes and save your sketch as a PNG. |
| Scrub video | Pick a video on your device. Slide the object left or right to find a frame. |

A designer can try different physical controls before wiring a prototype. For example, does someone find a video frame more easily by sliding a mouse or a small box? A team can try both with the same phone and video.

### What the phone does

The camera captures your desk. The phone’s processor compares a small patch around your tap with each new frame. Its position drives the selected action. Images and video stay in the browser on your device.

This is one-object tracking. It works best when a detail stays visible as you slide it. A shiny surface, identical patterns, a hand, rotation or camera movement can cause it to lose the object or follow the wrong spot. Tap again to pick it up. The demo uses a sample floor plan.

### Earlier design experiments

[Fan controls](https://ryan1dsouza.github.io/RealityEngine/demo/fan.html) and [washer layouts](https://ryan1dsouza.github.io/RealityEngine/demo/washer.html) show how to compare physical interfaces. Those experiments use marked props in camera mode. The main demo works without them.

[How it works and what’s next](PLAN.md) · [Browser tests](tests/README.md)
