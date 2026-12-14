import { build } from "esbuild";
import { mkdir, copyFile, cp } from "node:fs/promises";
const web = process.argv.includes("--web");
const out = web ? "web" : "dist";
await mkdir(out, { recursive: true });
await build({
  entryPoints: ["bench/main.ts"],
  bundle: true,
  minify: true,
  outfile: out + "/lab.js",
  define: { __LAB_WEB__: String(web) },
  format: "iife",
  target: "chrome110",
  legalComments: "eof",
});
for (const f of ["index.html", "lab.css", "inspection.webp"])
  await copyFile("bench/" + f, out + "/" + f);
await copyFile("node_modules/three/LICENSE", out + "/three-LICENSE.txt");
if (web) {
  // Ship only to the browser. Android already packages a native MediaPipe runtime.
  const vision = "node_modules/@mediapipe/tasks-vision";
  await cp(vision + "/wasm", "web/vision/wasm", { recursive: true });
  await copyFile(vision + "/vision_bundle.mjs", "web/vision/vision_bundle.mjs");
  await copyFile(
    "android/app/src/main/assets/hand_landmarker.task",
    "web/vision/hand_landmarker.task",
  );
}
