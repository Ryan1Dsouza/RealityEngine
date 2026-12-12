# How the phone turns movement into input

1. The browser requests a rear camera when available. It crops each frame to the area shown on screen.
2. A tap selects a small image patch. The tracker expands the patch if its colours are too uniform.
3. The phone compares the patch with nearby pixels in the next frame. A weak match triggers a wider search. An uncertain match pauses the control. Tap again to select a new detail.
4. The selected point drives a pen stroke, a five-level slider or a position in a local video. Switching controls keeps the same selection.

The slider can play a short tone through the speaker. It also requests vibration when the level changes on devices that support it. The camera never needs microphone access.

## What the timing means

The timer starts when someone taps **Test slider**. It ends when the selected point stays on the target for half a second. Losing tracking cancels the attempt. The page compares completed attempts from the same starting level in the current session. Times include the hold. The person running the test chooses which objects to compare.

This is an informal prototype. A fairer study would vary which object goes first, repeat each task several times and count failed attempts.

## Where it can fail

The tracker follows appearance. It cannot identify an object by name or separate the motion of the phone from the motion of the object. Similar patterns can fool it. Reflections, rotation and hands covering the selection can cause it to lose the target.

## Android plan

- Compare the current tracker with an on-device segmentation model that can outline the object under a tap. Measure loss of tracking and wrong matches on everyday objects in different lighting.
- Test whether phone motion sensors can help distinguish camera movement from an intentional slide.
- Let a designer map several objects to different controls and save a task to repeat across layouts.

## Related work

[ARcadia](https://www.microsoft.com/en-us/research/publication/arcadia-a-rapid-prototyping-platform-for-real-time-tangible-interfaces-2/) explored interactive paper prototypes. [DESK](https://github.com/nitkots/DESK) maps everyday objects to desktop actions.
