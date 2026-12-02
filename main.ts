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
  type PanMaterial,
  type PotSettings,
  type RecipeState,
  type StageDef,
  type StageMedium,
  type UnitSystem,
  airDensityRatio,
  boilingPointC,
  btuToW,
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
  pressureSteamAtAltitudeC,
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
  state: RecipeState;
  result: Result;
}

const COMPARE_COLORS = ["#2d6a4f", "#b55429", "#475b6d", "#8b5470"];
let nextCompareId = 1;
let comparisons: ComparedRun[] = [];
let compareSynced = false;
let hoverPos: { xMm: number; zMm: number } | null = null;
let autoRunTimer = 0;
let units: UnitSystem = "metric";
let exposure: number[][] = [];
let result: Result,
  worker: Worker,
  optWorker: Worker | null = null,
  timer: number,
  frame = 0;

function scheduleRun() {
  setSolving(true);
  clearTimeout(autoRunTimer);
  autoRunTimer = window.setTimeout(() => run(), 240);
}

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
      imp ? 0.8 : 20,
      imp ? 6.5 : 160,
    ) +
    numberBox(
      `Length (${lenUnit})`,
      "length",
      roundDisplay(imp ? mmToIn(lengthMm) : lengthMm, imp ? 2 : 1),
      imp ? 1 : 25,
      imp ? 8 : 200,
    ) +
    numberBox(
      `Yolk radius (${lenUnit})`,
      "yolk",
      roundDisplay(imp ? mmToIn(yolkMm) : yolkMm, imp ? 2 : 1),
      imp ? 0.12 : 3,
      imp ? 2.5 : 60,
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
  const altM = readAltitudeMeters();
  const boilC = boilingPointC(altM);
  if (Math.abs(altM) < 15) {
    el("boil-readout").textContent =
      "Local boiling point: " + fmtTemp(boilC, units, 1) + " (sea level)";
  } else {
    const pctAir = Math.round(airDensityRatio(altM) * 100);
    const pressC = pressureSteamAtAltitudeC(117, altM);
    el("boil-readout").textContent =
      `Local boil: ${fmtTemp(boilC, units, 1)} · Air density: ${pctAir}% · High-pressure steam: ${fmtTemp(pressC, units, 1)}`;
  }
}

function populateStaticSelects() {
  const regSel = select("regime");
  regSel.replaceChildren(
    ...DEFAULT_REGIMES.map((r) => new Option(r.name)),
  );
  const eggSel = select("egg-preset");
  eggSel.replaceChildren(
    ...[...EGG_PRESETS.slice(1), EGG_PRESETS[0]].map(
      (p) => new Option(p.label, p.id),
    ),
  );
}

function updateRegimeLabels() {
  const sel = select("regime");
  DEFAULT_REGIMES.forEach((r, idx) => {
    const opt = sel.options[idx];
    if (!opt || !r.showTemp) return;
    const c = r.stages[0].temperature;
    const disp =
      units === "imperial"
        ? `${Math.round(toDisplayTemp(c, units))} °F`
        : `${Math.round(c)} °C`;
    opt.textContent = `${r.name} (${disp})`;
  });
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
    stageEditor(
      s.temperature,
      s.minutes,
      s.medium ?? "water",
      idx,
      canRemove,
      s.h,
      s.rh,
      s.preheatMinutes,
    ),
  );
  el("add").hidden = false;
}

function stageEditor(
  tempC: number,
  minutes: number,
  medium: StageMedium = "water",
  idx = el("stages").childElementCount,
  canRemove = false,
  airH?: number,
  combiRh?: number,
  preheatMin?: number,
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
      `<option value="oven"${medium === "oven" ? " selected" : ""}>Conventional oven (still air)</option>` +
      `<option value="combi"${medium === "combi" ? " selected" : ""}>Combi / steam oven</option>` +
      `<option value="oil"${medium === "oil" ? " selected" : ""}>Oil bath / confit</option>` +
      `<option value="air"${medium === "air" ? " selected" : ""}>Air cool (carryover)</option>` +
      `<option value="tap"${medium === "tap" ? " selected" : ""}>Running tap (12 °C / 54 °F)</option>` +
      `<option value="ice"${medium === "ice" ? " selected" : ""}>Ice bath (0 °C / 32 °F)</option>` +
      `</select></label>`
    : "";
  const extraInputs =
    (medium === "airFryer" || medium === "combi"
      ? numberBox(
          "Airflow h (W/m²·K · 15 oven, 28 basket, 60 high-vel)",
          "h" + idx,
          Math.round(airH ?? (medium === "combi" ? 30 : 28)),
          5,
          150,
          "1",
          "span-2",
        )
      : "") +
    (medium === "combi"
      ? numberBox(
          "Steam humidity (% RH)",
          "rh" + idx,
          Math.round(combiRh ?? 100),
          0,
          100,
          "5",
        )
      : "") +
    (medium === "oven" || medium === "airFryer" || medium === "combi"
      ? numberBox(
          "Preheat ramp (min · 0 = hot)",
          "pre" + idx,
          roundDisplay(preheatMin ?? 0, 1),
          0,
          30,
          "0.5",
          medium === "combi" ? "" : "span-2",
        )
      : "");
  group.innerHTML =
    "<legend>Stage " +
    (idx + 1) +
    "</legend>" +
    numberBox(
      `Temp (${imp ? "°F" : "°C"})`,
      "t" + idx,
      roundDisplay(toDisplayTemp(tempC, units), imp ? 0 : 1),
      imp ? 32 : 0,
      imp ? 500 : 260,
    ) +
    numberBox("Time (min)", "m" + idx, roundDisplay(minutes, 2), 0.05, 240) +
    mediumSelect +
    extraInputs;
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
        oven: 163,
        combi: 65,
        oil: 140,
      };
      const nextMed = medEl.value as StageMedium;
      const nextC = defaults[nextMed];
      if (nextC !== undefined) {
        input("t" + idx).value = String(
          roundDisplay(toDisplayTemp(nextC, units), 1),
        );
      }
      const needsExtra = (m: StageMedium) =>
        m === "airFryer" || m === "oven" || m === "combi";
      if (needsExtra(medium) !== needsExtra(nextMed) || medium !== nextMed) {
        const updated = readStagesC();
        renderStages(updated);
      }
      scheduleRun();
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
      scheduleRun();
    };
    group.append(remove);
  }
}

function readStagesC(): StageDef[] {
  const list: StageDef[] = [];
  for (let i = 0; i < el("stages").childElementCount; i++) {
    const medEl = document.getElementById("med" + i) as HTMLSelectElement | null;
    const hEl = document.getElementById("h" + i) as HTMLInputElement | null;
    const rhEl = document.getElementById("rh" + i) as HTMLInputElement | null;
    const preEl = document.getElementById("pre" + i) as HTMLInputElement | null;
    const hVal = hEl ? Number(hEl.value) : undefined;
    const rhVal = rhEl ? Number(rhEl.value) : undefined;
    const preVal = preEl ? Number(preEl.value) : undefined;
    list.push({
      temperature: fromDisplayTemp(numVal("t" + i), units),
      minutes: numVal("m" + i),
      medium: (medEl?.value as StageMedium) || "water",
      ...(hVal && Number.isFinite(hVal) ? { h: hVal } : {}),
      ...(rhVal !== undefined && Number.isFinite(rhVal) ? { rh: rhVal } : {}),
      ...(preVal && Number.isFinite(preVal) && preVal > 0
        ? { preheatMinutes: preVal }
        : {}),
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
    realisticGeometry: sw("egg-realistic").checked,
    eggAgeDays: Number(select("egg-age").value) || 0,
  };
}

function applyState(s: RecipeState) {
  units = s.units;
  syncUnitButtons();
  select("regime").selectedIndex = s.regime;
  renderStages(s.stages);
  input("cycles").value = String(s.cycles);
  select("scale").value = s.scale;
  renderGeometryFields(s.width, s.length, s.yolk, s.initial);
  sw("egg-realistic").checked = s.realisticGeometry;
  select("egg-age").value = String(
    s.eggAgeDays >= 16 ? 21 : s.eggAgeDays >= 5 ? 10 : 0,
  );
  renderPotFields(s.pot, s.altitude);
  updateRegimeLabels();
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
    renderStageTrack();
    updateLegend();
    draw();
  }
  if (comparisons.length) renderComparisons();
}

let potFromPreset = false;

function loadPreset() {
  const k = select("regime").selectedIndex;
  const def = DEFAULT_REGIMES[k] ?? DEFAULT_REGIMES[0];
  renderStages(def.stages.map((s) => ({ ...s })));
  input("cycles").value = String(def.cycles);
  if (def.potPatch) {
    potFromPreset = true;
    renderPotFields({ ...DEFAULT_POT, ...def.potPatch }, readAltitudeMeters());
  } else if (potFromPreset) {
    potFromPreset = false;
    renderPotFields({ ...DEFAULT_POT }, readAltitudeMeters());
  }
}

el("unit-metric").addEventListener("click", () => switchUnits("metric"));
el("unit-imperial").addEventListener("click", () => switchUnits("imperial"));
sw("pot-enabled").addEventListener("change", () => {
  potFromPreset = false;
  updatePotEnabledUI();
});

select("vessel-preset").onchange = () => {
  const preset = VESSEL_PRESETS.find(
    (p) => p.id === select("vessel-preset").value,
  );
  if (!preset) return;
  potFromPreset = false;
  const s = readState();
  const nextPot: PotSettings = { ...s.pot, ...preset.patch, enabled: true };
  renderPotFields(nextPot, s.altitude);
  scheduleRun();
};

select("egg-preset").onchange = () => {
  const preset = EGG_PRESETS.find((p) => p.id === select("egg-preset").value);
  if (!preset) return;
  const initialC = fromDisplayTemp(numVal("initial"), units);
  renderGeometryFields(preset.width, preset.length, preset.yolk, initialC);
  scheduleRun();
};

el("temp-fridge").onclick = () => {
  input("initial").value = String(roundDisplay(toDisplayTemp(4, units), 1));
  scheduleRun();
};
el("temp-room").onclick = () => {
  input("initial").value = String(roundDisplay(toDisplayTemp(20, units), 1));
  scheduleRun();
};

select("regime").onchange = () => {
  loadPreset();
  scheduleRun();
};
el("add").onclick = () => {
  const list = readStagesC();
  select("regime").selectedIndex = CUSTOM_REGIME;
  list.push({ temperature: 65, minutes: 5, medium: "water" });
  renderStages(list);
  scheduleRun();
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
  const gridEl = el("compare-grid");
  gridEl.replaceChildren();
  const q = select("field").value as Field;
  const activeTime = result ? result.times[frame] : 0;
  const pendingCanvases: { cv: HTMLCanvasElement; r: Result; fIdx: number }[] =
    [];
  for (const item of comparisons) {
    const r = item.result;
    let fIdx = r.times.length - 1;
    if (compareSynced) {
      fIdx = r.times.findIndex((t) => t >= activeTime);
      if (fIdx < 0) fIdx = r.times.length - 1;
    }
    const [yolkMean, albumenMean] = r.phaseDegree[fIdx];
    const [ovalbumin, ovotransferrin] = r.whiteProteins[fIdx];
    const yolkHardening = r.yolkHardening[fIdx];
    const tex = predictTexture({
      yolkCenter: r.degree[fIdx][0],
      yolkMean,
      yolkHardening,
      albumenMean,
      ovalbumin,
      ovotransferrin,
      propertyScale: r.propertyScale,
    });
    const peakC = Math.max(...r.temperature.map((row) => row[0]));
    const currC = r.temperature[fIdx][0];
    const salm = r.pasteurization[fIdx][0];
    const gr = (r.greenRing[fIdx] ?? 0) * 100;
    const minBath = Math.min(...r.bath);
    const totalMin = (r.times.at(-1)! / 60).toFixed(1) + " min";
    const cardEl = document.createElement("div");
    cardEl.className = "compare-item";
    cardEl.innerHTML =
      `<div class="compare-item-head">` +
      `<div class="compare-item-title"><i class="compare-dot" style="background:${item.color}"></i><span title="${item.label}">${item.label}</span></div>` +
      `<div class="compare-item-actions">` +
      `<button type="button" class="cmp-load">Load</button>` +
      `<button type="button" class="compare-rm" aria-label="Remove">×</button>` +
      `</div></div>` +
      `<div class="compare-stage"><canvas></canvas></div>` +
      `<div class="compare-stats">` +
      `<div>Yolk: <strong>${tex.yolk.state}</strong> (${fmtForce(tex.yolk.hardnessN, units)})</div>` +
      `<div>Albumen: <strong>${tex.albumen.state}</strong> (${fmtForce(tex.albumen.hardnessN, units)})</div>` +
      `<div>Center: <strong>${fmtTemp(currC, units, 1)}</strong> · Peak ${fmtTemp(peakC, units, 0)}</div>` +
      `<div>Time: <strong>${totalMin}</strong> · Safety: <strong>${salm >= 5 ? "≥ 5-log" : fmtLog(salm)}</strong></div>` +
      `</div>` +
      `<details class="compare-details"><summary>Details</summary>` +
      `<div class="compare-breakdown">` +
      `<div><span>Yolk gelation</span><strong>${(100 * yolkMean).toFixed(1)}%</strong></div>` +
      `<div><span>Albumen gelation</span><strong>${(100 * albumenMean).toFixed(1)}%</strong></div>` +
      `<div><span>Ovotransferrin</span><strong>${(100 * ovotransferrin).toFixed(1)}%</strong></div>` +
      `<div><span>Ovalbumin</span><strong>${(100 * ovalbumin).toFixed(1)}%</strong></div>` +
      `<div><span>Yolk hardening</span><strong>${(100 * yolkHardening).toFixed(1)}%</strong></div>` +
      `<div><span>Green-ring risk</span><strong>${gr.toFixed(0)}%</strong></div>` +
      `<div><span>Min surroundings</span><strong>${fmtTemp(minBath, units, 1)}</strong></div>` +
      `</div></details>`;
    cardEl.querySelector(".compare-rm")!.addEventListener("click", () => {
      comparisons = comparisons.filter((c) => c.id !== item.id);
      renderComparisons();
      draw();
    });
    cardEl.querySelector(".cmp-load")!.addEventListener("click", () => {
      applyState(item.state);
      run();
    });
    gridEl.append(cardEl);
    pendingCanvases.push({
      cv: cardEl.querySelector("canvas") as HTMLCanvasElement,
      r,
      fIdx,
    });
  }
  // Render canvases only after all cards are mounted in the 2-column grid so
  // every canvas measures its final laid-out width and preserves 1:1 egg aspect ratio.
  for (const { cv, r, fIdx } of pendingCanvases) {
    renderEggToCanvas(cv, r, fIdx, q, false);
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
    state: readState(),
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

el("compare-final").addEventListener("click", () => {
  compareSynced = false;
  m3btn("compare-final").selected = true;
  m3btn("compare-synced").selected = false;
  renderComparisons();
});
el("compare-synced").addEventListener("click", () => {
  compareSynced = true;
  m3btn("compare-final").selected = false;
  m3btn("compare-synced").selected = true;
  renderComparisons();
});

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
        realisticGeometry: s.realisticGeometry,
        eggAgeDays: s.eggAgeDays,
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
      '<span><i style="background:#26332c;border-top:1px dashed #26332c"></i>Surroundings</span>',
    );
  }
  for (const item of comparisons) {
    items.push(
      `<span><i style="background:${item.color}"></i>${item.label} (dashed)</span>`,
    );
  }
  el("legend").innerHTML = items.join("");
}

let solvingStartedAt = 0;
let solvingClearTimer = 0;

let activeStages: Stage[] = [];

function stageColor(st: Stage): string {
  const m = st.medium ?? "water";
  if (m === "ice") return "#4a7da6";
  if (m === "tap") return "#588cb0";
  if (m === "air") return "#7e968c";
  if (m === "pressure" || m === "pressureRelease") return "#a8442a";
  if (m === "airFryer" || m === "oven") return "#c4632b";
  if (m === "combi" || m === "steam") return "#b85d38";
  if (m === "oil") return "#b57c2a";
  if (st.temperature >= 85) return "#c25432";
  if (st.temperature >= 55) return "#c98936";
  return "#5c88a6";
}

function stageShortLabel(st: Stage): string {
  const m = st.medium ?? "water";
  const name: Record<StageMedium, string> = {
    water: "Water",
    coldStart: "Cold start",
    steam: "Steam",
    pressure: "Pressure",
    pressureRelease: "Release",
    airFryer: "Air fryer",
    oven: "Oven",
    combi: "Combi",
    oil: "Oil",
    air: "Air cool",
    tap: "Tap",
    ice: "Ice",
  };
  return `${name[m]} ${Math.round(toDisplayTemp(st.temperature, units))}°`;
}

function renderStageTrack() {
  const track = el("stage-track");
  track.replaceChildren();
  if (!result || !activeStages.length) return;
  const totalSec = activeStages.reduce((a, s) => a + s.seconds, 0) || 1;
  const simEnd = result.times.at(-1) || totalSec;
  let acc = 0;
  activeStages.forEach((st, idx) => {
    const startSec = acc;
    acc += st.seconds;
    const frac = st.seconds / totalSec;
    const seg = document.createElement("button");
    seg.type = "button";
    seg.className = "stage-seg";
    seg.style.flex = `${st.seconds} 1 0%`;
    seg.style.background = stageColor(st);
    const label = stageShortLabel(st);
    const mins = (st.seconds / 60).toFixed(st.seconds % 60 === 0 ? 0 : 1);
    seg.title = `Stage ${idx + 1}: ${label} (${mins} min)`;
    if (frac >= 0.14) seg.textContent = label;
    seg.dataset.start = String((startSec / totalSec) * simEnd);
    seg.dataset.end = String((acc / totalSec) * simEnd);
    seg.onclick = () => {
      stop();
      const targetT = Number(seg.dataset.start);
      const idxFrame = result.times.findIndex((t) => t >= targetT);
      frame = idxFrame >= 0 ? idxFrame : 0;
      draw();
      if (compareSynced && comparisons.length) renderComparisons();
    };
    track.append(seg);
  });
}

function updateActiveStageSeg() {
  if (!result) return;
  const t = result.times[frame];
  const segs = el("stage-track").children;
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i] as HTMLElement;
    const s0 = Number(seg.dataset.start);
    const s1 = Number(seg.dataset.end);
    const isLast = i === segs.length - 1;
    seg.classList.toggle("active", t >= s0 && (isLast ? t <= s1 + 1e-6 : t < s1));
  }
}

function setSolving(active: boolean) {
  const sheet = el("settings");
  clearTimeout(solvingClearTimer);
  if (active) {
    solvingStartedAt = performance.now();
    sheet.classList.add("is-solving");
  } else {
    const remaining = Math.max(0, 480 - (performance.now() - solvingStartedAt));
    if (remaining > 0) {
      solvingClearTimer = window.setTimeout(
        () => sheet.classList.remove("is-solving"),
        remaining,
      );
    } else {
      sheet.classList.remove("is-solving");
    }
  }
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
        h: st.h,
        rh: st.rh,
        preheatSeconds: st.preheatMinutes ? st.preheatMinutes * 60 : undefined,
      });
  if (2 * s.yolk >= Math.min(s.width, s.length)) {
    setSolving(false);
    el("status").textContent =
      "The yolk diameter must fit inside both egg dimensions.";
    return;
  }
  if (
    stages.reduce((acc, v) => acc + v.seconds, 0) > 14400 ||
    stages.length > 200
  ) {
    setSolving(false);
    el("status").textContent =
      "Use up to 4 hours and 200 stages per simulation.";
    return;
  }
  activeStages = stages;
  stop();
  worker?.terminate();
  worker = new Worker(new URL("./solver.ts", import.meta.url), {
    type: "module",
  });
  setSolving(true);
  el("status").textContent = "Updating simulation…";
  worker.onmessage = ({ data }) => {
    setSolving(false);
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
    renderStageTrack();
    updateLegend();
    draw();
  };
  worker.onerror = () => {
    setSolving(false);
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
    realisticGeometry: s.realisticGeometry,
    eggAgeDays: s.eggAgeDays,
  });
}

function canvasCtx(cv: HTMLCanvasElement) {
  const w = cv.clientWidth || cv.width,
    h = cv.clientHeight || cv.height,
    dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  const ctx = cv.getContext("2d")!;
  ctx.scale(dpr, dpr);
  return { ctx, w, h };
}

function context(id: string) {
  return canvasCtx(el<HTMLCanvasElement>(id));
}

function sampleEggField(
  r: Result,
  frameIdx: number,
  q: Field,
  xMm: number,
  zMm: number,
): number | null {
  const a = r.frames[frameIdx][q];
  const u = Math.abs(xMm) / (r.width / 2);
  if (r.fullMeridian) {
    const s = zMm / (r.length / 2);
    if (Math.abs(s) > 1) return null;
    const rMax = Math.sqrt(Math.max(0, 1 - s * s)) * (1 - 0.13 * s);
    if (u > rMax) return null;
  } else {
    const v = Math.abs(zMm) / (r.length / 2);
    if (u * u + v * v > 1) return null;
  }
  const gx = u * (r.nr - 1);
  const gy = r.fullMeridian
    ? ((zMm + r.length / 2) / r.length) * (r.nz - 1)
    : (Math.abs(zMm) / (r.length / 2)) * (r.nz - 1);
  const ix = Math.min(r.nr - 2, Math.max(0, Math.floor(gx)));
  const iy = Math.min(r.nz - 2, Math.max(0, Math.floor(gy)));
  const dx = gx - ix,
    dy = gy - iy;
  const pixelInYolk =
    q === "degree" && Math.hypot(Math.abs(xMm), zMm - r.yolkOffset) <= r.yolk;
  let sum = 0,
    weight = 0;
  for (let j = 0; j <= 1; j++)
    for (let i = 0; i <= 1; i++) {
      const n = a[(iy + j) * r.nr + ix + i],
        m = (i ? dx : 1 - dx) * (j ? dy : 1 - dy);
      if (q === "degree") {
        const nodeZ = r.fullMeridian
          ? -r.length / 2 + (r.length * (iy + j)) / (r.nz - 1)
          : ((r.length / 2) * (iy + j)) / (r.nz - 1);
        const nodeInYolk =
          Math.hypot(
            ((r.width / 2) * (ix + i)) / (r.nr - 1),
            nodeZ - r.yolkOffset,
          ) <= r.yolk;
        if (nodeInYolk !== pixelInYolk) continue;
      }
      if (Number.isFinite(n)) {
        sum += m * n;
        weight += m;
      }
    }
  if (!weight) {
    const nearestNode = a[Math.round(gy) * r.nr + Math.round(gx)];
    return Number.isFinite(nearestNode) ? nearestNode : r.bath[frameIdx];
  }
  return sum / weight;
}

function renderEggToCanvas(
  cv: HTMLCanvasElement,
  r: Result,
  frameIdx: number,
  q: Field,
  showLabels = true,
) {
  const { ctx, w, h } = canvasCtx(cv);
  const low = q === "degree" ? 0 : Math.min(...r.bath, r.temperature[0][0]),
    high = q === "degree" ? 1 : Math.max(...r.bath, r.temperature[0][0]);
  const padX = showLabels ? 90 : 20,
    padY = showLabels ? 44 : 18;
  const scale = Math.min((h - padY) / r.length, (w - padX) / r.width),
    rx = (r.width * scale) / 2,
    rz = (r.length * scale) / 2;
  const nx = Math.max(2, Math.ceil(2 * rx)),
    ny = Math.max(2, Math.ceil(2 * rz)),
    buf = document.createElement("canvas");
  buf.width = nx;
  buf.height = ny;
  const bc = buf.getContext("2d")!,
    img = bc.createImageData(nx, ny);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const xMm = (((x + 0.5) / nx) * 2 - 1) * (r.width / 2);
      // Canvas y goes downward; physical z goes upward (+length/2 at top).
      const zMm = (1 - ((y + 0.5) / ny) * 2) * (r.length / 2);
      const val = sampleEggField(r, frameIdx, q, xMm, zMm);
      if (val === null) continue;
      const p = Math.max(
          0,
          Math.min(4, (4 * (val - low)) / (high - low || 1)),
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
  if (r.fullMeridian) {
    for (let k = 0; k <= 120; k++) {
      const a = (k / 120) * Math.PI * 2;
      const s = Math.sin(a);
      const px = cx + rx * Math.cos(a) * (1 - 0.13 * s);
      const py = cy - rz * s;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else {
    ctx.ellipse(cx, cy, rx, rz, 0, 0, 2 * Math.PI);
  }
  ctx.stroke();
  const yolkCy = cy - r.yolkOffset * scale;
  ctx.beginPath();
  ctx.arc(cx, yolkCy, r.yolk * scale, 0, Math.PI * 2);
  ctx.stroke();
  if (r.fullMeridian && r.airCellZ > -r.length / 2) {
    const airY = cy - r.airCellZ * scale;
    const s = r.airCellZ / (r.length / 2);
    const halfW = rx * Math.sqrt(Math.max(0, 1 - s * s)) * (1 - 0.13 * s);
    // Visually shade and hatch the blunt-end air pocket inside the ovoid contour.
    ctx.save();
    ctx.beginPath();
    for (let k = 0; k <= 120; k++) {
      const a = (k / 120) * Math.PI * 2;
      const sa = Math.sin(a);
      const px = cx + rx * Math.cos(a) * (1 - 0.13 * sa);
      const py = cy - rz * sa;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.clip();
    ctx.beginPath();
    ctx.rect(cx - rx - 4, airY, 2 * rx + 8, cy + rz - airY + 4);
    ctx.clip();
    ctx.fillStyle = "rgba(250, 246, 238, 0.34)";
    ctx.fillRect(cx - rx - 4, airY, 2 * rx + 8, cy + rz - airY + 4);
    ctx.strokeStyle = "rgba(255, 250, 235, 0.38)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let dx = -rx * 2; dx <= rx * 2; dx += 6) {
      ctx.moveTo(cx + dx, airY);
      ctx.lineTo(cx + dx - 18, cy + rz + 4);
    }
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = "#fff7ccee";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - halfW, airY);
    ctx.lineTo(cx + halfW, airY);
    ctx.stroke();
    ctx.restore();
  }
  if (showLabels && hoverPos) {
    const hx = cx + hoverPos.xMm * scale;
    const hy = cy - hoverPos.zMm * scale;
    ctx.strokeStyle = "#ffffffcc";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(hx, hy, 4.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (showLabels && w > 355) {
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
      ctx.font = '12px "JetBrains Mono", monospace';
      ctx.textAlign = dir > 0 ? "left" : "right";
      ctx.fillText(name, x + dir * 48, y - 9);
    };
    label(cx - rx * 0.22, yolkCy + rz * 0.12, -1, "Yolk");
    label(cx + rx * 0.5, cy - rz * 0.52, 1, "Albumen");
    if (r.fullMeridian && r.airCellZ > -r.length / 2) {
      const airMidY = (cy - r.airCellZ * scale + (cy + rz)) * 0.5;
      label(cx + rx * 0.24, airMidY, 1, "Air cell");
    }
  }
  return { cx, cy, scale, low, high };
}

let lastEggGeom = { cx: 0, cy: 0, scale: 1 };

function slice() {
  const q = select("field").value as Field;
  const g = renderEggToCanvas(
    el<HTMLCanvasElement>("egg"),
    result,
    frame,
    q,
    true,
  );
  lastEggGeom = { cx: g.cx, cy: g.cy, scale: g.scale };
  el("minimum").textContent =
    q === "degree"
      ? "0"
      : Math.round(toDisplayTemp(g.low, units)) +
        (units === "imperial" ? "°F" : "°C");
  el("maximum").textContent =
    q === "degree"
      ? "1"
      : Math.round(toDisplayTemp(g.high, units)) +
        (units === "imperial" ? "°F" : "°C");
  updateHoverTooltip();
}

function updateHoverTooltip() {
  const tip = el("probe-tooltip");
  if (!result || !hoverPos) {
    tip.hidden = true;
    return;
  }
  const tVal = sampleEggField(
    result,
    frame,
    "temperature",
    hoverPos.xMm,
    hoverPos.zMm,
  );
  const xVal = sampleEggField(
    result,
    frame,
    "degree",
    hoverPos.xMm,
    hoverPos.zMm,
  );
  if (tVal === null || xVal === null) {
    tip.hidden = true;
    return;
  }
  const distYolk = Math.hypot(hoverPos.xMm, hoverPos.zMm - result.yolkOffset);
  const region =
    result.fullMeridian && hoverPos.zMm < result.airCellZ
      ? "Air cell"
      : distYolk <= result.yolk
        ? "Yolk"
        : "Albumen";
  tip.hidden = false;
  tip.textContent = `${region} (r=${fmtLength(distYolk, units)}) · ${fmtTemp(tVal, units, 1)} · X=${(xVal * 100).toFixed(0)}%`;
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
  const grPct = (result.greenRing[frame] ?? 0) * 100;
  el("green-ring").textContent =
    grPct < 1 ? "Low (<1%)" : grPct.toFixed(0) + "%";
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
  updateActiveStageSeg();
  updateLegend();
  slice();
  chart();
}

el("settings").onsubmit = (e) => {
  e.preventDefault();
  clearTimeout(autoRunTimer);
  run();
};
// Auto-update simulation in the background worker whenever any setup control changes.
el("settings").addEventListener("input", scheduleRun);
el("settings").addEventListener("change", scheduleRun);

const eggCanvas = el<HTMLCanvasElement>("egg");
eggCanvas.addEventListener("pointermove", (e) => {
  if (!result) return;
  const rect = eggCanvas.getBoundingClientRect();
  const x = e.clientX - rect.left,
    y = e.clientY - rect.top;
  hoverPos = {
    xMm: (x - lastEggGeom.cx) / lastEggGeom.scale,
    zMm: (lastEggGeom.cy - y) / lastEggGeom.scale,
  };
  slice();
});
eggCanvas.addEventListener("pointerleave", () => {
  hoverPos = null;
  slice();
});

el("time-slider").addEventListener("input", () => {
  stop();
  frame = Math.round(el<M3eSliderThumbElement>("time").value ?? 0);
  draw();
  if (compareSynced && comparisons.length) renderComparisons();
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
    if (compareSynced && comparisons.length) renderComparisons();
    if (frame === result.times.length - 1) stop();
    else frame++;
  }, 70);
});
select("field").onchange = () => {
  draw();
  if (comparisons.length) renderComparisons();
};
select("quantity").onchange = draw;
window.addEventListener("resize", () => {
  draw();
  if (comparisons.length) renderComparisons();
});

// Initialize static selects, then restore URL hash or default Large fridge ovoid in °C mode.
populateStaticSelects();
const fromHash = decodeRecipe(location.hash);
if (fromHash) {
  applyState(fromHash);
} else {
  select("egg-preset").value = "large";
  select("scale").value = "celsius";
  select("egg-age").value = "10";
  sw("egg-realistic").checked = true;
  renderGeometryFields(44, 58, 13.5, 4);
  renderPotFields({ ...DEFAULT_POT }, 0);
  loadPreset();
  updateRegimeLabels();
  updateExposureLabels();
}
run();
