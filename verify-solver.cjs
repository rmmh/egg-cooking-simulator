// Run with node verify-solver.cjs. Compare against independently read figure
// landmarks, a refined discretization and the exact isothermal kinetics.
const assert = require("node:assert/strict");
const { solve } = require("./solver.js");
const reference = require("./figure-reference.json");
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

// In the limit of a tiny yolk and a small temperature step, the heat
// equation reduces to constant-property conduction in a homogeneous sphere.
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

// At uniform temperature the volume means equal the analytic conversions
// for their respective phases, including shared interface nodes.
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
}
