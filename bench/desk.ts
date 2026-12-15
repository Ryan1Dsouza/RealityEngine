import { $ } from "./scene.ts";
import { colors } from "./circuit.ts";
import { hue } from "./kit.ts";
declare const __LAB_WEB__: boolean;
export function mount() {
  const s = document.createElement("section");
  s.id = "studio";
  s.hidden = true;
  $("stage").append(s);
  s.innerHTML = `
  <canvas id="kit3d"></canvas>
  <canvas id="kitLabels" width="1920" height="1080"></canvas>
  <canvas id="labScene" aria-label="LED assembly bench"></canvas>
  <nav>
   <button id="backHome">‹ Projects</button>
   <input id="projectName" maxlength="32" aria-label="Project name" autocomplete="off">
   <button id="saveProject">Save</button><span class="space"></span>
   ${__LAB_WEB__ ? '<button id="pairPhone">Phone camera</button>' : ""}
   <button id="handMode">Use hands</button>
   <button id="inspectLab" aria-pressed="false">Inspect in 3D</button>
   <button id="resetLab">Reset</button><button id="flipLab">Flip LED</button>
   <button id="undoProject">Undo</button><button id="rotateBoard">↻ Rotate</button>
   <button id="runProject">▶ Run</button>
  </nav>
  <div id="parts"><h3>PARTS BOX</h3>
   <button id="part-board"><i class="miniBoard"></i>Board</button>
   <button id="part-chip"><i class="miniChip">µ</i>Controller</button>
   <button id="part-resistor"><i class="miniR"></i>Resistor</button>
   ${colors.map((c) => '<button id="part-' + c + '"><i class="miniLed" style="background:' + hue[c] + '"></i>' + c[0].toUpperCase() + c.slice(1) + " LED</button>").join("")}
  </div>
  <div id="emptyBoard">Drag a breadboard here</div>
  <div id="emptyChip">µC<br><small>Controller</small></div>
  <aside id="outputs"><h3>OUTPUT</h3>
   <div id="meterPanel"><b id="amps">0.00 mA</b><small>LED current sum</small></div>
   <div id="lamps">${colors.map((c) => '<i id="lamp-' + c + '" style="--hue:' + hue[c] + '"></i>').join("")}</div>
   <div id="pinState"></div>
   <button id="program">Edit program</button>
   <button id="changeOhms">330 Ω</button><button id="flipPart">Flip LED</button>
   <button id="guide">Wiring guide</button>
  </aside>
  <span id="repairCue" hidden></span>
  <p id="inspectionHint" role="status"></p>
  <section id="coachPanel" hidden aria-label="On-device circuit coach"></section>
  <div id="bar"><span id="phaseLabel">EDIT</span><div id="feedback"></div><span id="aiTelemetry" hidden></span><button id="studioCamFlip" hidden>Back cam</button><button id="coachBtn" aria-expanded="false">AI Coach</button><b id="tracking"></b></div>
  <div id="sheet" hidden><section id="paper"></section></div>`;
  return s;
}
