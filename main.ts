type Field = "temperature" | "degree";
type History = Field | "rate";
interface Stage {
  temperature: number;
  seconds: number;
}
interface Result {
  width: number;
  length: number;
  yolk: number;
  nr: number;
  nz: number;
  times: number[];
  bath: number[];
  distances: number[];
  temperature: number[][];
  degree: number[][];
  rate: number[][];
  phaseDegree: [number, number][];
  frames: Record<Field, Float32Array>[];
}

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const select = (id: string) => el<HTMLSelectElement>(id);
const value = (id: string) => Number(input(id).value);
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
const regimes = [
  [
    [100, 2],
    [30, 2],
  ],
  [[100, 12]],
  [[100, 6]],
  [[65, 60]],
  [[68, 30]],
  [
    [80, 5],
    [60, 10],
  ],
];
let exposure: number[][] = [];
let result: Result,
  worker: Worker,
  timer: number,
  frame = 0;
function numberBox(
  name: string,
  id: string,
  n: number,
  min: number,
  max: number,
  step = "any",
) {
  return (
    "<label>" +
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
el("geometry").innerHTML =
  numberBox("Width (mm)", "width", 50, 25, 90) +
  numberBox("Length (mm)", "length", 70, 30, 110) +
  numberBox("Yolk radius (mm)", "yolk", 15, 3, 40) +
  numberBox("Initial temp. (°C)", "initial", 20, 0, 100);
function stageEditor(t: number, m: number) {
  const group = document.createElement("fieldset");
  const idx = el("stages").childElementCount;
  group.innerHTML =
    "<legend>Stage " +
    (idx + 1) +
    "</legend>" +
    numberBox("Bath (°C)", "t" + idx, t, 0, 100) +
    numberBox("Time (min)", "m" + idx, m, 0.05, 180);
  el("stages").append(group);
  if (select("regime").selectedIndex === 5 && idx > 0) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Remove stage";
    remove.onclick = () => {
      const rest = [...el("stages").children]
        .filter((row) => row !== group)
        .map((row) => [...row.querySelectorAll("input")].map((n) => +n.value));
      el("stages").replaceChildren();
      rest.forEach(([t, m]) => stageEditor(t, m));
    };
    group.append(remove);
  }
}
function loadPreset() {
  const k = select("regime").selectedIndex;
  el("stages").replaceChildren();
  regimes[k].forEach(([t, m]) => stageEditor(t, m));
  input("cycles").value = k === 0 ? "8" : "1";
  select("scale").value = k >= 4 ? "celsius" : "kelvin";
  el("add").hidden = k !== 5;
}
select("regime").onchange = () => {
  loadPreset();
  el("status").textContent = "Run to apply this schedule.";
};
el("add").onclick = () => stageEditor(65, 5);
function stop() {
  clearInterval(timer);
  timer = 0;
  el("play").textContent = "▶";
  el("play").setAttribute("aria-label", "Play simulation");
}
function run() {
  const stages: Stage[] = [];
  for (let n = 0; n < value("cycles"); n++)
    for (let i = 0; i < el("stages").childElementCount; i++)
      stages.push({
        temperature: value("t" + i),
        seconds: value("m" + i) * 60,
      });
  if (2 * value("yolk") >= Math.min(value("width"), value("length"))) {
    el("status").textContent =
      "The yolk diameter must fit inside both egg dimensions.";
    return;
  }
  if (
    stages.reduce((s, v) => s + v.seconds, 0) > 14400 ||
    stages.length > 200
  ) {
    el("status").textContent =
      "Use up to 4 hours and 200 stages per simulation.";
    return;
  }
  stop();
  worker?.terminate();
  worker = new Worker(new URL("./solver.js", import.meta.url));
  el("status").textContent = "Solving heat transfer and gelation…";
  worker.onmessage = ({ data }) => {
    if (data.error) {
      el("status").textContent = data.error;
      return;
    }
    result = data.result;
    updateExposure();
    frame = result.times.length - 1;
    input("time").max = String(frame);
    el("status").textContent = "Simulation complete";
    el("legend").innerHTML = result.distances
      .map(
        (d, i) =>
          '<span><i style="background:' +
          colors[i % colors.length] +
          '"></i>' +
          Number(d.toFixed(1)) +
          " mm</span>",
      )
      .join("");
    draw();
  };
  worker.onerror = () => {
    el("status").textContent =
      "Solver could not start. Reload the page and try again.";
  };
  worker.postMessage({
    stages,
    width: value("width"),
    length: value("length"),
    yolk: value("yolk"),
    initial: value("initial"),
    propertyScale: select("scale").value,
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
  el("minimum").textContent = low + (q === "degree" ? "" : "°");
  el("maximum").textContent = high + (q === "degree" ? "" : "°");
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
      let sum = 0,
        weight = 0;
      for (let j = 0; j <= 1; j++)
        for (let i = 0; i <= 1; i++) {
          const n = a[(iy + j) * r.nr + ix + i],
            m = (i ? dx : 1 - dx) * (j ? dy : 1 - dy);
          if (Number.isFinite(n)) {
            sum += m * n;
            weight += m;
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
  const max =
      key === "degree"
        ? 1
        : Math.max(0.00001, ...rows.map((row) => Math.max(...row))),
    end = times.at(-1)!;
  const x = (t: number) => 47 + (t / end) * (w - 65),
    y = (n: number) => h - 34 - (n / max) * (h - 50);
  ctx.font = "10px monospace";
  ctx.fillStyle = "#606c62";
  for (let i = 0; i <= 4; i++) {
    ctx.strokeStyle = "#e3e5da";
    ctx.beginPath();
    ctx.moveTo(47, y((max * i) / 4));
    ctx.lineTo(w - 18, y((max * i) / 4));
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(
      Number(((max * i) / 4).toPrecision(2)).toString(),
      41,
      y((max * i) / 4) + 3,
    );
    ctx.textAlign = "center";
    ctx.fillText(
      Number(((end * i) / 240).toFixed(1)).toString(),
      x((end * i) / 4),
      h - 19,
    );
  }
  ctx.fillText("Time (min)", w / 2, h - 4);
  result.distances.forEach((_, j) => {
    ctx.strokeStyle = colors[j % colors.length];
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    rows.forEach((row, i) => {
      if (i) ctx.lineTo(x(times[i]), y(row[j]));
      else ctx.moveTo(x(times[i]), y(row[j]));
    });
    ctx.stroke();
  });
  ctx.strokeStyle = "#273b39";
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(x(times[frame]), 12);
  ctx.lineTo(x(times[frame]), h - 34);
  ctx.stroke();
}
// Interpolate the threshold crossing within each pair of saved samples.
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
function draw() {
  if (!result) return;
  const t = Math.round(result.times[frame]),
    fmt = (v: number) => v.toFixed(1) + " °C";
  input("time").value = String(frame);
  el("clock").textContent =
    Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
  el("center").textContent = fmt(result.temperature[frame][0]);
  el("white").textContent = fmt(result.temperature[frame].at(-2)!);
  el("bath").textContent = fmt(result.bath[frame]);
  el("core-exposure").textContent =
    (exposure[frame][0] / 60).toFixed(1) + " min";
  el("interface-exposure").textContent =
    (exposure[frame][1] / 60).toFixed(1) + " min";
  const [yolk, albumen] = result.phaseDegree[frame];
  for (const [id, mean] of [
    ["yolk", yolk],
    ["albumen", albumen],
  ] as const) {
    el<HTMLProgressElement>(id + "-bar").value = mean;
    el(id + "-mean").textContent = (100 * mean).toFixed(1) + "%";
  }
  slice();
  chart();
}
el("settings").onsubmit = (e) => {
  e.preventDefault();
  run();
};
input("time").oninput = () => {
  stop();
  frame = value("time");
  draw();
};
el("play").onclick = () => {
  if (!result) return;
  if (timer) {
    stop();
    return;
  }
  if (frame === result.times.length - 1) frame = 0;
  el("play").textContent = "Ⅱ";
  el("play").setAttribute("aria-label", "Pause simulation");
  timer = window.setInterval(() => {
    draw();
    if (frame === result.times.length - 1) stop();
    else frame++;
  }, 70);
};
select("field").onchange = draw;
select("quantity").onchange = draw;
window.addEventListener("resize", draw);
loadPreset();
run();
