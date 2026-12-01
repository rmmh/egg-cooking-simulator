// Regenerate the four modeled comparison states with node texture-references.mjs.
// Columns per regime: [yolkCenter, yolkMean, yolkHardening, albumenMean, ovalbumin, ovotransferrin].
import fs from "node:fs";
import { solve } from "./solver.ts";

const stage = (temperature, seconds) => ({ temperature, seconds });
const schedules = {
  "Sous vide": [stage(65, 3600)],
  "Soft-boiled": [stage(100, 360)],
  Periodic: Array.from({ length: 8 }, () => [
    stage(100, 120),
    stage(30, 120),
  ]).flat(),
  "Hard-boiled": [stage(100, 720)],
};
const references = {};
for (const propertyScale of ["kelvin", "celsius"]) {
  references[propertyScale] = {};
  for (const [name, stages] of Object.entries(schedules)) {
    const result = solve({ propertyScale, stages });
    const [yolkMean, albumenMean] = result.phaseDegree.at(-1);
    const [ovalbumin, ovotransferrin] = result.whiteProteins.at(-1);
    const yolkCenter = result.degree.at(-1)[0];
    const yolkHardening = result.yolkHardening.at(-1);
    references[propertyScale][name] = [
      yolkCenter,
      yolkMean,
      yolkHardening,
      albumenMean,
      ovalbumin,
      ovotransferrin,
    ];
  }
}
fs.writeFileSync(
  new URL("./texture-references.json", import.meta.url),
  JSON.stringify(references, null, 2) + "\n",
);
