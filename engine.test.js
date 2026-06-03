/* Node unit tests for engine.js — run:  node engine.test.js
   Uses console.assert + a tiny pass/fail tally so failures are loud. */
const E = require('./engine.js');

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; } else { fail++; console.error('  ✗ FAIL:', msg); } }
function approx(a, b, tol, msg) { ok(Math.abs(a - b) <= tol, `${msg} (got ${a}, want ≈${b} ±${tol})`); }

// ---- S-10 van't Hoff -------------------------------------------------
(function vanHoffTests() {
  const no2 = E.REACTIONS.no2;
  const k298 = E.vanHoff(no2.Kc25, no2.deltaH, 298.15);
  approx(k298, no2.Kc25, 1e-9, 'vanHoff at T_ref returns Kc25');
  // endothermic: Kc roughly doubles per +10 K near room temp
  const k298b = E.vanHoff(no2.Kc25, no2.deltaH, 298.15);
  const k308 = E.vanHoff(no2.Kc25, no2.deltaH, 308.15);
  const ratio = k308 / k298b;
  ok(ratio > 1.9 && ratio < 2.3, `N2O4 Kc ~doubles per +10K (ratio=${ratio.toFixed(3)})`);
  // exothermic Haber: Kc falls as T rises
  const haber = E.REACTIONS.haber;
  ok(E.vanHoff(haber.Kc25, haber.deltaH, 500) < haber.Kc25, 'Haber Kc decreases when heated');
  ok(E.vanHoffWarning(150) !== null && E.vanHoffWarning(2000) !== null && E.vanHoffWarning(400) === null,
     'vanHoff reliability warnings fire only at extremes');
})();

// ---- S-17 solver on N2O4 (analytic) ---------------------------------
(function no2SolverTest() {
  const rxn = E.REACTIONS.no2;
  const Kc = rxn.Kc25; // 0.0059
  const eq = E.solveEquilibrium(rxn, { N2O4: 1, NO2: 0 }, Kc);
  // analytic: 4x²/(1-x)=Kc → x≈0.037675
  approx(eq.N2O4, 0.96232, 1e-4, 'N2O4 equilibrium [N2O4]');
  approx(eq.NO2, 0.07535, 1e-4, 'N2O4 equilibrium [NO2]');
  const Q = E.computeQ(rxn, eq);
  approx(Q, Kc, 1e-6, 'N2O4 Q converged to Kc');
})();

// ---- S-18 solver on Haber at multiple temperatures -------------------
(function haberSolverTest() {
  const rxn = E.REACTIONS.haber;
  for (const T of [298.15, 400, 600]) {
    const Kc = E.vanHoff(rxn.Kc25, rxn.deltaH, T);
    const eq = E.solveEquilibrium(rxn, { N2: 1, H2: 3, NH3: 0 }, Kc);
    const Q = E.computeQ(rxn, eq);
    // relative convergence (Kc spans orders of magnitude)
    ok(Math.abs(Q - Kc) / Kc < 1e-4, `Haber Q→Kc at ${T}K (Q=${Q.toExponential(3)}, Kc=${Kc.toExponential(3)})`);
    ok(eq.N2 >= 0 && eq.H2 >= 0 && eq.NH3 >= 0, `Haber concentrations non-negative at ${T}K`);
  }
})();

// ---- S-15 very large Kc → completion --------------------------------
(function largeKcTest() {
  const rxn = E.REACTIONS.water; // Kc25 = 1e40
  const eq = E.solveEquilibrium(rxn, { H2: 2, O2: 1, H2O: 0 }, rxn.Kc25);
  // limiting reagent: H2 needs O2 at 0.5 ratio; H2=2 caps x at 2, O2=1 caps x at 2 → x=2
  approx(eq.H2, 0, 1e-6, 'water: H2 fully consumed');
  approx(eq.H2O, 2, 1e-6, 'water: H2O = 2 produced');
  ok(eq.O2 >= 0, 'water: O2 non-negative');
})();

// ---- S-20 shift direction -------------------------------------------
(function shiftTests() {
  ok(E.shiftDirection(0.5, 1) === 'right', 'Q<Kc ⇒ right');
  ok(E.shiftDirection(2, 1) === 'left', 'Q>Kc ⇒ left');
  ok(E.shiftDirection(1, 1) === 'equilibrium', 'Q=Kc ⇒ equilibrium');
  ok(E.shiftDirection(Infinity, 1) === 'left', 'Q=∞ ⇒ left');
})();

// ---- S-26 integration: stress sequence on Haber, Q→Kc each step ------
(function integrationTest() {
  const rxn = E.REACTIONS.haber;
  let T = 298.15;
  let Kc = E.vanHoff(rxn.Kc25, rxn.deltaH, T);
  let conc = E.solveEquilibrium(rxn, { N2: 1, H2: 3, NH3: 0 }, Kc);

  // 1) add N2
  conc = E.solveEquilibrium(rxn, E.applyAddStress(conc, 'N2', 0.5), Kc);
  ok(Math.abs(E.computeQ(rxn, conc) - Kc) / Kc < 1e-4, 'after add N2: Q→Kc');

  // 2) remove NH3 (product) → should shift right (more NH3 reforms)
  const beforeNH3 = conc.NH3;
  conc = E.solveEquilibrium(rxn, E.applyRemoveStress(conc, 'NH3', 0.2), Kc);
  ok(Math.abs(E.computeQ(rxn, conc) - Kc) / Kc < 1e-4, 'after remove NH3: Q→Kc');

  // 3) temperature stress (heat exothermic → Kc down)
  const tStress = E.applyTemperatureStress(rxn, 500);
  Kc = tStress.newKc;
  conc = E.solveEquilibrium(rxn, conc, Kc);
  ok(Math.abs(E.computeQ(rxn, conc) - Kc) / Kc < 1e-4, 'after heat: Q→Kc');

  // 4) pressure stress (compress to half volume) → concentrations double, re-solve
  conc = E.solveEquilibrium(rxn, E.applyPressureStress(conc, 0.5), Kc);
  ok(Math.abs(E.computeQ(rxn, conc) - Kc) / Kc < 1e-4, 'after compress: Q→Kc');

  // no NaN / negatives anywhere
  ok(rxn.species.every(s => conc[s] >= 0 && Number.isFinite(conc[s])), 'no NaN/negatives after sequence');
})();

// ---- S-08 stress test: 20 consecutive random stresses ----------------
(function stressTest() {
  const rxn = E.REACTIONS.co_shift;
  let Kc = rxn.Kc25;
  let conc = E.solveEquilibrium(rxn, { CO: 1, H2O: 1, CO2: 0, H2: 0 }, Kc);
  let clean = true;
  for (let i = 0; i < 20; i++) {
    const sp = rxn.species[i % rxn.species.length];
    conc = (i % 2 === 0) ? E.applyAddStress(conc, sp, 0.1) : E.applyRemoveStress(conc, sp, 0.05);
    conc = E.solveEquilibrium(rxn, conc, Kc);
    if (!rxn.species.every(s => conc[s] >= 0 && Number.isFinite(conc[s]))) clean = false;
  }
  ok(clean, '20 consecutive stresses: no NaN, no negative concentrations');
})();

// ---- S-07 validateReaction ------------------------------------------
(function validateTests() {
  ok(E.validateReaction(E.REACTIONS.haber).ok, 'haber validates');
  const bad = E.makeCustomReaction({ species: ['A', 'B'], stoich: [0, 2], deltaH: 0, Kc25: 1 });
  ok(!E.validateReaction(bad).ok, 'reaction with no reactant side fails validation');
  const negKc = E.makeCustomReaction({ species: ['A', 'B'], stoich: [-1, 1], deltaH: 0, Kc25: -5 });
  ok(!E.validateReaction(negKc).ok, 'negative Kc fails validation');
})();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
