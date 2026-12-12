# RealityEngine

**Test how people use a product before you build the electronics.**

Imagine you’re designing a desk fan. Should people turn a knob or push a slider to switch it on? With RealityEngine, you can try both designs using the same piece of cardboard, a bottle cap, a pen and a phone.

[**Try the fan demo**](https://ryan1dsouza.github.io/RealityEngine/demo/) · iQOO Builders Cup · Open Innovation

![Phone above cardboard. The camera tracks a cap and pen to change the speed and direction of a simulated fan.](demo/setup.svg)

### Try it in 30 seconds

1. Give someone the demo without showing them the diagram. Ask them to start the fan. The demo explains what their first choice did.
2. Set the fan to **Low** and aim it **Right**.
3. Choose **Swap functions**. The two objects trade jobs. Try the same task again.

If several people reach for the slider first and the fan stays off, you’ve found a reason to rethink the design. You can try the change immediately, before ordering parts or wiring a second prototype.

### Where the phone comes in

The [on-screen example](demo/fan.png) lets you try the idea with taps. Choose **Use real objects** on a phone to try a physical prototype.

1. Prop the phone above a sheet of cardboard. Put a bright pink dot near the edge of a large cap or paper disc. Wrap a bright green tab around a pen.
2. Start the camera. Turn the cap in place and slide the pen. Save the left, middle and right positions of both marks when prompted.
3. Move either object. The phone’s camera sees the marks. Its processor works out which position each one is in and updates the virtual fan. Cover a mark and the simulation pauses.

The phone does the sensing and runs the simulation locally. No video is uploaded or saved. The fan is simulated, so this tests **how people use the controls**. It can’t tell you how much air a motor would move.

### How would a team compare designs?

[Try the washing machine test](https://ryan1dsouza.github.io/RealityEngine/demo/washer.html) to see how a changed layout can cause a mistake. Set **Cotton + Low** on both panels. Compare time, final settings and gaps in tracking, then export the results. [Printable panels](demo/panels.pdf)

### What’s built

This browser prototype uses two coloured marks and preset examples. It has automated tests with simulated camera input. Real phone performance still needs testing.

The planned Android app will let a designer arrange a new panel, confirm labels read by on-device AI and demonstrate a task to reuse across revisions. Automatic recognition of arbitrary objects and layouts is future work.

[Android build plan](PLAN.md) · [Run the tests](tests/README.md)
