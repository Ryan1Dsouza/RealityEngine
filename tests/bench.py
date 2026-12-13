"""Exercise the built workbench via real Chrome input events, without model hooks."""

import os
import re
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
EVIDENCE = ROOT / "evidence"


class LocalFiles(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def hole(name):
    column = ord(name[0]) - ord("A")
    return (290 + (column + int(column >= 5)) * 38, 140 + (int(name[1]) - 1) * 36)


def trial(browser, base, width, height, touch):
    label = "phone" if touch else "laptop"
    context = browser.new_context(
        viewport={"width": width, "height": height},
        has_touch=touch,
        is_mobile=touch,
        service_workers="block",
    )
    page = context.new_page()
    page.set_default_timeout(6000)
    cdp = context.new_cdp_session(page) if touch else None
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on(
        "response",
        lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 else None,
    )

    def only_local(route):
        url = route.request.url
        if url.startswith((base, "data:", "blob:")):
            route.continue_()
        else:
            errors.append(f"Unexpected external request {url}")
            route.abort()

    context.route("**/*", only_local)
    stage = page.locator("#stage")
    meter = page.locator("#meter")
    status = page.locator("#status")

    def capture(name):
        page.screenshot(path=EVIDENCE / f"bench-{label}-{name}.png")

    def press(target):
        control = page.locator("#" + target)
        expect(control).to_be_enabled()
        control.tap() if touch else control.click()

    def drag(start, end):
        b = stage.bounding_box()
        assert b and b["width"] and b["height"], "No usable workbench"
        assert abs(b["width"] / b["height"] - 960 / 540) < 0.025, b

        def xy(t):
            return {
                key: b[key] + (start[i] + t * (end[i] - start[i])) * b[extent] / size
                for i, (key, extent, size) in enumerate(
                    [("x", "width", 960), ("y", "height", 540)]
                )
            }

        for pt in [xy(0), xy(1)]:
            assert 0 <= pt["x"] < width and 0 <= pt["y"] < height, (pt, b)
        if touch:

            def send(kind, points):
                cdp.send(
                    "Input.dispatchTouchEvent", {"type": kind, "touchPoints": points}
                )

            send("touchStart", [xy(0)])
            for i in range(1, 7):
                send("touchMove", [xy(i / 6)])
            page.wait_for_timeout(95)
            send("touchEnd", [])
        else:
            page.mouse.move(**xy(0))
            page.mouse.down()
            page.mouse.move(**xy(1), steps=6)
            page.wait_for_timeout(95)
            page.mouse.up()

    def result(expected, number=None):
        expect(stage).to_have_attribute("data-result", expected)
        if number is not None:
            expect(meter).to_contain_text(
                re.compile(r"(?<![0-9])" + re.escape(number) + r"\s*mA")
            )
        assert status.inner_text().strip(), "Missing diagnostic"

    board, resistor, led = (86, 119), (86, 209), (86, 299)
    plus, minus = (222, 182), (222, 336)
    try:
        page.goto(base, wait_until="load")
        expect(page.locator("#hands")).to_be_visible()
        press("touch")
        expect(stage).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        drag(board, (480, 266))
        expect(stage).to_have_attribute("data-board", "yes")
        result("off")
        # An invalid lead span and occupied socket must not consume either part.
        drag(resistor, hole("C7"))
        expect(status).to_contain_text(
            re.compile(
                r"row|span|invalid|space|fit|board|outside|short|pin|room|lead|edge|return",
                re.IGNORECASE,
            )
        )
        drag(resistor, hole("C2"))
        drag(led, hole("A5"))
        drag(plus, hole("A2"))
        drag(minus, hole("C5"))
        expect(status).to_contain_text(
            re.compile(
                r"occupied|use|taken|free|busy|socket|hole|already|empty|lead",
                re.IGNORECASE,
            )
        )
        drag(hole("E7"), minus)
        press("power")
        result("open")
        press("hint")
        result("open")
        capture("fault")
        # Powered edits must leave the incorrect return intact.
        drag(hole("E6"), hole("B7"))
        result("open")
        press("power")
        result("off")
        press("undo")
        drag(hole("E6"), minus)
        press("power")
        result("lit", "9.09")
        capture("repair")
        press("power")
        press("ohms")
        press("power")
        result("lit", "3.00")
        press("power")
        press("flip")
        press("power")
        result("reversed")
        press("power")
        press("undo")
        press("power")
        result("lit", "3.00")
        # A live circuit must remain intact after Reset or Challenge.
        first_time = stage.get_attribute("data-time")
        assert first_time
        for action in ["reset", "task"]:
            press(action)
            result("lit", "3.00")
            expect(status).to_contain_text("Power is on")
            expect(stage).to_have_attribute("data-board", "yes")
            expect(page.locator("#task")).to_have_text("Challenge")
            expect(stage).to_have_attribute("data-time", first_time)
        press("power")
        press("task")
        expect(stage).to_have_attribute("data-board", "no")
        expect(page.locator("#task")).to_have_text("Guided lab")
        assert stage.get_attribute("data-time") is None
        assert stage.get_attribute("data-failed-checks") is None
        result("off")
        # The second trial uses different rows and the other bank.
        drag(board, (480, 266))
        drag(resistor, hole("H3"))
        drag(led, hole("F6"))
        drag(plus, hole("J3"))
        drag(hole("J7"), minus)
        press("power")
        result("lit", "9.09")
        expect(status).to_contain_text("Challenge complete")
        expect(stage).to_have_attribute("data-failed-checks", "0")
        press("power")
        press("reset")
        expect(stage).to_have_attribute("data-board", "no")
        result("off")
        press("undo")
        expect(status).to_contain_text("Nothing to undo")
        assert not errors, errors
        print(
            f"{label} {width}x{height}: placement, rejection, wrong row, read-only power, repair, resistance, flip, undo, powered reset and task lockout, right bank challenge, reset and offline checks passed."
        )
    except Exception:
        capture("failure")
        print(
            f"Failure on {label}: {errors}, body={page.locator('body').inner_text()[:1300]}"
        )
        raise
    finally:
        context.close()


def main():
    if not (DIST / "index.html").is_file():
        raise FileNotFoundError("Build dist/index.html with npm run build first")
    EVIDENCE.mkdir(exist_ok=True)
    files = partial(LocalFiles, directory=str(DIST))
    with ThreadingHTTPServer(("127.0.0.1", 0), files) as server:
        address = f"http://127.0.0.1:{server.server_port}/"
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(
                    channel=os.getenv("BROWSER_CHANNEL", "chrome"),
                    headless=True,
                    args=["--enable-unsafe-swiftshader"],
                )
                try:
                    trial(browser, address, 844, 390, True)
                    trial(browser, address, 1366, 768, False)
                finally:
                    browser.close()
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
