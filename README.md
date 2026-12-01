# Ovum Lab

A browser-based finite-element simulation of the heat transfer and gelation model in [*Periodic cooking of eggs*](https://www.nature.com/articles/s44172-024-00334-w). Compare volume-averaged yolk and albumen gelation at each time step. Edit bath temperatures, durations, repetitions, egg dimensions and initial temperature. Scrub the cross-section or plot temperature, cooking degree and instantaneous rate at equatorial probes. The paper figures page runs the four reference schedules and exports SVG figures and CSV histories.

## Run locally

Use Node 22.12 or later.

```sh
npm ci
npm run dev
```

Run `npm test` to compare published landmarks, check isothermal kinetics and measure spatial and temporal refinement error. Run `npm run build` to generate the static site in `dist/` and `npm run preview` to serve that build.

## GitHub Pages

Select **GitHub Actions** in the repository's Pages settings. A push to `main` or a manual run of the Pages workflow builds and deploys both pages and the simulation worker. Relative asset URLs support repository subpaths.

## Interpreting the two model conventions

The four paper presets default to a reconstruction inferred from the published heating curves. Onsen and custom schedules start with the Celsius convention specified by the original material-property study. Either convention can be selected for any schedule. Both use kelvin in the Arrhenius equation. See [model details and numerical discrepancies](MODEL.md).
