# What the phone does

A phone mounted above cardboard stands in for the electronics inside an early prototype. Designers change what a physical control does in software. They can then ask someone to perform the same task again.

| Experiment | What the designer learns | What runs today |
| --- | --- | --- |
| Desk fan | Which control did someone expect to start the fan? | The simulator reveals the first choice. In camera mode, save three positions for each marker. Both modes let you swap the roles of the objects. |
| Washing machine | Does someone pick the wrong speed after a redesign? | Two fixed layouts, a reusable target, timing, missed readings and CSV export. |

## Inside the browser prototype

The fan demo samples camera frames on the device. It finds the centre of each colour and compares it with the three saved positions for that mark. It pauses if a mark disappears or falls between stops. Use a large disc and keep the phone still. Similar colours in the background, shadows and small movements can confuse the tracker.

The browser uses simple colour tracking. The AI feature planned for Android is reading control labels as the designer rearranges the physical panel.

## Reusing a task on a new panel

The task is to set Cotton and Low. A designer can allow either order, or require Cotton first if the second control depends on the first. A change in position should leave the meaning of the task intact.

A continuous view can show which control moved first. If a hand covers both controls, we may know the final setting without knowing the order. A missing observation should never count as a participant error.

## Android prototype plan

1. Use Kotlin and CameraX for a steady overhead view. Map four paper corners to a flat rectangle with OpenCV.
2. Read printed English labels on the phone using a bundled text recognition model. Ask the designer to correct uncertain text. Track an off-centre dot on the dial and a coloured slider tab between frames.
3. Store steps by control name and value. Run the same task on a second panel. Show a timestamped record of matches, differences and unobserved steps. Keep frames on the device.
4. Test in airplane mode. Measure response time, dropped frames and battery use. Compare the phone’s results with a person scoring the same attempts.

## What would convince us?

Use 10 correct attempts and 10 with a planned wrong setting on layouts held back from calibration. Aim to accept at least 9 correct attempts and identify the first wrong step in at least 9 altered ones. Count inconclusive attempts against these targets. Test deliberate obstructions separately and check that no hidden sequence is reported as certain.

Ask an appliance design team to compare setup, corrections and review time with their usual checklist. If total time does not fall, we have not shown a business benefit. Compare with a manually labelled version too. This isolates the value of automatic label reading.

## Related work

[ARcadia](https://www.microsoft.com/en-us/research/publication/arcadia-a-rapid-prototyping-platform-for-real-time-tangible-interfaces-2/) explored interactive paper prototypes. [DESK](https://github.com/nitkots/DESK) maps everyday objects to desktop actions. Our focus is carrying a task across revisions and showing exactly where an attempt differed.
