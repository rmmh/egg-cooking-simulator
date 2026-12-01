// Axisymmetric linear finite elements on a quarter meridian. Reflection about
// the equator and rotation about the polar axis generate the complete egg.
"use strict";
const vector = (n) => new Float64Array(n);
const GAS = 8.314462618;
function frequency(celsius, yolk) {
  return (
    (yolk ? 2.72e50 : 4.85e60) *
    Math.exp(-(yolk ? 344300 : 418500) / (GAS * (celsius + 273.15)))
  );
}

// Weijers et al. (2003), Table 1, purified WCFS ovalbumin, pH 7.
// Arrhenius line through the observed half-times at 68.5 and 80 °C.
const ovalbuminSlope = Math.log(320 / 1.2) / (1 / 341.65 - 1 / 353.15);
function ovalbuminRate(celsius) {
  return Math.LN2 / 72 * Math.exp(ovalbuminSlope * (1 / 353.15 - 1 / (celsius + 273.15)));
}

// Nakamura et al. (1979), Fig. 1: approximate soluble fractions after
// 300 s at pH 8. Apparent first-order loss is an extension of that assay.
const ovtRates = [1, 0.73, 0.49, 0.45].map(fraction => -Math.log(fraction) / 300);
function ovotransferrinRate(celsius) {
  const position = Math.max(0, Math.min(3, (celsius - 55) / 5));
  const lower = Math.min(2, Math.floor(position));
  return ovtRates[lower] + (position - lower) * (ovtRates[lower + 1] - ovtRates[lower]);
}

function makeMesh(radius, height, yolk, rings) {
  const angles = Math.max(8, Math.round(rings * 0.85));
  const inner = Math.max(
    2,
    Math.min(rings - 2, Math.round((rings * yolk) / radius)),
  );
  const stride = angles + 1;
  const count = 1 + rings * stride;
  const firstBoundary = count - stride;
  const r = vector(count),
    z = vector(count);
  const index = (i, j) => (i === 0 ? 0 : 1 + (i - 1) * stride + j);
  const outer = (angle) =>
    1 / Math.hypot(Math.cos(angle) / radius, Math.sin(angle) / height);
  const elements = [];
  const neighbors = Array.from({ length: firstBoundary }, () => []);
  function triangle(ids, inYolk) {
    const [a, b, c] = ids;
    const twiceArea = Math.abs(
      (r[b] - r[a]) * (z[c] - z[a]) - (r[c] - r[a]) * (z[b] - z[a]),
    );
    const dr = [z[b] - z[c], z[c] - z[a], z[a] - z[b]];
    const dz = [r[c] - r[b], r[a] - r[c], r[b] - r[a]];
    const sumR = r[a] + r[b] + r[c];
    const weights = [],
      masses = [],
      slots = [];
    for (let i = 0; i < 3; i++) {
      masses.push((twiceArea * (sumR + r[ids[i]])) / 24);
      for (let j = 0; j < 3; j++) {
        weights.push(
          ((dr[i] * dr[j] + dz[i] * dz[j]) * sumR) / (6 * twiceArea),
        );
        const row = neighbors[ids[i]];
        let slot = -1;
        if (row && ids[j] < firstBoundary && i !== j) {
          slot = row.indexOf(ids[j]);
          if (slot < 0) slot = row.push(ids[j]) - 1;
        }
        slots.push(slot);
      }
    }
    elements.push({ ids, inYolk, masses, weights, slots });
  }
  for (let i = 1; i <= rings; i++) {
    for (let j = 0; j <= angles; j++) {
      const angle = (Math.PI * j) / (2 * angles);
      const d =
        i <= inner
          ? (yolk * i) / inner
          : yolk + ((outer(angle) - yolk) * (i - inner)) / (rings - inner);
      const p = index(i, j);
      r[p] = d * Math.cos(angle);
      z[p] = d * Math.sin(angle);
      if (j === 0) continue;
      triangle([index(i - 1, j - 1), index(i, j - 1), p], i <= inner);
      if (i > 1)
        triangle([index(i - 1, j - 1), p, index(i - 1, j)], i <= inner);
    }
  }
  // Display coordinates use regular sampling. Field integration stays on
  // the conforming mesh, including the exact equatorial yolk boundary.
  function sampler(x, y) {
    const angle = Math.atan2(y, x),
      dist = Math.hypot(x, y);
    const edge = outer(angle);
    if (dist > edge + 1e-12) return null;
    const u =
      dist <= yolk
        ? (inner * dist) / yolk
        : inner + ((rings - inner) * (dist - yolk)) / (edge - yolk);
    const v = (angle * angles) / (Math.PI / 2);
    const i = Math.min(rings - 1, Math.floor(u)),
      j = Math.min(angles - 1, Math.floor(v));
    const f = u - i,
      g = v - j;
    const ids = [
      index(i, j),
      index(i + 1, j),
      index(i, j + 1),
      index(i + 1, j + 1),
    ];
    const weights = [(1 - f) * (1 - g), f * (1 - g), (1 - f) * g, f * g];
    return (field) =>
      weights[0] * field[ids[0]] +
      weights[1] * field[ids[1]] +
      weights[2] * field[ids[2]] +
      weights[3] * field[ids[3]];
  }
  return {
    count,
    firstBoundary,
    elements,
    neighbors,
    sampler,
    index,
    inner,
    angles,
  };
}

function heatStepper(mesh, initial, kelvinFits) {
  const { count, firstBoundary: n, elements, neighbors } = mesh;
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
  function multiply(field, out) {
    for (let i = 0; i < n; i++) {
      let value = diag[i] * field[i];
      for (let j = offsets[i]; j < offsets[i + 1]; j++)
        value += off[j] * field[columns[j]];
      out[i] = value;
    }
  }
  function advance(dt, bath) {
    diag.fill(0);
    off.fill(0);
    rhs.fill(0);
    temperature.fill(bath, n);
    for (const { ids, inYolk, masses, weights, slots } of elements) {
      const t =
        (temperature[ids[0]] + temperature[ids[1]] + temperature[ids[2]]) / 3 +
        (kelvinFits ? 273.15 : 0);
      const k = inYolk ? 0.395 + 0.0008 * t : 0.5125 + 0.0013 * t;
      const capacity = inYolk
        ? 3120 * (1037.3 - 0.1386 * t - 0.0023 * t * t)
        : 3800 * (1043.3 - 0.0115 * t - 0.0041 * t * t);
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
  }
  return { temperature, advance };
}

function solve(config) {
  const {
    width = 50,
    length = 70,
    yolk = 15,
    initial = 20,
    resolution = 24,
    step = 2,
    stages,
  } = config;
  const geometry = [width, length, yolk, initial, resolution, step];
  if (
    !geometry.every(Number.isFinite) ||
    yolk <= 0 ||
    2 * yolk >= Math.min(width, length) ||
    !Number.isInteger(resolution) ||
    resolution < 8 ||
    resolution > 100 ||
    step <= 0 ||
    !Array.isArray(stages) ||
    !stages.length ||
    stages.some(
      (s) =>
        !Number.isFinite(s.seconds) ||
        s.seconds <= 0 ||
        !Number.isFinite(s.temperature),
    )
  )
    throw Error("Check egg dimensions, mesh resolution and bath stages.");
  const radius = width / 2000,
    height = length / 2000;
  const mesh = makeMesh(radius, height, yolk / 1000, resolution);
  const { temperature: T, advance } = heatStepper(
    mesh,
    initial,
    config.propertyScale !== "celsius",
  );
  const nr = resolution + 1,
    nz = Math.max(8, Math.round((resolution * height) / radius)) + 1;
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
  const probes = distances.map((d) => mesh.sampler(d / 1000, 0));
  const grid = Array.from({ length: nr * nz }, (_, i) =>
    mesh.sampler(
      (radius * (i % nr)) / (nr - 1),
      (height * Math.floor(i / nr)) / (nz - 1),
    ),
  );
  const result = {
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
    propertyScale: config.propertyScale === "celsius" ? "celsius" : "kelvin",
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
  // Gelation is local. Integrate the first-order hazard independently for
  // each phase so interpolating across the yolk boundary never blends X.
  const probeDose = vector(probes.length),
    yolkDose = vector(mesh.count),
    whiteDose = vector(mesh.count),
    ovalbuminDose = vector(mesh.count),
    ovotransferrinDose = vector(mesh.count);
  // Lumped nodal volumes integrate the axisymmetric r dA measure. Shared
  // interface nodes contribute separately on the two sides of the interface.
  const phaseWeights = [vector(mesh.count), vector(mesh.count)];
  for (const { ids, inYolk, masses } of mesh.elements) {
    const weights = phaseWeights[inYolk ? 0 : 1];
    ids.forEach((id, i) => {
      weights[id] += masses[i];
    });
  }
  for (const weights of phaseWeights) {
    const volume = weights.reduce((sum, weight) => sum + weight, 0);
    weights.forEach((weight, i) => {
      weights[i] = weight / volume;
    });
  }
  function record(bath) {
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
    if (config.frames === false) {
      result.profiles.push(Float32Array.from(grid.slice(0, nr), (p) => p(T)));
      return;
    }
    result.phaseDegree.push(
      [yolkDose, whiteDose].map((dose, phase) =>
        phaseWeights[phase].reduce(
          (sum, weight, i) => sum + weight * -Math.expm1(-dose[i]),
          0,
        ),
      ),
    );
    result.whiteProteins.push([ovalbuminDose, ovotransferrinDose].map(dose =>
      phaseWeights[1].reduce((sum, weight, i) => sum + weight * -Math.expm1(-dose[i]), 0)
    ));
    const temperature = new Float32Array(grid.length),
      degree = new Float32Array(grid.length);
    grid.forEach((p, i) => {
      temperature[i] = p ? p(T) : NaN;
      const d = Math.hypot(
        ((width / 2) * (i % nr)) / (nr - 1),
        ((length / 2) * Math.floor(i / nr)) / (nz - 1),
      );
      degree[i] = p ? -Math.expm1(-p(d <= yolk ? yolkDose : whiteDose)) : NaN;
    });
    result.profiles.push(temperature.slice(0, nr));
    result.frames.push({ temperature, degree });
  }
  const previous = vector(mesh.count);
  record(stages[0].temperature);
  for (const stage of stages) {
    const end = time + stage.seconds,
      bath = stage.temperature;
    T.fill(bath, mesh.firstBoundary);
    // Include both sides of each instantaneous boundary change.
    record(bath);
    while (time < end - 1e-9) {
      const next = Math.min(time + step, end, tick * sample);
      const dt = next - time;
      previous.set(T);
      advance(dt, bath);
      for (let i = 0; config.frames !== false && i < T.length; i++) {
        const mid = (T[i] + previous[i]) / 2;
        yolkDose[i] += dt * frequency(mid, true);
        whiteDose[i] += dt * frequency(mid, false);
        if (phaseWeights[1][i] > 0) {
          ovalbuminDose[i] += dt * ovalbuminRate(mid);
          ovotransferrinDose[i] += dt * ovotransferrinRate(mid);
        }
      }
      for (let i = 0; i < probes.length; i++)
        probeDose[i] +=
          dt *
          frequency(
            (probes[i](T) + probes[i](previous)) / 2,
            distances[i] <= yolk,
          );
      time = next;
      const atSample = time >= tick * sample - 1e-9;
      if (atSample || time >= end - 1e-9) record(bath);
      if (atSample) tick++;
    }
  }
  return result;
}
if (typeof module !== "undefined") module.exports = { solve };
if (
  typeof WorkerGlobalScope !== "undefined" &&
  self instanceof WorkerGlobalScope
) {
  self.onmessage = ({ data }) => {
    try {
      self.postMessage({ result: solve(data) });
    } catch (error) {
      self.postMessage({ error: error.message });
    }
  };
}
