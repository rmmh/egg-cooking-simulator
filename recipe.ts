export type UnitSystem = "metric" | "imperial";
export type PanMaterial =
  | "stainless"
  | "castIron"
  | "aluminum"
  | "copper"
  | "enamel"
  | "polycarbonate";

export type StageMedium =
  | "water"
  | "air"
  | "ice"
  | "steam"
  | "pressure"
  | "coldStart"
  | "airFryer"
  | "tap"
  | "pressureRelease"
  | "oven"
  | "combi"
  | "oil";
export type CooldownMode =
  | "none"
  | "air5"
  | "air10"
  | "ice3"
  | "ice5"
  | "tap3"
  | "tap5";

export interface StageDef {
  temperature: number; // °C
  minutes: number;
  medium?: StageMedium;
  h?: number; // W/(m^2 K), used for airFryer & combi stages
  rh?: number; // 0..100% relative humidity for combi/steam ovens
  preheatMinutes?: number; // cold-start ramp duration for oven/airFryer/combi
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
  lidOn: boolean;
  insulated: boolean;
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
  realisticGeometry: boolean;
  eggAgeDays: number;
}

export const DEFAULT_POT: PotSettings = {
  enabled: false,
  eggs: 5,
  waterLiters: 1.5,
  panMaterial: "stainless",
  panKg: 1.2,
  heaterWatts: 1200,
  coldWaterLiters: 1.5,
  refreshCold: false,
  circulated: false,
  lidOn: false,
  insulated: false,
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
    label: "Off-heat covered pot (1.5 L · 0 W)",
    patch: {
      waterLiters: 1.5,
      panMaterial: "stainless",
      panKg: 1.2,
      heaterWatts: 0,
      circulated: false,
      lidOn: true,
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
      lidOn: true,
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
      lidOn: true,
    },
  },
  {
    id: "thermos",
    label: "Insulated thermos / cooler (1 L · 0 W)",
    patch: {
      waterLiters: 1.0,
      panMaterial: "stainless",
      panKg: 0.4,
      heaterWatts: 0,
      circulated: false,
      lidOn: true,
      insulated: true,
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
      lidOn: true,
      insulated: false,
    },
  },
];

export const DEFAULT_REGIMES: {
  name: string;
  stages: StageDef[];
  cycles: number;
  potPatch?: Partial<PotSettings>;
}[] = [
  {
    name: "Periodic cooking",
    stages: [
      { temperature: 100, minutes: 2, medium: "water" },
      { temperature: 30, minutes: 2, medium: "water" },
    ],
    cycles: 8,
  },
  {
    name: "Hard-boiled",
    stages: [{ temperature: 100, minutes: 12, medium: "water" }],
    cycles: 1,
  },
  {
    name: "Soft-boiled",
    stages: [{ temperature: 100, minutes: 6, medium: "water" }],
    cycles: 1,
  },
  {
    name: "Sous vide",
    stages: [{ temperature: 65, minutes: 60, medium: "water" }],
    cycles: 1,
  },
  {
    name: "Steamed",
    stages: [{ temperature: 100, minutes: 8, medium: "steam" }],
    cycles: 1,
  },
  {
    name: "Pressure (5-5-5)",
    stages: [
      { temperature: 117, minutes: 5, medium: "pressure" },
      { temperature: 117, minutes: 5, medium: "pressureRelease" },
      { temperature: 0, minutes: 5, medium: "ice" },
    ],
    cycles: 1,
  },
  {
    name: "Cold-water start",
    stages: [
      { temperature: 100, minutes: 15, medium: "coldStart" },
      { temperature: 100, minutes: 10, medium: "water" },
    ],
    cycles: 1,
    potPatch: {
      enabled: true,
      heaterWatts: 0,
      lidOn: true,
      circulated: false,
      insulated: false,
    },
  },
  {
    name: "Off-heat steep",
    stages: [{ temperature: 100, minutes: 12, medium: "water" }],
    cycles: 1,
    potPatch: {
      enabled: true,
      heaterWatts: 0,
      lidOn: true,
      circulated: false,
      insulated: false,
    },
  },
  {
    name: "Thermos onsen",
    stages: [{ temperature: 100, minutes: 25, medium: "water" }],
    cycles: 1,
    potPatch: {
      enabled: true,
      eggs: 4,
      waterLiters: 1.0,
      panMaterial: "stainless",
      panKg: 0.4,
      heaterWatts: 0,
      lidOn: true,
      insulated: true,
      circulated: false,
    },
  },
  {
    name: "Air fryer (177 °C)",
    stages: [
      { temperature: 176.67, minutes: 12, medium: "airFryer" },
      { temperature: 21.11, minutes: 10, medium: "air" },
    ],
    cycles: 1,
  },
  {
    name: "Baked in oven (163 °C)",
    stages: [{ temperature: 162.78, minutes: 20, medium: "oven" }],
    cycles: 1,
  },
  {
    name: "Combi steam oven (65 °C)",
    stages: [{ temperature: 65, minutes: 45, medium: "combi", rh: 100, h: 30 }],
    cycles: 1,
  },
  {
    name: "Onsen tamago (68 °C)",
    stages: [{ temperature: 68, minutes: 30, medium: "water" }],
    cycles: 1,
  },
  {
    name: "Smoker / grill (110 °C)",
    stages: [{ temperature: 110, minutes: 45, medium: "airFryer", h: 18 }],
    cycles: 1,
  },
  {
    name: "Custom sequence",
    stages: [
      { temperature: 80, minutes: 5, medium: "water" },
      { temperature: 60, minutes: 10, medium: "water" },
    ],
    cycles: 1,
  },
];

export const EGG_PRESETS = [
  { id: "paper", label: "Paper (95 g)", width: 50, length: 70, yolk: 15 },
  { id: "quail", label: "Quail (10 g)", width: 25, length: 32, yolk: 8.5 },
  { id: "small", label: "Small (45 g)", width: 40, length: 53, yolk: 12.5 },
  { id: "medium", label: "Medium (55 g)", width: 42, length: 56, yolk: 13 },
  { id: "large", label: "Large (60 g)", width: 44, length: 58, yolk: 13.5 },
  { id: "xl", label: "XL (70 g)", width: 46, length: 62, yolk: 14.5 },
  { id: "duck", label: "Duck (75 g)", width: 47, length: 63, yolk: 16 },
  { id: "goose", label: "Goose (150 g)", width: 58, length: 85, yolk: 20 },
  { id: "ostrich", label: "Ostrich (1.4 kg)", width: 125, length: 155, yolk: 40 },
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
const MEDIA_LIST: StageMedium[] = [
  "water",
  "air",
  "ice",
  "steam",
  "pressure",
  "coldStart",
  "airFryer",
  "tap",
  "pressureRelease",
  "oven",
  "combi",
  "oil",
];
const COOLDOWN_LIST: CooldownMode[] = [
  "none",
  "air5",
  "air10",
  "ice3",
  "ice5",
  "tap3",
  "tap5",
];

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
    case "tap3":
      return { temperature: 12, minutes: 3, medium: "tap" };
    case "tap5":
      return { temperature: 12, minutes: 5, medium: "tap" };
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

export function airDensityRatio(altitudeMeters: number): number {
  const z = Math.max(-500, Math.min(6000, altitudeMeters));
  return Math.pow(1 - 2.25577e-5 * z, 5.25588);
}

export function boilingPointC(altitudeMeters: number): number {
  const pressureRatio = airDensityRatio(altitudeMeters);
  const invT = 1 / 373.15 - (8.314462618 / 40650) * Math.log(pressureRatio);
  return 1 / invT - 273.15;
}

export function pressureSteamAtAltitudeC(
  seaLevelC: number,
  altitudeMeters: number,
): number {
  if (altitudeMeters === 0 || seaLevelC <= 100) return seaLevelC;
  const pAtm = 101325 * airDensityRatio(altitudeMeters);
  const pSea =
    101325 * Math.exp((40650 / 8.314462618) * (1 / 373.15 - 1 / (seaLevelC + 273.15)));
  const pAbs = pAtm + Math.max(0, pSea - 101325);
  const invT = 1 / 373.15 - (8.314462618 / 40650) * Math.log(pAbs / 101325);
  return 1 / invT - 273.15;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64: string): Uint8Array {
  const padded = b64.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(padded);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const F_STAGES = 1 << 3;
const F_EGG = 1 << 4;
const F_INIT = 1 << 5;
const F_ALT = 1 << 6;
const F_POT = 1 << 7;

function stagesMatchDefault(
  regime: number,
  stages: StageDef[],
  cycles: number,
): boolean {
  const def = DEFAULT_REGIMES[regime];
  if (!def || def.cycles !== cycles || def.stages.length !== stages.length)
    return false;
  return def.stages.every((d, i) => {
    const s = stages[i];
    return (
      Math.round(d.temperature * 10) === Math.round(s.temperature * 10) &&
      Math.round(d.minutes * 20) === Math.round(s.minutes * 20) &&
      (d.medium ?? "water") === (s.medium ?? "water")
    );
  });
}

function matchEggPreset(width: number, length: number, yolk: number): number {
  return EGG_PRESETS.findIndex(
    (p) =>
      Math.round(p.width * 10) === Math.round(width * 10) &&
      Math.round(p.length * 10) === Math.round(length * 10) &&
      Math.round(p.yolk * 10) === Math.round(yolk * 10),
  );
}

// Binary v2 format (#r=<base64url>):
// Byte 0: [version:3 (=2)][regime:3][scale:1][units:1]
// Byte 1: [cooldown:3][F_STAGES:1][F_EGG:1][F_INIT:1][F_ALT:1][F_POT:1]
// Followed by optional blocks in flag order. Trailing bytes are ignored for
// forward-compatible extensions.
export function encodeRecipe(state: RecipeState): string {
  const out: number[] = [];
  const pushU16 = (v: number) => {
    const u = Math.max(0, Math.min(0xffff, Math.round(v)));
    out.push(u & 0xff, (u >> 8) & 0xff);
  };
  const pushI16 = (v: number) => {
    const i = Math.max(-32768, Math.min(32767, Math.round(v)));
    out.push(i & 0xff, (i >> 8) & 0xff);
  };

  const regime = Math.max(0, Math.min(DEFAULT_REGIMES.length - 1, state.regime));
  const b0 =
    2 |
    ((regime & 0x0f) << 2) |
    (state.scale === "celsius" ? 1 << 6 : 0) |
    (state.units === "imperial" ? 1 << 7 : 0);

  const customStages = !stagesMatchDefault(regime, state.stages, state.cycles);
  const eggPresetIdx = matchEggPreset(state.width, state.length, state.yolk);
  const nonDefaultEgg = eggPresetIdx !== 0; // 0 is Paper default (50x70x15)
  const nonDefaultInit = Math.round(state.initial * 10) !== 200;
  const nonDefaultAlt = Math.round(state.altitude) !== 0;
  const cdIdx = Math.max(0, COOLDOWN_LIST.indexOf(state.cooldown));

  const b1 =
    cdIdx |
    (customStages ? F_STAGES : 0) |
    (nonDefaultEgg ? F_EGG : 0) |
    (nonDefaultInit ? F_INIT : 0) |
    (nonDefaultAlt ? F_ALT : 0) |
    (state.pot.enabled ? F_POT : 0);

  out.push(b0, b1);

  if (customStages) {
    const list = state.stages.slice(0, 255);
    out.push(Math.max(1, Math.min(255, Math.round(state.cycles))), list.length);
    for (const s of list) {
      const t10 = Math.max(0, Math.min(2600, Math.round(s.temperature * 10)));
      const med = Math.max(0, MEDIA_LIST.indexOf(s.medium ?? "water"));
      pushU16((t10 & 0x0fff) | ((med & 0x0f) << 12));
      pushU16(Math.max(1, Math.round(s.minutes * 20)));
    }
  }
  if (nonDefaultEgg) {
    if (eggPresetIdx > 0) {
      out.push(eggPresetIdx);
    } else {
      out.push(0);
      pushU16(state.width * 10);
      pushU16(state.length * 10);
      pushU16(state.yolk * 10);
    }
  }
  if (nonDefaultInit) {
    pushI16(state.initial * 10);
  }
  if (nonDefaultAlt) {
    pushI16(state.altitude);
  }
  if (state.pot.enabled) {
    const p = state.pot;
    const matIdx = Math.max(0, PAN_LIST.indexOf(p.panMaterial));
    const potFlags =
      (matIdx & 0x0f) |
      (p.refreshCold ? 1 << 4 : 0) |
      (p.circulated ? 1 << 5 : 0) |
      (p.lidOn ? 1 << 6 : 0) |
      (p.insulated ? 1 << 7 : 0);
    out.push(
      Math.max(1, Math.min(36, Math.round(p.eggs))),
      potFlags,
      Math.max(2, Math.min(255, Math.round(p.waterLiters * 10))),
      Math.max(0, Math.min(255, Math.round(p.panKg * 10))),
    );
    pushU16(Math.max(0, Math.round(p.heaterWatts)));
    out.push(Math.max(2, Math.min(255, Math.round(p.coldWaterLiters * 10))));
  }

  // Optional trailing v2.1 extension byte for egg physics (ovoid/air cell + age/pH).
  const ageClamped = Math.max(0, Math.min(31, Math.round(state.eggAgeDays)));
  if (state.realisticGeometry || ageClamped > 0) {
    out.push((ageClamped & 0x1f) | (state.realisticGeometry ? 1 << 5 : 0));
  }

  return "#r=" + bytesToBase64Url(new Uint8Array(out));
}

export function decodeRecipe(hash: string): RecipeState | null {
  try {
    const match = hash.match(/#r=([A-Za-z0-9_-]+)/);
    if (!match) return null;
    const buf = base64UrlToBytes(match[1]);
    if (buf.length < 2) return null;
    let pos = 0;
    const readU8 = () => {
      if (pos >= buf.length) throw Error("EOF");
      return buf[pos++];
    };
    const readU16 = () => {
      if (pos + 2 > buf.length) throw Error("EOF");
      const v = buf[pos] | (buf[pos + 1] << 8);
      pos += 2;
      return v;
    };
    const readI16 = () => {
      const u = readU16();
      return u & 0x8000 ? u - 0x10000 : u;
    };

    const b0 = readU8();
    const version = b0 & 0x03;
    if (version !== 2) return null;
    const regime = Math.min(DEFAULT_REGIMES.length - 1, (b0 >> 2) & 0x0f);
    const scale: "kelvin" | "celsius" = b0 & (1 << 6) ? "celsius" : "kelvin";
    const units: UnitSystem = b0 & (1 << 7) ? "imperial" : "metric";

    const b1 = readU8();
    const cooldown: CooldownMode = COOLDOWN_LIST[b1 & 0x07] ?? "none";

    let stages: StageDef[];
    let cycles: number;
    if (b1 & F_STAGES) {
      cycles = Math.max(1, Math.min(50, readU8()));
      const count = readU8();
      if (count < 1) return null;
      stages = [];
      for (let i = 0; i < count; i++) {
        const tm = readU16();
        const dur = readU16();
        const temperature = (tm & 0x0fff) / 10;
        const medium = MEDIA_LIST[(tm >> 12) & 0x0f] ?? "water";
        const minutes = dur / 20;
        if (minutes <= 0) return null;
        stages.push({ temperature, minutes, medium });
      }
    } else {
      const def = DEFAULT_REGIMES[regime] ?? DEFAULT_REGIMES[0];
      stages = def.stages.map((s) => ({ ...s }));
      cycles = def.cycles;
    }

    let width = 50,
      length = 70,
      yolk = 15;
    if (b1 & F_EGG) {
      const tag = readU8();
      if (tag > 0 && tag < EGG_PRESETS.length) {
        const preset = EGG_PRESETS[tag];
        width = preset.width;
        length = preset.length;
        yolk = preset.yolk;
      } else if (tag === 0) {
        width = Math.max(25, Math.min(90, readU16() / 10));
        length = Math.max(30, Math.min(110, readU16() / 10));
        yolk = Math.max(3, Math.min(40, readU16() / 10));
      } else {
        return null;
      }
    }

    const initial =
      b1 & F_INIT ? Math.max(0, Math.min(100, readI16() / 10)) : 20;
    const altitude =
      b1 & F_ALT ? Math.max(-500, Math.min(6000, readI16())) : 0;

    let pot: PotSettings = { ...DEFAULT_POT };
    if (b1 & F_POT) {
      const eggs = Math.max(1, Math.min(36, readU8()));
      const potFlags = readU8();
      const waterLiters = Math.max(0.2, readU8() / 10);
      const panKg = Math.max(0, readU8() / 10);
      const heaterWatts = readU16();
      const coldWaterLiters = Math.max(0.2, readU8() / 10);
      pot = {
        enabled: true,
        eggs,
        waterLiters,
        panMaterial: PAN_LIST[potFlags & 0x0f] ?? "stainless",
        panKg,
        heaterWatts,
        coldWaterLiters,
        refreshCold: Boolean(potFlags & (1 << 4)),
        circulated: Boolean(potFlags & (1 << 5)),
        lidOn: Boolean(potFlags & (1 << 6)),
        insulated: Boolean(potFlags & (1 << 7)),
      };
    }

    let realisticGeometry = false;
    let eggAgeDays = 0;
    if (pos < buf.length) {
      const ext = readU8();
      eggAgeDays = ext & 0x1f;
      realisticGeometry = Boolean(ext & (1 << 5));
    }

    // Further trailing bytes (if any, from future v2.x extensions) are intentionally ignored.
    return {
      regime,
      stages,
      cycles,
      cooldown,
      width,
      length,
      yolk,
      initial,
      scale,
      altitude,
      units,
      pot,
      realisticGeometry,
      eggAgeDays,
    };
  } catch {
    return null;
  }
}
