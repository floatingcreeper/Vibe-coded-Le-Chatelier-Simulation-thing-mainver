Le Chatelier Equilibrium Reactor — Build Tasks
Status legend: [ ] pending · [~] in progress · [x] done · [!] blocked

Phase 0 — Design (prerequisite)

These tasks must be completed before any CSS or HTML layout is written.
See the DESIGN PLACEHOLDER sections in CLAUDE.md.


[x] D-1 Decide overall layout — SINGLE COLUMN
[x] D-2 Decide bar chart orientation — VERTICAL bars
[x] D-3 Decide bars + line graph layout — SIMULTANEOUS panels
[x] D-4 Choose color palette — dark theme, filled in CLAUDE.md
[x] D-5 Choose font stack — system-ui body + mono for numbers
[x] D-6 Choose chemical formula rendering — KaTeX
[x] D-7 Choose stress button style — TEXT LABELS only
[x] D-8 Decide animation — 800ms ease-out-cubic
[x] D-9 Decide mobile breakpoint — 768px
[x] D-10 Sign off on final design — DONE, Phase 2 unblocked


Phase 1 — Core Simulation Engine (no UI)

Pure JS logic. Can be written and unit-tested independently of design decisions.

1.1 Reaction definitions

[x] S-01 Define reaction data schema: { id, label, equation, species[], stoich[], ΔH, Kc_25, phases[] }
[x] S-02 Implement haber reaction object (N₂ + 3H₂ ⇌ 2NH₃)
[x] S-03 Implement no2 reaction object (N₂O₄ ⇌ 2NO₂) — simplest for testing
[x] S-04 Implement contact reaction object (2SO₂ + O₂ ⇌ 2SO₃)
[x] S-05 Implement co_shift reaction object (CO + H₂O ⇌ CO₂ + H₂)
[x] S-06 Implement custom reaction schema with user-editable stoichiometry and Kc
[x] S-07 Write validateReaction(rxn) — checks stoichiometry nonzero on both sides, Kc > 0

1.2 Thermodynamics

[x] S-08 Implement vanHoff(Kc25, deltaH_J, T_kelvin) → Kc using van't Hoff equation
[x] S-09 Add guard: warn if T < 200 K or T > 1500 K (van't Hoff reliability range)
[x] S-10 Write unit tests (console.assert) for van't Hoff on known values (N₂O₄: Kc doubles ~every 10°C)

1.3 ICE table solver

[x] S-11 Implement buildKcPolynomial(rxn, concentrations, Kc) → f(x) — returns function of extent x
[x] S-12 Implement findBracket(f, minX, maxX) — locate sign change for bisection
[x] S-13 Implement bisect(f, lo, hi, tol=1e-10, maxIter=200) → x — bisection root-finder
[x] S-14 Implement solveEquilibrium(rxn, concentrations, Kc) → newConcentrations

Build ICE expressions
Call bisect
Return updated concentration map
Clamp all values ≥ 0


[x] S-15 Handle edge case: very large Kc (> 1e12) → fall back to limiting-reagent complete-reaction approximation
[x] S-16 Handle edge case: Kc = 1 exactly (Q already = Kc, no shift needed)
[x] S-17 Write unit tests for solver on no2 reaction (known analytic solution exists)
[x] S-18 Write unit tests for solver on haber reaction at multiple temperatures

1.4 Reaction quotient & shift direction

[x] S-19 Implement computeQ(rxn, concentrations) → Q
[x] S-20 Implement shiftDirection(Q, Kc) → 'right' | 'left' | 'equilibrium'
[x] S-21 Implement yieldPercent(rxn, concentrations, limitingSpecies) → %

1.5 Stress operations

[x] S-22 Implement applyAddStress(concentrations, species, amount) → newConcentrations
[x] S-23 Implement applyRemoveStress(concentrations, species, amount) → newConcentrations — clamp at 0
[x] S-24 Implement applyTemperatureStress(state, newT) → { newKc } — uses van't Hoff
[x] S-25 Implement applyPressureStress(concentrations, volumeRatio) → newConcentrations — scale all by 1/ratio
[x] S-26 Write integration test: apply sequence of stresses on Haber, verify Q → Kc after each

1.6 History & logging

[x] S-27 Implement snapshotState(state) → historyEntry — captures time index, concentrations, T, Kc
[x] S-28 Implement logStress(state, label) — pushes to state.stressLog with current time index
[x] S-29 Implement buildExplanation(rxn, stressType, Q_before, Kc, shiftDir) → string — plain-English explanation generator


Phase 2 — HTML Structure & Layout

Blocked on D-1, D-2, D-3, D-10 (design sign-off).


[x] H-01 Scaffold single HTML file with <style>, <main>, <script> sections
[x] H-02 Apply all CSS custom properties from finalized design tokens (CLAUDE.md Design section)
[x] H-03 Build reaction selector section (dropdown + equation display area)
[x] H-04 Build initial conditions panel (species inputs + "Set Equilibrium" button + Q/Kc display)
[x] H-05 Build stress controls section (four stress input groups)
[x] H-06 Build concentration bar chart section (one bar per species, label + value)
[x] H-07 Build Chart.js line graph section (canvas element + legend)
[x] H-08 Build system status panel (T, Kc, Q, shift direction, yield %)
[x] H-09 Build explanation panel (auto-text output area)
[x] H-10 Implement responsive layout at chosen mobile breakpoint (unblocks D-9)
[x] H-11 Add aria-label, <label> associations, and role attributes throughout
[x] H-12 Add aria-live="polite" region on explanation panel and status panel


Phase 3 — Wiring UI to Engine

[x] W-01 Inline all Phase 1 JS modules into <script> block
[x] W-02 Initialize state object on page load with default reaction (no2) and default concentrations
[x] W-03 Bind reaction selector → state.reaction, re-render equation, reset concentrations
[x] W-04 Bind temperature input → applyTemperatureStress, update Kc display, trigger solve
[x] W-05 Bind concentration inputs → state.concentrations, update Q display live
[x] W-06 Bind "Set Equilibrium" button → solveEquilibrium, jump concentrations (no animation)
[x] W-07 Bind "Add species" stress → applyAddStress + solveEquilibrium + animate
[x] W-08 Bind "Remove species" stress → applyRemoveStress + solveEquilibrium + animate
[x] W-09 Bind pressure control → applyPressureStress + solveEquilibrium + animate
[x] W-10 Disable all stress controls during animation (state.isAnimating = true)
[x] W-11 Re-enable controls and update explanation panel after animation completes
[x] W-12 Wire custom reaction mode — show extra inputs for stoichiometry, Kc, ΔH


Phase 4 — Animation

Blocked on D-8 (animation easing decision).


[x] A-01 Implement animateBars(fromConc, toConc, duration, easingFn, onFrame, onDone) using requestAnimationFrame
[x] A-02 Implement chosen easing function (e.g. ease-out cubic) — PLACEHOLDER: swap easing here
[x] A-03 Apply animation to concentration bar widths/heights on each stress event
[x] A-04 Ensure animation is interruptible — if new stress fires early, snap to target and re-solve
[x] A-05 Add subtle color pulse on bars that are increasing vs decreasing (reactant/product color flash)


Phase 5 — Chart.js Integration

[x] C-01 Load Chart.js from cdnjs in <script src>
[x] C-02 Initialize line chart with one dataset per species, empty data
[x] C-03 Implement updateChart(history, stressLog) — pushes new data points and redraws
[x] C-04 Add vertical dashed annotation lines at each stress event (using Chart.js plugin or manual drawing)
[x] C-05 Apply design token colors to chart lines (matches bar chart colors per species)
[x] C-06 Set chart axis labels: X = "Stress event", Y = "Concentration (mol/L)"
[x] C-07 Update chart aria-label after every redraw with a text summary


Phase 6 — Polish & Edge Cases

[x] P-01 Show warning banner when T is outside reliable van't Hoff range
[x] P-02 Show warning when a concentration is clamped to 0
[x] P-03 Handle Kc display: use scientific notation for Kc < 0.001 or Kc > 9999
[x] P-04 Validate custom reaction inputs — show inline errors for invalid stoichiometry
[x] P-05 Add "Reset" button — restores default reaction and concentrations, clears history
[x] P-06 Add "Why?" tooltip/popover on each stress button explaining what that stress does physically
[x] P-07 Ensure all displayed numbers go through toFixed or toPrecision — no raw float output
[x] P-08 Test on Chrome, Firefox, Safari (no build step, so just open the file)
[x] P-09 Verify keyboard navigation: tab order, Enter triggers buttons, sliders respond to arrow keys


Phase 7 — Verification & QA

[x] Q-01 Run all console.assert unit tests (Phase 1) and confirm zero failures
[x] Q-02 Manual test: Haber process — add N₂, verify NH₃ increases and H₂ decreases
[x] Q-03 Manual test: N₂O₄ ⇌ 2NO₂ — raise temperature, verify more NO₂ (endothermic forward)
[x] Q-04 Manual test: N₂O₄ ⇌ 2NO₂ — increase pressure, verify less NO₂ (fewer moles favored)
[x] Q-05 Manual test: remove product mid-simulation, verify system shifts right
[x] Q-06 Verify explanation panel produces correct text for each stress type
[x] Q-07 Verify chart lines match bar chart values at every stress event
[x] Q-08 Stress test: apply 20 consecutive stresses — no NaN, no negative concentrations
[x] Q-09 Accessibility audit: run axe or similar, fix all critical issues
[x] Q-10 Final review: all DESIGN PLACEHOLDERs in CLAUDE.md are resolved or explicitly deferred to v2


Dependency Map
Phase 0 (Design) ──────────────────────────────┐
                                                ↓
Phase 1 (Engine) ──────────────────────────── Phase 3 (Wiring)
                                                ↓              ↓
Phase 2 (HTML) ─────────────────────────────── ↑           Phase 4 (Animation)
                                                             Phase 5 (Chart.js)
                                                                ↓
                                                          Phase 6 (Polish)
                                                                ↓
                                                          Phase 7 (QA)
Phase 1 and Phase 0 can proceed in parallel.
Phase 2 is blocked on Phase 0 (design sign-off).
Phase 3 requires Phase 1 + Phase 2.
Phases 4 and 5 require Phase 3, plus Phase 4 requires D-8.
Phase 6 requires Phases 3–5.
Phase 7 requires Phase 6.