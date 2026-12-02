// Run with node verify-solver.mjs. Compare against independently read figure
// landmarks, a refined discretization, exact isothermal kinetics, texture
// models, pasteurization, pot/sous-vide dynamics, and air/ice cooldowns.
import assert from "node:assert/strict";
import {
  solve,
  optimizeSchedule,
  ovalbuminRate,
  ovotransferrinRate,
  yolkHardeningRate,
  salmonellaRate,
  boilingPoint,
  steamTempFromGaugePsi,
  potHeatLossWatts,
} from "./solver.ts";
import reference from "./figure-reference.json" with { type: "json" };

const constant = (temperature, seconds) => [{ temperature, seconds }];
const periodic = Array.from({ length: 16 }, (_, i) => ({
  temperature: i % 2 ? 30 : 100,
  seconds: 120,
}));

for (const [name, stages] of Object.entries({
  hard: constant(100, 720),
  soft: constant(100, 360),
  sousVide: constant(65, 3600),
  periodic,
})) {
  const config = { stages, sampleSeconds: 30, frames: false };
  const baseline = solve(config);
  const fine = solve({ ...config, resolution: 36, step: 1 });
  const maxError = (key) =>
    Math.max(
      ...baseline.times.flatMap((_, i) =>
        baseline[key][i].map((value, j) => Math.abs(value - fine[key][i][j])),
      ),
    );
  const maxT = maxError("temperature"),
    maxX = maxError("degree");
  const rows = reference[name].map(([minutes, kelvin, degree]) => {
    const i = baseline.times.indexOf(minutes * 60);
    assert.ok(i >= 0);
    return [
      kelvin === null ? null : baseline.temperature[i][0] + 273.15 - kelvin,
      baseline.degree[i][0] - degree,
    ];
  });
  const rmse = (values) =>
    Math.sqrt(values.reduce((s, v) => s + v * v, 0) / values.length);
  console.log(name, {
    refinedMaxDeltaC: +maxT.toFixed(3),
    refinedMaxDeltaX: +maxX.toFixed(3),
    figureCenterRmseK: rows.every((r) => r[0] === null)
      ? null
      : rmse(rows.map((r) => r[0]).filter((v) => v !== null)).toFixed(2),
    figureCenterRmseX: rmse(rows.map((r) => r[1])).toFixed(3),
  });
  assert.ok(maxT < 1.6 && maxX < 0.1);
  for (let i = 1; i < baseline.times.length; i++) {
    for (let j = 0; j < baseline.distances.length; j++) {
      assert.ok(baseline.degree[i][j] >= baseline.degree[i - 1][j]);
      assert.ok(baseline.degree[i][j] <= 1 && baseline.rate[i][j] >= 0);
    }
  }
}

const equilibrium = solve({
  initial: 65,
  stages: constant(65, 1800),
  sampleSeconds: 30,
});
const t = equilibrium.temperature.at(-1);
assert.ok(t.every((v) => Math.abs(v - 65) < 1e-8));
const rate = 4.85e60 * Math.exp(-418500 / (8.314462618 * 338.15));
assert.ok(
  Math.abs(equilibrium.degree.at(-1).at(-1) + Math.expm1(-1800 * rate)) < 1e-10,
);

// Constant-property conduction in a homogeneous sphere.
const sphere = solve({
  width: 50,
  length: 50,
  yolk: 0.3,
  initial: 20,
  propertyScale: "celsius",
  stages: constant(20.1, 600),
  frames: false,
  resolution: 24,
  step: 1,
});
const diffusivity =
  (0.5125 + 0.0013 * 20) / ((1043.3 - 0.0115 * 20 - 0.0041 * 20 ** 2) * 3800);
const fourier = (diffusivity * 600) / 0.025 ** 2;
let relativeTemperature = 0;
for (let n = 1; n <= 20; n++)
  relativeTemperature +=
    2 * (-1) ** (n + 1) * Math.exp(-n * n * Math.PI ** 2 * fourier);
const analyticalCenter = 20.1 - 0.1 * relativeTemperature;
assert.ok(Math.abs(sphere.temperature.at(-1)[0] - analyticalCenter) < 0.0005);

// At uniform temperature the volume means equal the analytic conversions.
for (const [i, seconds] of equilibrium.times.entries()) {
  for (const [phase, k] of [
    2.72e50 * Math.exp(-344300 / (8.314462618 * 338.15)),
    rate,
  ].entries()) {
    assert.ok(
      Math.abs(equilibrium.phaseDegree[i][phase] + Math.expm1(-seconds * k)) <
        1e-10,
    );
  }
  assert.ok(
    Math.abs(
      equilibrium.whiteProteins[i][0] +
        Math.expm1(-seconds * ovalbuminRate(65)),
    ) < 1e-10,
  );
  assert.ok(
    Math.abs(
      equilibrium.whiteProteins[i][1] +
        Math.expm1(-seconds * ovotransferrinRate(65)),
    ) < 1e-10,
  );
  assert.ok(
    Math.abs(
      equilibrium.yolkHardening[i] +
        Math.expm1(-seconds * yolkHardeningRate(65)),
    ) < 1e-10,
  );
}

// Ovotransferrin is strictly more heat-labile than ovalbumin across 0-100 °C.
for (let T = 5; T <= 100; T += 5) {
  assert.ok(ovotransferrinRate(T) > ovalbuminRate(T));
  assert.ok(ovotransferrinRate(T) > ovotransferrinRate(T - 5));
  assert.ok(ovalbuminRate(T) > ovalbuminRate(T - 5));
  assert.ok(yolkHardeningRate(T) > yolkHardeningRate(T - 5));
}

// Boundedness, monotonicity, and physical ordering of texture kinetics.
const textureChecks = {
  hard: solve({ stages: constant(100, 720), sampleSeconds: 120 }),
  soft: solve({ stages: constant(100, 360), sampleSeconds: 120 }),
  sousVide: solve({ stages: constant(65, 3600), sampleSeconds: 300 }),
  periodic: solve({ stages: periodic, sampleSeconds: 240 }),
};
for (const r of Object.values(textureChecks)) {
  for (let i = 0; i < r.times.length; i++) {
    const [yolkMean, whiteMean] = r.phaseDegree[i];
    const [oval, ovt] = r.whiteProteins[i];
    const hard = r.yolkHardening[i];
    for (const v of [yolkMean, whiteMean, oval, ovt, hard]) {
      assert.ok(v >= 0 && v <= 1);
    }
    assert.ok(ovt >= oval - 1e-12);
    if (i > 0) {
      assert.ok(oval >= r.whiteProteins[i - 1][0] - 1e-12);
      assert.ok(ovt >= r.whiteProteins[i - 1][1] - 1e-12);
      assert.ok(hard >= r.yolkHardening[i - 1] - 1e-12);
    }
  }
}
assert.ok(textureChecks.hard.whiteProteins.at(-1)[1] > 0.999);
assert.ok(textureChecks.hard.whiteProteins.at(-1)[0] > 0.999);
assert.ok(textureChecks.hard.yolkHardening.at(-1) > 0.99);
assert.ok(textureChecks.sousVide.whiteProteins.at(-1)[1] > 0.99);
assert.ok(textureChecks.sousVide.whiteProteins.at(-1)[0] < 0.05);
assert.ok(textureChecks.sousVide.yolkHardening.at(-1) < 0.1);
assert.ok(textureChecks.periodic.whiteProteins.at(-1)[1] > 0.99);
assert.ok(textureChecks.periodic.whiteProteins.at(-1)[0] > 0.85);
assert.ok(textureChecks.periodic.yolkHardening.at(-1) < 0.2);
assert.ok(textureChecks.soft.degree.at(-1)[0] < 0.5);
assert.ok(textureChecks.soft.whiteProteins.at(-1)[1] > 0.99);

// Guard against unphysical temperatures (> 260 °C / 500 °F).
assert.throws(() => solve({ stages: constant(300, 60) }));

// Pasteurization (Salmonella Enteritidis, Abbasnezhad et al. 2016).
assert.ok(Math.abs(salmonellaRate(60) * 10.2 - 1) < 1e-12);
assert.equal(salmonellaRate(40), 0);
assert.ok(textureChecks.periodic.pasteurization.at(-1)[0] >= 5);
assert.ok(textureChecks.hard.pasteurization.at(-1)[0] >= 5);

// Altitude boiling point and stage capping.
assert.ok(Math.abs(boilingPoint(0) - 100) < 1e-9);
assert.ok(Math.abs(boilingPoint(1609) - 94.55) < 0.2);
const denver = solve({
  stages: constant(100, 120),
  altitude: 1609,
  frames: false,
  sampleSeconds: 60,
});
assert.ok(denver.bath.every((b) => b < 95));

// Pot/batch dynamics & cold-bowl warming.
const potOff = solve({
  stages: constant(100, 360),
  initial: 4,
  frames: false,
  sampleSeconds: 30,
  pot: {
    enabled: true,
    eggs: 6,
    waterLiters: 1.5,
    panMaterial: "stainless",
    panKg: 1.2,
    heaterWatts: 0,
    coldWaterLiters: 1.5,
    refreshCold: false,
  },
});
const potOn = solve({
  stages: constant(100, 360),
  initial: 4,
  frames: false,
  sampleSeconds: 30,
  pot: {
    enabled: true,
    eggs: 6,
    waterLiters: 1.5,
    panMaterial: "stainless",
    panKg: 1.2,
    heaterWatts: 1500,
    coldWaterLiters: 1.5,
    refreshCold: false,
  },
});
assert.ok(Math.min(...potOff.bath) < 92);
assert.ok(potOn.bath.at(-1) > potOff.bath.at(-1) + 5);

const potPeriodic = solve({
  stages: periodic,
  initial: 4,
  frames: false,
  sampleSeconds: 60,
  pot: {
    enabled: true,
    eggs: 6,
    waterLiters: 1.5,
    panMaterial: "castIron",
    panKg: 2.5,
    heaterWatts: 1200,
    coldWaterLiters: 1.5,
    refreshCold: false,
  },
});
assert.ok(Math.max(...potPeriodic.bath.filter((b) => b < 60)) > 40);

// Sous vide immersion circulator recovery.
const svBatch = solve({
  stages: constant(65, 3600),
  initial: 4,
  frames: false,
  sampleSeconds: 30,
  pot: {
    enabled: true,
    eggs: 6,
    waterLiters: 4,
    panMaterial: "polycarbonate",
    panKg: 0.8,
    heaterWatts: 750,
    coldWaterLiters: 1.5,
    refreshCold: false,
    circulated: true,
  },
});
assert.ok(Math.min(...svBatch.bath) < 64.8);
assert.ok(Math.abs(svBatch.bath.at(-1) - 65) < 0.05);

// Air cooling vs ice bath carryover.
const softAir = solve({
  stages: [
    { temperature: 100, seconds: 360, medium: "water" },
    { temperature: 20, seconds: 300, medium: "air" },
  ],
  sampleSeconds: 60,
});
const softIce = solve({
  stages: [
    { temperature: 100, seconds: 360, medium: "water" },
    { temperature: 0, seconds: 300, medium: "ice" },
  ],
  sampleSeconds: 60,
});
assert.ok(softAir.temperature.at(-1)[0] > softIce.temperature.at(-1)[0] + 25);
assert.ok(softAir.yolkHardening.at(-1) > softIce.yolkHardening.at(-1) + 0.2);

// Schedule optimizer returns valid stage definitions.
const opt = optimizeSchedule({
  targetYolk: "jammy",
  targetAlbumen: "tender",
  style: "periodic",
  baseConfig: {
    width: 50,
    length: 70,
    yolk: 15,
    initial: 20,
    propertyScale: "kelvin",
  },
});
assert.ok(opt.stageDefs.length === 2 && opt.cycles >= 6);

// Pressure steam temperatures (Clausius-Clapeyron).
assert.ok(Math.abs(steamTempFromGaugePsi(11.5, 0) - 116.8) < 0.6);
assert.ok(Math.abs(steamTempFromGaugePsi(15, 0) - 120.7) < 0.6);

// Pot heat loss: lid-off evaporation >> lid-on; cast iron > polished stainless.
const lossUncovered = potHeatLossWatts(95, 20, 1.5, "stainless", false);
const lossCovered = potHeatLossWatts(95, 20, 1.5, "stainless", true);
const lossCastIron = potHeatLossWatts(95, 20, 1.5, "castIron", true);
assert.ok(lossUncovered > lossCovered * 2.5);
assert.ok(lossCastIron > lossCovered * 1.2);

// Steaming has zero batch bath dip; pressure steam heats faster than atmospheric steam.
const steamRun = solve({
  stages: [{ temperature: 100, seconds: 300, medium: "steam" }],
  initial: 4,
  frames: false,
  sampleSeconds: 60,
  pot: { enabled: true, eggs: 6, waterLiters: 1.5, heaterWatts: 1200 },
});
const pressureRun = solve({
  stages: [{ temperature: 117, seconds: 300, medium: "pressure" }],
  initial: 4,
  frames: false,
  sampleSeconds: 60,
});
assert.ok(steamRun.bath.every((b) => Math.abs(b - 100) < 1e-6));
assert.ok(pressureRun.temperature.at(-1)[0] > steamRun.temperature.at(-1)[0] + 5);

// Off-heat optimizer solves water volume + steep time for 5 eggs.
const offHeatOpt = optimizeSchedule({
  targetYolk: "jammy",
  targetAlbumen: "firm",
  style: "offHeat",
  baseConfig: {
    width: 44,
    length: 58,
    yolk: 13.5,
    initial: 4,
    propertyScale: "kelvin",
    pot: { enabled: true, eggs: 5, panMaterial: "stainless", panKg: 1.2 },
  },
});
assert.ok(offHeatOpt.potPatch && offHeatOpt.potPatch.waterLiters >= 0.8);
assert.equal(offHeatOpt.potPatch.heaterWatts, 0);
assert.equal(offHeatOpt.potPatch.lidOn, true);

// Cold-water start ramps from ~20 C to boiling and transitions automatically.
const coldStart = solve({
  stages: [
    { temperature: 100, seconds: 1200, medium: "coldStart" },
    { temperature: 100, seconds: 300, medium: "water" },
  ],
  initial: 4,
  frames: false,
  sampleSeconds: 30,
  pot: { enabled: true, eggs: 4, waterLiters: 1.5, heaterWatts: 1500, lidOn: true },
});
assert.ok(coldStart.bath[0] < 25);
assert.ok(Math.max(...coldStart.bath) > 99.5);
assert.ok(coldStart.times.at(-1) < 1200 + 300);

// Air fryer (130 C, h = 50), running tap (12 C, h = 1500), insulated thermos,
// and pressure natural release (117 -> 100 C decay).
const airFry = solve({
  stages: [{ temperature: 130, seconds: 720, medium: "airFryer" }],
  frames: false,
  sampleSeconds: 60,
});
assert.ok(airFry.temperature.at(-1)[0] > 60 && airFry.temperature.at(-1)[0] < 105);

const tapCool = solve({
  stages: [
    { temperature: 100, seconds: 360, medium: "water" },
    { temperature: 12, seconds: 300, medium: "tap" },
  ],
  frames: false,
  sampleSeconds: 60,
});
assert.ok(tapCool.temperature.at(-1)[0] < softAir.temperature.at(-1)[0] - 20);

const lossInsulated = potHeatLossWatts(95, 20, 1.0, "stainless", true, true);
const lossPlain = potHeatLossWatts(95, 20, 1.0, "stainless", true, false);
assert.ok(lossInsulated < lossPlain * 0.2);

const pressRel = solve({
  stages: [
    { temperature: 117, seconds: 300, medium: "pressure" },
    { temperature: 117, seconds: 300, medium: "pressureRelease" },
  ],
  frames: false,
  sampleSeconds: 30,
});
assert.ok(pressRel.bath.at(-1) < 106 && pressRel.bath.at(-1) > 100);

// Effective liquid-phase natural convection speeds yolk heating in realistic Celsius mode.
const convOn = solve({
  stages: [{ temperature: 100, seconds: 360 }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 4,
  propertyScale: "celsius",
  liquidConvection: true,
  frames: false,
  sampleSeconds: 60,
});
const convOff = solve({
  stages: [{ temperature: 100, seconds: 360 }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 4,
  propertyScale: "celsius",
  liquidConvection: false,
  frames: false,
  sampleSeconds: 60,
});
assert.ok(convOn.temperature.at(-1)[0] > convOff.temperature.at(-1)[0] + 2);

// Full-meridian realistic ovoid geometry with blunt-end air cell and buoyant off-center yolk.
const realEgg = solve({
  stages: [{ temperature: 100, seconds: 420 }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 4,
  propertyScale: "celsius",
  realisticGeometry: true,
  eggAgeDays: 14,
  frames: true,
  sampleSeconds: 120,
});
assert.equal(realEgg.fullMeridian, true);
assert.ok(realEgg.yolkOffset > 0);
assert.ok(realEgg.airCellZ > -58 / 2);
assert.ok(realEgg.temperature.at(-1).every(Number.isFinite));
assert.ok(realEgg.degree.at(-1).every(Number.isFinite));
// Air cell insulates the blunt bottom end relative to the pointed top end.
const lastFrameT = realEgg.frames.at(-1).temperature;
const bottomNearT = lastFrameT[Math.round(realEgg.nz * 0.15) * realEgg.nr];
const topNearT = lastFrameT[Math.round(realEgg.nz * 0.85) * realEgg.nr];
assert.ok(Number.isFinite(bottomNearT) && Number.isFinite(topNearT));
assert.ok(bottomNearT < topNearT);

// Egg age increases heat-resistant S-ovalbumin, reducing effective ovalbumin denaturation at 80 C.
const fresh80 = solve({
  stages: [{ temperature: 80, seconds: 900 }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 20,
  propertyScale: "celsius",
  eggAgeDays: 0,
  frames: true,
  sampleSeconds: 300,
});
const aged80 = solve({
  stages: [{ temperature: 80, seconds: 900 }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 20,
  propertyScale: "celsius",
  eggAgeDays: 21,
  frames: true,
  sampleSeconds: 300,
});
assert.ok(aged80.whiteProteins.at(-1)[0] < fresh80.whiteProteins.at(-1)[0] - 0.15);

// Green-ring (FeS) propensity is high after prolonged boiling, negligible for periodic cooking.
const overboiled = solve({
  stages: [{ temperature: 100, seconds: 1200 }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 20,
  propertyScale: "celsius",
  frames: false,
  sampleSeconds: 120,
});
const periodicMild = solve({
  stages: Array.from({ length: 16 }, (_, i) => ({
    temperature: i % 2 === 0 ? 100 : 30,
    seconds: 120,
  })),
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 20,
  propertyScale: "celsius",
  frames: false,
  sampleSeconds: 120,
});
assert.ok(overboiled.greenRing.at(-1) > 0.7);
assert.ok(periodicMild.greenRing.at(-1) < 0.15);
assert.ok(overboiled.greenRing.at(-1) > periodicMild.greenRing.at(-1) * 5);

// Altitude reduces boiling point, gauge pressure-steam temperature, and oven/air-fryer convection,
// while increasing uncovered pot evaporation.
const ovenSea = solve({
  stages: [{ temperature: 163, seconds: 1440, medium: "oven" }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 4,
  altitude: 0,
  propertyScale: "celsius",
  frames: false,
  sampleSeconds: 120,
});
const ovenHigh = solve({
  stages: [{ temperature: 163, seconds: 1440, medium: "oven" }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 4,
  altitude: 1600,
  propertyScale: "celsius",
  frames: false,
  sampleSeconds: 120,
});
assert.ok(ovenHigh.temperature.at(-1)[0] < ovenSea.temperature.at(-1)[0] - 0.8);

const pressSea = solve({
  stages: [{ temperature: 117, seconds: 300, medium: "pressure" }],
  altitude: 0,
  frames: false,
  sampleSeconds: 60,
});
const pressHigh = solve({
  stages: [{ temperature: 117, seconds: 300, medium: "pressure" }],
  altitude: 1600,
  frames: false,
  sampleSeconds: 60,
});
assert.ok(pressHigh.bath.at(-1) < pressSea.bath.at(-1) - 2);
assert.ok(
  potHeatLossWatts(90, 20, 1.5, "stainless", false, false, 0.83) >
    potHeatLossWatts(90, 20, 1.5, "stainless", false, false, 1.0) * 1.1,
);

// Combi steam oven (100% RH) condenses below dew point and heats far faster than 0% RH dry convection.
const combiWet = solve({
  stages: [{ temperature: 65, seconds: 1200, medium: "combi", rh: 100, h: 30 }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 4,
  propertyScale: "celsius",
  frames: false,
  sampleSeconds: 120,
});
const combiDry = solve({
  stages: [{ temperature: 65, seconds: 1200, medium: "combi", rh: 0, h: 30 }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 4,
  propertyScale: "celsius",
  frames: false,
  sampleSeconds: 120,
});
assert.ok(combiWet.temperature.at(-1)[0] > combiDry.temperature.at(-1)[0] + 15);

// Oil bath (140 C, h = 350) is uncapped above 100 C and heats far faster than air fryer at 140 C.
const oilRun = solve({
  stages: [{ temperature: 140, seconds: 300, medium: "oil" }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 4,
  propertyScale: "celsius",
  frames: false,
  sampleSeconds: 60,
});
const af140 = solve({
  stages: [{ temperature: 140, seconds: 300, medium: "airFryer", h: 28 }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 4,
  propertyScale: "celsius",
  frames: false,
  sampleSeconds: 60,
});
assert.ok(oilRun.temperature.at(-1)[0] > af140.temperature.at(-1)[0] + 20);

// Cold-start oven preheat ramp heats slower than preheated oven.
const ovenPre = solve({
  stages: [{ temperature: 163, seconds: 1200, medium: "oven", preheatSeconds: 600 }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 4,
  propertyScale: "celsius",
  frames: false,
  sampleSeconds: 120,
});
const ovenHot = solve({
  stages: [{ temperature: 163, seconds: 1200, medium: "oven" }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 4,
  propertyScale: "celsius",
  frames: false,
  sampleSeconds: 120,
});
assert.ok(ovenPre.temperature.at(-1)[0] < ovenHot.temperature.at(-1)[0] - 10);

// Quail egg heats far faster than a Large chicken egg.
const quail = solve({
  stages: [{ temperature: 100, seconds: 150 }],
  width: 25,
  length: 32,
  yolk: 8.5,
  initial: 4,
  propertyScale: "celsius",
  frames: false,
  sampleSeconds: 30,
});
const largeChicken = solve({
  stages: [{ temperature: 100, seconds: 150 }],
  width: 44,
  length: 58,
  yolk: 13.5,
  initial: 4,
  propertyScale: "celsius",
  frames: false,
  sampleSeconds: 30,
});
assert.ok(quail.temperature.at(-1)[0] > largeChicken.temperature.at(-1)[0] + 30);
