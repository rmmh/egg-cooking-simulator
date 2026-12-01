// Regenerate the four modeled comparison states with node texture-references.cjs.
const fs = require("node:fs");
const { solve } = require("./solver.js");
const stage = (temperature, seconds) => ({temperature, seconds});
const schedules = {
  "Sous vide": [stage(65, 3600)],
  "Soft-boiled": [stage(100, 360)],
  "Periodic": Array.from({length:8}, () => [stage(100,120), stage(30,120)]).flat(),
  "Hard-boiled": [stage(100,720)],
};
const references = {};
for (const propertyScale of ["kelvin", "celsius"]) {
  references[propertyScale] = {};
  for (const [name, stages] of Object.entries(schedules)) {
    const result = solve({propertyScale, stages});
    references[propertyScale][name] = [...result.phaseDegree.at(-1), ...result.whiteProteins.at(-1)];
  }
}
fs.writeFileSync(__dirname + "/texture-references.json", JSON.stringify(references,null,2) + "\n");
