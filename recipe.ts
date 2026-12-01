export type UnitSystem = "metric" | "imperial";
export type PanMaterial =
  | "stainless"
  | "castIron"
  | "aluminum"
  | "copper"
  | "enamel"
  | "polycarbonate";

export type StageMedium = "water" | "air" | "ice";
export type CooldownMode = "none" | "air5" | "air10" | "ice3" | "ice5";

export interface StageDef {
  temperature: number; // °C
  minutes: number;
  medium?: StageMedium;
}

export interface PotSettings {
  enabled: boolean;
  eggs: number;
  waterLiters: number;
  panMaterial: PanMaterial;
  panKg: number;
  heaterWatts: number;
  coldWaterLiters: number;
  refreshCold: boolean;
  circulated: boolean;
}

export interface RecipeState {
  regime: number;
  stages: StageDef[];
  cycles: number;
  cooldown: CooldownMode;
  width: number; // mm
  length: number; // mm
  yolk: number; // mm
  initial: number; // °C
  scale: "kelvin" | "celsius";
  altitude: number; // m
  units: UnitSystem;
  pot: PotSettings;
}

export const DEFAULT_POT: PotSettings = {
  enabled: false,
  eggs: 4,
  waterLiters: 1.5,
  panMaterial: "stainless",
  panKg: 1.2,
  heaterWatts: 1200,
  coldWaterLiters: 1.5,
  refreshCold: false,
  circulated: false,
};

export const VESSEL_PRESETS: {
  id: string;
  label: string;
  patch: Partial<PotSettings>;
}[] = [
  {
    id: "stovetop",
    label: "Stovetop saucepan (1.5 L · 1200 W)",
    patch: {
      waterLiters: 1.5,
      panMaterial: "stainless",
      panKg: 1.2,
      heaterWatts: 1200,
      circulated: false,
    },
  },
  {
    id: "dutchOven",
    label: "Cast-iron Dutch oven (3 L · 1200 W)",
    patch: {
      waterLiters: 3,
      panMaterial: "castIron",
      panKg: 4.5,
      heaterWatts: 1200,
      circulated: false,
    },
  },
  {
    id: "offHeat",
    label: "Off-heat passive pot (1.5 L · 0 W)",
    patch: {
      waterLiters: 1.5,
      panMaterial: "stainless",
      panKg: 1.2,
      heaterWatts: 0,
      circulated: false,
    },
  },
  {
    id: "svNano",
    label: "Sous vide · 750 W circulator (4 L)",
    patch: {
      waterLiters: 4,
      panMaterial: "polycarbonate",
      panKg: 0.8,
      heaterWatts: 750,
      circulated: true,
    },
  },
  {
    id: "svPro",
    label: "Sous vide · 1100 W circulator (6 L)",
    patch: {
      waterLiters: 6,
      panMaterial: "polycarbonate",
      panKg: 1.0,
      heaterWatts: 1100,
      circulated: true,
    },
  },
  {
    id: "svCommercial",
    label: "Sous vide · 1500 W bath (10 L)",
    patch: {
      waterLiters: 10,
      panMaterial: "polycarbonate",
      panKg: 1.5,
      heaterWatts: 1500,
      circulated: true,
    },
  },
];

export const EGG_PRESETS = [
  { id: "paper", label: "Paper (95 g)", width: 50, length: 70, yolk: 15 },
  { id: "small", label: "Small (45 g)", width: 40, length: 53, yolk: 12.5 },
  { id: "medium", label: "Medium (55 g)", width: 42, length: 56, yolk: 13 },
  { id: "large", label: "Large (60 g)", width: 44, length: 58, yolk: 13.5 },
  { id: "xl", label: "XL (70 g)", width: 46, length: 62, yolk: 14.5 },
] as const;

export const PAN_MATERIALS: { id: PanMaterial; label: string }[] = [
  { id: "stainless", label: "Stainless steel" },
  { id: "castIron", label: "Cast iron" },
  { id: "aluminum", label: "Aluminum" },
  { id: "copper", label: "Copper" },
  { id: "enamel", label: "Enameled steel" },
  { id: "polycarbonate", label: "Polycarbonate tub" },
];

const PAN_LIST: PanMaterial[] = PAN_MATERIALS.map((p) => p.id);
const MEDIA_LIST: StageMedium[] = ["water", "air", "ice"];
const COOLDOWN_LIST: CooldownMode[] = ["none", "air5", "air10", "ice3", "ice5"];

export function cooldownStage(mode: CooldownMode): StageDef | null {
  switch (mode) {
    case "air5":
      return { temperature: 20, minutes: 5, medium: "air" };
    case "air10":
      return { temperature: 20, minutes: 10, medium: "air" };
    case "ice3":
      return { temperature: 0, minutes: 3, medium: "ice" };
    case "ice5":
      return { temperature: 0, minutes: 5, medium: "ice" };
    default:
      return null;
  }
}

// Unit conversions (internal canonical units are metric/SI)
export const cToF = (c: number) => (c * 9) / 5 + 32;
export const fToC = (f: number) => ((f - 32) * 5) / 9;
export const mmToIn = (mm: number) => mm / 25.4;
export const inToMm = (inch: number) => inch * 25.4;
export const lToQt = (l: number) => l * 1.0566882;
export const qtToL = (qt: number) => qt / 1.0566882;
export const kgToLb = (kg: number) => kg * 2.2046226;
export const lbToKg = (lb: number) => lb / 2.2046226;
export const wToBtu = (w: number) => w * 3.4121416;
export const btuToW = (btu: number) => btu / 3.4121416;
export const mToFt = (m: number) => m * 3.2808399;
export const ftToM = (ft: number) => ft / 3.2808399;
export const nToLbf = (n: number) => n * 0.2248089;

export function toDisplayTemp(c: number, units: UnitSystem): number {
  return units === "imperial" ? cToF(c) : c;
}
export function fromDisplayTemp(v: number, units: UnitSystem): number {
  return units === "imperial" ? fToC(v) : v;
}
export function fmtTemp(c: number, units: UnitSystem, digits = 1): string {
  return (
    toDisplayTemp(c, units).toFixed(digits) +
    (units === "imperial" ? " °F" : " °C")
  );
}
export function fmtLength(mm: number, units: UnitSystem): string {
  return units === "imperial"
    ? mmToIn(mm).toFixed(2) + " in"
    : Number(mm.toFixed(1)) + " mm";
}
export function fmtForce(n: number, units: UnitSystem): string {
  return units === "imperial"
    ? nToLbf(n).toFixed(2) + " lbf"
    : n.toFixed(1) + " N";
}

export function boilingPointC(altitudeMeters: number): number {
  const z = Math.max(-500, Math.min(6000, altitudeMeters));
  const pressureRatio = Math.pow(1 - 2.25577e-5 * z, 5.25588);
  const invT = 1 / 373.15 - (8.314462618 / 40650) * Math.log(pressureRatio);
  return 1 / invT - 273.15;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(b64: string): string {
  const padded = b64.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(padded);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// Compact positional JSON tuple -> base64url hash (#r=...)
// Format v1: [1, regime, stagesFlat, cycles, width, length, yolk, initial, scaleBit, altitude, unitsBit, potTuple?, extras?]
export function encodeRecipe(state: RecipeState): string {
  const stagesFlat: number[] = [];
  const mediaBits: number[] = [];
  let hasMedia = false;
  for (const s of state.stages) {
    stagesFlat.push(r2(s.temperature), r2(s.minutes));
    const m = Math.max(0, MEDIA_LIST.indexOf(s.medium ?? "water"));
    if (m > 0) hasMedia = true;
    mediaBits.push(m);
  }
  const tuple: unknown[] = [
    1,
    state.regime,
    stagesFlat,
    state.cycles,
    r2(state.width),
    r2(state.length),
    r2(state.yolk),
    r2(state.initial),
    state.scale === "celsius" ? 1 : 0,
    Math.round(state.altitude),
    state.units === "imperial" ? 1 : 0,
  ];
  const potTuple = state.pot.enabled
    ? [
        state.pot.eggs,
        r2(state.pot.waterLiters),
        Math.max(0, PAN_LIST.indexOf(state.pot.panMaterial)),
        r2(state.pot.panKg),
        Math.round(state.pot.heaterWatts),
        r2(state.pot.coldWaterLiters),
        state.pot.refreshCold ? 1 : 0,
        state.pot.circulated ? 1 : 0,
      ]
    : null;
  const cdIdx = Math.max(0, COOLDOWN_LIST.indexOf(state.cooldown));
  if (potTuple || cdIdx > 0 || hasMedia) {
    tuple.push(potTuple);
    if (cdIdx > 0 || hasMedia) {
      tuple.push([cdIdx, hasMedia ? mediaBits : null]);
    }
  }
  return "#r=" + toBase64Url(JSON.stringify(tuple));
}

export function decodeRecipe(hash: string): RecipeState | null {
  try {
    const match = hash.match(/#r=([A-Za-z0-9_-]+)/);
    if (!match) return null;
    const raw = JSON.parse(fromBase64Url(match[1]));
    if (!Array.isArray(raw) || raw[0] !== 1 || raw.length < 11) return null;
    const stagesFlat = raw[2];
    if (
      !Array.isArray(stagesFlat) ||
      stagesFlat.length < 2 ||
      stagesFlat.length % 2 !== 0
    )
      return null;
    const extras = Array.isArray(raw[12]) ? raw[12] : null;
    const mediaBits = extras && Array.isArray(extras[1]) ? extras[1] : null;
    const stages: StageDef[] = [];
    for (let i = 0; i < stagesFlat.length; i += 2) {
      const t = Number(stagesFlat[i]),
        m = Number(stagesFlat[i + 1]);
      if (!Number.isFinite(t) || !Number.isFinite(m) || m <= 0) return null;
      const med = mediaBits
        ? (MEDIA_LIST[Number(mediaBits[i / 2])] ?? "water")
        : "water";
      stages.push({ temperature: t, minutes: m, medium: med });
    }
    const p = Array.isArray(raw[11]) ? raw[11] : null;
    const pot: PotSettings = p
      ? {
          enabled: true,
          eggs: Math.max(1, Math.min(36, Number(p[0]) || 1)),
          waterLiters: Math.max(0.2, Number(p[1]) || 1.5),
          panMaterial: PAN_LIST[Number(p[2])] ?? "stainless",
          panKg: Math.max(0, Number(p[3]) || 1.2),
          heaterWatts: Math.max(0, Number(p[4]) || 0),
          coldWaterLiters: Math.max(0.2, Number(p[5]) || 1.5),
          refreshCold: Boolean(p[6]),
          circulated: Boolean(p[7]),
        }
      : { ...DEFAULT_POT };
    const cooldown: CooldownMode =
      extras && COOLDOWN_LIST[Number(extras[0])]
        ? COOLDOWN_LIST[Number(extras[0])]
        : "none";
    return {
      regime: Math.max(0, Math.min(5, Number(raw[1]) || 0)),
      stages,
      cycles: Math.max(1, Math.min(50, Number(raw[3]) || 1)),
      cooldown,
      width: Math.max(25, Math.min(90, Number(raw[4]) || 50)),
      length: Math.max(30, Math.min(110, Number(raw[5]) || 70)),
      yolk: Math.max(3, Math.min(40, Number(raw[6]) || 15)),
      initial: Math.max(0, Math.min(100, Number(raw[7]) || 20)),
      scale: raw[8] === 1 ? "celsius" : "kelvin",
      altitude: Math.max(-500, Math.min(6000, Number(raw[9]) || 0)),
      units: raw[10] === 1 ? "imperial" : "metric",
      pot,
    };
  } catch {
    return null;
  }
}
