"""Bundle the public demo as one self-contained HTML file for slow connections."""
import base64
import re
from pathlib import Path

root = Path(__file__).resolve().parent
demo = root / "demo"


def read(name):
    return (demo / name).read_text(encoding="utf-8-sig")


def build():
    html = read("index.html")
    html = re.sub(
        r'<link rel="stylesheet" href="([^?"]+)[^"]*" />',
        lambda link: "<style>" + read(link[1]) + "</style>",
        html,
    )
    pattern = r'<script src="([^?"]+)[^"]*" defer></script>'
    scripts = "".join("<script>" + read(src) + "</script>" for src in re.findall(pattern, html))
    html = re.sub(pattern, "", html).replace("</body>", scripts + "</body>")
    html = re.sub(r"(?m)^[ \t]+\n", "", html)
    qr = base64.b64encode((demo / "phone.png").read_bytes()).decode("ascii")
    return html.replace('src="phone.png"', f'src="data:image/png;base64,{qr}"')


if __name__ == "__main__":
    (root / "index.html").write_text(build(), encoding="utf-8")
