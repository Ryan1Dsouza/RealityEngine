import { analyse, pins as chipPins, type Design } from "./circuit.ts";
import { solve, strip, validHole, type Circuit } from "./engine.ts";

export type Lang = "en" | "hi" | "kn";

export type FaultKind =
  | "ok"
  | "missing-board"
  | "missing-chip"
  | "missing-resistor"
  | "missing-led"
  | "missing-supply"
  | "missing-return"
  | "source-short"
  | "overcurrent"
  | "reversed-led"
  | "centre-gap"
  | "wrong-row"
  | "bypassed-resistor"
  | "low-step"
  | "open-loop";

export type Coaching = {
  fault: FaultKind;
  summary: string;
  nudge: string;
  trace: string[];
  fix: string;
  focusSockets: string[];
};

type Copy = {
  title: string;
  diagnose: string;
  challenge: string;
  nudgeBtn: string;
  traceBtn: string;
  fixBtn: string;
  stepsHint: string;
  traceTitle: string;
  offlineTag: string;
};

export const coachUi: Record<Lang, Copy> = {
  en: {
    title: "On-Device AI Coach",
    diagnose: "Diagnose live circuit",
    challenge: "New fault challenge",
    nudgeBtn: "1 · Nudge",
    traceBtn: "2 · Net trace",
    fixBtn: "3 · Exact fix",
    stepsHint: "Three-tier offline Socratic trace from live circuit topology.",
    traceTitle: "Live net path",
    offlineTag: "Offline netlist solver",
  },
  hi: {
    title: "ऑन-डिवाइस AI कोच",
    diagnose: "लाइव सर्किट जांचें",
    challenge: "नया फॉल्ट चैलेंज",
    nudgeBtn: "1 · संकेत",
    traceBtn: "2 · नेट ट्रेस",
    fixBtn: "3 · सही सुधार",
    stepsHint: "लाइव ब्रेडबोर्ड कनेक्शन से ऑफलाइन चरण-दर-चरण मार्गदर्शन।",
    traceTitle: "लाइव कनेक्शन पथ",
    offlineTag: "ऑफलाइन नेटलिस्ट ट्यूटर",
  },
  kn: {
    title: "ಆನ್-ಡಿವೈಸ್ AI ಕೋಚ್",
    diagnose: "ಲೈವ್ ಸರ್ಕ್ಯೂಟ್ ಪರೀಕ್ಷೆ",
    challenge: "ಹೊಸ ಫಾಲ್ಟ್ ಚಾಲೆಂಜ್",
    nudgeBtn: "1 · ಸುಳಿವು",
    traceBtn: "2 · ನೆಟ್ ಟ್ರೇಸ್",
    fixBtn: "3 · ನಿಖರ ಪರಿಹಾರ",
    stepsHint: "ಲೈವ್ ಬ್ರೆಡ್‌ಬೋರ್ಡ್ ಸಂಪರ್ಕಗಳಿಂದ ಆಫ್‌ಲೈನ್ ಮಾರ್ಗದರ್ಶನ.",
    traceTitle: "ಲೈವ್ ಕನೆಕ್ಷನ್ ಪಥ",
    offlineTag: "ಆಫ್‌ಲೈನ್ ನೆಟ್‌ಲಿಸ್ಟ್ ಕೋಚ್",
  },
};

function buildUnion(wires: [string, string][]) {
  const parent = new Map<string, string>();
  const root = (h: string): string => {
    const s = strip(h);
    const next = parent.get(s);
    return next ? root(next) : s;
  };
  for (const [a, b] of wires) {
    const u = root(a);
    const v = root(b);
    if (u !== v) parent.set(u, v);
  }
  return root;
}

const labelHole = (h: string) =>
  h === "+" ? "+5 V" : h === "-" ? "GND" : h.replace("@", "");

const stripLabel = (h: string) => {
  if (!validHole(h)) return labelHole(h);
  const side = h[0] < "F" ? "A–E" : "F–J";
  return `${h} (row ${h[1]}, ${side})`;
};

function t(
  lang: Lang,
  en: string,
  hi: string,
  kn: string,
): string {
  return lang === "hi" ? hi : lang === "kn" ? kn : en;
}

export function coachBench(c: Circuit, lang: Lang = "en"): Coaching {
  const probed = solve({ ...c, power: true });
  const root = buildUnion(c.wires);
  const plusWire = c.wires.find((w) => w.includes("+"));
  const minusWire = c.wires.find((w) => w.includes("-"));
  const plusHole = plusWire?.find((x) => x !== "+") ?? "";
  const minusHole = minusWire?.find((x) => x !== "-") ?? "";

  const trace: string[] = [];
  if (plusHole) trace.push(`+5 V → ${stripLabel(plusHole)}`);
  if (c.resistor)
    trace.push(`Resistor (${c.ohms} Ω): ${c.resistor[0]} ↔ ${c.resistor[1]}`);
  if (c.led) trace.push(`Red LED: + ${c.led[0]} → − ${c.led[1]}`);
  if (minusHole) trace.push(`GND ← ${stripLabel(minusHole)}`);

  if (!c.resistor) {
    return {
      fault: "missing-resistor",
      summary: t(
        lang,
        "No series resistor placed yet.",
        "अभी सीरीज़ रेसिस्टर नहीं लगाया गया है।",
        "ಇನ್ನೂ ಸೀರೀಸ್ ರೆಸಿಸ್ಟರ್ ಜೋಡಿಸಿಲ್ಲ.",
      ),
      nudge: t(
        lang,
        "Every LED needs a 330 Ω current limiter before power hits it.",
        "LED को सुरक्षित करंट देने के लिए 330 Ω रेसिस्टर ज़रूरी है।",
        "LED ಗೆ ಸುರಕ್ಷಿತ ಕರೆಂಟ್ ನೀಡಲು 330 Ω ರೆಸಿಸ್ಟರ್ ಬೇಕು.",
      ),
      trace,
      fix: t(
        lang,
        "Place the 330 Ω resistor at C2 (connects C2 to C4).",
        "330 Ω रेसिस्टर को C2 पर रखें (यह C2 से C4 जुड़ेगा)।",
        "330 Ω ರೆಸಿಸ್ಟರ್ ಅನ್ನು C2 ನಲ್ಲಿ ಇರಿಸಿ (C2–C4).",
      ),
      focusSockets: ["C2", "C4"],
    };
  }

  if (!c.led) {
    return {
      fault: "missing-led",
      summary: t(
        lang,
        "No LED placed on the board.",
        "बोर्ड पर अभी LED नहीं लगा है।",
        "ಬೋರ್ಡ್‌ನಲ್ಲಿ ಇನ್ನೂ LED ಇಟ್ಟಿಲ್ಲ.",
      ),
      nudge: t(
        lang,
        "Connect the LED's positive lead (+) onto the same 5-hole strip as the resistor's output.",
        "LED का पॉज़िटिव पिन (+) रेसिस्टर के आउटपुट रो की स्ट्रिप पर लगाएं।",
        "LED ಯ ಪಾಸಿಟಿವ್ (+) ಪಿನ್ ಅನ್ನು ರೆಸಿಸ್ಟರ್ ಔಟ್‌ಪುಟ್ ಸಾಲಿನಲ್ಲಿ ಇರಿಸಿ.",
      ),
      trace,
      fix: t(
        lang,
        `Place the Red LED at E${c.resistor[1][1]} so it shares strip ${strip(c.resistor[1])} with the resistor.`,
        `लाल LED को E${c.resistor[1][1]} पर रखें ताकि वह रेसिस्टर की स्ट्रिप से जुड़े।`,
        `ಕೆಂಪು LED ಯನ್ನು E${c.resistor[1][1]} ನಲ್ಲಿ ಇರಿಸಿ.`,
      ),
      focusSockets: ["E" + c.resistor[1][1]],
    };
  }

  if (!plusWire) {
    return {
      fault: "missing-supply",
      summary: t(
        lang,
        "+5 V supply jumper is missing.",
        "+5 V सप्लाई तार अभी नहीं जुड़ा है।",
        "+5 V ಸಪ್ಲೈ ವೈರ್ ಇನ್ನೂ ಜೋಡಿಸಿಲ್ಲ.",
      ),
      nudge: t(
        lang,
        "Where does current enter the resistor? Wire +5 V to that same 5-hole row.",
        "करंट रेसिस्टर में कहाँ से जाएगा? +5 V को उसी रो में जोड़ें।",
        "ರೆಸಿಸ್ಟರ್‌ಗೆ ಕರೆಂಟ್ ಎಲ್ಲಿಂದ ಬರುತ್ತದೆ? +5 V ಅನ್ನು ಅದೇ ಸಾಲಿಗೆ ಜೋಡಿಸಿ.",
      ),
      trace,
      fix: t(
        lang,
        `Connect +5 V to A${c.resistor[0][1]} (same strip as ${c.resistor[0]}).`,
        `+5 V को A${c.resistor[0][1]} से जोड़ें (${c.resistor[0]} की रो)।`,
        `+5 V ಅನ್ನು A${c.resistor[0][1]} ಗೆ ಜೋಡಿಸಿ.`,
      ),
      focusSockets: ["+", "A" + c.resistor[0][1]],
    };
  }

  if (!minusWire) {
    const dest =
      (c.led[1][0] < "F" ? "A" : "F") + c.led[1][1];
    return {
      fault: "missing-return",
      summary: t(
        lang,
        "Ground return jumper (GND) is missing.",
        "GND रिटर्न तार (नीला जम्पर) अभी नहीं जुड़ा है।",
        "GND ರಿಟರ್ನ್ ವೈರ್ (ನೀಲಿ ಜಂಪರ್) ಇನ್ನೂ ಇಲ್ಲ.",
      ),
      nudge: t(
        lang,
        "Current needs a closed return loop back to GND from the LED cathode (−).",
        "सर्किट पूरा करने के लिए LED के कैथोड (−) से GND तक तार जोड़ें।",
        "ಸರ್ಕ್ಯೂಟ್ ಪೂರ್ಣಗೊಳ್ಳಲು LED ಕ್ಯಾಥೋಡ್ (−) ನಿಂದ GND ಗೆ ಜೋಡಿಸಿ.",
      ),
      trace,
      fix: t(
        lang,
        `Connect GND to ${dest} on the LED cathode's row.`,
        `GND को ${dest} (LED कैथोड की रो) से जोड़ें।`,
        `GND ಅನ್ನು ${dest} ಗೆ ಜೋಡಿಸಿ.`,
      ),
      focusSockets: ["-", dest],
    };
  }

  if (probed.status === "source_short") {
    return {
      fault: "source-short",
      summary: t(
        lang,
        "Direct short circuit between +5 V and GND!",
        "+5 V और GND के बीच सीधा शॉर्ट सर्किट है!",
        "+5 V ಮತ್ತು GND ನಡುವೆ ಶಾರ್ಟ್ ಸರ್ಕ್ಯೂಟ್ ಆಗಿದೆ!",
      ),
      nudge: t(
        lang,
        "Look at the two supply plugs: do they land on the same copper strip?",
        "दोनों सप्लाई तारों को देखें: क्या वे एक ही कॉपर स्ट्रिप पर हैं?",
        "ಎರಡೂ ಸಪ್ಲೈ ವೈರ್‌ಗಳು ಒಂದೇ ತಾಮ್ರದ ಪಟ್ಟಿಯಲ್ಲಿವೆಯೇ ನೋಡಿ?",
      ),
      trace,
      fix: t(
        lang,
        `Move the GND plug away from strip ${strip(plusHole)} onto row ${c.led[1][1]}.`,
        `GND तार को स्ट्रिप ${strip(plusHole)} से हटाकर रो ${c.led[1][1]} पर ले जाएं।`,
        `GND ಪ್ಲಗ್ ಅನ್ನು ಬೇರೆ ಸಾಲಿಗೆ (row ${c.led[1][1]}) ಬದಲಾಯಿಸಿ.`,
      ),
      focusSockets: [plusHole, minusHole],
    };
  }

  if (probed.status === "unlimited_led") {
    return {
      fault: "overcurrent",
      summary: t(
        lang,
        "Resistor is bypassed — LED gets unlimited current from 5 V!",
        "रेसिस्टर बायपास हो गया है — LED पर बिना लिमिट 5 V जा रहा है!",
        "ರೆಸಿಸ್ಟರ್ ಬೈಪಾಸ್ ಆಗಿದೆ — LED ಗೆ ನೇರ 5 V ಹರಿಯುತ್ತಿದೆ!",
      ),
      nudge: t(
        lang,
        "Trace from +5 V: does current pass *through* the resistor before reaching the LED?",
        "+5 V से देखें: क्या करंट LED से पहले रेसिस्टर से होकर गुजरता है?",
        "+5 V ನಿಂದ ಕರೆಂಟ್ ಮೊದಲು ರೆಸಿಸ್ಟರ್ ಮೂಲಕ ಹಾದು ಹೋಗುತ್ತದೆಯೇ?",
      ),
      trace,
      fix: t(
        lang,
        `Move +5 V to ${c.resistor[0][0] < "F" ? "A" : "F"}${c.resistor[0][1]} so current enters the resistor first.`,
        `+5 V को रो ${c.resistor[0][1]} पर लगाएं ताकि करंट पहले रेसिस्टर में जाए।`,
        `+5 V ಅನ್ನು row ${c.resistor[0][1]} ಗೆ ಇರಿಸಿ.`,
      ),
      focusSockets: [plusHole, c.resistor[0]],
    };
  }

  if (probed.status === "reversed") {
    return {
      fault: "reversed-led",
      summary: t(
        lang,
        "LED polarity is reversed — current is blocked.",
        "LED उल्टा लगा है — करंट रुक गया है।",
        "LED ಧ್ರುವೀಯತೆ ಉಲ್ಟಾ ಆಗಿದೆ — ಕರೆಂಟ್ ಹರಿಯುತ್ತಿಲ್ಲ.",
      ),
      nudge: t(
        lang,
        "An LED conducts only from Anode (+) to Cathode (−). Check which lead faces +5 V.",
        "LED सिर्फ़ Anode (+) से Cathode (−) तक करंट भेजता है। दिशा जांचें।",
        "LED ಕೇವಲ (+) ನಿಂದ (−) ಕಡೆಗೆ ಮಾತ್ರ ಹರಿಯುತ್ತದೆ. ದಿಕ್ಕನ್ನು ಪರಿಶೀಲಿಸಿ.",
      ),
      trace,
      fix: t(
        lang,
        "Tap Flip LED (or twist your wrist 180° while holding it) to swap its leads.",
        "Flip LED दबाएं (या हाथ 180° घुमाएं) ताकि दोनों पिन बदल जाएं।",
        "Flip LED ಒತ್ತಿ ಅಥವಾ ಕೈಯನ್ನು 180° ತಿರುಗಿಸಿ ಪಿನ್‌ಗಳನ್ನು ಬದಲಾಯಿಸಿ.",
      ),
      focusSockets: [...c.led],
    };
  }

  if (probed.status === "lit") {
    const expectedMa = probed.mA?.toFixed(2) ?? "9.09";
    return {
      fault: "ok",
      summary: c.power
        ? t(
            lang,
            `Circuit working! ${expectedMa} mA flowing cleanly.`,
            `सर्किट सही काम कर रहा है! ${expectedMa} mA करंट बह रहा है।`,
            `ಸರ್ಕ್ಯೂಟ್ ಸರಿಯಾಗಿದೆ! ${expectedMa} mA ಕರೆಂಟ್ ಹರಿಯುತ್ತಿದೆ.`,
          )
        : t(
            lang,
            `Ready to test! Switch Power on for ${expectedMa} mA.`,
            `टेस्ट के लिए तैयार! ${expectedMa} mA देखने के लिए Power ऑन करें।`,
            `ಪರೀಕ್ಷಿಸಲು ಸಿದ್ಧ! ${expectedMa} mA ನೋಡಲು Power ಆನ್ ಮಾಡಿ.`,
          ),
      nudge: t(
        lang,
        `(5 V − 2 V) ÷ ${c.ohms} Ω = ${expectedMa} mA. Try switching 330 Ω ↔ 1 kΩ to verify Ohm's law.`,
        `(5 V − 2 V) ÷ ${c.ohms} Ω = ${expectedMa} mA। ओम का नियम जांचने के लिए 330 Ω और 1 kΩ बदलकर देखें।`,
        `(5 V − 2 V) ÷ ${c.ohms} Ω = ${expectedMa} mA. ಓಮ್ ನಿಯಮ ಪರೀಕ್ಷಿಸಲು 330 Ω / 1 kΩ ಬದಲಿಸಿ ನೋಡಿ.`,
      ),
      trace,
      fix: c.power
        ? t(lang, "No changes needed.", "किसी बदलाव की ज़रूरत नहीं।", "ಯಾವುದೇ ಬದಲಾವಣೆ ಅಗತ್ಯವಿಲ್ಲ.")
        : t(lang, "Press Power on.", "Power ऑन करें।", "Power ಆನ್ ಮಾಡಿ."),
      focusSockets: [],
    };
  }

  // Open or resistor-only topologies: diagnose exact strip disconnect.
  const ledIn = root(c.led[0]);
  const ledOut = root(c.led[1]);
  const r0 = root(c.resistor[0]);
  const r1 = root(c.resistor[1]);
  const pNet = root("+");
  const mNet = root("-");

  if (probed.status === "resistor_only") {
    return {
      fault: "bypassed-resistor",
      summary: t(
        lang,
        "Current flows only through the resistor and skips the LED.",
        "करंट सिर्फ़ रेसिस्टर से जा रहा है और LED छूट गया है।",
        "ಕರೆಂಟ್ ಕೇವಲ ರೆಸಿಸ್ಟರ್ ಮೂಲಕ ಹರಿಯುತ್ತಿದೆ, LED ಮೂಲಕ ಅಲ್ಲ.",
      ),
      nudge: t(
        lang,
        "The resistor and GND share strips without the LED sitting in between them.",
        "रेसिस्टर और GND आपस में जुड़े हैं, LED उनके बीच श्रृंखला (series) में नहीं है।",
        "ರೆಸಿಸ್ಟರ್ ಮತ್ತು GND ನಡುವೆ LED ಸರಣಿಯಲ್ಲಿ ಜೋಡಿಸಲ್ಪಟ್ಟಿಲ್ಲ.",
      ),
      trace,
      fix: t(
        lang,
        `Move GND from ${minusHole || "row " + c.resistor[1][1]} to row ${c.led[1][1]} so current must pass through the LED first.`,
        `GND को रो ${c.led[1][1]} पर ले जाएं ताकि करंट LED से होकर जाए।`,
        `GND ಅನ್ನು ಸಾಲು ${c.led[1][1]} ಗೆ ಸರಿಸಿ ಕರೆಂಟ್ LED ಮೂಲಕ ಹರಿಯುವಂತೆ ಮಾಡಿ.`,
      ),
      focusSockets: [...c.resistor, ...c.led],
    };
  }

  if (
    minusHole &&
    ledOut !== mNet &&
    minusHole[1] === c.led[1][1] &&
    strip(minusHole) !== strip(c.led[1])
  ) {
    const side = c.led[1][0] < "F" ? "A–E" : "F–J";
    return {
      fault: "centre-gap",
      summary: t(
        lang,
        `GND at ${minusHole} is across the centre gap from LED cathode ${c.led[1]}!`,
        `GND तार ${minusHole} पर है, जो LED कैथोड ${c.led[1]} से बीच के गैप के दूसरी तरफ़ है!`,
        `GND ವೈರ್ ${minusHole} ನಲ್ಲಿದ್ದು, LED ಕ್ಯಾಥೋಡ್ ${c.led[1]} ಗಿಂತ ಮಧ್ಯದ ಗ್ಯಾಪ್‌ನ ಇನ್ನೊಂದು ಬದಿಯಲ್ಲಿದೆ!`,
      ),
      nudge: t(
        lang,
        "Row numbers match, but the breadboard centre gap isolates columns A–E from F–J.",
        "रो नंबर एक हैं, पर ब्रेडबोर्ड का बीच का गैप A–E और F–J को अलग रखता है।",
        "ಸಾಲು ಸಂಖ್ಯೆ ಒಂದೇ ಆದರೂ, ಮಧ್ಯದ ಗ್ಯಾಪ್ A–E ಮತ್ತು F–J ಅನ್ನು ಬೇರ್ಪಡಿಸುತ್ತದೆ.",
      ),
      trace,
      fix: t(
        lang,
        `Move the blue GND wire from ${minusHole} to the ${side} side on row ${c.led[1][1]} (e.g. ${c.led[1][0] < "F" ? "A" : "F"}${c.led[1][1]}).`,
        `नीला GND तार ${minusHole} से हटाकर रो ${c.led[1][1]} के ${side} हिस्से में लगाएं।`,
        `ನೀಲಿ GND ವೈರ್ ಅನ್ನು ${minusHole} ನಿಂದ ${side} ಬದಿಯ ಸಾಲು ${c.led[1][1]} ಗೆ ಬದಲಾಯಿಸಿ.`,
      ),
      focusSockets: [minusHole, c.led[1]],
    };
  }

  if (minusHole && ledOut !== mNet && (r0 === pNet || r1 === pNet)) {
    const target = (c.led[1][0] < "F" ? "A" : "F") + c.led[1][1];
    return {
      fault: "wrong-row",
      summary: t(
        lang,
        `Blue GND wire at ${minusHole} misses LED cathode strip ${strip(c.led[1])}.`,
        `नीला GND तार ${minusHole} पर है, जबकि LED कैथोड ${c.led[1]} की स्ट्रिप अलग है।`,
        `ನೀಲಿ GND ವೈರ್ ${minusHole} ನಲ್ಲಿದೆ, ಆದರೆ LED ಕ್ಯಾಥೋಡ್ ${c.led[1]} ಬೇರೆ ಸಾಲಿನಲ್ಲಿದೆ.`,
      ),
      nudge: t(
        lang,
        "Tap Inspect in 3D to see the copper strips underneath. Do the blue wire and LED cathode share one strip?",
        "Inspect in 3D दबाकर नीचे की कॉपर स्ट्रिप्स देखें। क्या नीला तार और LED एक ही स्ट्रिप पर हैं?",
        "Inspect in 3D ಒತ್ತಿ ಕೆಳಗಿನ ತಾಮ್ರದ ಪಟ್ಟಿಗಳನ್ನು ನೋಡಿ. ನೀಲಿ ವೈರ್ ಮತ್ತು LED ಒಂದೇ ಪಟ್ಟಿಯಲ್ಲಿವೆಯೇ?",
      ),
      trace,
      fix: t(
        lang,
        `Move the blue GND wire from ${minusHole} to ${target} (row ${c.led[1][1]}).`,
        `नीला GND तार ${minusHole} से हटाकर ${target} (रो ${c.led[1][1]}) पर लगाएं।`,
        `ನೀಲಿ GND ವೈರ್ ಅನ್ನು ${minusHole} ನಿಂದ ${target} (ಸಾಲು ${c.led[1][1]}) ಗೆ ಸರಿಸಿ.`,
      ),
      focusSockets: [minusHole, target],
    };
  }

  if (plusHole && r0 !== pNet && r1 !== pNet && ledIn !== pNet) {
    const dest = (c.resistor[0][0] < "F" ? "A" : "F") + c.resistor[0][1];
    return {
      fault: "wrong-row",
      summary: t(
        lang,
        `Red +5 V wire at ${plusHole} does not share a row with the resistor.`,
        `लाल +5 V तार ${plusHole} रेसिस्टर की रो से अलग है।`,
        `ಕೆಂಪು +5 V ವೈರ್ ${plusHole} ರೆಸಿಸ್ಟರ್ ಸಾಲಿನೊಂದಿಗೆ ಸಂಪರ್ಕ ಹೊಂದಿಲ್ಲ.`,
      ),
      nudge: t(
        lang,
        "Follow the red +5 V wire: each row only connects 5 sockets on the same side of the gap.",
        "लाल +5 V तार देखें: हर रो में सिर्फ़ 5 छेद एक साथ जुड़े होते हैं।",
        "ಕೆಂಪು +5 V ವೈರ್ ಗಮನಿಸಿ: ಪ್ರತಿ ಸಾಲಿನಲ್ಲಿ 5 ರಂಧ್ರಗಳು ಮಾತ್ರ ಒಂದಕ್ಕೊಂದು ಸೇರಿರುತ್ತವೆ.",
      ),
      trace,
      fix: t(
        lang,
        `Move the +5 V jumper from ${plusHole} to ${dest} on row ${c.resistor[0][1]}.`,
        `+5 V तार को ${plusHole} से हटाकर ${dest} (रो ${c.resistor[0][1]}) पर लगाएं।`,
        `+5 V ವೈರ್ ಅನ್ನು ${plusHole} ನಿಂದ ${dest} ಗೆ ಸರಿಸಿ.`,
      ),
      focusSockets: [plusHole, dest],
    };
  }

  return {
    fault: "open-loop",
    summary: t(
      lang,
      "Open circuit — resistor and LED aren't linked in a single loop.",
      "सर्किट खुला है — रेसिस्टर और LED एक लूप में नहीं जुड़े हैं।",
      "ಸರ್ಕ್ಯೂಟ್ ತೆರೆದಿದೆ — ರೆಸಿಸ್ಟರ್ ಮತ್ತು LED ಒಂದೇ ಲೂಪ್‌ನಲ್ಲಿ ಸೇರಿಲ್ಲ.",
    ),
    nudge: t(
      lang,
      "Each step in the loop must share a row strip: +5 V → Resistor → LED (+) → LED (−) → GND.",
      "लूप की हर कड़ी एक रो स्ट्रिप साझा करनी चाहिए: +5 V → रेसिस्टर → LED (+) → LED (−) → GND।",
      "ಲೂಪ್‌ನ ಪ್ರತಿ ಭಾಗವೂ ಒಂದೇ ಪಟ್ಟಿಯನ್ನು ಹಂಚಿಕೊಳ್ಳಬೇಕು: +5 V → ರೆಸಿಸ್ಟರ್ → LED → GND.",
    ),
    trace,
    fix: t(
      lang,
      `Align the LED anode with resistor row ${c.resistor[1][1]} (${c.resistor[1][0] < "F" ? "A–E" : "F–J"} side), and wire GND to its cathode row.`,
      `LED को रेसिस्टर की रो ${c.resistor[1][1]} से जोड़ें और GND को कैथोड की रो पर रखें।`,
      `LED ಆನೋಡ್ ಅನ್ನು ಸಾಲು ${c.resistor[1][1]} ಗೆ ಮತ್ತು GND ಅನ್ನು ಕ್ಯಾಥೋಡ್ ಸಾಲಿಗೆ ಜೋಡಿಸಿ.`,
    ),
    focusSockets: [...c.resistor, ...c.led],
  };
}

export function coachProject(
  d: Design,
  high: string[],
  lang: Lang = "en",
  running = true,
): Coaching {
  const result = analyse(d, high);
  const root = buildUnion(d.wires);
  const trace = [
    ...d.wires.map(([a, b]) => `${labelHole(a)} ↔ ${labelHole(b)}`),
    ...d.parts.map(
      (p, i) =>
        `${p.ohms ? p.ohms + " Ω" : p.kind.toUpperCase() + " LED"}: ${p.leads.join(" → ")}${result.ma[i] > 0.01 ? ` (${result.ma[i].toFixed(2)} mA)` : ""}`,
    ),
  ];

  if (!d.board)
    return {
      fault: "missing-board",
      summary: t(lang, "No breadboard placed yet.", "ब्रेडबोर्ड अभी नहीं रखा गया है।", "ಬ್ರೆಡ್‌ಬೋರ್ಡ್ ಇನ್ನೂ ಇರಿಸಿಲ್ಲ."),
      nudge: t(lang, "Drag Board from the Parts Box onto the bench.", "पार्ट्स बॉक्स से Board को बेंच पर रखें।", "Parts Box ನಿಂದ Board ಅನ್ನು ಬೆಂಚ್ ಮೇಲೆ ಇರಿಸಿ."),
      trace,
      fix: t(lang, "Drop the Board in the centre outline.", "Board को बीच के खांचे में रखें।", "ಮಧ್ಯದ ಚೌಕದಲ್ಲಿ Board ಇರಿಸಿ."),
      focusSockets: [],
    };
  if (!d.chip)
    return {
      fault: "missing-chip",
      summary: t(lang, "No microcontroller placed yet.", "माइक्रोकंट्रोलर (µC) अभी नहीं रखा है।", "ಮೈಕ್ರೋಕಂಟ್ರೋಲರ್ (µC) ಇನ್ನೂ ಇಟ್ಟಿಲ್ಲ."),
      nudge: t(lang, "Drag Controller (µC) onto the dock to power 5 V and D2–D4.", "5 V और D2–D4 सप्लाई के लिए Controller (µC) जोड़ें।", "5 V ಮತ್ತು D2–D4 ಗಾಗಿ Controller (µC) ಇರಿಸಿ."),
      trace,
      fix: t(lang, "Drop Controller onto the left µC dock.", "Controller को बाईं ओर µC डॉक पर रखें।", "ಎಡಭಾಗದ µC ಜಾಗದಲ್ಲಿ Controller ಇರಿಸಿ."),
      focusSockets: [],
    };

  if (result.warning.includes("Conflicting"))
    return {
      fault: "source-short",
      summary: result.warning,
      nudge: t(lang, "Two fixed controller pins (5V, D2–D4, GND) are tied to the same net at different voltages.", "कंट्रोलर के दो पिन अलग वोल्टेज पर आपस में जुड़ गए हैं।", "ವಿಭಿನ್ನ ವೋಲ್ಟೇಜ್‌ನ ಎರಡು ಪಿನ್‌ಗಳು ಒಟ್ಟಿಗೆ ಸೇರಿವೆ."),
      trace,
      fix: t(lang, "Drag one of the conflicting wires back to the parts box.", "टकराने वाले तार को वापस पार्ट्स बॉक्स में खींचें।", "ತಪ್ಪು ವೈರ್ ಅನ್ನು Parts Box ಗೆ ಎಳೆದು ತೆಗೆಯಿರಿ."),
      focusSockets: [],
    };
  if (result.warning.includes("overcurrent"))
    return {
      fault: "overcurrent",
      summary: result.warning,
      nudge: t(lang, "One LED has >20 mA because no resistor is in series with it.", "एक LED में रेसिस्टर के बिना 20 mA से ज़्यादा करंट जा रहा है।", "ರೆಸಿಸ್ಟರ್ ಇಲ್ಲದಿರುವುದರಿಂದ 20 mA ಗಿಂತ ಹೆಚ್ಚು ಕರೆಂಟ್ ಹರಿಯುತ್ತಿದೆ."),
      trace,
      fix: t(lang, "Route each LED branch through a 330 Ω or 1 kΩ resistor.", "हर LED शाखा में 330 Ω या 1 kΩ रेसिस्टर लगाएं।", "ಪ್ರತಿ LED ಶಾಖೆಗೆ 330 Ω ಅಥವಾ 1 kΩ ರೆಸಿಸ್ಟರ್ ಸೇರಿಸಿ."),
      focusSockets: [],
    };

  const leds = d.parts.filter((p) => !p.ohms);
  const resistors = d.parts.filter((p) => p.ohms > 0);
  if (!resistors.length || !leds.length)
    return {
      fault: !resistors.length ? "missing-resistor" : "missing-led",
      summary: t(
        lang,
        !resistors.length ? "Add a resistor before wiring LEDs." : "Add an LED to test output.",
        !resistors.length ? "LED से पहले एक रेसिस्टर लगाएं।" : "आउटपुट देखने के लिए एक LED लगाएं।",
        !resistors.length ? "ಮೊದಲು ಒಂದು ರೆಸಿಸ್ಟರ್ ಇರಿಸಿ." : "ಒಂದು LED ಸೇರಿಸಿ.",
      ),
      nudge: t(lang, "A complete branch needs a resistor and LED across strips, fed by a pin and GND.", "एक शाखा में रेसिस्टर, LED, एक इनपुट पिन और GND चाहिए।", "ಒಂದು ಶಾಖೆಗೆ ರೆಸಿಸ್ಟರ್, LED, ಪಿನ್ ಮತ್ತು GND ಬೇಕು."),
      trace,
      fix: t(lang, "Drag a Resistor (e.g. C1) and Red LED (e.g. A3), then wire @D2→E1 and GND→E4.", "C1 पर Resistor और A3 पर Red LED रखें, फिर @D2→E1 और GND→E4 जोड़ें।", "C1 ನಲ್ಲಿ ರೆಸಿಸ್ಟರ್, A3 ನಲ್ಲಿ LED ಇಟ್ಟು @D2→E1 ಮತ್ತು GND→E4 ಜೋಡಿಸಿ."),
      focusSockets: [],
    };

  if (result.total > 0.01) {
    return {
      fault: "ok",
      summary: running
        ? t(
            lang,
            `Active output: ${result.total.toFixed(2)} mA across lit LEDs.`,
            `सक्रिय आउटपुट: कुल ${result.total.toFixed(2)} mA करंट।`,
            `ಸಕ್ರಿಯ ಔಟ್‌ಪುಟ್: ಒಟ್ಟು ${result.total.toFixed(2)} mA.`,
          )
        : t(
            lang,
            `Wiring checks out (${result.total.toFixed(2)} mA in step 1). Press ▶ Run!`,
            `वायरिंग सही है (${result.total.toFixed(2)} mA)। ▶ Run दबाएं!`,
            `ವೈರಿಂಗ್ ಸರಿಯಾಗಿದೆ (${result.total.toFixed(2)} mA). ▶ Run ಒತ್ತಿ!`,
          ),
      nudge: t(
        lang,
        "Check Edit program to toggle D2, D3, D4 steps or delays.",
        "D2, D3, D4 टाइमिंग बदलने के लिए Edit program देखें।",
        "D2, D3, D4 ಹಂತಗಳನ್ನು ಬದಲಿಸಲು Edit program ಬಳಸಿ.",
      ),
      trace,
      fix: running
        ? t(lang, "All active branches are wired cleanly.", "सभी सक्रिय शाखाएँ सही जुड़ी हैं।", "ಎಲ್ಲಾ ಸಕ್ರಿಯ ಶಾಖೆಗಳು ಸರಿಯಾಗಿವೆ.")
        : t(lang, "Press ▶ Run to execute the sequence.", "सीक्वेंस चलाने के लिए ▶ Run दबाएं।", "ಪ್ರೋಗ್ರಾಂ ನಡೆಸಲು ▶ Run ಒತ್ತಿ."),
      focusSockets: [],
    };
  }

  // Probe with all digital outputs high to see if wiring works on another step
  const allOn = analyse(d, ["D2", "D3", "D4"]);
  if (allOn.total > 0.01) {
    const idlePins = ["D2", "D3", "D4"].filter((p) => !high.includes(p));
    return {
      fault: "low-step",
      summary: t(
        lang,
        "Wiring is good — the connected output pin is LOW (0 V) in this step.",
        "वायरिंग सही है — इस स्टेप में आपका कंट्रोलर पिन LOW (0 V) है।",
        "ವೈರಿಂಗ್ ಸರಿಯಾಗಿದೆ — ಈ ಹಂತದಲ್ಲಿ ಪಿನ್ LOW (0 V) ಆಗಿದೆ.",
      ),
      nudge: t(
        lang,
        `With all pins HIGH the circuit draws ${allOn.total.toFixed(2)} mA. Active step pins: ${high.join(", ") || "none"}.`,
        `सभी पिन HIGH होने पर ${allOn.total.toFixed(2)} mA बहता है। अभी ${high.join(", ") || "कोई नहीं"} HIGH है।`,
        `ಎಲ್ಲಾ ಪಿನ್ HIGH ಇದ್ದರೆ ${allOn.total.toFixed(2)} mA ಬರುತ್ತದೆ.`,
      ),
      trace,
      fix: t(
        lang,
        `Press Run (or Edit program to turn ${idlePins.join("/")} ON in step 1).`,
        `Run दबाएं या Edit program में स्टेप 1 में पिन ऑन करें।`,
        `Run ಒತ್ತಿ ಅಥವಾ Edit program ನಲ್ಲಿ ಪಿನ್ ಆನ್ ಮಾಡಿ.`,
      ),
      focusSockets: [],
    };
  }

  // Check if a pin wire is present but LED is reversed or isolated across strips/gap
  const hasReturn = d.wires.some((w) => w.includes("GND"));
  if (!hasReturn)
    return {
      fault: "missing-return",
      summary: t(lang, "No wire connects back to GND.", "GND से कोई तार नहीं जुड़ा है।", "GND ಗೆ ಯಾವುದೇ ವೈರ್ ಜೋಡಿಸಿಲ್ಲ."),
      nudge: t(lang, "Connect the cathode strip of your LED branch to GND.", "LED के कैथोड वाली स्ट्रिप को GND से जोड़ें।", "LED ಕ್ಯಾಥೋಡ್ ಸಾಲನ್ನು GND ಗೆ ಜೋಡಿಸಿ."),
      trace,
      fix: t(lang, "Drag from an empty hole on the LED cathode's row to GND.", "LED कैथोड रो के खाली छेद से GND तक तार खींचें।", "LED ಕ್ಯಾಥೋಡ್ ಸಾಲಿನಿಂದ GND ಗೆ ವೈರ್ ಎಳೆಯಿರಿ."),
      focusSockets: [],
    };

  const reversedTest = analyse(
    {
      ...d,
      parts: d.parts.map((p) =>
        p.ohms ? p : { ...p, leads: [p.leads[1], p.leads[0]] },
      ),
    },
    ["D2", "D3", "D4"],
  );
  if (reversedTest.total > 0.01) {
    return {
      fault: "reversed-led",
      summary: t(lang, "An LED has reversed polarity.", "एक LED की दिशा उल्टी लगी है।", "ಒಂದು LED ದಿಕ್ಕು ಉಲ್ಟಾ ಆಗಿದೆ."),
      nudge: t(lang, "Verify Anode (+) faces the resistor/output side and Cathode (−) faces GND.", "जांचें कि + पिन रेसिस्टर/सप्लाई की ओर हो और − पिन GND की ओर।", "+ ಪಿನ್ ರೆಸಿಸ್ಟರ್ ಕಡೆಗೂ − ಪಿನ್ GND ಕಡೆಗೂ ಇರಲಿ."),
      trace,
      fix: t(lang, "Tap the LED to select it, then press Flip LED.", "LED चुनें और Flip LED दबाएं।", "LED ಆರಿಸಿ Flip LED ಒತ್ತಿ."),
      focusSockets: [],
    };
  }

  // Check gap mismatch between LED cathode and GND wire
  const gndNet = root("GND");
  const gndHoles = d.wires.flat().filter(validHole).filter((h) => root(h) === gndNet);
  for (const led of leds) {
    for (const gh of gndHoles) {
      if (gh[1] === led.leads[1][1] && strip(gh) !== strip(led.leads[1])) {
        return {
          fault: "centre-gap",
          summary: t(
            lang,
            `GND wire at ${gh} is across the centre gap from LED cathode ${led.leads[1]}.`,
            `GND तार ${gh} और LED कैथोड ${led.leads[1]} के बीच सेंटर गैप है।`,
            `${gh} ಮತ್ತು ${led.leads[1]} ಮಧ್ಯದ ಗ್ಯಾಪ್‌ನ ಎರಡು ಬದಿಯಲ್ಲಿವೆ.`,
          ),
          nudge: t(lang, "Columns A–E and F–J do not conduct across the centre trench.", "A–E और F–J कॉलम बीच के गैप से अलग हैं।", "A–E ಮತ್ತು F–J ಮಧ್ಯದ ಗ್ಯಾಪ್‌ನಿಂದ ಪ್ರತ್ಯೇಕವಾಗಿವೆ."),
          trace,
          fix: t(lang, `Move the GND wire from ${gh} to the same bank as ${led.leads[1]}.`, `GND तार को ${gh} से हटाकर ${led.leads[1]} के साइड में लगाएं।`, `GND ವೈರ್ ಅನ್ನು ${led.leads[1]} ಬದಿಗೆ ಬದಲಾಯಿಸಿ.`),
          focusSockets: [gh, led.leads[1]],
        };
      }
    }
  }

  return {
    fault: "open-loop",
    summary: t(lang, "No complete conducting loop found.", "सर्किट पथ अधूरा है।", "ಪೂರ್ಣ ವಿದ್ಯುತ್ ಪಥ ಕಂಡುಬಂದಿಲ್ಲ."),
    nudge: t(lang, "Remember: A–E share a strip per row, F–J share a separate strip per row.", "याद रखें: हर रो में A–E एक स्ट्रिप है और F–J दूसरी अलग स्ट्रिप।", "ನೆನಪಿಡಿ: ಪ್ರತಿ ಸಾಲಿನಲ್ಲಿ A–E ಒಂದು ಪಟ್ಟಿ, F–J ಬೇರೆ ಪಟ್ಟಿ."),
    trace,
    fix: t(lang, "Align each resistor and LED pin so +5 V/@D2–D4 → Resistor → LED → GND forms one path.", "हर पिन को एक स्ट्रिप लाइन में जोड़कर लूप पूरा करें।", "ಪಿನ್ → ರೆಸಿಸ್ಟರ್ → LED → GND ಒಂದೇ ಪಥದಲ್ಲಿ ಜೋಡಿಸಿ."),
    focusSockets: [],
  };
}

export type BenchChallenge = { c: Circuit; fault: FaultKind; title: string };

const challengePool: Array<() => BenchChallenge> = [
  () => ({
    fault: "centre-gap",
    title: "Bridge the gap (Row 5)",
    c: {
      power: false,
      ohms: 330,
      resistor: ["C2", "C4"],
      led: ["E4", "E5"],
      wires: [
        ["+", "A2"],
        ["-", "G5"],
      ],
    },
  }),
  () => ({
    fault: "reversed-led",
    title: "Right-bank polarity check",
    c: {
      power: false,
      ohms: 330,
      resistor: ["H2", "H4"],
      led: ["F5", "F4"],
      wires: [
        ["+", "J2"],
        ["-", "J5"],
      ],
    },
  }),
  () => ({
    fault: "wrong-row",
    title: "Off-by-one return (Right bank)",
    c: {
      power: false,
      ohms: 330,
      resistor: ["H1", "H3"],
      led: ["F3", "F4"],
      wires: [
        ["+", "J1"],
        ["-", "J6"],
      ],
    },
  }),
  () => ({
    fault: "overcurrent",
    title: "Unlimited LED (move +5 V to row 2)",
    c: {
      power: false,
      ohms: 330,
      resistor: ["C2", "C4"],
      led: ["E4", "E5"],
      wires: [
        ["+", "A4"],
        ["-", "A5"],
      ],
    },
  }),
  () => ({
    fault: "bypassed-resistor",
    title: "Resistor path only (move GND to row 5)",
    c: {
      power: false,
      ohms: 330,
      resistor: ["C2", "C4"],
      led: ["E4", "E5"],
      wires: [
        ["+", "A2"],
        ["-", "A4"],
      ],
    },
  }),
];

let challengeIndex = 0;

export function nextChallenge(step?: number): BenchChallenge {
  const idx = step !== undefined ? Math.abs(step) % challengePool.length : challengeIndex++ % challengePool.length;
  return challengePool[idx]();
}
