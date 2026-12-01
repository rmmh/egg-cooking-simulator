import "@m3e/web/theme";
import "@m3e/web/button";
import "@m3e/web/icon-button";
import "@m3e/web/button-group";
import "@m3e/web/card";
import "@m3e/web/slider";
import "@m3e/web/progress-indicator";
import "@m3e/web/expansion-panel";
import "@m3e/web/switch";
import type { M3eButtonElement } from "@m3e/web/button";
import type { M3eIconButtonElement } from "@m3e/web/icon-button";
import type { M3eLinearProgressIndicatorElement } from "@m3e/web/progress-indicator";
import type { M3eSliderElement, M3eSliderThumbElement } from "@m3e/web/slider";
import type { M3eSwitchElement } from "@m3e/web/switch";
import { predictTexture } from "./texture";
import type {
  OptimizeResult,
  SolveResult as Result,
  StageConfig as Stage,
} from "./solver";
import {
  DEFAULT_POT,
  DEFAULT_REGIMES,
  EGG_PRESETS,
  PAN_MATERIALS,
  VESSEL_PRESETS,
  type CooldownMode,
  type PanMaterial,
  type PotSettings,
  type RecipeState,
  type StageDef,
  type StageMedium,
  type UnitSystem,
  boilingPointC,
  btuToW,
  cooldownStage,
  decodeRecipe,
  encodeRecipe,
  fmtForce,
  fmtLength,
  fmtTemp,
  fromDisplayTemp,
  ftToM,
  inToMm,
  kgToLb,
  lToQt,
  lbToKg,
  mToFt,
  mmToIn,
  qtToL,
  toDisplayTemp,
  wToBtu,
} from "./recipe";

type Field = "temperature" | "degree";
type History = Field | "rate";

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const sw = (id: string) => el<M3eSwitchElement>(id);
const m3btn = (id: string) => el<M3eButtonElement>(id);
const select = (id: string) => el<HTMLSelectElement>(id);
const numVal = (id: string) => Number(input(id).value);

const colors = [
  "#3d546c",
  "#715a86",
  "#8b5470",
  "#a95950",
  "#cb6e3e",
  "#d89a37",
  "#807338",
  "#3e6c56",
];
const palette = [
  [52, 75, 105],
  [121, 70, 108],
  [219, 85, 65],
  [255, 170, 89],
  [255, 241, 172],
];
const CUSTOM_REGIME = DEFAULT_REGIMES.length - 1;

interface ComparedRun {
  id: number;
  label: string;
  color: string;
  result: Result;
}

const COMPARE_COLORS = ["#2d6a4f", "#b55429", "#475b6d", "#8b5470"];
let nextCompareId = 1;
let comparisons: ComparedRun[] = [];
let units: UnitSystem = "metric";
let exposure: number[][] = [];
let result: Result,
  worker: Worker,
  optWorker: Worker | null = null,
  timer: number,
  frame = 0;

function numberBox(
  name: string,
  id: string,
  n: number,
  min: number,
  max: number,
  step = "any",
  cls = "",
) {
  return (
    '<label class="' +
    cls +
    '">' +
    name +
    '<input required type="number" id="' +
    id +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    n +
    '"></label>'
  );
}

const roundDisplay = (v: number, digits = 2) =>
  Number(v.toFixed(digits));

function renderGeometryFields(
  widthMm: number,
  lengthMm: number,
  yolkMm: number,
  initialC: number,
) {
  const imp = units === "imperial";
  const lenUnit = imp ? "in" : "mm";
  const tempUnit = imp ? "°F" : "°C";
  el("geometry").innerHTML =
    numberBox(
      `Width (${lenUnit})`,
      "width",
      roundDisplay(imp ? mmToIn(widthMm) : widthMm, imp ? 2 : 1),
      imp ? 1 : 25,
      imp ? 3.6 : 90,
    ) +
    numberBox(
      `Length (${lenUnit})`,
      "length",
      roundDisplay(imp ? mmToIn(lengthMm) : lengthMm, imp ? 2 : 1),
      imp ? 1.2 : 30,
      imp ? 4.4 : 110,
    ) +
    numberBox(
      `Yolk radius (${lenUnit})`,
      "yolk",
      roundDisplay(imp ? mmToIn(yolkMm) : yolkMm, imp ? 2 : 1),
      imp ? 0.12 : 3,
      imp ? 1.6 : 40,
    ) +
    numberBox(
      `Initial temp. (${tempUnit})`,
      "initial",
      roundDisplay(toDisplayTemp(initialC, units), 1),
      imp ? 32 : 0,
      imp ? 212 : 100,
    );
  el("temp-fridge").textContent = imp ? "Fridge (39 °F)" : "Fridge (4 °C)";
  el("temp-room").textContent = imp ? "Room (68 °F)" : "Room (20 °C)";
}

function renderPotFields(pot: PotSettings, altitudeM: number) {
  const imp = units === "imperial";
  const volUnit = imp ? "qt" : "L";
  const massUnit = imp ? "lb" : "kg";
  const powerUnit = imp ? "BTU/h" : "W";
  const altUnit = imp ? "ft" : "m";
  const panOptions = PAN_MATERIALS.map(
    (m) =>
      `<option value="${m.id}"${m.id === pot.panMaterial ? " selected" : ""}>${m.label}</option>`,
  ).join("");
  el("pot-fields").innerHTML =
    numberBox("Eggs in batch", "pot-eggs", pot.eggs, 1, 36, "1") +
    numberBox(
      `Hot water (${volUnit})`,
      "pot-water",
      roundDisplay(imp ? lToQt(pot.waterLiters) : pot.waterLiters, 2),
      0.2,
      20,
    ) +
    `<label class="span-2">Pan material<select id="pot-material">${panOptions}</select></label>` +
    numberBox(
      `Pan weight (${massUnit})`,
      "pot-pan-mass",
      roundDisplay(imp ? kgToLb(pot.panKg) : pot.panKg, 2),
      0,
      15,
    ) +
    numberBox(
      `Heater (${powerUnit})`,
      "pot-heater",
      Math.round(imp ? wToBtu(pot.heaterWatts) : pot.heaterWatts),
      0,
      imp ? 20000 : 6000,
      "1",
    ) +
    numberBox(
      `Cold bowl (${volUnit})`,
      "pot-cold-water",
      roundDisplay(imp ? lToQt(pot.coldWaterLiters) : pot.coldWaterLiters, 2),
      0.2,
      20,
      "any",
      "span-2",
    );
  el("altitude-field").innerHTML = numberBox(
    `Elevation (${altUnit})`,
    "altitude",
    Math.round(imp ? mToFt(altitudeM) : altitudeM),
    imp ? -1500 : -500,
    imp ? 18000 : 5500,
    "1",
  );
  sw("pot-enabled").checked = pot.enabled;
  sw("pot-lid").checked = pot.lidOn;
  sw("pot-insulated").checked = pot.insulated;
  sw("pot-circulated").checked = pot.circulated;
  sw("pot-refresh-cold").checked = pot.refreshCold;
  updatePotEnabledUI();
  input("altitude").oninput = updateBoilReadout;
  updateBoilReadout();
}

function updatePotEnabledUI() {
  const on = sw("pot-enabled").checked;
  el("pot-fields").classList.toggle("disabled-fields", !on);
  el("vessel-preset-row").classList.toggle("disabled-fields", !on);
  el("lid-row").classList.toggle("disabled-fields", !on);
  el("insulated-row").classList.toggle("disabled-fields", !on);
  el("circulated-row").classList.toggle("disabled-fields", !on);
  el("refresh-cold-row").classList.toggle("disabled-fields", !on);
}

function readAltitudeMeters(): number {
  const raw = numVal("altitude") || 0;
  return units === "imperial" ? ftToM(raw) : raw;
}

function updateBoilReadout() {
  const boilC = boilingPointC(readAltitudeMeters());
  el("boil-readout").textContent =
    "Local boiling point: " + fmtTemp(boilC, units, 1);
}

function updateExposureLabels() {
  const sel = select("exposure-limit");
  for (const opt of sel.options) {
    const c = Number(opt.value);
    opt.textContent =
      units === "imperial" ? Math.round(toDisplayTemp(c, units)) + " °F" : c + " °C";
  }
  const label = sel.parentElement;
  if (label && label.firstChild) {
    label.firstChild.textContent =
      units === "imperial"
        ? "Reference temperature (°F)"
        : "Reference temperature (°C)";
  }
}

function renderStages(list: StageDef[]) {
  el("stages").replaceChildren();
  const canRemove = list.length > 1;
  list.forEach((s, idx) =>
    stageEditor(s.temperature, s.minutes, s.medium ?? "water", idx, canRemove),
  );
  el("add").hidden = false;
}

function stageEditor(
  tempC: number,
  minutes: number,
  medium: StageMedium = "water",
  idx = el("stages").childElementCount,
  canRemove = false,
) {
  const imp = units === "imperial";
  const group = document.createElement("fieldset");
  const showMedium =
    select("regime").selectedIndex === CUSTOM_REGIME || medium !== "water";
  const mediumSelect = showMedium
    ? `<label class="span-2">Medium<select id="med${idx}">` +
      `<option value="water"${medium === "water" ? " selected" : ""}>Water bath</option>` +
      `<option value="coldStart"${medium === "coldStart" ? " selected" : ""}>Cold-water start (ramp to boil)</option>` +
      `<option value="steam"${medium === "steam" ? " selected" : ""}>Steam (local boil)</option>` +
      `<option value="pressure"${medium === "pressure" ? " selected" : ""}>Pressure steam (come-up + hold)</option>` +
      `<option value="pressureRelease"${medium === "pressureRelease" ? " selected" : ""}>Natural pressure release</option>` +
      `<option value="airFryer"${medium === "airFryer" ? " selected" : ""}>Air fryer / convection oven</option>` +
      `<option value="air"${medium === "air" ? " selected" : ""}>Air cool (carryover)</option>` +
      `<option value="tap"${medium === "tap" ? " selected" : ""}>Running tap (12 °C / 54 °F)</option>` +
      `<option value="ice"${medium === "ice" ? " selected" : ""}>Ice bath (0 °C / 32 °F)</option>` +
      `</select></label>`
    : "";
  group.innerHTML =
    "<legend>Stage " +
    (idx + 1) +
    "</legend>" +
    numberBox(
      `Temp (${imp ? "°F" : "°C"})`,
      "t" + idx,
      roundDisplay(toDisplayTemp(tempC, units), 1),
      imp ? 32 : 0,
      imp ? 302 : 150,
    ) +
    numberBox("Time (min)", "m" + idx, roundDisplay(minutes, 2), 0.05, 180) +
    mediumSelect;
  el("stages").append(group);
  if (showMedium) {
    const medEl = select("med" + idx);
    medEl.onchange = () => {
      const defaults: Partial<Record<StageMedium, number>> = {
        ice: 0,
        tap: 12,
        air: 20,
        steam: boilingPointC(readAltitudeMeters()),
        coldStart: boilingPointC(readAltitudeMeters()),
        pressure: 117,
        pressureRelease: 117,
        airFryer: 130,
      };
      const nextC = defaults[medEl.value as StageMedium];
      if (nextC !== undefined) {
        input("t" + idx).value = String(
          roundDisplay(toDisplayTemp(nextC, units), 1),
        );
      }
    };
  }
  if (canRemove) {
    const remove = document.createElement("m3e-button");
    remove.type = "button";
    remove.variant = "text";
    remove.size = "extra-small";
    remove.textContent = "Remove stage";
    remove.onclick = () => {
      const rest = readStagesC().filter((_, i) => i !== idx);
      select("regime").selectedIndex = CUSTOM_REGIME;
      renderStages(rest);
    };
    group.append(remove);
  }
}

function readStagesC(): StageDef[] {
  const list: StageDef[] = [];
  for (let i = 0; i < el("stages").childElementCount; i++) {
    const medEl = document.getElementById("med" + i) as HTMLSelectElement | null;
    list.push({
      temperature: fromDisplayTemp(numVal("t" + i), units),
      minutes: numVal("m" + i),
      medium: (medEl?.value as StageMedium) || "water",
    });
  }
  return list;
}

function readState(): RecipeState {
  const imp = units === "imperial";
  return {
    regime: select("regime").selectedIndex,
    stages: readStagesC(),
    cycles: numVal("cycles"),
    cooldown: (select("cooldown").value as CooldownMode) || "none",
    width: imp ? inToMm(numVal("width")) : numVal("width"),
    length: imp ? inToMm(numVal("length")) : numVal("length"),
    yolk: imp ? inToMm(numVal("yolk")) : numVal("yolk"),
    initial: fromDisplayTemp(numVal("initial"), units),
    scale: select("scale").value === "celsius" ? "celsius" : "kelvin",
    altitude: readAltitudeMeters(),
    units,
    pot: {
      enabled: sw("pot-enabled").checked,
      eggs: numVal("pot-eggs"),
      waterLiters: imp ? qtToL(numVal("pot-water")) : numVal("pot-water"),
      panMaterial: select("pot-material").value as PanMaterial,
      panKg: imp ? lbToKg(numVal("pot-pan-mass")) : numVal("pot-pan-mass"),
      heaterWatts: imp ? btuToW(numVal("pot-heater")) : numVal("pot-heater"),
      coldWaterLiters: imp
        ? qtToL(numVal("pot-cold-water"))
        : numVal("pot-cold-water"),
      refreshCold: sw("pot-refresh-cold").checked,
      circulated: sw("pot-circulated").checked,
      lidOn: sw("pot-lid").checked,
      insulated: sw("pot-insulated").checked,
    },
  };
}

function applyState(s: RecipeState) {
  units = s.units;
  syncUnitButtons();
  select("regime").selectedIndex = s.regime;
  renderStages(s.stages);
  input("cycles").value = String(s.cycles);
  select("cooldown").value = s.cooldown;
  select("scale").value = s.scale;
  renderGeometryFields(s.width, s.length, s.yolk, s.initial);
  renderPotFields(s.pot, s.altitude);
  updateExposureLabels();
}

function syncUnitButtons() {
  m3btn("unit-metric").selected = units === "metric";
  m3btn("unit-imperial").selected = units === "imperial";
}

function switchUnits(next: UnitSystem) {
  if (next === units) return;
  const current = readState();
  current.units = next;
  applyState(current);
  if (result) {
    updateLegend();
    draw();
  }
}

function loadPreset() {
  const k = select("regime").selectedIndex;
  const def = DEFAULT_REGIMES[k] ?? DEFAULT_REGIMES[0];
  renderStages(def.stages.map((s) => ({ ...s })));
  input("cycles").value = String(def.cycles);
  select("scale").value = k >= 4 ? "kelvin" : "kelvin";
  if (def.potPatch) {
    const s = readState();
    renderPotFields({ ...s.pot, ...def.potPatch }, s.altitude);
  }
}

el("unit-metric").addEventListener("click", () => switchUnits("metric"));
el("unit-imperial").addEventListener("click", () => switchUnits("imperial"));
sw("pot-enabled").addEventListener("change", updatePotEnabledUI);

select("vessel-preset").onchange = () => {
  const preset = VESSEL_PRESETS.find(
    (p) => p.id === select("vessel-preset").value,
  );
  if (!preset) return;
  const s = readState();
  const nextPot: PotSettings = { ...s.pot, ...preset.patch, enabled: true };
  renderPotFields(nextPot, s.altitude);
  el("status").textContent = "Run to apply vessel & heater settings.";
};

select("egg-preset").onchange = () => {
  const preset = EGG_PRESETS.find((p) => p.id === select("egg-preset").value);
  if (!preset) return;
  const initialC = fromDisplayTemp(numVal("initial"), units);
  renderGeometryFields(preset.width, preset.length, preset.yolk, initialC);
  el("status").textContent = "Run to apply egg dimensions.";
};

el("temp-fridge").onclick = () => {
  input("initial").value = String(roundDisplay(toDisplayTemp(4, units), 1));
};
el("temp-room").onclick = () => {
  input("initial").value = String(roundDisplay(toDisplayTemp(20, units), 1));
};

select("regime").onchange = () => {
  loadPreset();
  el("status").textContent = "Run to apply this schedule.";
};
el("add").onclick = () => {
  const list = readStagesC();
  select("regime").selectedIndex = CUSTOM_REGIME;
  list.push({ temperature: 65, minutes: 5, medium: "water" });
  renderStages(list);
};

select("opt-style").onchange = () => {
  el("opt-eggs-row").hidden = select("opt-style").value !== "offHeat";
};

el("share-btn").onclick = async () => {
  const hash = encodeRecipe(readState());
  history.replaceState(null, "", hash);
  const url = location.href;
  const label = el("share-label");
  try {
    await navigator.clipboard.writeText(url);
    label.textContent = "Copied!";
  } catch {
    label.textContent = "Updated";
  }
  setTimeout(() => {
    label.textContent = "Share";
  }, 1800);
};

function currentRunLabel(): string {
  const s = readState();
  const base = DEFAULT_REGIMES[s.regime]?.name ?? "Custom";
  const mins = Math.round((result?.times.at(-1) ?? 0) / 60);
  const batch = s.pot.enabled ? ` · ${s.pot.eggs} eggs` : "";
  return `${base} (${mins}m${batch})`;
}

function renderComparisons() {
  const card = el("compare-card");
  card.hidden = comparisons.length === 0;
  const tbody = el("compare-body");
  tbody.replaceChildren();
  for (const item of comparisons) {
    const r = item.result;
    const [yolkMean, albumenMean] = r.phaseDegree.at(-1)!;
    const [ovalbumin, ovotransferrin] = r.whiteProteins.at(-1)!;
    const yolkHardening = r.yolkHardening.at(-1)!;
    const tex = predictTexture({
      yolkCenter: r.degree.at(-1)![0],
      yolkMean,
      yolkHardening,
      albumenMean,
      ovalbumin,
      ovotransferrin,
      propertyScale: r.propertyScale,
    });
    const peakC = Math.max(...r.temperature.map((row) => row[0]));
    const finalC = r.temperature.at(-1)![0];
    const salm = r.pasteurization.at(-1)![0];
    const mins = (r.times.at(-1)! / 60).toFixed(1) + " min";
    const tr = document.createElement("tr");
    tr.innerHTML =
      `<td><i class="compare-dot" style="background:${item.color}"></i>${item.label}</td>` +
      `<td>${mins}</td>` +
      `<td>${fmtTemp(finalC, units, 1)} <small>(peak ${fmtTemp(peakC, units, 0)})</small></td>` +
      `<td>${tex.yolk.state} · ${fmtForce(tex.yolk.hardnessN, units)}</td>` +
      `<td>${tex.albumen.state} · ${fmtForce(tex.albumen.hardnessN, units)}</td>` +
      `<td>${salm >= 5 ? "≥ 5-log" : fmtLog(salm)}</td>` +
      `<td><button type="button" class="compare-rm" aria-label="Remove">×</button></td>`;
    tr.querySelector("button")!.onclick = () => {
      comparisons = comparisons.filter((c) => c.id !== item.id);
      renderComparisons();
      draw();
    };
    tbody.append(tr);
  }
}

el("compare-add").onclick = () => {
  if (!result) return;
  if (comparisons.length >= 4) comparisons.shift();
  const color = COMPARE_COLORS[(nextCompareId - 1) % COMPARE_COLORS.length];
  comparisons.push({
    id: nextCompareId++,
    label: currentRunLabel(),
    color,
    result,
  });
  renderComparisons();
  draw();
};

el("compare-clear").onclick = () => {
  comparisons = [];
  renderComparisons();
  draw();
};

el("opt-run").onclick = () => {
  const s = readState();
  const style = select("opt-style").value;
  const optEggs = style === "offHeat" ? Math.max(1, numVal("opt-eggs") || 5) : s.pot.eggs;
  optWorker?.terminate();
  optWorker = new Worker(new URL("./solver.ts", import.meta.url), {
    type: "module",
  });
  el("status").textContent = "Searching for optimal schedule…";
  optWorker.onmessage = ({ data }) => {
    optWorker?.terminate();
    optWorker = null;
    if (data.error || !data.optimized) {
      el("status").textContent = data.error || "Optimization failed.";
      return;
    }
    const { stageDefs, cycles, potPatch, note } =
      data.optimized as OptimizeResult;
    select("regime").selectedIndex = CUSTOM_REGIME;
    renderStages(stageDefs);
    input("cycles").value = String(cycles);
    if (potPatch) {
      renderPotFields({ ...s.pot, ...potPatch }, s.altitude);
    }
    const optOut = el("opt-result");
    if (note) {
      optOut.hidden = false;
      optOut.textContent = note;
    } else {
      optOut.hidden = true;
    }
    run();
  };
  optWorker.postMessage({
    optimize: {
      targetYolk: select("opt-yolk").value,
      targetAlbumen: select("opt-albumen").value,
      style,
      baseConfig: {
        width: s.width,
        length: s.length,
        yolk: s.yolk,
        initial: s.initial,
        propertyScale: s.scale,
        altitude: s.altitude,
        pot: { ...s.pot, eggs: optEggs },
      },
    },
  });
};

function stop() {
  clearInterval(timer);
  timer = 0;
  const playBtn = el<M3eIconButtonElement>("play");
  playBtn.selected = false;
  playBtn.setAttribute("aria-label", "Play simulation");
}

function updateLegend() {
  if (!result) return;
  const items = result.distances.map(
    (d, i) =>
      '<span><i style="background:' +
      colors[i % colors.length] +
      '"></i>' +
      fmtLength(d, units) +
      "</span>",
  );
  if (sw("pot-enabled").checked) {
    items.push(
      '<span><i style="background:#26332c;border-top:1px dashed #26332c"></i>Bath</span>',
    );
  }
  for (const item of comparisons) {
    items.push(
      `<span><i style="background:${item.color}"></i>${item.label} (dashed)</span>`,
    );
  }
  el("legend").innerHTML = items.join("");
}

function run() {
  const s = readState();
  const stages: Stage[] = [];
  for (let n = 0; n < s.cycles; n++)
    for (const st of s.stages)
      stages.push({
        temperature: st.temperature,
        seconds: st.minutes * 60,
        medium: st.medium,
      });
  const cd = cooldownStage(s.cooldown);
  if (cd) {
    stages.push({
      temperature: cd.temperature,
      seconds: cd.minutes * 60,
      medium: cd.medium,
    });
  }
  if (2 * s.yolk >= Math.min(s.width, s.length)) {
    el("status").textContent =
      "The yolk diameter must fit inside both egg dimensions.";
    return;
  }
  if (
    stages.reduce((acc, v) => acc + v.seconds, 0) > 14400 ||
    stages.length > 200
  ) {
    el("status").textContent =
      "Use up to 4 hours and 200 stages per simulation.";
    return;
  }
  stop();
  worker?.terminate();
  worker = new Worker(new URL("./solver.ts", import.meta.url), {
    type: "module",
  });
  el("status").textContent = "Solving heat transfer and gelation…";
  worker.onmessage = ({ data }) => {
    if (data.error) {
      el("status").textContent = data.error;
      return;
    }
    result = data.result;
    updateExposure();
    frame = result.times.length - 1;
    el<M3eSliderElement>("time-slider").max = frame;
    el<M3eSliderThumbElement>("time").value = frame;
    el("status").textContent = "Simulation complete";
    updateLegend();
    draw();
  };
  worker.onerror = () => {
    el("status").textContent =
      "Solver could not start. Reload the page and try again.";
  };
  worker.postMessage({
    stages,
    width: s.width,
    length: s.length,
    yolk: s.yolk,
    initial: s.initial,
    propertyScale: s.scale,
    altitude: s.altitude,
    pot: s.pot,
  });
}

function context(id: string) {
  const cv = el<HTMLCanvasElement>(id),
    w = cv.clientWidth,
    h = cv.clientHeight,
    dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  const ctx = cv.getContext("2d")!;
  ctx.scale(dpr, dpr);
  return { ctx, w, h };
}

function slice() {
  const { ctx, w, h } = context("egg"),
    q = select("field").value as Field;
  const r = result,
    a = r.frames[frame][q],
    low = q === "degree" ? 0 : Math.min(...r.bath, r.temperature[0][0]),
    high = q === "degree" ? 1 : Math.max(...r.bath, r.temperature[0][0]);
  el("minimum").textContent =
    q === "degree"
      ? "0"
      : Math.round(toDisplayTemp(low, units)) + (units === "imperial" ? "°F" : "°C");
  el("maximum").textContent =
    q === "degree"
      ? "1"
      : Math.round(toDisplayTemp(high, units)) + (units === "imperial" ? "°F" : "°C");
  const scale = Math.min((h - 44) / r.length, (w - 90) / r.width),
    rx = (r.width * scale) / 2,
    rz = (r.length * scale) / 2;
  const nx = Math.ceil(2 * rx),
    ny = Math.ceil(2 * rz),
    buf = document.createElement("canvas");
  buf.width = nx;
  buf.height = ny;
  const bc = buf.getContext("2d")!,
    img = bc.createImageData(nx, ny);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const u = Math.abs(((x + 0.5) / nx) * 2 - 1),
        v = Math.abs(((y + 0.5) / ny) * 2 - 1);
      if (u * u + v * v > 1) continue;
      const gx = u * (r.nr - 1),
        gy = v * (r.nz - 1),
        ix = Math.floor(gx),
        iy = Math.floor(gy),
        dx = gx - ix,
        dy = gy - iy;
      const pixelInYolk =
        q === "degree" &&
        Math.hypot((u * r.width) / 2, (v * r.length) / 2) <= r.yolk;
      let sum = 0,
        weight = 0;
      for (let j = 0; j <= 1; j++)
        for (let i = 0; i <= 1; i++) {
          const n = a[(iy + j) * r.nr + ix + i],
            m = (i ? dx : 1 - dx) * (j ? dy : 1 - dy);
          if (q === "degree") {
            const nodeInYolk =
              Math.hypot(
                ((r.width / 2) * (ix + i)) / (r.nr - 1),
                ((r.length / 2) * (iy + j)) / (r.nz - 1),
              ) <= r.yolk;
            if (nodeInYolk !== pixelInYolk) continue;
          }
          if (Number.isFinite(n)) {
            sum += m * n;
            weight += m;
          }
        }
      if (!weight && q === "degree") {
        const nearestNode = a[Math.round(gy) * r.nr + Math.round(gx)];
        if (Number.isFinite(nearestNode)) {
          sum = nearestNode;
          weight = 1;
        }
      }
      const p = Math.max(
          0,
          Math.min(
            4,
            (4 * ((weight ? sum / weight : r.bath[frame]) - low)) /
              (high - low || 1),
          ),
        ),
        k = Math.min(3, Math.floor(p));
      const at = (y * nx + x) * 4;
      for (let c = 0; c < 3; c++)
        img.data[at + c] =
          palette[k][c] + (palette[k + 1][c] - palette[k][c]) * (p - k);
      img.data[at + 3] = 255;
    }
  bc.putImageData(img, 0, 0);
  const cx = w / 2,
    cy = h / 2;
  ctx.drawImage(buf, cx - rx, cy - rz, 2 * rx, 2 * rz);
  ctx.strokeStyle = "#fff7ccaa";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, rz, 0, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r.yolk * scale, 0, Math.PI * 2);
  ctx.stroke();
  if (w > 355) {
    const label = (x: number, y: number, dir: number, name: string) => {
      ctx.strokeStyle = "#f5f3df88";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dir * 24, y - 12);
      ctx.lineTo(x + dir * 45, y - 12);
      ctx.stroke();
      ctx.fillStyle = "#f8f6e8";
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "12px monospace";
      ctx.textAlign = dir > 0 ? "left" : "right";
      ctx.fillText(name, x + dir * 48, y - 9);
    };
    label(cx - rx * 0.22, cy + rz * 0.16, -1, "Yolk");
    label(cx + rx * 0.5, cy - rz * 0.55, 1, "Albumen");
  }
}

function chart() {
  const { ctx, w, h } = context("plot"),
    key = select("quantity").value as History,
    rows = result[key],
    times = result.times;
  const convertY = (v: number) =>
    key === "temperature" ? toDisplayTemp(v, units) : v;
  const rawMax =
    key === "degree"
      ? 1
      : Math.max(
          0.00001,
          ...rows.map((row) => Math.max(...row.map(convertY))),
          ...(key === "temperature" ? result.bath.map(convertY) : []),
        );
  const rawMin = key === "temperature" && units === "imperial" ? 32 : 0;
  const end = Math.max(
    times.at(-1)!,
    ...comparisons.map((c) => c.result.times.at(-1)!),
  );
  const x = (t: number) => 47 + (t / end) * (w - 65),
    y = (n: number) => h - 34 - ((n - rawMin) / (rawMax - rawMin || 1)) * (h - 50);
  ctx.font = '10px "JetBrains Mono", monospace';
  ctx.fillStyle = "#666f64";
  for (let i = 0; i <= 4; i++) {
    const val = rawMin + ((rawMax - rawMin) * i) / 4;
    ctx.strokeStyle = "#ebe5da";
    ctx.beginPath();
    ctx.moveTo(47, y(val));
    ctx.lineTo(w - 18, y(val));
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(
      key === "temperature"
        ? Math.round(val).toString()
        : Number(val.toPrecision(2)).toString(),
      41,
      y(val) + 3,
    );
    ctx.textAlign = "center";
    ctx.fillText(
      Number(((end * i) / 240).toFixed(1)).toString(),
      x((end * i) / 4),
      h - 19,
    );
  }
  ctx.fillText("Time (min)", w / 2, h - 4);
  if (comparisons.length) {
    ctx.save();
    ctx.setLineDash([5, 3]);
    ctx.lineWidth = 1.6;
    for (const item of comparisons) {
      ctx.strokeStyle = item.color;
      ctx.beginPath();
      item.result[key].forEach((row, i) => {
        const px = x(item.result.times[i]),
          py = y(convertY(row[0]));
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      });
      ctx.stroke();
    }
    ctx.restore();
  }
  result.distances.forEach((_, j) => {
    ctx.strokeStyle = colors[j % colors.length];
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    rows.forEach((row, i) => {
      if (i) ctx.lineTo(x(times[i]), y(convertY(row[j])));
      else ctx.moveTo(x(times[i]), y(convertY(row[j])));
    });
    ctx.stroke();
  });
  if (key === "temperature" && sw("pot-enabled").checked) {
    ctx.save();
    ctx.strokeStyle = "#26332c";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    result.bath.forEach((b, i) => {
      if (i) ctx.lineTo(x(times[i]), y(convertY(b)));
      else ctx.moveTo(x(times[i]), y(convertY(b)));
    });
    ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = "#273b39";
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(x(times[frame]), 12);
  ctx.lineTo(x(times[frame]), h - 34);
  ctx.stroke();
}

function updateExposure() {
  if (!result) return;
  const threshold = Number(select("exposure-limit").value);
  const probes = [0, result.distances.indexOf(result.yolk)];
  exposure = [[0, 0]];
  for (let i = 1; i < result.times.length; i++) {
    const dt = result.times[i] - result.times[i - 1];
    exposure.push(
      probes.map((probe, j) => {
        const start = result.temperature[i - 1][probe],
          end = result.temperature[i][probe];
        const low = Math.min(start, end),
          high = Math.max(start, end);
        let fraction = 0;
        if (low > threshold) fraction = 1;
        else if (high > threshold) fraction = (high - threshold) / (high - low);
        return exposure[i - 1][j] + fraction * dt;
      }),
    );
  }
}

select("exposure-limit").onchange = () => {
  updateExposure();
  draw();
};

function fmtLog(v: number): string {
  return v >= 15 ? "> 15 log" : v.toFixed(1) + " log";
}

function draw() {
  if (!result) return;
  const t = Math.round(result.times[frame]);
  el<M3eSliderThumbElement>("time").value = frame;
  el("clock").textContent =
    Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
  el("center").textContent = fmtTemp(result.temperature[frame][0], units);
  el("white").textContent = fmtTemp(result.temperature[frame].at(-2)!, units);
  el("bath").textContent = fmtTemp(result.bath[frame], units);
  el("core-exposure").textContent =
    (exposure[frame][0] / 60).toFixed(1) + " min";
  el("interface-exposure").textContent =
    (exposure[frame][1] / 60).toFixed(1) + " min";
  const [yolk, albumen] = result.phaseDegree[frame];
  for (const [id, mean] of [
    ["yolk", yolk],
    ["albumen", albumen],
  ] as const) {
    el<M3eLinearProgressIndicatorElement>(id + "-bar").value = mean;
    el(id + "-mean").textContent = (100 * mean).toFixed(1) + "%";
  }
  const [ovalbumin, ovotransferrin] = result.whiteProteins[frame];
  const yolkHardening = result.yolkHardening[frame];
  for (const [id, mean] of [
    ["ovt", ovotransferrin],
    ["oval", ovalbumin],
    ["yolk-hard", yolkHardening],
  ] as const) {
    el<M3eLinearProgressIndicatorElement>(id + "-bar").value = mean;
    el(id + "-mean").textContent = (100 * mean).toFixed(1) + "%";
  }
  const texture = predictTexture({
    yolkCenter: result.degree[frame][0],
    yolkMean: yolk,
    yolkHardening,
    albumenMean: albumen,
    ovalbumin,
    ovotransferrin,
    propertyScale: result.propertyScale,
  });
  for (const [phase, data] of [
    ["yolk", texture.yolk],
    ["albumen", texture.albumen],
  ] as const) {
    el(phase + "-texture").textContent = data.state;
    el(phase + "-closest").textContent = "Closest to " + data.closest;
    el(phase + "-hardness").textContent =
      "Est. TPA " + fmtForce(data.hardnessN, units);
    el(phase + "-detail").textContent = data.detail;
  }
  const [centerLog, surfLog] = result.pasteurization[frame];
  el("salm-center").textContent = fmtLog(centerLog);
  el("salm-surface").textContent = fmtLog(surfLog);
  const safetyEl = el("safety-status");
  if (centerLog >= 5) {
    safetyEl.textContent = "Pasteurized (≥ 5-log)";
    safetyEl.className = "safety-pill safe";
  } else {
    safetyEl.textContent = "Below 5-log target";
    safetyEl.className = "safety-pill caution";
  }
  const pinDelta = el("pin-delta");
  if (comparisons.length) {
    const base = comparisons[0];
    const dtCenter =
      result.temperature.at(-1)![0] - base.result.temperature.at(-1)![0];
    const dHard =
      (result.yolkHardening.at(-1)! - base.result.yolkHardening.at(-1)!) * 100;
    const dOval =
      (result.whiteProteins.at(-1)![0] - base.result.whiteProteins.at(-1)![0]) *
      100;
    const dTempDisp = units === "imperial" ? (dtCenter * 9) / 5 : dtCenter;
    const sign = (v: number) => (v >= 0 ? "+" : "");
    pinDelta.hidden = false;
    pinDelta.textContent = `vs. ${base.label}: center ${sign(dTempDisp)}${dTempDisp.toFixed(1)} ${units === "imperial" ? "°F" : "°C"} · yolk hardening ${sign(dHard)}${dHard.toFixed(0)}% · ovalbumin ${sign(dOval)}${dOval.toFixed(0)}%`;
    renderComparisons();
  } else {
    pinDelta.hidden = true;
  }
  const scaleNote = el("texture-scale-note");
  scaleNote.hidden = !texture.scaleNote;
  scaleNote.textContent = texture.scaleNote ?? "";
  const recEl = el("recovery-readout");
  if (sw("pot-enabled").checked) {
    const startTemp = result.bath[1] ?? result.bath[0];
    let minBath = startTemp;
    let dipped = false;
    let recoveredAt: number | null = null;
    for (let i = 2; i < result.times.length; i++) {
      const b = result.bath[i];
      if (b < minBath) minBath = b;
      if (b < startTemp - 0.25) dipped = true;
      if (dipped && b >= startTemp - 0.15 && recoveredAt === null) {
        recoveredAt = result.times[i];
      }
      // Stop tracking first-stage recovery if a stage switch drops bath >10 °C.
      if (Math.abs(b - result.bath[i - 1]) > 10) break;
    }
    recEl.hidden = false;
    recEl.textContent = dipped
      ? `First-stage dip: ${fmtTemp(minBath, units, 1)} · Recovery: ${recoveredAt !== null ? (recoveredAt / 60).toFixed(1) + " min" : "did not reach setpoint"}`
      : `Bath held within 0.25 °C of ${fmtTemp(startTemp, units, 1)}`;
  } else {
    recEl.hidden = true;
  }
  updateLegend();
  slice();
  chart();
}

el("settings").onsubmit = (e) => {
  e.preventDefault();
  run();
};
el("time-slider").addEventListener("input", () => {
  stop();
  frame = Math.round(el<M3eSliderThumbElement>("time").value ?? 0);
  draw();
});
el("play").addEventListener("change", () => {
  if (!result) return;
  const playBtn = el<M3eIconButtonElement>("play");
  if (!playBtn.selected) {
    stop();
    return;
  }
  if (frame === result.times.length - 1) frame = 0;
  playBtn.setAttribute("aria-label", "Pause simulation");
  timer = window.setInterval(() => {
    draw();
    if (frame === result.times.length - 1) stop();
    else frame++;
  }, 70);
});
select("field").onchange = draw;
select("quantity").onchange = draw;
window.addEventListener("resize", draw);

// Initialize from URL hash if present, otherwise default paper Periodic preset.
const fromHash = decodeRecipe(location.hash);
if (fromHash) {
  applyState(fromHash);
} else {
  renderGeometryFields(50, 70, 15, 20);
  renderPotFields({ ...DEFAULT_POT }, 0);
  loadPreset();
  updateExposureLabels();
}
run();
