# CLAUDE.md
Le Chatelier Equilibrium Reactor — Project Spec
Overview
A single-file interactive chemistry simulation built as an HTML artifact (or .html file). The user sets up a reversible gas-phase reaction, then applies stresses (add/remove reactants, change temperature, change pressure/volume) and watches the system respond in real time. Concentration bars animate toward new equilibrium. The simulation uses real equilibrium math (ICE table, Kc expressions) not just visual hand-waving.
Target audience: high school and early undergraduate chemistry students, or anyone curious about Le Chatelier's principle.

Tech Stack

Single .html file — no build step, no dependencies except CDN
Vanilla JS (ES2020) for all simulation logic
Chart.js (from cdnjs) for the concentration-over-time line graph
CSS custom properties throughout — all colors reference design tokens (see Design section)
No frameworks, no localStorage


Simulation Engine
Reactions available
The user picks from a preset list of real reactions. Each has known thermodynamic data so temperature effects are accurate.
IDReactionKc (25°C)ΔH (kJ/mol)NoteshaberN₂ + 3H₂ ⇌ 2NH₃977−92Haber–Bosch processcontact2SO₂ + O₂ ⇌ 2SO₃280−197Contact processno2N₂O₄ ⇌ 2NO₂0.0059+57Brown gas demowaterH₂ + ½O₂ ⇌ H₂Overy large−242Simplifiedco_shiftCO + H₂O ⇌ CO₂ + H₂1.0−41Water-gas shiftcustomUser-defined stoichiometryuser-set Kcuser-set ΔHAdvanced mode
Equilibrium math

User sets initial concentrations [A]₀, [B]₀, etc.
System computes reaction quotient Q vs Kc(T).
If Q ≠ Kc, solve for extent of reaction x using the ICE table numerically (Newton-Raphson or bisection on the Kc polynomial).
Animate concentrations from current → new equilibrium over ~2 seconds.
On each stress event, snapshot current concentrations, apply stress, then re-solve.

Temperature dependence of Kc
Use van't Hoff equation:
ln(Kc(T2) / Kc(T1)) = −ΔH/R × (1/T2 − 1/T1)
T in Kelvin, R = 8.314 J/(mol·K).
Pressure / volume stress
For gas-phase reactions only. Changing volume scales all concentrations by V_old / V_new. Then re-solve for new equilibrium. Total moles of gas on each side determine direction of shift.
Numeric solver

Polynomial root-finding via bisection (simple, robust, no library needed).
Bracket x between physical bounds (no concentration goes negative).
Convergence tolerance: |f(x)| < 1e-10.
Max iterations: 200.


Application State
jsconst state = {
  reaction: null,        // selected reaction object
  temperature: 298,      // Kelvin
  volume: 1.0,           // liters (for pressure stress)
  concentrations: {},    // { species: value } — current equilibrium
  history: [],           // array of { time, concentrations } snapshots for graph
  stressLog: [],         // array of { time, label } for annotating graph
  isAnimating: false,
  Kc: null,              // Kc at current temperature
}

UI Sections
1. Reaction selector

Dropdown of preset reactions
Displays balanced equation with subscript/superscript formatting
Shows Kc and ΔH at current temperature
"Advanced: define your own" toggle (custom mode)

2. Initial conditions panel

Sliders or number inputs for each species' starting concentration (0–2 M)
"Set equilibrium" button — jumps system to equilibrium without animation (useful to start from equilibrium)
Displays current Q and Kc side by side

3. Stress controls
Four stress buttons / inputs:

Add reactant — pick species, add amount (mol/L)
Remove reactant/product — pick species, remove amount
Change temperature — slider or +/− buttons (range: 100–1000 K)
Change pressure — compress/expand volume (0.1×–5× current)

Each stress triggers a solve + animate cycle. Stresses are disabled during animation.
4. Concentration bar chart (live)

Horizontal or vertical bars, one per species
Animated to new equilibrium values
Color-coded: reactants vs products
Shows numeric value on each bar

5. Concentration-over-time line graph (Chart.js)

X axis: stress events (or simulated time steps)
Y axis: concentration (M)
One line per species
Vertical dashed lines mark each stress event, labeled

6. System status panel

Current T (K and °C)
Current Kc
Current Q
Direction of shift after last stress ("→ favors products", "← favors reactants", "system at equilibrium")
Yield % of key product

7. Explanation panel

Auto-generated plain-English explanation of what just happened and why
e.g. "Adding H₂ increased Q above Kc. The system shifted right to consume H₂ and produce more NH₃, until Q = Kc again."


Design Tokens & Theming

✅ DESIGN FINALIZED — Phase 0 signed off. Dark theme, single-column layout.

/* =====================================================
   COLOR PALETTE — FINALIZED (dark theme)
   All other code references only these variables.
   ===================================================== */

:root {
  --color-reactant-primary:   #4fc3f7; /* sky blue — reactant bar fill */
  --color-reactant-label:     #b3e5fc; /* reactant text */
  --color-product-primary:    #ff7043; /* deep orange — product bar fill */
  --color-product-label:      #ffccbc; /* product text */
  --color-stress-marker:      #ffd54f; /* amber — vertical stress line on graph */
  --color-shift-right:        #66bb6a; /* green — "favors products" indicator */
  --color-shift-left:         #ef5350; /* red — "favors reactants" indicator */
  --color-equilibrium:        #90a4ae; /* blue-grey — "at equilibrium" indicator */
  --color-surface:            #1a1a2e; /* deep navy — page background */
  --color-surface-raised:     #16213e; /* panel background */
  --color-card:               #0f3460; /* card / input background */
  --color-border:             #2a3a5e; /* default border */
  --color-text-primary:       #e0e0e0;
  --color-text-secondary:     #a7b0c0;
  --color-text-muted:         #6b7689;
  --radius-card:              10px;
  --radius-bar:               4px;
  --font-body:                system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-mono:                "SF Mono", "Cascadia Code", Consolas, "Courier New", monospace;
}

LAYOUT — FINALIZED

Overall layout: SINGLE COLUMN — sections stacked vertically.
Mobile breakpoint: 768px — below it, control grids collapse to 1 column and buttons go full-width.
Bar chart orientation: VERTICAL bars (grow upward, species on X axis).
Bars + line graph: SIMULTANEOUS panels (both always visible, not tabs).
Animation: 800ms, ease-out-cubic  ( f(t) = 1 − (1−t)^3 ).



TYPOGRAPHY — FINALIZED

Heading font: --font-body (system-ui stack).
Chemical formula rendering: KaTeX (loaded from cdnjs). Equations stored as TeX strings on each reaction.
Numbers: --font-mono.



ICONOGRAPHY — FINALIZED

Stress controls: TEXT LABELS only (no icon library). Plain accessible buttons.



File Structure
Single file delivery:
equilibrium-simulator.html
  ├── <style>        — CSS custom properties + layout + component styles
  ├── <main>         — HTML structure (all sections above)
  └── <script>
        ├── reactions.js  (inline) — reaction definitions, stoichiometry, ΔH, Kc data
        ├── solver.js     (inline) — bisection root-finder, ICE table logic, van't Hoff
        ├── state.js      (inline) — state object + update functions
        ├── animate.js    (inline) — concentration bar animation (requestAnimationFrame)
        ├── chart.js      (inline) — Chart.js setup + update helpers
        ├── ui.js         (inline) — DOM bindings, stress event handlers, explanation generator
        └── main.js       (inline) — init, wires everything together

Correctness Constraints

Concentrations must never go negative — clamp at 0 with a warning.
Kc must always be positive — log it when displaying for wide ranges.
On very large Kc (essentially complete reaction), fall back to limiting-reagent logic.
Van't Hoff is only valid over moderate temperature ranges — warn user if T is extreme.
Custom mode: validate that stoichiometry sums are nonzero on both sides.


Accessibility

All inputs have <label> elements.
Chart.js canvas has an aria-label summary updated after each stress event.
Color is never the sole encoding — bars are also labeled and shaped differently for reactants vs products.
Keyboard-navigable stress controls.


Out of Scope (v1)

Ionic / aqueous equilibria (Ka, Kb, Ksp) — different math model
Kinetics (rate constants, reaction coordinate diagram) — separate app
3D molecular visualization
Saving / exporting results
Multiple simultaneous equilibria
This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.
