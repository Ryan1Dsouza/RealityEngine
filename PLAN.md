# What the phone does

| Step | Browser experiment | Proposed Android build |
| --- | --- | --- |
| Design | Pick panel A or B | Place controls on a marked sheet. Confirm the detected labels and positions. |
| Simulate | A dial and slider update the digital settings | Move a control to show its range. The app maps positions to settings. |
| Test | Save a target and compare final settings | Save a sequence once. Compare the first wrong step across layout revisions. |

## One example

The task is to set Cotton and Low. A designer can allow either order, or require Cotton first if the second control depends on the first. A change in position should leave the meaning of the task intact.

A continuous view can show which control moved first. If a hand covers both controls, we may know the final setting without knowing the order. A missing observation should never count as a participant error.

## Four days of Android work

1. Use Kotlin and CameraX for a steady overhead view. Map four paper corners to a flat rectangle with OpenCV.
2. Read printed English labels on the phone using a bundled text recognition model. Ask the designer to correct uncertain text. Track an off-centre dot on the dial and a coloured slider tab between frames.
3. Store steps by control name and value. Run the same task on a second panel. Show a timestamped record of matches, differences and unobserved steps. Keep frames on the device.
4. Test in airplane mode. Measure response time, dropped frames and battery use. Compare the phone’s results with a person scoring the same attempts.

## What would convince us?

Use 10 correct attempts and 10 with a planned wrong setting on layouts held back from calibration. Aim to accept at least 9 correct attempts and identify the first wrong step in at least 9 altered ones. Count inconclusive attempts against these targets. Test deliberate obstructions separately and check that no hidden sequence is reported as certain.

Ask an appliance design team to compare setup, corrections and review time with their usual checklist. If total time does not fall, we have not shown a business benefit. Compare with a manually labelled version too. This isolates the value of automatic label reading.

## Related work

[ARcadia](https://www.microsoft.com/en-us/research/publication/arcadia-a-rapid-prototyping-platform-for-real-time-tangible-interfaces-2/) explored interactive paper prototypes. [DESK](https://github.com/nitkots/DESK) maps everyday objects to desktop actions. Our focus is carrying a task across revisions and showing exactly where an attempt differed.
