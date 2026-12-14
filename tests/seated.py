"""Browser regression for the perspective LED bench."""

import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 960, "height": 540})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(os.getenv("BENCH_URL", Path("dist/index.html").resolve().as_uri()))
    Path("evidence").mkdir(exist_ok=True)

    def shot(name):
        page.wait_for_timeout(250)
        page.screenshot(path="evidence/bench-" + name + ".png")

    shot("menu")
    page.click("#openBench", timeout=4000)
    shot("seated")

    def read():
        return page.locator("#studio").evaluate("el=>({...el.dataset})")

    def drag(a, b, kind):
        page.mouse.move(*a)
        page.mouse.down()
        assert read()["labHeld"] == kind, read()
        page.mouse.move(*b, steps=3)
        page.mouse.up()
        page.wait_for_timeout(185)

    def click(name):
        page.locator("#" + name).click()

    drag((798, 166), (376, 185), "resistor")
    assert read()["labResistor"] == "C2,C4", read()
    drag((840, 273), (371, 241), "led")
    assert read()["labLed"] == ""
    drag((840, 273), (440, 369), "led")
    assert read()["labLed"] == ""
    drag((840, 273), (444, 241), "led")
    assert read()["labLed"] == "E4,E5"
    drag((82, 253), (308, 186), "wire")
    drag((166, 253), (290, 303), "wire")
    click("runProject")
    assert read()["labResult"] == "open", read()
    click("runProject")
    drag((290, 303), (294, 272), "wire")
    click("runProject")
    assert read()["labResult"] == "lit" and read()["labCurrent"] == "9.09", read()
    shot("lit")
    click("flipLab")
    assert read()["labLed"] == "E4,E5"
    click("runProject")
    click("flipLab")
    click("runProject")
    assert read()["labResult"] == "reversed"
    click("runProject")
    click("undoProject")
    page.mouse.move(480, 265)
    page.mouse.down()
    page.mouse.move(536, 222)
    shot("lift")
    assert read()["labHeld"] == "board"
    page.mouse.up()
    click("rotateBoard")
    click("runProject")
    assert read()["labResult"] == "lit" and read()["labAngle"] == "180"
    click("resetLab")
    assert read()["labResult"] == "off" and read()["labWires"] == ""
    # Two separate clicks can be far apart without a continuous drag.
    page.mouse.click(747, 205)
    assert read()["labMode"] == "selected" and read()["labHeld"] == "resistor", read()
    page.mouse.move(376, 185)
    shot("socket")
    assert read()["labTarget"] == "C2"
    page.mouse.click(376, 185)
    assert read()["labResistor"] == "C2,C4", read()
    page.mouse.click(897, 330)
    page.mouse.click(371, 241)
    assert read()["labLed"] == "" and read()["labMode"] == "selected", read()
    page.mouse.click(444, 241)
    assert read()["labLed"] == "E4,E5"
    page.mouse.click(57, 278)
    page.keyboard.press("Escape")
    assert read()["labMode"] == "" and read()["labWires"] == ""
    for start, end in [((57, 278), (308, 186)), ((195, 265), (294, 272))]:
        page.mouse.click(*start)
        assert read()["labMode"] == "selected"
        page.mouse.click(*end)
    click("runProject")
    assert read()["labResult"] == "lit"
    print("PASS two-step picks, occupied retry, cancellation and both wires")
    click("backHome")
    click("blink")
    assert not page.locator("#labScene").is_visible()
    assert page.locator("#kit3d").is_visible()
    click("backHome")
    click("openBench")
    click("backHome")
    click("inspectMouse")
    assert read()["labResult"] == "off"
    assert page.locator("#inspectionHint").is_hidden()
    assert page.locator("#repairCue").is_visible()
    click("inspectLab")
    assert page.locator("#inspectionHint").is_visible()
    assert "A6" in page.locator("#inspectionHint").inner_text()
    page.mouse.move(173, 305)
    left = float(read()["labOrbit"])
    page.mouse.move(788, 193)
    assert left < -0.6 and float(read()["labOrbit"]) > 0.6
    click("inspectLab")
    drag((226, 294), (294, 272), "wire")
    click("runProject")
    assert read()["labResult"] == "lit" and read()["labCurrent"] == "9.09"
    click("inspectLab")
    assert "share a copper strip" in page.locator("#inspectionHint").inner_text()
    click("inspectLab")
    click("resetLab")
    assert read()["labResult"] == "off" and read()["labWires"] == "+,A2|-,A6"
    assert page.locator("#repairCue").is_visible()
    print("PASS ready-to-wire repair, optional inspection, LED output and restart")
    assert not errors, errors
    browser.close()
    print(
        "3D assembly, invalid drops, wiring, power, LED polarity, undo, lift, rotate, reset and mode switching passed."
    )
