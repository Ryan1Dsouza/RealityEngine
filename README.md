# RealityEngine

**Smartphone-Powered Physical Design, Prototyping and Simulation**

iQOO Builders Cup · Open Innovation

A designer moves the spin slider on a washing machine panel. Yesterday, sliding left meant **Low**. Today it means **High**. Would someone using the new layout notice?

![Two cardboard panels. The same slider position selects Low on A and High on B.](demo/panels.svg)

### The idea

Build a control panel from cardboard, a paper dial and a sliding tab. Mount an Android phone above it. As you move the pieces, the phone updates a digital version of the panel.

Show it a task once, like **Cotton + Low**. Move the controls, confirm the new labels and try the same task again. The phone checks which settings you chose. If a hand blocks its view, it asks for another look.

An appliance design team could use this to compare layouts before wiring a prototype. The question we want to answer is whether reviewing these trials takes less time than watching video and marking a checklist.

### Try it in one minute

[**Open the live demo**](https://ryan1dsouza.github.io/RealityEngine/demo/) in Chrome. No install or sign-in. To try it offline, download the repository as a ZIP, unzip it and open `demo/index.html`.

1. On **A**, start a trial. Select **Cotton**, move the slider left and finish.
2. On **B**, repeat the same movements. The goal stays the same. Look at the spin setting.
3. Click **Reset controls**, start a new trial and select **Cotton** with the slider on the right. Compare the three results in the trial history.

For a physical test, [print both panels](demo/panels.pdf) and open **Try real objects** in the demo.

### What works today

The browser experiment supports two fixed layouts, saving a target, tracking coloured markers, timing attempts and exporting results. The simulator works without a camera. Hiding the dial in a trial marks it for review. Camera mode processes frames locally. It flags lost readings lasting over 450 ms. Brief movements can go unnoticed.

The Android build will use the phone’s camera and on-device text recognition to read the labels. It will let designers register a new layout, demonstrate a sequence and see the first step that differs. These features still need to be built and tested on a phone.

[Build and test plan](PLAN.md) · [Run the browser checks](tests/README.md)
