# What the phone does

A phone provides the camera, processing and display. The object supplies the movement. The user decides what that movement means.

## In the browser today

1. Tap a detail on the camera image. The tracker samples a small square around the tap and widens it if the area looks uniform.
2. Look for the same pattern nearby in the next frame. If the match is weak, search the full image. Hold the last position when no match passes the threshold.
3. Turn that position into a point on a sample room plan, a pen stroke or a time in a local video. Switching actions keeps the selected patch.

The preview uses pointer coordinates in place of camera readings. Both inputs drive the same actions. The room checks the chair footprint against furniture and the arc of the door. It uses the dimensions of the illustration.

The tracker uses image matching. It does not identify the object by name. A similar patch can fool it. Translation is the main supported motion. Rotation, changing scale and a moving phone remain limitations.

## Android prototype plan

- Use CameraX for the live feed. Compare the browser baseline with an on-device segmentation model that can outline the tapped object and separate it from a hand or busy background.
- Track multiple objects and let a designer assign each a job. Record a task by its intended result so it can be tested again after swapping objects.
- Keep the processing local and test in airplane mode. Measure response time, missed movements, incorrect matches and battery use.

## How to test the idea

Try a key, a mug, a patterned notebook, a plain box and a computer mouse on two desks. Repeat a marked path in different lighting. Record time to first selection, position error, how often tracking jumps and how many times a person has to tap again. Include failures.

Ask a designer to compare two physical ways of finding the same frame in a video. Measure setup time, time to reach the frame and distance from the intended frame. Compare those results with dragging the timeline by touch. Any time or cost savings are still hypotheses.

## Earlier experiments

The fan and washer pages use coloured markers to compare two fixed control designs. Those experiments are separate from the tap-to-track studio.

## Related work

[ARcadia](https://www.microsoft.com/en-us/research/publication/arcadia-a-rapid-prototyping-platform-for-real-time-tangible-interfaces-2/) explored interactive paper prototypes. [DESK](https://github.com/nitkots/DESK) maps everyday objects to desktop actions.
