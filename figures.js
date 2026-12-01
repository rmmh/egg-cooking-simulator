import "@m3e/web/theme";
import "@m3e/web/button";
import "@m3e/web/card";

const stage = (temperature, seconds) => ({ temperature, seconds });
const schedules = {
  periodic: Array.from({ length: 8 }, () => [
    stage(100, 120),
    stage(30, 120),
  ]).flat(),
  hard: [stage(100, 720)],
  soft: [stage(100, 360)],
  sous: [stage(65, 3600)],
};
const reference = fetch(
  new URL("./figure-reference.json", import.meta.url),
).then((response) => response.json());
const paper = document.querySelector("#paper").href;
const plots = document.querySelector("#sheets");
const probeStyles = {
  0: ["#992d14"],
  5: ["#d34b1f"],
  10: ["#f07e24"],
  14: ["#ca802b", "5 3"],
  15: ["#c28f21"],
  16: ["#697674", "5 3"],
  20: ["#73767a"],
  25: ["#202624"],
};
const ink = "#292e2a";
const svgNS = "http://www.w3.org/2000/svg";
const node = (tag, attrs, parent, content) => {
  const el = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  if (content !== undefined) el.textContent = content;
  parent.appendChild(el);
  return el;
};
const label = (parent, x, y, content, size = 12, attrs = {}) =>
  node("text", { x, y, "font-size": size, ...attrs }, parent, content);
const line = (parent, x1, y1, x2, y2, attrs = {}) =>
  node("line", { x1, y1, x2, y2, stroke: "#dce1d9", ...attrs }, parent);
const timeTicks = {
  32: [0, 4, 8, 12, 16, 20, 24, 28, 32],
  12: [0, 2, 4, 6, 8, 10, 12],
  6: [0, 1, 2, 3, 4, 5, 6],
  60: [0, 10, 20, 30, 40, 50, 60],
};

function solve(stages) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./solver.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = ({ data }) => {
      if (!data.result && !data.error) return;
      worker.terminate();
      if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message));
    };
    worker.postMessage({ stages, sampleSeconds: 30, frames: false });
  });
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function exportCsv(results, number) {
  const rows = ["regime,time_s,bath_C,r_mm,temperature_C,degree,rate_per_s"];
  for (const [name, r] of Object.entries(results)) {
    r.times.forEach((t, i) =>
      r.distances.forEach((d, j) => {
        rows.push(
          [
            name,
            t,
            r.bath[i],
            d,
            r.temperature[i][j],
            r.degree[i][j],
            r.rate[i][j],
          ].join(","),
        );
      }),
    );
  }
  download(
    new Blob([rows.join("\n")], { type: "text/csv" }),
    "figure-" + number + "-probes.csv",
  );
}

function figure(number, title, height, caption) {
  const section = document.createElement("m3e-card");
  section.setAttribute("variant", "elevated");
  section.className = "figure";
  section.innerHTML =
    '<div class="card-body"><div class="figure-heading"><h2></h2><div class="actions"><m3e-button variant="tonal" size="small" disabled>Save SVG</m3e-button><m3e-button variant="tonal" size="small" disabled>Probe CSV</m3e-button></div></div><div class="stage" aria-live="polite"><p>Solving the heat equation…</p></div><small></small></div>';
  section.querySelector("h2").textContent = "Figure " + number + " · " + title;
  section.querySelector("small").textContent = caption + " ";
  const link = document.createElement("a");
  link.href = paper + "#Fig" + number;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = "Published figure ↗";
  section.querySelector("small").append(link);
  plots.append(section);
  const svg = document.createElementNS(svgNS, "svg");
  Object.entries({
    xmlns: svgNS,
    width: 1040,
    height: height,
    viewBox: "0 0 1040 " + height,
    role: "img",
    fill: ink,
    "font-family": "Arial, sans-serif",
    "aria-label": title,
  }).forEach(([key, v]) => svg.setAttribute(key, v));
  node("title", {}, svg, title);
  node("rect", { width: 1040, height, fill: "white" }, svg);
  label(svg, 30, 35, "Figure " + number + "   /   " + title, 21, {
    "font-weight": "bold",
  });
  return {
    svg,
    finish(results) {
      section.querySelector(".stage").replaceChildren(svg);
      const [save, csv] = section.querySelectorAll("m3e-button");
      save.disabled = csv.disabled = false;
      save.onclick = () =>
        download(
          new Blob([svg.outerHTML], { type: "image/svg+xml" }),
          "figure-" + number + ".svg",
        );
      csv.onclick = () => exportCsv(results, number);
    },
    fail(err) {
      section.querySelector(".stage").textContent =
        "Calculation failed. " + err.message;
    },
  };
}

function legend(svg, distances) {
  let x = 31;
  label(svg, 1035, 35, "○   Published center samples", 13, {
    "text-anchor": "end",
  });
  label(svg, x, 65, "Equatorial probes", 12, { "font-weight": "bold" });
  x += 130;
  for (const d of distances) {
    const [stroke, dashes = "none"] = probeStyles[d];
    line(svg, x, 61, x + 24, 61, {
      stroke,
      "stroke-width": 2,
      "stroke-dasharray": dashes,
    });
    label(svg, x + 29, 65, d + " mm");
    x += 101;
  }
}

function axes(svg, panel, options) {
  const {
    title,
    xticks,
    yticks,
    xlabel = "Time (min)",
    ylabel,
    xDomain,
    yDomain,
  } = options;
  const ox = (panel % 2) * 510 + 18,
    oy = Math.floor(panel / 2) * 280 + 89;
  const left = ox + 68,
    right = ox + 478,
    top = oy + 30,
    bottom = oy + 213;
  const [xmin, xmax] = xDomain,
    [ymin, ymax] = yDomain;
  const x = (val) => left + ((val - xmin) / (xmax - xmin)) * (right - left);
  const y = (val) => bottom - ((val - ymin) / (ymax - ymin)) * (bottom - top);
  label(
    svg,
    ox + 10,
    oy + 11,
    String.fromCharCode(97 + panel) + "    " + title,
    17,
    { "font-weight": "bold" },
  );
  yticks.forEach((t) => {
    line(svg, left, y(t), right, y(t));
    label(svg, left - 8, y(t) + 4, t, 12, { "text-anchor": "end" });
    if (options.perMinute)
      label(svg, right + 4, y(t) + 4, Number((60 * t).toPrecision(3)), 11);
  });
  xticks.forEach((t) => {
    line(svg, x(t), bottom, x(t), bottom + 4, { stroke: ink });
    label(svg, x(t), bottom + 18, t, 12, { "text-anchor": "middle" });
  });
  line(svg, left, top, left, bottom, { stroke: ink });
  line(svg, left, bottom, right, bottom, { stroke: ink });
  label(svg, (left + right) / 2, bottom + 38, xlabel, 13, {
    "text-anchor": "middle",
  });
  const ty = (top + bottom) / 2;
  if (options.perMinute)
    label(svg, right + 27, ty, "min⁻¹", 12, {
      "text-anchor": "middle",
      transform: "rotate(-90 " + (right + 27) + " " + ty + ")",
    });
  label(svg, ox + 15, ty, ylabel, 13, {
    "text-anchor": "middle",
    transform: "rotate(-90 " + (ox + 15) + " " + ty + ")",
  });
  const clipId =
    "clip-" + svg.getAttribute("viewBox").split(" ").at(-1) + "-" + panel;
  node(
    "rect",
    { x: left, y: top - 1, width: right - left, height: bottom - top + 2 },
    node("clipPath", { id: clipId }, svg),
  );
  const curves = node("g", { "clip-path": "url(#" + clipId + ")" }, svg);
  return {
    referencePoints(samples, column) {
      for (const row of samples) {
        if (row[column] !== null)
          node(
            "circle",
            {
              cx: x(row[0]),
              cy: y(row[column]),
              r: 3,
              fill: "white",
              stroke: "#572312",
              "stroke-width": 1.3,
              class: "reference-point",
            },
            curves,
          );
      }
    },
    draw(xs, ys, stroke, dashes = "none", attrs = {}) {
      const points = Array.from(
        xs,
        (v, i) => x(v).toFixed(2) + "," + y(ys[i]).toFixed(2),
      ).join(" ");
      node(
        "polyline",
        {
          points,
          fill: "none",
          stroke,
          "stroke-width": 1.7,
          "stroke-dasharray": dashes,
          ...attrs,
        },
        curves,
      );
    },
  };
}

function histories(svg, panel, r, key, distances, title, referenceSamples) {
  const minutes = Array.from(r.times, (t) => t / 60),
    duration = Math.round(minutes.at(-1));
  const options = {
    title,
    xticks: timeTicks[duration],
    xDomain: [0, duration],
  };
  let skip = 0;
  if (key === "temperature")
    Object.assign(options, {
      ylabel: "Temperature (K)",
      yticks: [280, 300, 320, 340, 360, 380],
      yDomain: [280, 380],
    });
  if (key === "degree")
    Object.assign(options, {
      ylabel: "Degree of cooking",
      yticks: [0, 0.25, 0.5, 0.75, 1],
      yDomain: [0, 1.04],
    });
  if (key === "rate") {
    // The surface reaction is impulsive on immersion. Use the paper's half-minute output cadence.
    skip = 1;
    const peak = Math.max(
      0.001,
      ...r.times.map((t, i) =>
        t > 0 && Math.abs(t / 30 - Math.round(t / 30)) < 1e-6
          ? Math.max(...r.rate[i])
          : 0,
      ),
    );
    const scale = 10 ** Math.floor(Math.log10(peak));
    const cap = Math.ceil(peak / scale) * scale;
    Object.assign(options, {
      perMinute: true,
      ylabel: "Cooking rate (s⁻¹)",
      yticks: [0, 0.5 * cap, cap].map((t) => Number(t.toPrecision(3))),
      yDomain: [0, cap],
    });
  }
  const chart = axes(svg, panel, options);
  for (const d of distances) {
    const j = Array.from(r.distances).findIndex((x) => Math.abs(x - d) < 0.001);
    if (j < 0) throw new Error("Missing " + d + " mm probe");
    const xs = [],
      ys = [];
    for (let i = skip; i < minutes.length; i++) {
      if (
        key === "rate" &&
        (r.times[i] === 0 ||
          Math.abs(r.times[i] / 30 - Math.round(r.times[i] / 30)) > 1e-6)
      )
        continue;
      xs.push(minutes[i]);
      ys.push(r[key][i][j] + (key === "temperature" ? 273.15 : 0));
    }
    chart.draw(xs, ys, ...probeStyles[d]);
  }
  if (referenceSamples)
    chart.referencePoints(referenceSamples, key === "temperature" ? 1 : 2);
}

const fig1 = figure(
  1,
  "Periodic cooking",
  640,
  "Hot and cool profiles show the temperature field every 30 s. The rate panel begins at 30 s, after the shell’s initial immersion transient. The right-hand rate scale gives conversions per minute for comparison with the published peak heights.",
);
const fig2 = figure(
  2,
  "Constant-temperature baths",
  920,
  "Each row uses one bath schedule. All distances are measured along the equator from the center of the yolk.",
);
const periodicProbes = [0, 5, 15, 14, 16, 20, 25],
  constantProbes = [0, 5, 10, 14, 16, 20, 25];

function renderPeriodic(r, ref) {
  legend(fig1.svg, periodicProbes);
  const bathChart = axes(fig1.svg, 0, {
    title: "Imposed bath temperature",
    xticks: timeTicks[32],
    yticks: [280, 300, 320, 340, 360, 380],
    xDomain: [0, 32],
    yDomain: [280, 380],
    ylabel: "Temperature (K)",
  });
  const xs = [],
    ys = [];
  let t = 0;
  for (const s of schedules.periodic) {
    xs.push(t / 60, (t + s.seconds) / 60);
    ys.push(s.temperature + 273.15, s.temperature + 273.15);
    t += s.seconds;
  }
  bathChart.draw(xs, ys, "#315848");
  const profiles = axes(fig1.svg, 1, {
    title: "Equatorial profiles · hot / cool",
    xticks: [25, 20, 15, 10, 5, 0],
    yticks: [280, 300, 320, 340, 360, 380],
    xDomain: [25, 0],
    yDomain: [280, 380],
    xlabel: "Distance from center (mm)",
    ylabel: "Temperature (K)",
  });
  r.times.forEach((time, i) => {
    // At a bath switch keep the profile at the end of the preceding stage.
    if (
      (i > 0 && r.times[i - 1] === time) ||
      Math.abs(time / 30 - Math.round(time / 30)) > 1e-6
    )
      return;
    const temperatures = Array.from(r.profiles[i], (v) => v + 273.15);
    const positions = temperatures.map(
      (_, j) => (j * r.width) / 2 / (temperatures.length - 1),
    );
    profiles.draw(
      positions,
      temperatures,
      time === 0 ? "#707771" : r.bath[i] > 65 ? "#cb522e" : "#315baf",
      "none",
      { "stroke-width": 1, opacity: 0.78 },
    );
  });
  histories(
    fig1.svg,
    2,
    r,
    "degree",
    periodicProbes,
    "Local gelation",
    ref.periodic,
  );
  histories(fig1.svg, 3, r, "rate", periodicProbes, "Local gelation rate");
  fig1.finish({ periodic: r });
}

function renderConstant(results, ref) {
  legend(fig2.svg, constantProbes);
  [
    ["hard", "Hard-boiled"],
    ["soft", "Soft-boiled"],
    ["sous", "Sous vide"],
  ].forEach(([id, title], i) => {
    histories(
      fig2.svg,
      i * 2,
      results[id],
      "temperature",
      constantProbes,
      title + " · temperature",
      ref[id === "sous" ? "sousVide" : id],
    );
    histories(
      fig2.svg,
      i * 2 + 1,
      results[id],
      "degree",
      constantProbes,
      title + " · gelation",
      ref[id === "sous" ? "sousVide" : id],
    );
  });
  fig2.finish(results);
}
function benchmark(name, quantity, published) {
  const tr = document.createElement("tr");
  for (const v of [name, published, "Computing…"]) {
    const cell = document.createElement("td");
    cell.textContent = v;
    tr.append(cell);
  }
  document.querySelector("#benchmarks").append(tr);
  return (result) => {
    tr.lastChild.textContent = quantity(result);
  };
}
const lastCenter = (r, key) => r[key].at(-1)[0];
const tests = {
  periodic: [
    benchmark(
      "Periodic · final center temperature",
      (r) => lastCenter(r, "temperature").toFixed(1) + " °C",
      "≈ 67 °C",
    ),
    benchmark(
      "Periodic · final center cooking degree",
      (r) => lastCenter(r, "degree").toFixed(3),
      "≈ 1.00",
    ),
  ],
  hard: [
    benchmark(
      "Hard-boiled · final center temperature",
      (r) => (lastCenter(r, "temperature") + 273.15).toFixed(1) + " K",
      "≈ 371 K",
    ),
  ],
  soft: [
    benchmark(
      "Soft-boiled · final center cooking degree",
      (r) => lastCenter(r, "degree").toFixed(3),
      "≈ 0.45",
    ),
  ],
  sous: [
    benchmark(
      "Sous vide · final shell cooking degree",
      (r) => r.degree.at(-1).at(-1).toFixed(3),
      "≈ 0.39",
    ),
  ],
};
async function calculate(name) {
  const result = await solve(schedules[name]);
  tests[name].forEach((update) => update(result));
  return result;
}
async function runFigures() {
  try {
    renderPeriodic(await calculate("periodic"), await reference);
  } catch (err) {
    fig1.fail(err);
  }
  try {
    const results = {};
    for (const name of ["hard", "soft", "sous"])
      results[name] = await calculate(name);
    renderConstant(results, await reference);
  } catch (err) {
    fig2.fail(err);
  }
}
runFigures();
