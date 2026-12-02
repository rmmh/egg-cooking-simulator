// Axisymmetric linear finite elements on a quarter meridian. Reflection about
// the equator and rotation about the polar axis generate the complete egg.

export type PropertyScale = "kelvin" | "celsius";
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
export type PanMaterial =
  | "stainless"
  | "castIron"
  | "aluminum"
  | "copper"
  | "enamel"
  | "polycarbonate";

export interface StageConfig {
  temperature: number;
  seconds: number;
  medium?: StageMedium;
  h?: number;
  rh?: number; // 0..100% relative humidity for combi/steam ovens
  preheatSeconds?: number; // cold-start ramp duration for oven/airFryer/combi
}

export interface PotConfig {
  enabled: boolean;
  eggs?: number;
  waterLiters?: number;
  panMaterial?: PanMaterial;
  panKg?: number;
  heaterWatts?: number;
  coldWaterLiters?: number;
  refreshCold?: boolean;
  circulated?: boolean;
  lidOn?: boolean;
  insulated?: boolean;
  ambient?: number;
}

export interface SolveConfig {
  width?: number;
  length?: number;
  yolk?: number;
  initial?: number;
  resolution?: number;
  step?: number;
  altitude?: number;
  pot?: PotConfig | null;
  propertyScale?: PropertyScale;
  sampleSeconds?: number;
  frames?: boolean;
  liquidConvection?: boolean;
  realisticGeometry?: boolean;
  eggAgeDays?: number;
  stages: StageConfig[];
}

export interface FrameData {
  temperature: Float32Array;
  degree: Float32Array;
}

export interface SolveResult {
  times: number[];
  bath: number[];
  distances: number[];
  temperature: number[][];
  degree: number[][];
  rate: number[][];
  profiles: Float32Array[];
  frames: FrameData[];
  phaseDegree: [number, number][];
  whiteProteins: [number, number][];
  yolkHardening: number[];
  pasteurization: [number, number][];
  greenRing: number[];
  propertyScale: PropertyScale;
  fullMeridian: boolean;
  yolkOffset: number;
  airCellZ: number;
  boilTemp: number;
  nr: number;
  nz: number;
  width: number;
  length: number;
  yolk: number;
}

export interface OptimizeSpec {
  targetYolk: "runny" | "creamy" | "jammy" | "fudgy" | "hard";
  targetAlbumen: "silky" | "tender" | "firm";
  style: "single" | "periodic" | "offHeat" | "steam" | "pressure";
  baseConfig: Omit<SolveConfig, "stages">;
}

export interface OptimizeResult {
  stageDefs: { temperature: number; minutes: number; medium?: StageMedium }[];
  cycles: number;
  score: number;
  potPatch?: Partial<PotConfig>;
  note?: string;
}

type Region = "yolk" | "albumen" | "airCell";

interface MeshElement {
  ids: [number, number, number];
  inYolk: boolean;
  region: Region;
  masses: number[];
  weights: number[];
  slots: number[];
}

type Sampler = ((field: Float64Array) => number) | null;

interface Mesh {
  count: number;
  firstBoundary: number;
  dofCount: number;
  robin: boolean;
  fullMeridian: boolean;
  yolkOffsetM: number;
  airCellZM: number;
  boundaryWeights: Float64Array;
  elements: MeshElement[];
  neighbors: number[][];
  sampler: (x: number, y: number) => Sampler;
  index: (i: number, j: number) => number;
  inner: number;
  angles: number;
}

const vector = (n: number) => new Float64Array(n);
const GAS = 8.314462618;

export function frequency(celsius: number, yolk: boolean): number {
  return (
    (yolk ? 2.72e50 : 4.85e60) *
    Math.exp(-(yolk ? 344300 : 418500) / (GAS * (celsius + 273.15)))
  );
}

// Weijers et al. (2003), Table 1, purified WCFS ovalbumin, pH 7.
// Arrhenius line through the observed half-times at 68.5 and 80 °C (Ea ≈ 487 kJ/mol).
const ovalbuminSlope = Math.log(320 / 1.2) / (1 / 341.65 - 1 / 353.15);
export function ovalbuminRate(celsius: number): number {
  return (
    (Math.LN2 / 72) *
    Math.exp(ovalbuminSlope * (1 / 353.15 - 1 / (celsius + 273.15)))
  );
}

// S-ovalbumin (heat-resistant form formed during egg aging as albumen pH rises 7.7 -> 9.2):
// denaturation peak shifted ~8 °C higher than native ovalbumin (Donovan & Mapes 1976).
export function sOvalbuminRate(celsius: number): number {
  return ovalbuminRate(celsius - 8);
}

// Fraction of ovalbumin converted to S-ovalbumin as a function of egg age (days at room/fridge).
export function sOvalbuminFraction(eggAgeDays = 0): number {
  const days = Math.max(0, eggAgeDays);
  return 0.82 * (1 - Math.exp(-days / 14));
}

// Ferrous sulfide (green-ring) propensity at the yolk-albumen interface:
// H2S release from albumen cysteine reacts with yolk iron above ~85 °C.
const greenRingSlope = 150000 / GAS;
export function greenRingRate(celsius: number): number {
  if (celsius < 75) return 0;
  return (
    (Math.LN2 / 480) *
    Math.exp(greenRingSlope * (1 / 365.15 - 1 / (celsius + 273.15)))
  );
}

// Apo-ovotransferrin thermal denaturation (Yamashita et al. 1998; Nakamura et al. 1979;
// Donovan & Ross 1975): Arrhenius law anchored at t1/2 = 300 s at 62.5 °C with
// Ea = 320 kJ/mol (matches rapid onset at 60-65 °C without clamping at 70 °C).
const ovotransferrinSlope = 320000 / GAS;
export function ovotransferrinRate(celsius: number): number {
  return (
    (Math.LN2 / 300) *
    Math.exp(ovotransferrinSlope * (1 / 335.65 - 1 / (celsius + 273.15)))
  );
}

// High-temperature yolk LDL/granule hardening and syneresis (Woodward & Cotterill 1987):
// Arrhenius law anchored at t1/2 = 180 s at 80 °C with Ea = 380 kJ/mol, capturing the
// transition from creamy/jammy gel (~65-72 °C) to firm, crumbly hard-boiled yolk (>75-85 °C).
const yolkHardeningSlope = 380000 / GAS;
export function yolkHardeningRate(celsius: number): number {
  return (
    (Math.LN2 / 180) *
    Math.exp(yolkHardeningSlope * (1 / 353.15 - 1 / (celsius + 273.15)))
  );
}

// Salmonella Enteritidis thermal inactivation in intact egg yolk (Abbasnezhad et al. 2016,
// FDA 5D guideline): D60 = 0.17 min (10.2 s), z = 4.08 °C. Returns log10-reduction per second.
export function salmonellaRate(celsius: number): number {
  if (celsius < 50) return 0;
  return Math.pow(10, (celsius - 60) / 4.08) / 10.2;
}

// Local boiling point of water (°C) from elevation (m) via barometric pressure + Clausius-Clapeyron.
export function boilingPoint(altitudeMeters = 0): number {
  const z = Math.max(-500, Math.min(6000, altitudeMeters));
  const pressureRatio = Math.pow(1 - 2.25577e-5 * z, 5.25588);
  const invT = 1 / 373.15 - (GAS / 40650) * Math.log(pressureRatio);
  return 1 / invT - 273.15;
}

// Natural convection (Churchill-Chu for a sphere in still air, k_air ≈ 0.026-0.030 W/(m K))
// plus thermal radiation (eggshell emissivity ≈ 0.90). Returns h in W/(m^2 K).
export function airHeatTransferCoeff(
  shellC: number,
  airC: number,
  diameterM: number,
  pressureRatio = 1,
): number {
  const tfK = (shellC + airC) / 2 + 273.15;
  const kAir = 0.0241 + 7.5e-5 * ((shellC + airC) / 2); // W/(m K)
  // Kinematic viscosity & thermal diffusivity scale inversely with air density (P/P0).
  const p = Math.max(0.3, Math.min(1.5, pressureRatio));
  const nu = (1.33e-5 + 9.5e-8 * ((shellC + airC) / 2)) / p; // m^2/s
  const pr = 0.71;
  const alpha = nu / pr;
  const dT = Math.abs(shellC - airC);
  const ra = (9.81 * (dT / tfK) * diameterM ** 3) / (nu * alpha);
  const nuSphere =
    2 + (0.589 * Math.pow(ra, 0.25)) / Math.pow(1 + Math.pow(0.469 / pr, 9 / 16), 4 / 9);
  const hConv = (nuSphere * kAir) / diameterM;
  const tsK = shellC + 273.15;
  const taK = airC + 273.15;
  const hRad = 0.9 * 5.670374419e-8 * (tsK * tsK + taK * taK) * (tsK + taK);
  return hConv + hRad;
}

// Saturated steam temperature (°C) for a given gauge pressure (psi) and elevation (m).
export function steamTempFromGaugePsi(
  gaugePsi: number,
  altitudeMeters = 0,
): number {
  const z = Math.max(-500, Math.min(6000, altitudeMeters));
  const pAtm = 101325 * Math.pow(1 - 2.25577e-5 * z, 5.25588);
  const pAbs = pAtm + Math.max(0, gaugePsi) * 6894.757;
  const invT = 1 / 373.15 - (GAS / 40650) * Math.log(pAbs / 101325);
  return 1 / invT - 273.15;
}

// Saturation vapor pressure of water (Pa) via Clausius-Clapeyron.
function waterVaporPressurePa(celsius: number): number {
  const tk = celsius + 273.15;
  return 101325 * Math.exp((40650 / GAS) * (1 / 373.15 - 1 / tk));
}

// Dew point (°C) for a combi/steam oven at temperature T (°C) and relative humidity (0..100%),
// capped by local atmospheric boiling point (steam partial pressure <= P_atm).
function combiDewPointC(ovenC: number, rhPercent: number, boilC: number): number {
  const rh = Math.max(0, Math.min(100, rhPercent)) / 100;
  if (rh <= 0.001) return -50;
  const pAtm = waterVaporPressurePa(boilC);
  const pVap = Math.min(pAtm, rh * waterVaporPressurePa(ovenC));
  const invT = 1 / 373.15 - (GAS / 40650) * Math.log(pVap / 101325);
  return Math.min(boilC, 1 / invT - 273.15);
}

// Eggshell (0.35 mm CaCO3) + wet membranes (0.07 mm) series thermal resistance (m^2 K / W).
const SHELL_THERMAL_RESISTANCE = 3.2e-4;

// Adjust a sea-level gauge pressure-cooker temperature (°C) to local elevation (m).
function pressureTempAtAltitude(seaLevelC: number, altitudeMeters: number): number {
  if (altitudeMeters === 0 || seaLevelC <= 100) return seaLevelC;
  const z = Math.max(-500, Math.min(6000, altitudeMeters));
  const pAtm = 101325 * Math.pow(1 - 2.25577e-5 * z, 5.25588);
  const pGauge = Math.max(0, waterVaporPressurePa(seaLevelC) - 101325);
  const pAbs = pAtm + pGauge;
  const invT = 1 / 373.15 - (GAS / 40650) * Math.log(pAbs / 101325);
  return 1 / invT - 273.15;
}

const PAN_EMISSIVITY: Record<PanMaterial, number> = {
  stainless: 0.2,
  castIron: 0.85,
  aluminum: 0.15,
  copper: 0.15,
  enamel: 0.9,
  polycarbonate: 0.9,
};

// Physical heat loss (W) from a cylindrical pot of water to ambient room air:
// includes sidewall/bottom convection & material-dependent radiation, plus
// open-surface evaporative latent heat loss when the lid is off.
export function potHeatLossWatts(
  bathC: number,
  ambientC: number,
  waterLiters: number,
  panMaterial: PanMaterial = "stainless",
  lidOn = false,
  insulated = false,
  pressureRatio = 1,
): number {
  const dT = bathC - ambientC;
  if (Math.abs(dT) < 1e-6) return 0;
  const p = Math.max(0.3, Math.min(1.5, pressureRatio));
  const sqrtP = Math.sqrt(p);
  const volM3 = Math.max(0.2, waterLiters) * 1e-3;
  // Assume cylindrical pot filled to ~0.7*D height (V ≈ 0.55 * D^3)
  const diameter = Math.cbrt(volM3 / 0.55);
  const height = 0.9 * diameter;
  const aTop = (Math.PI / 4) * diameter * diameter;
  const aSide = Math.PI * diameter * height;
  const eps = PAN_EMISSIVITY[panMaterial] ?? 0.5;
  const tbK = bathC + 273.15;
  const taK = ambientC + 273.15;
  const hRad = eps * 5.670374419e-8 * (tbK * tbK + taK * taK) * (tbK + taK);
  const hSide = 8 * sqrtP + hRad;
  const qSide = aSide * hSide * dT;
  const qBottom = aTop * 5 * dT;
  let qTop: number;
  if (lidOn || insulated) {
    // Covered lid suppresses evaporation; only convection + radiation from lid top.
    qTop = aTop * (9 * sqrtP + hRad) * dT;
  } else {
    // Open water surface: convection + radiation + evaporative latent heat flux.
    // Lower barometric pressure increases mass-transfer evaporation (~1/pRatio).
    const hRadWater =
      0.95 * 5.670374419e-8 * (tbK * tbK + taK * taK) * (tbK + taK);
    const qSensible = aTop * (10 * sqrtP + hRadWater) * dT;
    const dpVapor = Math.max(
      0,
      waterVaporPressurePa(bathC) - 0.5 * waterVaporPressurePa(ambientC),
    );
    const qEvap = dT > 0 ? (aTop * 0.12 * dpVapor) / p : 0;
    qTop = qSensible + qEvap;
  }
  const total = qSide + qBottom + qTop;
  // Vacuum-insulated thermos / cooler cuts exterior heat loss by ~85%.
  return insulated ? total * 0.15 : total;
}

const PAN_CP: Record<PanMaterial, number> = {
  stainless: 500,
  castIron: 460,
  aluminum: 900,
  copper: 385,
  enamel: 500,
  polycarbonate: 1200,
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function makeMesh(
  radius: number,
  height: number,
  yolk: number,
  rings: number,
  robin = false,
  realisticGeometry = false,
  eggAgeDays = 0,
): Mesh {
  const fullMeridian = realisticGeometry;
  const angles = fullMeridian
    ? Math.max(16, Math.round(rings * 1.5))
    : Math.max(8, Math.round(rings * 0.85));
  const inner = Math.max(
    2,
    Math.min(rings - 2, Math.round((rings * yolk) / radius)),
  );
  const stride = angles + 1;
  const count = 1 + rings * stride;
  const firstBoundary = count - stride;
  const dofCount = robin ? count : firstBoundary;
  const r = vector(count),
    z = vector(count);
  const index = (i: number, j: number) =>
    i === 0 ? 0 : 1 + (i - 1) * stride + j;

  // For realistic ovoid geometry: yolk floats slightly upward, air cell sits at blunt bottom (z < 0).
  const age = Math.max(0, Math.min(35, eggAgeDays));
  const yolkOffsetM = fullMeridian
    ? Math.min(height - yolk - 0.0025, 0.0015 + 0.00011 * age)
    : 0;
  const airCellZM = fullMeridian
    ? -height * (0.85 - 0.0035 * Math.min(28, age))
    : -height * 2;
  r[0] = 0;
  z[0] = yolkOffsetM;

  // Signed ovoid implicit function: <= 0 inside the egg.
  // Narushin/Baker-style ovoid: slightly pointed top (z > 0), fuller blunt bottom (z < 0).
  const insideOvoid = (rx: number, zx: number) => {
    const s = Math.max(-1, Math.min(1, zx / height));
    const rMax = radius * Math.sqrt(Math.max(0, 1 - s * s)) * (1 - 0.13 * s);
    return rx <= rMax + 1e-12 && Math.abs(zx) <= height + 1e-12;
  };

  const outer = (angle: number) => {
    if (!fullMeridian) {
      return 1 / Math.hypot(Math.cos(angle) / radius, Math.sin(angle) / height);
    }
    const ca = Math.cos(angle),
      sa = Math.sin(angle);
    let lo = yolk,
      hi = height + radius;
    for (let k = 0; k < 22; k++) {
      const mid = (lo + hi) * 0.5;
      if (insideOvoid(mid * ca, yolkOffsetM + mid * sa)) lo = mid;
      else hi = mid;
    }
    return lo;
  };

  const elements: MeshElement[] = [];
  const neighbors: number[][] = Array.from({ length: dofCount }, () => []);
  function triangle(ids: [number, number, number], inYolk: boolean) {
    const [a, b, c] = ids;
    const twiceArea = Math.abs(
      (r[b] - r[a]) * (z[c] - z[a]) - (r[c] - r[a]) * (z[b] - z[a]),
    );
    const dr = [z[b] - z[c], z[c] - z[a], z[a] - z[b]];
    const dz = [r[c] - r[b], r[a] - r[c], r[b] - r[a]];
    const sumR = r[a] + r[b] + r[c];
    const zMid = (z[a] + z[b] + z[c]) / 3;
    const region: Region = inYolk
      ? "yolk"
      : fullMeridian && zMid < airCellZM
        ? "airCell"
        : "albumen";
    const weights: number[] = [],
      masses: number[] = [],
      slots: number[] = [];
    for (let i = 0; i < 3; i++) {
      masses.push((twiceArea * (sumR + r[ids[i]])) / 24);
      for (let j = 0; j < 3; j++) {
        weights.push(
          ((dr[i] * dr[j] + dz[i] * dz[j]) * sumR) / (6 * twiceArea),
        );
        const row = neighbors[ids[i]];
        let slot = -1;
        if (row && ids[j] < dofCount && i !== j) {
          slot = row.indexOf(ids[j]);
          if (slot < 0) slot = row.push(ids[j]) - 1;
        }
        slots.push(slot);
      }
    }
    elements.push({ ids, inYolk, region, masses, weights, slots });
  }
  const angleStart = fullMeridian ? -Math.PI / 2 : 0;
  const angleSpan = fullMeridian ? Math.PI : Math.PI / 2;
  for (let i = 1; i <= rings; i++) {
    for (let j = 0; j <= angles; j++) {
      const angle = angleStart + (angleSpan * j) / angles;
      const d =
        i <= inner
          ? (yolk * i) / inner
          : yolk + ((outer(angle) - yolk) * (i - inner)) / (rings - inner);
      const p = index(i, j);
      r[p] = Math.max(0, d * Math.cos(angle));
      z[p] = yolkOffsetM + d * Math.sin(angle);
      if (j === 0) continue;
      triangle([index(i - 1, j - 1), index(i, j - 1), p], i <= inner);
      if (i > 1)
        triangle([index(i - 1, j - 1), p, index(i - 1, j)], i <= inner);
    }
  }
  // Lumped axisymmetric boundary weights (integral of phi_k * r ds) on outer shell.
  const boundaryWeights = vector(stride);
  for (let j = 0; j < angles; j++) {
    const a = firstBoundary + j,
      b = a + 1;
    const len = Math.hypot(r[b] - r[a], z[b] - z[a]);
    boundaryWeights[j] += (len * (2 * r[a] + r[b])) / 6;
    boundaryWeights[j + 1] += (len * (r[a] + 2 * r[b])) / 6;
  }
  // Display coordinates use regular sampling. Field integration stays on
  // the conforming mesh, including the exact yolk boundary.
  function sampler(x: number, y: number): Sampler {
    const dy = y - yolkOffsetM;
    const angle = Math.atan2(dy, x),
      dist = Math.hypot(x, dy);
    if (!fullMeridian && angle < -1e-9) return null;
    const edge = outer(angle);
    if (dist > edge + 1e-12) return null;
    const u =
      dist <= yolk
        ? (inner * dist) / yolk
        : inner + ((rings - inner) * (dist - yolk)) / (edge - yolk);
    const v = ((angle - angleStart) * angles) / angleSpan;
    const i = Math.min(rings - 1, Math.max(0, Math.floor(u))),
      j = Math.min(angles - 1, Math.max(0, Math.floor(v)));
    const f = Math.max(0, Math.min(1, u - i)),
      g = Math.max(0, Math.min(1, v - j));
    const ids = [
      index(i, j),
      index(i + 1, j),
      index(i, j + 1),
      index(i + 1, j + 1),
    ];
    const weights = [(1 - f) * (1 - g), f * (1 - g), (1 - f) * g, f * g];
    return (field: Float64Array) =>
      weights[0] * field[ids[0]] +
      weights[1] * field[ids[1]] +
      weights[2] * field[ids[2]] +
      weights[3] * field[ids[3]];
  }
  return {
    count,
    firstBoundary,
    dofCount,
    robin,
    fullMeridian,
    yolkOffsetM,
    airCellZM,
    boundaryWeights,
    elements,
    neighbors,
    sampler,
    index,
    inner,
    angles,
  };
}

function heatStepper(
  mesh: Mesh,
  initial: number,
  kelvinFits: boolean,
  liquidConvection: boolean,
) {
  const {
    count,
    firstBoundary,
    dofCount: n,
    robin,
    fullMeridian,
    boundaryWeights,
    elements,
    neighbors,
  } = mesh;
  const offsets = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) offsets[i + 1] = offsets[i] + neighbors[i].length;
  const columns = Int32Array.from(neighbors.flat());
  const off = vector(columns.length),
    diag = vector(n),
    rhs = vector(n);
  const residual = vector(n),
    direction = vector(n),
    product = vector(n);
  const temperature = vector(count).fill(initial);
  function multiply(field: Float64Array, out: Float64Array) {
    for (let i = 0; i < n; i++) {
      let value = diag[i] * field[i];
      for (let j = offsets[i]; j < offsets[i + 1]; j++)
        value += off[j] * field[columns[j]];
      out[i] = value;
    }
  }
  function advance(
    dt: number,
    bath: number,
    h = 0,
    yolkDose?: Float64Array,
    whiteDose?: Float64Array,
  ): number {
    diag.fill(0);
    off.fill(0);
    rhs.fill(0);
    if (!robin) temperature.fill(bath, firstBoundary);
    let buoyancy = 0;
    if (liquidConvection) {
      let tMin = Infinity,
        tMax = -Infinity;
      for (let i = 0; i < count; i++) {
        if (temperature[i] < tMin) tMin = temperature[i];
        if (temperature[i] > tMax) tMax = temperature[i];
      }
      // Rayleigh-scaled buoyancy factor: 0 for tiny ΔT (preserves exact conduction limit).
      buoyancy = Math.min(1, Math.max(0, (tMax - tMin) / 20));
    }
    for (const { ids, inYolk, region, masses, weights, slots } of elements) {
      const tRaw =
        (temperature[ids[0]] + temperature[ids[1]] + temperature[ids[2]]) / 3;
      const t = tRaw + (kelvinFits ? 273.15 : 0);
      let k: number;
      let capacity: number;
      if (region === "airCell") {
        // Humid-air pocket: dry conduction + gap radiation + saturated vapor diffusion.
        const tC = Math.max(0, Math.min(120, tRaw));
        const tK = tC + 273.15;
        const kDry = 0.024 + 7e-5 * tC;
        const kRad = 4 * 0.9 * 5.670374419e-8 * tK * tK * tK * 0.005;
        const pSat = 610.94 * Math.exp((17.625 * tC) / (tC + 243.04));
        const dpSat = (pSat * 17.625 * 243.04) / ((tC + 243.04) * (tC + 243.04));
        const kVap = Math.min(0.08, 0.25 * ((2.6e-5 * 2.35e6 * 0.018015) / (8.31446 * tK)) * dpSat);
        k = kDry + kRad + kVap;
        capacity = 1200; // air ρ*cp ≈ 1.2 * 1005 J/(m^3 K)
      } else {
        k = inYolk ? 0.395 + 0.0008 * t : 0.5125 + 0.0013 * t;
        if (liquidConvection && buoyancy > 1e-4 && yolkDose && whiteDose) {
          const doseArr = inYolk ? yolkDose : whiteDose;
          const dAvg = (doseArr[ids[0]] + doseArr[ids[1]] + doseArr[ids[2]]) / 3;
          const ungelled = Math.exp(-dAvg); // 1 - X
          const cConv = inYolk ? 0.45 : 1.4;
          k *= 1 + buoyancy * cConv * ungelled * ungelled;
        }
        capacity = inYolk
          ? 3120 * (1037.3 - 0.1386 * t - 0.0023 * t * t)
          : 3800 * (1043.3 - 0.0115 * t - 0.0041 * t * t);
      }
      for (let a = 0; a < 3; a++) {
        const i = ids[a];
        if (i >= n) continue;
        const mass = masses[a] * capacity;
        diag[i] += mass;
        rhs[i] += mass * temperature[i];
        for (let b = 0; b < 3; b++) {
          const w = dt * k * weights[3 * a + b];
          if (a === b) diag[i] += w;
          else if (ids[b] >= n) rhs[i] -= w * bath;
          else off[offsets[i] + slots[3 * a + b]] += w;
        }
      }
    }
    if (robin) {
      for (let j = 0; j < boundaryWeights.length; j++) {
        const i = firstBoundary + j;
        const w = dt * h * boundaryWeights[j];
        diag[i] += w;
        rhs[i] += w * bath;
      }
    }
    // Jacobi-preconditioned conjugate gradient for the symmetric system.
    multiply(temperature, product);
    let norm = 0;
    for (let i = 0; i < n; i++) {
      residual[i] = rhs[i] - product[i];
      direction[i] = residual[i] / diag[i];
      norm += residual[i] * direction[i];
    }
    const tolerance = Math.max(norm * 1e-16, 1e-28);
    for (let iter = 0; norm > tolerance && iter < n; iter++) {
      multiply(direction, product);
      let dot = 0;
      for (let i = 0; i < n; i++) dot += direction[i] * product[i];
      const step = norm / dot;
      let next = 0;
      for (let i = 0; i < n; i++) {
        temperature[i] += step * direction[i];
        residual[i] -= step * product[i];
        next += (residual[i] * residual[i]) / diag[i];
      }
      for (let i = 0; i < n; i++)
        direction[i] = residual[i] / diag[i] + (next / norm) * direction[i];
      norm = next;
    }
    if (!robin) return 0;
    // Exact 3D heat absorbed by one egg over dt (J):
    // fullMeridian spans -pi/2..pi/2 (2*pi rotation); quarter meridian also reflects (4*pi).
    let flux = 0;
    for (let j = 0; j < boundaryWeights.length; j++) {
      flux += boundaryWeights[j] * (bath - temperature[firstBoundary + j]);
    }
    return (fullMeridian ? 2 : 4) * Math.PI * dt * h * flux;
  }
  return { temperature, advance };
}

export function solve(config: SolveConfig): SolveResult {
  const {
    width = 50,
    length = 70,
    yolk = 15,
    initial = 20,
    resolution = 24,
    step = 2,
    altitude = 0,
    pot = null,
    realisticGeometry = false,
    eggAgeDays = 0,
    stages,
  } = config;
  const kelvinFits = config.propertyScale !== "celsius";
  const liquidConvection = config.liquidConvection ?? !kelvinFits;
  const geometry = [
    width,
    length,
    yolk,
    initial,
    resolution,
    step,
    altitude,
    eggAgeDays,
  ];
  if (!geometry.every(Number.isFinite))
    throw Error("All egg dimensions and simulation settings must be valid numbers.");
  if (initial < -20 || initial > 100)
    throw Error("Initial egg temperature must be between -20 °C (-4 °F) and 100 °C (212 °F).");
  if (yolk <= 0 || 2 * yolk >= Math.min(width, length))
    throw Error("Yolk diameter must be positive and smaller than both egg width and length.");
  if (!Number.isInteger(resolution) || resolution < 8 || resolution > 100)
    throw Error("Mesh resolution must be an integer between 8 and 100.");
  if (step <= 0)
    throw Error("Time step must be greater than 0.");
  if (!Array.isArray(stages) || !stages.length)
    throw Error("Add at least one cooking stage.");
  for (let i = 0; i < stages.length; i++) {
    const s = stages[i];
    if (!Number.isFinite(s.seconds) || s.seconds <= 0)
      throw Error(`Stage ${i + 1}: duration must be greater than 0.`);
    if (!Number.isFinite(s.temperature) || s.temperature < -20 || s.temperature > 260)
      throw Error(
        `Stage ${i + 1}: temperature must be between -20 °C (-4 °F) and 260 °C (500 °F).`,
      );
  }
  const potEnabled = Boolean(pot && pot.enabled);
  const hasNonWater = stages.some(
    (s) => s.medium && s.medium !== "water",
  );
  const useRobin = potEnabled || hasNonWater;
  const boilTemp = altitude !== 0 ? boilingPoint(altitude) : 100;
  const pRatio =
    altitude !== 0
      ? Math.pow(1 - 2.25577e-5 * Math.max(-500, Math.min(6000, altitude)), 5.25588)
      : 1;
  const radius = width / 2000,
    height = length / 2000;
  const mesh = makeMesh(
    radius,
    height,
    yolk / 1000,
    resolution,
    useRobin,
    realisticGeometry,
    eggAgeDays,
  );
  const { temperature: T, advance } = heatStepper(
    mesh,
    initial,
    kelvinFits,
    liquidConvection,
  );
  const fullMeridian = mesh.fullMeridian;
  const nr = resolution + 1,
    nzHalf = Math.max(8, Math.round((resolution * height) / radius)),
    nz = fullMeridian ? 2 * nzHalf + 1 : nzHalf + 1;
  const distances = [
    0,
    yolk / 3,
    (yolk * 2) / 3,
    (yolk * 14) / 15,
    yolk,
    yolk + (width / 2 - yolk) * 0.1,
    (yolk + width / 2) / 2,
    width / 2,
  ];
  // Probes sit along the horizontal line through the yolk center.
  // Clamp radial coordinate to the actual ovoid surface at z = yolkOffsetM.
  const sYolk = fullMeridian ? mesh.yolkOffsetM / height : 0;
  const rEdgeAtYolk = fullMeridian
    ? radius * Math.sqrt(Math.max(0, 1 - sYolk * sYolk)) * (1 - 0.13 * sYolk)
    : radius;
  const probes = distances.map(
    (d) =>
      mesh.sampler(Math.min(d / 1000, rEdgeAtYolk - 1e-7), mesh.yolkOffsetM) ??
      mesh.sampler(0, mesh.yolkOffsetM)!,
  );
  const grid = Array.from({ length: nr * nz }, (_, i) => {
    const ix = i % nr,
      iz = Math.floor(i / nr);
    const rx = (radius * ix) / (nr - 1);
    const zx = fullMeridian
      ? -height + (2 * height * iz) / (nz - 1)
      : (height * iz) / (nz - 1);
    return mesh.sampler(rx, zx);
  });
  const result: SolveResult = {
    times: [],
    bath: [],
    distances,
    temperature: [],
    degree: [],
    rate: [],
    profiles: [],
    frames: [],
    phaseDegree: [],
    whiteProteins: [],
    yolkHardening: [],
    pasteurization: [],
    greenRing: [],
    propertyScale: kelvinFits ? "kelvin" : "celsius",
    fullMeridian,
    yolkOffset: mesh.yolkOffsetM * 1000,
    airCellZ: mesh.airCellZM * 1000,
    boilTemp,
    nr,
    nz,
    width,
    length,
    yolk,
  };
  const total = stages.reduce((sum, s) => sum + s.seconds, 0);
  const sample = config.sampleSeconds ?? Math.max(0.5, total / 240);
  if (!Number.isFinite(sample) || sample <= 0)
    throw Error("Sample interval must be positive.");
  let time = 0,
    tick = 1;
  const fS = sOvalbuminFraction(eggAgeDays);
  // Gelation is local. Integrate the first-order hazard independently for
  // each phase so interpolating across the yolk boundary never blends X.
  const probeDose = vector(probes.length),
    yolkDose = vector(mesh.count),
    whiteDose = vector(mesh.count),
    ovalbuminDose = vector(mesh.count),
    sOvalbuminDose = vector(mesh.count),
    ovotransferrinDose = vector(mesh.count),
    yolkHardeningDose = vector(mesh.count);
  let centerSalmLog = 0,
    surfaceSalmLog = 0,
    greenRingDose = 0;
  // Lumped nodal volumes integrate the axisymmetric r dA measure (excluding air cell).
  const phaseWeights: [Float64Array, Float64Array] = [
    vector(mesh.count),
    vector(mesh.count),
  ];
  for (const { ids, region, masses } of mesh.elements) {
    if (region === "airCell") continue;
    const weights = phaseWeights[region === "yolk" ? 0 : 1];
    ids.forEach((id, i) => {
      weights[id] += masses[i];
    });
  }
  for (const weights of phaseWeights) {
    const volume = weights.reduce((sum, weight) => sum + weight, 0);
    if (volume > 0) {
      weights.forEach((weight, i) => {
        weights[i] = weight / volume;
      });
    }
  }
  const yolkSurfaceIdx = 4; // distances[4] === yolk
  const eqRow = fullMeridian ? nzHalf : 0;
  function record(bath: number) {
    const tp = probes.map((p) => p(T));
    result.times.push(time);
    result.bath.push(bath);
    result.temperature.push(tp);
    result.degree.push(Array.from(probeDose, (h) => -Math.expm1(-h)));
    result.rate.push(
      tp.map(
        (v, i) => frequency(v, distances[i] <= yolk) * Math.exp(-probeDose[i]),
      ),
    );
    result.pasteurization.push([
      Math.min(15, centerSalmLog),
      Math.min(15, surfaceSalmLog),
    ]);
    result.greenRing.push(clamp01(-Math.expm1(-greenRingDose)));
    if (config.frames === false) {
      result.profiles.push(
        Float32Array.from(
          grid.slice(eqRow * nr, (eqRow + 1) * nr),
          (p) => (p ? p(T) : NaN),
        ),
      );
      return;
    }
    const yolkMean = clamp01(
      phaseWeights[0].reduce(
        (sum, weight, i) => sum + weight * -Math.expm1(-yolkDose[i]),
        0,
      ),
    );
    const whiteMean = clamp01(
      phaseWeights[1].reduce(
        (sum, weight, i) => sum + weight * -Math.expm1(-whiteDose[i]),
        0,
      ),
    );
    result.phaseDegree.push([yolkMean, whiteMean]);
    const ovalMean = clamp01(
      phaseWeights[1].reduce((sum, weight, i) => {
        const xNat = -Math.expm1(-ovalbuminDose[i]);
        const xS = -Math.expm1(-sOvalbuminDose[i]);
        return sum + weight * ((1 - fS) * xNat + fS * xS);
      }, 0),
    );
    const ovtMean = clamp01(
      phaseWeights[1].reduce(
        (sum, weight, i) => sum + weight * -Math.expm1(-ovotransferrinDose[i]),
        0,
      ),
    );
    result.whiteProteins.push([ovalMean, ovtMean]);
    result.yolkHardening.push(
      clamp01(
        phaseWeights[0].reduce(
          (sum, weight, i) => sum + weight * -Math.expm1(-yolkHardeningDose[i]),
          0,
        ),
      ),
    );
    const temperature = new Float32Array(grid.length),
      degree = new Float32Array(grid.length);
    grid.forEach((p, i) => {
      temperature[i] = p ? p(T) : NaN;
      const ix = i % nr,
        iz = Math.floor(i / nr);
      const rxMm = ((width / 2) * ix) / (nr - 1);
      const zxMm = fullMeridian
        ? -length / 2 + (length * iz) / (nz - 1)
        : ((length / 2) * iz) / (nz - 1);
      const d = Math.hypot(rxMm, zxMm - result.yolkOffset);
      degree[i] = p
        ? fullMeridian && zxMm < result.airCellZ
          ? 0
          : -Math.expm1(-p(d <= yolk ? yolkDose : whiteDose))
        : NaN;
    });
    result.profiles.push(temperature.slice(eqRow * nr, (eqRow + 1) * nr));
    result.frames.push({ temperature, degree });
  }
  // Pot/batch vessel state (when potEnabled).
  const potEggs = potEnabled ? Math.max(1, Math.min(36, pot?.eggs ?? 1)) : 1;
  const potWaterL = potEnabled ? Math.max(0.2, pot?.waterLiters ?? 1.5) : 1.5;
  const potPanKg = potEnabled ? Math.max(0, pot?.panKg ?? 1.2) : 1.2;
  const potPanMaterial: PanMaterial =
    potEnabled && pot?.panMaterial ? pot.panMaterial : "stainless";
  const potPanCp = PAN_CP[potPanMaterial] ?? 500;
  const potHeaterW = potEnabled ? Math.max(0, pot?.heaterWatts ?? 1200) : 0;
  const coldWaterL = potEnabled
    ? Math.max(0.2, pot?.coldWaterLiters ?? 1.5)
    : 1.5;
  const refreshCold = potEnabled ? Boolean(pot?.refreshCold) : false;
  const circulated = potEnabled ? Boolean(pot?.circulated) : false;
  const insulated = potEnabled ? Boolean(pot?.insulated) : false;
  const lidOn = potEnabled ? Boolean(pot?.lidOn ?? (circulated || insulated)) : false;
  const ambient = potEnabled ? (pot?.ambient ?? 20) : 20;
  const cHot = potWaterL * 4184 + potPanKg * potPanCp;
  const cCold = coldWaterL * 4184 + 240;
  const uaCold = 6;
  let hotBathTemp: number | null = null;
  let hotTarget: number | null = null;
  let coldBathTemp: number | null = null;
  const firstStage = stages[0];
  const firstPreheat =
    (firstStage.medium === "oven" ||
      firstStage.medium === "airFryer" ||
      firstStage.medium === "combi") &&
    (firstStage.preheatSeconds ?? 0) > 0;
  const firstBath =
    firstStage.medium === "coldStart" || firstPreheat
      ? ambient
      : firstStage.medium === "pressure" ||
          firstStage.medium === "pressureRelease"
        ? pressureTempAtAltitude(firstStage.temperature, altitude)
        : firstStage.medium === "air" ||
            firstStage.medium === "airFryer" ||
            firstStage.medium === "oven" ||
            firstStage.medium === "combi" ||
            firstStage.medium === "oil"
          ? firstStage.temperature
          : firstStage.medium === "steam"
            ? boilTemp
            : firstStage.medium === "ice" || firstStage.medium === "tap"
              ? Math.max(0, firstStage.temperature)
              : Math.min(firstStage.temperature, boilTemp);
  const previous = vector(mesh.count);
  record(firstBath);
  for (const stage of stages) {
    const stageStart = time;
    const end = time + stage.seconds;
    const med = stage.medium ?? "water";
    const isAir = med === "air";
    const isOven = med === "oven";
    const isAirFryer = med === "airFryer";
    const isCombi = med === "combi";
    const isOil = med === "oil";
    const isIce = med === "ice";
    const isTap = med === "tap";
    const isSteam = med === "steam";
    const isPressure = med === "pressure";
    const isPressureRelease = med === "pressureRelease";
    const isColdStart = med === "coldStart";
    const isWater = med === "water";
    const preheatSec =
      isOven || isAirFryer || isCombi
        ? Math.max(0, stage.preheatSeconds ?? 0)
        : 0;
    const target =
      isPressure || isPressureRelease
        ? pressureTempAtAltitude(stage.temperature, altitude)
        : isAir || isOven || isAirFryer || isCombi || isOil
          ? stage.temperature
          : isSteam
            ? boilTemp
            : isIce || isTap
              ? Math.max(0, stage.temperature)
              : Math.min(stage.temperature, boilTemp);
    const isColdVessel = potEnabled && isWater && target <= 50;
    let bath = preheatSec > 0 ? ambient : target;
    if (isColdStart) {
      hotBathTemp = hotBathTemp ?? ambient;
      hotTarget = target;
      bath = hotBathTemp;
    } else if (isPressure) {
      // Realistic come-up: start at boilTemp and ramp to target over first 120 s (if stage >= 180 s).
      bath = stage.seconds >= 180 ? boilTemp : target;
    } else if (isPressureRelease) {
      bath = target;
    } else if (potEnabled && isWater) {
      if (isColdVessel) {
        if (coldBathTemp === null || refreshCold) coldBathTemp = target;
        bath = coldBathTemp;
      } else {
        if (hotBathTemp === null) hotBathTemp = target;
        hotTarget = target;
        bath = hotBathTemp;
      }
    }
    if (!useRobin) T.fill(bath, mesh.firstBoundary);
    // Include both sides of each instantaneous boundary change.
    record(bath);
    while (time < end - 1e-9) {
      const next = Math.min(time + step, end, tick * sample);
      const dt = next - time;
      const elapsed = time - stageStart;
      if (preheatSec > 0) {
        const rampFrac = Math.min(1, elapsed / preheatSec);
        bath = ambient + (target - ambient) * rampFrac;
      } else if (isPressure && stage.seconds >= 180) {
        const rampFrac = Math.min(1, elapsed / 120);
        bath = boilTemp + (target - boilTemp) * rampFrac;
      } else if (isPressureRelease) {
        // Exponential pressure/temperature decay from target down to local boiling point (tau = 240 s).
        bath = boilTemp + (target - boilTemp) * Math.exp(-elapsed / 240);
      }
      previous.set(T);
      let h = 0;
      if (useRobin) {
        if (isAir || isOven) {
          let shellAvg = 0;
          const bLen = mesh.boundaryWeights.length;
          for (let j = 0; j < bLen; j++) shellAvg += T[mesh.firstBoundary + j];
          shellAvg /= bLen;
          h = airHeatTransferCoeff(shellAvg, bath, width / 1000, pRatio);
        } else if (isAirFryer) {
          const baseH = Number.isFinite(stage.h)
            ? Math.max(5, Math.min(200, stage.h!))
            : 28;
          // Forced convection scales with sqrt(air density); ~8 W/(m^2 K) radiation is altitude-invariant.
          const radH = Math.min(8, baseH * 0.3);
          h = radH + (baseH - radH) * Math.sqrt(pRatio);
        } else if (isCombi) {
          let shellAvg = 0;
          const bLen = mesh.boundaryWeights.length;
          for (let j = 0; j < bLen; j++) shellAvg += T[mesh.firstBoundary + j];
          shellAvg /= bLen;
          const rh = Number.isFinite(stage.rh)
            ? Math.max(0, Math.min(100, stage.rh!))
            : 100;
          const baseH = Number.isFinite(stage.h)
            ? Math.max(5, Math.min(200, stage.h!))
            : 30;
          const radH = Math.min(8, baseH * 0.3);
          const hDry = radH + (baseH - radH) * Math.sqrt(pRatio);
          const tDew = combiDewPointC(bath, rh, boilTemp);
          // Smooth transition from condensation to dry convection across [tDew - 1, tDew + 1].
          const condFrac = clamp01((tDew + 1 - shellAvg) / 2);
          h = hDry + condFrac * 6000 * (rh / 100);
        } else if (isOil) h = 350;
        else if (isSteam || isPressure || isPressureRelease) h = 10000;
        else if (isTap) h = 1500;
        else if (isIce) h = 800;
        else if (isColdStart) h = bath >= 85 ? 2000 : 800;
        else if (!potEnabled) h = 50000;
        else if (isColdVessel) h = 400;
        else if (circulated) h = 1400;
        else h = potHeaterW > 0 && bath >= 85 ? 2000 : 800;
        // Include eggshell + wet-membrane series thermal resistance (caps steam parity with boiling).
        if (h > 0 && (!isWater || potEnabled)) {
          h = 1 / (1 / h + SHELL_THERMAL_RESISTANCE);
        }
      }
      const qEgg = advance(dt, bath, h, yolkDose, whiteDose);
      if (isColdStart && hotBathTemp !== null) {
        const rampPower = potEnabled && potHeaterW > 0 ? potHeaterW : 1200;
        const lossHot = potHeatLossWatts(
          hotBathTemp,
          ambient,
          potWaterL,
          potPanMaterial,
          lidOn,
          insulated,
          pRatio,
        );
        const netHot = dt * (rampPower - lossHot) - potEggs * qEgg;
        hotBathTemp = Math.min(target, hotBathTemp + netHot / cHot);
        bath = hotBathTemp;
      } else if (potEnabled && isWater) {
        if (isColdVessel && coldBathTemp !== null) {
          const lossCold = dt * uaCold * (coldBathTemp - ambient);
          coldBathTemp = Math.min(
            boilTemp,
            coldBathTemp + (-potEggs * qEgg - lossCold) / cCold,
          );
          // Hot pot keeps heating/cooling while eggs sit in the cold bowl.
          if (hotBathTemp !== null && hotTarget !== null) {
            const lossHot = potHeatLossWatts(
              hotBathTemp,
              ambient,
              potWaterL,
              potPanMaterial,
              lidOn,
              insulated,
              pRatio,
            );
            const netHot = dt * (potHeaterW - lossHot);
            hotBathTemp = Math.min(
              Math.min(hotTarget, boilTemp),
              hotBathTemp + netHot / cHot,
            );
          }
          bath = coldBathTemp;
        } else if (hotBathTemp !== null) {
          const lossHot = potHeatLossWatts(
            hotBathTemp,
            ambient,
            potWaterL,
            potPanMaterial,
            lidOn,
            insulated,
            pRatio,
          );
          const netHot = dt * (potHeaterW - lossHot) - potEggs * qEgg;
          hotBathTemp = Math.min(
            Math.min(target, boilTemp),
            hotBathTemp + netHot / cHot,
          );
          bath = hotBathTemp;
        }
      }
      for (let i = 0; config.frames !== false && i < T.length; i++) {
        const mid = (T[i] + previous[i]) / 2;
        yolkDose[i] += dt * frequency(mid, true);
        whiteDose[i] += dt * frequency(mid, false);
        if (phaseWeights[0][i] > 0) {
          yolkHardeningDose[i] += dt * yolkHardeningRate(mid);
        }
        if (phaseWeights[1][i] > 0) {
          ovalbuminDose[i] += dt * ovalbuminRate(mid);
          if (fS > 0) sOvalbuminDose[i] += dt * sOvalbuminRate(mid);
          ovotransferrinDose[i] += dt * ovotransferrinRate(mid);
        }
      }
      for (let i = 0; i < probes.length; i++) {
        const midProbe = (probes[i](T) + probes[i](previous)) / 2;
        probeDose[i] += dt * frequency(midProbe, distances[i] <= yolk);
        if (i === 0) centerSalmLog += dt * salmonellaRate(midProbe);
        if (i === yolkSurfaceIdx) {
          surfaceSalmLog += dt * salmonellaRate(midProbe);
          greenRingDose += dt * greenRingRate(midProbe);
        }
      }
      time = next;
      const reachedBoil = isColdStart && bath >= target - 0.1;
      const atSample = time >= tick * sample - 1e-9;
      if (atSample || time >= end - 1e-9 || reachedBoil) record(bath);
      if (atSample) tick++;
      if (reachedBoil) break;
    }
  }
  return result;
}

export function optimizeSchedule(spec: OptimizeSpec): OptimizeResult {
  const { targetYolk, targetAlbumen, style, baseConfig } = spec;
  const yolkTargets: Record<OptimizeSpec["targetYolk"], [number, number, number]> = {
    runny: [0.35, 0.9, 0.2],
    creamy: [0.98, 0.99, 0.04],
    jammy: [0.97, 0.99, 0.12],
    fudgy: [0.98, 1.0, 0.42],
    hard: [1.0, 1.0, 0.95],
  };
  const albumenTargets: Record<OptimizeSpec["targetAlbumen"], [number, number]> = {
    silky: [0.03, 0.98],
    tender: [0.88, 1.0],
    firm: [1.0, 1.0],
  };
  const yt = yolkTargets[targetYolk] || yolkTargets.jammy;
  const at = albumenTargets[targetAlbumen] || albumenTargets.tender;
  const boil = boilingPoint(baseConfig.altitude || 0);
  const boilR = Math.round(boil * 10) / 10;
  interface Candidate {
    stageDefs: { temperature: number; minutes: number; medium?: StageMedium }[];
    cycles: number;
    potPatch?: Partial<PotConfig>;
    note?: string;
  }
  const candidates: Candidate[] = [];
  if (style === "periodic") {
    for (const tc of [20, 30, 40]) {
      for (const hotMin of [1.5, 2, 2.5]) {
        for (const cycles of [6, 8, 10]) {
          candidates.push({
            stageDefs: [
              { temperature: boilR, minutes: hotMin, medium: "water" },
              { temperature: tc, minutes: 2, medium: "water" },
            ],
            cycles,
          });
        }
      }
    }
  } else if (style === "offHeat") {
    // Solve how much boiling water + off-heat covered steep time achieves the
    // target texture for the configured egg batch.
    const eggs = baseConfig.pot?.eggs ?? 5;
    for (const waterLiters of [0.8, 1.2, 1.6, 2.2, 3.0, 4.0]) {
      for (const minutes of [6, 8, 10, 12, 15, 18]) {
        candidates.push({
          stageDefs: [{ temperature: boilR, minutes, medium: "water" }],
          cycles: 1,
          potPatch: {
            enabled: true,
            eggs,
            waterLiters,
            heaterWatts: 0,
            lidOn: true,
            circulated: false,
          },
          note: `Boil ${waterLiters.toFixed(1)} L for ${eggs} egg${eggs > 1 ? "s" : ""}, cover & steep off heat for ${minutes} min.`,
        });
      }
    }
  } else if (style === "steam") {
    for (const minutes of [4, 5, 6, 7, 8, 9, 10, 12, 14]) {
      candidates.push({
        stageDefs: [{ temperature: boilR, minutes, medium: "steam" }],
        cycles: 1,
        note: `Steam at ${boilR} °C for ${minutes} min.`,
      });
    }
  } else if (style === "pressure") {
    const pressures = [
      { label: "Low (6 psi)", psi: 6 },
      { label: "High (11.5 psi)", psi: 11.5 },
      { label: "15 psi", psi: 15 },
    ];
    for (const p of pressures) {
      const t = Math.round(steamTempFromGaugePsi(p.psi, baseConfig.altitude || 0) * 10) / 10;
      for (const minutes of [2, 3, 4, 5, 6, 7, 8]) {
        candidates.push({
          stageDefs: [{ temperature: t, minutes, medium: "pressure" }],
          cycles: 1,
          note: `Pressure steam at ${p.label} (${t} °C) for ${minutes} min.`,
        });
      }
    }
  } else if (targetAlbumen === "silky") {
    for (const temp of [63, 65, 67, 69]) {
      for (const minutes of [30, 45, 60, 75]) {
        candidates.push({
          stageDefs: [
            { temperature: Math.min(temp, boilR), minutes, medium: "water" },
          ],
          cycles: 1,
        });
      }
    }
  } else {
    for (const temp of [85, 92, boilR]) {
      const t = Math.round(Math.min(temp, boilR) * 10) / 10;
      for (const minutes of [4.5, 5.5, 6.5, 7.5, 9, 11, 13]) {
        candidates.push({
          stageDefs: [{ temperature: t, minutes, medium: "water" }],
          cycles: 1,
        });
      }
    }
  }
  let best = candidates[0];
  let bestScore = Infinity;
  for (const cand of candidates) {
    const stages: StageConfig[] = [];
    for (let c = 0; c < cand.cycles; c++) {
      for (const s of cand.stageDefs) {
        stages.push({
          temperature: s.temperature,
          seconds: s.minutes * 60,
          medium: s.medium,
        });
      }
    }
    const r = solve({
      ...baseConfig,
      pot: cand.potPatch
        ? { ...(baseConfig.pot ?? { enabled: true }), ...cand.potPatch }
        : baseConfig.pot,
      stages,
      resolution: 12,
      step: 4,
      sampleSeconds: 1800,
    });
    const yc = r.degree.at(-1)![0];
    const [ym] = r.phaseDegree.at(-1)!;
    const yh = r.yolkHardening.at(-1)!;
    const [oval, ovt] = r.whiteProteins.at(-1)!;
    const score =
      1.6 * (yc - yt[0]) ** 2 +
      1.0 * (ym - yt[1]) ** 2 +
      2.2 * (yh - yt[2]) ** 2 +
      2.0 * (oval - at[0]) ** 2 +
      1.0 * (ovt - at[1]) ** 2;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return { ...best, score: bestScore };
}

// Web Worker entry point when loaded via new Worker(new URL("./solver.ts", import.meta.url), { type: "module" }).
const scope = globalThis as unknown as {
  WorkerGlobalScope?: new () => unknown;
  onmessage?: (event: { data: SolveConfig & { optimize?: OptimizeSpec } }) => void;
  postMessage?: (message: unknown) => void;
};
if (
  typeof scope.WorkerGlobalScope !== "undefined" &&
  globalThis instanceof scope.WorkerGlobalScope
) {
  scope.onmessage = ({ data }) => {
    try {
      if (data && data.optimize) {
        scope.postMessage?.({ optimized: optimizeSchedule(data.optimize) });
      } else {
        scope.postMessage?.({ result: solve(data) });
      }
    } catch (error) {
      scope.postMessage?.({
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
}
