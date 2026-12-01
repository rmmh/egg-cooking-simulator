import references from "./texture-references.json" with { type: "json" };

export interface TextureInput {
  yolkCenter: number;
  yolkMean: number;
  yolkHardening: number;
  albumenMean: number;
  ovalbumin: number;
  ovotransferrin: number;
  propertyScale: "kelvin" | "celsius";
}

export interface PhaseTexture {
  state: string;
  detail: string;
  hardnessN: number;
  closest: string;
}

export interface TexturePrediction {
  yolk: PhaseTexture;
  albumen: PhaseTexture;
  scaleNote: string | null;
}

// Paper-reproduction reference states (kelvin property convention) are used as
// the experimental anchor because Di Lorenzo et al.'s four cooked eggs map to
// these modeled thermal trajectories.
type RefTuple = [number, number, number, number, number, number];
const benchmarks: [string, RefTuple][] = [
  ["Raw", [0, 0, 0, 0, 0, 0]],
  ...(Object.entries(references.kelvin) as [string, RefTuple][]),
];

function nearest(
  target: [number, number, number],
  pick: (ref: RefTuple) => [number, number, number],
): string {
  let best = "Raw";
  let bestDist = Infinity;
  for (const [name, ref] of benchmarks) {
    const v = pick(ref);
    const d = Math.hypot(target[0] - v[0], target[1] - v[1], target[2] - v[2]);
    if (d < bestDist) {
      bestDist = d;
      best = name;
    }
  }
  return best;
}

export function predictTexture(input: TextureInput): TexturePrediction {
  const {
    yolkCenter,
    yolkMean,
    yolkHardening,
    albumenMean,
    ovalbumin,
    ovotransferrin,
    propertyScale,
  } = input;

  // Yolk classification: combines center gelation (runny vs uniform),
  // mean gelation, and high-temperature LDL/granule hardening (>75-85 °C).
  let yolkState: string;
  let yolkDetail: string;
  if (yolkMean < 0.15) {
    yolkState = "Liquid (raw)";
    yolkDetail = "Minimal yolk protein unfolding; flows freely.";
  } else if (yolkMean < 0.5) {
    yolkState = "Thickening";
    yolkDetail = "Outer yolk is beginning to thicken; interior remains liquid.";
  } else if (yolkHardening >= 0.65) {
    yolkState = "Firm, dry & crumbly";
    yolkDetail =
      "Extensive LDL and granule hardening (>75–85 °C) drives syneresis and a chalky break.";
  } else if (yolkHardening >= 0.25 && yolkCenter >= 0.75) {
    yolkState = "Fudgy / jammy";
    yolkDetail =
      "Fully gelled throughout with moderate granule hardening; sliceable yet moist.";
  } else if (yolkCenter < 0.7) {
    yolkState = "Runny core, soft rim";
    yolkDetail =
      "Steep radial gradient leaves the center fluid while the outer yolk sets.";
  } else if (yolkHardening >= 0.06) {
    yolkState = "Creamy & jammy";
    yolkDetail =
      "Uniformly gelled near 65–70 °C with minimal high-temperature granule hardening.";
  } else {
    yolkState = "Creamy & spreadable";
    yolkDetail =
      "Uniform low-temperature gelation without granule syneresis; custard-like body.";
  }

  // Empirical TPA hardness estimate anchored to Di Lorenzo et al. Table 2
  // (Sous vide 1.59 N, Soft-boiled 3.04 N, Periodic 4.34 N, Hard-boiled 22.13 N).
  const yolkHardnessN =
    1.6 * yolkMean * (0.4 + 0.6 * yolkCenter) +
    20.5 * Math.pow(yolkHardening, 1.2) * (0.25 + 0.75 * yolkCenter);

  // Albumen classification: ovotransferrin (~62.5 °C) forms a soft, loose gel;
  // ovalbumin (~80 °C) builds the firm, opaque elastic network.
  let albumenState: string;
  let albumenDetail: string;
  if (ovotransferrin < 0.2 && albumenMean < 0.1) {
    albumenState = "Liquid (raw)";
    albumenDetail = "Translucent native albumen; neither major protein has unfolded.";
  } else if (ovotransferrin < 0.75 && ovalbumin < 0.15) {
    albumenState = "Cloudy & thickening";
    albumenDetail =
      "Partial ovotransferrin unfolding; milky and mostly fluid.";
  } else if (ovalbumin < 0.15) {
    albumenState = "Silky & loose";
    albumenDetail =
      "Ovotransferrin-only gel; ovalbumin remains native so the white does not fully set.";
  } else if (ovalbumin < 0.65) {
    albumenState = "Soft & custard-like";
    albumenDetail =
      "Ovotransferrin fully denatured with partial ovalbumin networking.";
  } else if (ovalbumin < 0.96) {
    albumenState = "Tender & set";
    albumenDetail =
      "Most ovalbumin has set into a tender, cohesive gel without over-hardening.";
  } else {
    albumenState = "Firm & set";
    albumenDetail =
      "Complete ovotransferrin and ovalbumin denaturation forming a firm, opaque gel.";
  }

  // Empirical TPA hardness estimate anchored to Di Lorenzo et al. Table 2
  // (Sous vide 1.33 N, Periodic 4.73 N, Soft-boiled 9.46 N, Hard-boiled 14.37 N).
  const albumenHardnessN =
    1.3 * ovotransferrin + 9.5 * Math.pow(ovalbumin, 8);

  const scaleNote =
    propertyScale === "celsius"
      ? "Source °C property fits heat more slowly than the paper’s K-fit benchmarks (especially on the 50×70 mm egg); texture states reflect the actual simulated protein denaturation."
      : null;

  return {
    yolk: {
      state: yolkState,
      detail: yolkDetail,
      hardnessN: yolkHardnessN,
      closest: nearest([yolkCenter, yolkMean, yolkHardening], (r) => [
        r[0],
        r[1],
        r[2],
      ]),
    },
    albumen: {
      state: albumenState,
      detail: albumenDetail,
      hardnessN: albumenHardnessN,
      closest: nearest([albumenMean, ovalbumin, ovotransferrin], (r) => [
        r[3],
        r[4],
        r[5],
      ]),
    },
    scaleNote,
  };
}
