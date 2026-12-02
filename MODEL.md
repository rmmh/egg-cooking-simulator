# Model and figure reference

Di Lorenzo and colleagues model heat conduction and irreversible gelation in two homogeneous, isotropic regions. In the paper setup the surface follows the prescribed bath temperature and heat crosses the yolk–albumen interface continuously. A spherical yolk of radius 15 mm sits at the center of an axisymmetric oval 70 mm long and 50 mm wide. The interior starts at 20 °C with cooking degree zero. The model omits internal flow, air cell and moisture transport. [Methods and Table 4](https://www.nature.com/articles/s44172-024-00334-w)

For each phase, the heat balance is ρ cₚ ∂T/∂t = ∇·(k ∇T). Local cooking degree follows dX/dt = K(1 − X), where K = A exp[−E/(R Tₖ)]. Thus X = 1 − exp(−∫K dt), and cooking continues during a cold stage wherever the egg remains warm. Tₖ is absolute temperature in kelvin. In the empirical property fits below T is in °C. [Thermal-property source, Table 1](https://doi.org/10.1002/fsn3.257)

| Property | Yolk | Albumen |
| --- | --- | --- |
| k in W/(m K) | 0.395 + 0.0008 T | 0.5125 + 0.0013 T |
| ρ in kg/m³ | 1037.3 − 0.1386 T − 0.0023 T² | 1043.3 − 0.0115 T − 0.0041 T² |
| cₚ in J/(kg K) | 3120 | 3800 |
| A in s⁻¹ | 2.72 × 10⁵⁰ | 4.85 × 10⁶⁰ |
| E in J/mol | 344300 | 418500 |

## Reading the figures

Figure 1 alternates two minutes at 100 °C and two at 30 °C for eight cycles. It shows the imposed bath temperature, equatorial temperature profiles, local cooking degree and instantaneous cooking rate. Figure 2 compares 12 and 6 minutes at 100 °C and 60 minutes sous vide. The authors report finite-element output at 30-second intervals. Figure 2a and the Figure 1b drawing identify probes 0, 5, 10, 14, 16, 20 and 25 mm from the center. Figure 1d labels the third probe 15 mm.

[Figure reference values](figure-reference.json) give approximate center-curve samples read from the published figures for visual comparison. Some values combine overlapping traces at the plot resolution. The paper's methods specify a 338.15 K sous-vide bath, while the temperature curves in Figure 2e level off near 333 K. A check independent of geometry is possible at the shell. For a 65 °C bath and 3600 s, Table 4 gives albumen X ≈ 0.326 using R = 8.31446 J/(mol K). Figure 2f shows roughly 0.39. The shell result depends only on the prescribed temperature and Eq. 3, so refining the spatial mesh cannot remove this difference. In Figure 1d, the y-axis is labeled `1/s`, while the plotted peak heights (~1.5) match conversions per minute (`1/min`); the figure reproduction page displays both scales.

Figures 3–6 report experimental characterization, including spectroscopy and texture. Comparing these with cooking degree requires separate measurement data and a calibration for the observable being compared. [Paper and supplementary materials](https://pmc.ncbi.nlm.nih.gov/articles/PMC11802719/) · [Authors' data DOI](https://doi.org/10.6084/m9.figshare.26397538)

## Temperature convention for figure reconstruction

The figure-reconstruction option evaluates the two property polynomials using the numerical temperature in kelvin. This is an inference from the plotted heating times. For example, Figure 2c shows a central temperature of about 72 °C after 6 minutes. Entering absolute temperature into the property fits increases conductivity and reduces density, accelerating heating. The underlying physical-property study specifies Celsius. Use the Celsius option when exploring that study's empirical material model. Both options use absolute temperature for the Arrhenius law.

With 24 radial elements and a maximum step of 2 s, this convention gives 72.34 °C at the center after 6 minutes in boiling water, compared with about 72 °C read from Figure 2c. The predicted cooking degree there is 0.33 against about 0.45 in Figure 2d. After 12 minutes the center reaches 96.85 °C and X = 1. After eight periodic cycles it reaches 68.83 °C and X = 0.977. The paper describes a periodic center temperature near 67 °C. The Celsius-fit calculation gives a center near 30 °C after six minutes. These comparisons quantify sensitivity to the convention and the residual difference from the published curves.

The browser solver takes the unspecified oval contour to be an ellipsoid of revolution. It uses linear triangular elements on a quarter meridian aligned with the yolk boundary, axisymmetric volume weighting, lumped heat capacity and backward Euler time steps. Symmetry planes have zero normal heat flux. The two regions share temperature nodes at the interface. Gelation accumulates separately in each phase with the Arrhenius frequency evaluated at the midpoint temperature of each time step. A bath switch changes surface temperature immediately and preserves the accumulated cooking degree.

## Gelation, texture prediction and overcooking

The phase readouts average local cooking degree over yolk or albumen volume using the axisymmetric finite-element weights. Each phase uses its own kinetic constants. These values describe bulk gelation progress.

To predict texture beyond bulk cooking degree, the solver integrates three additional first-order Arrhenius processes over the mesh:

- **Ovotransferrin denaturation** (albumen): $E_a = 320\text{ kJ/mol}$, anchored at $t_{1/2} = 300\text{ s}$ at $62.5^\circ\text{C}$ (apo-ovotransferrin thermal onset at 60–65 °C; Yamashita et al. 1998, Nakamura et al. 1979, Donovan & Ross 1975). Drives the soft, loose albumen gel in sous vide and onsen eggs.
- **Ovalbumin denaturation & egg age (S-ovalbumin)** (albumen): two-point Arrhenius fit through $t_{1/2} = 320\text{ min}$ at $68.5^\circ\text{C}$ and $1.2\text{ min}$ at $80^\circ\text{C}$ ($E_a \approx 487\text{ kJ/mol}$, Weijers et al. 2003, Table 1, purified ovalbumin at pH 7). As eggs age, $\text{CO}_2$ loss raises albumen pH (7.6 → 9.2) and converts native ovalbumin into heat-resistant S-ovalbumin ($T_d \approx 84.5^\circ\text{C}$, $E_a = 450\text{ kJ/mol}$, $t_{1/2} = 180\text{ s}$ at $85^\circ\text{C}$; Huang et al. 2012), modeled via `eggAgeDays` blending native and S-ovalbumin fractions ($f_S \in [0.05, 0.85]$).
- **Yolk LDL/granule hardening** (yolk): $E_a = 380\text{ kJ/mol}$, anchored at $t_{1/2} = 180\text{ s}$ at $80^\circ\text{C}$ (Woodward & Cotterill 1987). Because the paper's bulk yolk cooking degree saturates near 1.0 for sous vide, periodic and hard-boiled eggs alike, this secondary high-temperature process separates creamy/jammy yolks (~65–72 °C) from firm, dry, crumbly hard-boiled yolks (>75–85 °C).
- **Green-ring ($\text{FeS}$) propensity**: integrated along the yolk–albumen interface using a high-temperature Arrhenius model ($E_a = 140\text{ kJ/mol}$, $t_{1/2} = 600\text{ s}$ at $90^\circ\text{C}$, active above $70^\circ\text{C}$) representing $\text{H}_2\text{S}$ release from albumen cysteine reacting with yolk iron (Tinkler & Soar 1920).

Qualitative texture labels, nearest-benchmark matching (against `texture-references.json`), and empirical TPA hardness estimates (N) are anchored to Table 2 and Figure 4 of Di Lorenzo et al. (2025).

## Realistic extensions (Celsius mode & full-meridian ovoid)

- **Effective liquid-phase natural convection**: Enabled by default in realistic Celsius mode (disabled in paper-reproduction Kelvin mode). While the albumen or yolk remains ungelled, buoyancy-driven circulation enhances effective thermal conductivity via $k_{\text{eff}} = k(T)\bigl[1 + b\,c_{\text{conv}}(1 - X)^2\bigr]$ where $b = \min(1, (T_{\max} - T_{\min}) / 20\text{ K})$ scales with the internal temperature driving gradient, $c_{\text{conv}} = 1.4$ in albumen and $0.45$ in yolk, shutting off smoothly as gelation ($X \to 1$) immobilizes the fluid.
- **Full-meridian ovoid, air cell & buoyant yolk (`realisticGeometry`)**: Optionally replaces the quarter-meridian symmetric ellipsoid with a full-meridian ($\theta \in [-\pi/2, +\pi/2]$) asymmetric ovoid contour $r(\theta) = R\cos\theta\,(1 - 0.13\sin\theta)$, an insulating blunt-end air cell ($\rho c_p = 1200\text{ J/(m}^3\text{K)}$, effective $k$ combining dry-air conduction, gap radiation, and saturated water-vapor diffusion) whose height grows with `eggAgeDays`, and an age-dependent upward buoyant yolk offset.

## Food safety, pot dynamics and altitude

- **Pasteurization**: *Salmonella* Enteritidis log₁₀-reduction is integrated at the yolk center (coldest point) and equatorial yolk surface using the Abbasnezhad et al. (2016) / FDA parameters ($D_{60} = 0.17\text{ min} = 10.2\text{ s}$, $z = 4.08^\circ\text{C}$, active above $50^\circ\text{C}$), compared against the 5-log (5D) regulatory target.
- **Finite pot & batch dynamics (optional)**: When enabled, the solver replaces the ideal Dirichlet boundary with a convective Robin boundary ($k\,\partial T/\partial n = h(T_b - T_s)$) coupled to lumped hot-pot and cold-bowl energy balances ($C = m_w c_{p,w} + m_{\text{pan}} c_{p,\text{pan}}$) with burner/circulator wattage, $N_{\text{eggs}} \times \dot{Q}_{\text{egg}}$ from the FEM surface flux, and physical pot heat loss (sidewall/lid convection + pan-material radiation emissivity + open-surface evaporative latent heat loss when the lid is off).
- **Steaming, pressure steaming, combi oven, air fryer, oil & cooldowns**: Supports atmospheric steaming ($T_{\text{boil}}$, $h = 10{,}000\text{ W/(m}^2\text{K)}$, zero batch dip), pressure steaming with 2-minute come-up ramp, altitude gauge-pressure adjustment, and exponential natural pressure release ($\tau = 4\text{ min}$ toward $T_{\text{boil}}$), cold-water start (ramping bath from ambient until boiling), combi / steam oven (dew-point condensation below $T_{\text{dew}}(T, \text{RH}, P_{\text{atm}})$ transitioning to dry forced convection above $T_{\text{dew}}$), oil bath / confit ($h = 350\text{ W/(m}^2\text{K)}$), conventional still-air oven (altitude-scaled Churchill–Chu natural convection + radiation), air fryer / convection oven (configurable $h$, default $28\text{ W/(m}^2\text{K)}$; Carson et al. 2006), optional cold-start preheat ramps for oven/air-fryer/combi stages, eggshell + wet-membrane series thermal resistance ($R_{\text{shell}} = 3.2\times 10^{-4}\text{ m}^2\text{K/W}$), insulated thermos/cooler vessels (85% heat-loss reduction), still-air carryover cooling, running tap water (12 °C, $h = 1{,}500\text{ W/(m}^2\text{K)}$), and ice-water bath cooling (0 °C, $h = 800\text{ W/(m}^2\text{K)}$).
- **Altitude**: Local boiling point is computed from elevation via standard barometric pressure and Clausius–Clapeyron, capping boiling and atmospheric-steam stages accordingly.

The exposure readouts integrate minutes above the selected temperature at the center and equatorial yolk surface, linearly interpolating threshold crossings between saved frames. They include any cooling stages in the schedule. The threshold is user-selected. The relationship to dryness and green color is qualitative. Experiments measured time- and temperature-dependent yolk hardening, and identified ferrous sulfide as the cause of the green ring. [Yolk texture](https://doi.org/10.1111/j.1365-2621.1987.tb13973.x) · [Ferrous sulfide formation](https://doi.org/10.1042/bj0140114)
