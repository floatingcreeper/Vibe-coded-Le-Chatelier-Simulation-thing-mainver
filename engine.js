/* =====================================================================
   Le Chatelier Equilibrium Reactor — Simulation Engine
   Pure JS, no DOM, no dependencies. Works in Node and the browser.

   Conventions
   -----------
   Stoichiometry is SIGNED: reactants are negative, products positive.
     N2 + 3 H2 ⇌ 2 NH3   →   species [N2, H2, NH3], stoich [-1, -3, +2]
   Extent of reaction `x` is the forward extent (mol/L). For species i:
     [i] = [i]0 + stoich_i * x
   The equilibrium expression is
     Q(x) = Π_i ( [i]0 + stoich_i * x ) ^ stoich_i
   Reactants (negative exponent) sit in the denominator, products in the
   numerator. Q increases monotonically in x, so f(x) = Q(x) − Kc has a
   single root that bisection finds robustly.
   ===================================================================== */

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; // Node
  root.Engine = api;                                                       // browser
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const R = 8.314;        // J/(mol·K)
  const T_REF = 298.15;   // K — reference temperature for tabulated Kc (25 °C)
  const LARGE_KC = 1e12;  // above this, treat as complete reaction

  // -------------------------------------------------------------------
  // 1.1 Reaction definitions
  //   schema: { id, label, equation(TeX), species[], stoich[](signed),
  //             deltaH(J/mol), Kc25, phases[] }
  // -------------------------------------------------------------------
  const REACTIONS = {
    haber: {
      id: 'haber',
      label: 'Haber–Bosch  (ammonia synthesis)',
      equation: 'N_2 + 3\\,H_2 \\rightleftharpoons 2\\,NH_3',
      species: ['N2', 'H2', 'NH3'],
      labels:  { N2: 'N_2', H2: 'H_2', NH3: 'NH_3' },
      stoich:  [-1, -3, 2],
      deltaH:  -92000,
      Kc25:    977,
      phases:  ['g', 'g', 'g'],
      keyProduct: 'NH3',
    },
    contact: {
      id: 'contact',
      label: 'Contact process  (sulfur trioxide)',
      equation: '2\\,SO_2 + O_2 \\rightleftharpoons 2\\,SO_3',
      species: ['SO2', 'O2', 'SO3'],
      labels:  { SO2: 'SO_2', O2: 'O_2', SO3: 'SO_3' },
      stoich:  [-2, -1, 2],
      deltaH:  -197000,
      Kc25:    280,
      phases:  ['g', 'g', 'g'],
      keyProduct: 'SO3',
    },
    no2: {
      id: 'no2',
      label: 'Brown-gas demo  (dinitrogen tetroxide)',
      equation: 'N_2O_4 \\rightleftharpoons 2\\,NO_2',
      species: ['N2O4', 'NO2'],
      labels:  { N2O4: 'N_2O_4', NO2: 'NO_2' },
      stoich:  [-1, 2],
      deltaH:  57000,
      Kc25:    0.0059,
      phases:  ['g', 'g'],
      keyProduct: 'NO2',
    },
    water: {
      id: 'water',
      label: 'Water formation  (simplified)',
      equation: 'H_2 + \\tfrac{1}{2}O_2 \\rightleftharpoons H_2O',
      species: ['H2', 'O2', 'H2O'],
      labels:  { H2: 'H_2', O2: 'O_2', H2O: 'H_2O' },
      stoich:  [-1, -0.5, 1],
      deltaH:  -242000,
      Kc25:    1e40,            // "very large" — complete-reaction regime
      phases:  ['g', 'g', 'g'],
      keyProduct: 'H2O',
    },
    co_shift: {
      id: 'co_shift',
      label: 'Water-gas shift',
      equation: 'CO + H_2O \\rightleftharpoons CO_2 + H_2',
      species: ['CO', 'H2O', 'CO2', 'H2'],
      labels:  { CO: 'CO', H2O: 'H_2O', CO2: 'CO_2', H2: 'H_2' },
      stoich:  [-1, -1, 1, 1],
      deltaH:  -41000,
      Kc25:    1.0,
      phases:  ['g', 'g', 'g', 'g'],
      keyProduct: 'H2',
    },
  };

  // S-06 custom reaction builder
  function makeCustomReaction({ species, stoich, deltaH, Kc25, labels, keyProduct }) {
    const lbl = labels || {};
    species.forEach(s => { if (!(s in lbl)) lbl[s] = s; });
    return {
      id: 'custom',
      label: 'Custom reaction',
      equation: buildEquationTeX(species, stoich, lbl),
      species: species.slice(),
      labels: lbl,
      stoich: stoich.slice(),
      deltaH,
      Kc25,
      phases: species.map(() => 'g'),
      keyProduct: keyProduct || species[species.findIndex((_, i) => stoich[i] > 0)],
    };
  }

  // Build a TeX equation string from signed stoichiometry (used by custom mode)
  function buildEquationTeX(species, stoich, labels) {
    const side = sign => species
      .map((s, i) => ({ s, c: stoich[i] }))
      .filter(o => (sign < 0 ? o.c < 0 : o.c > 0))
      .map(o => {
        const mag = Math.abs(o.c);
        const coeff = mag === 1 ? '' : (Number.isInteger(mag) ? mag + '\\,' : fracTeX(mag) + '\\,');
        return coeff + (labels[o.s] || o.s);
      })
      .join(' + ');
    return `${side(-1)} \\rightleftharpoons ${side(1)}`;
  }

  function fracTeX(x) {
    if (x === 0.5) return '\\tfrac{1}{2}';
    return String(x);
  }

  // S-07 validate a reaction object
  function validateReaction(rxn) {
    const errors = [];
    if (!rxn.species || rxn.species.length === 0) errors.push('No species defined.');
    if (!rxn.stoich || rxn.stoich.length !== rxn.species.length)
      errors.push('Stoichiometry length must match species length.');
    const reactantSum = rxn.stoich.filter(c => c < 0).reduce((a, c) => a + Math.abs(c), 0);
    const productSum  = rxn.stoich.filter(c => c > 0).reduce((a, c) => a + c, 0);
    if (reactantSum === 0) errors.push('Reactant side has zero total stoichiometry.');
    if (productSum === 0)  errors.push('Product side has zero total stoichiometry.');
    if (!(rxn.Kc25 > 0))   errors.push('Kc must be positive.');
    if (!Number.isFinite(rxn.deltaH)) errors.push('ΔH must be a finite number.');
    return { ok: errors.length === 0, errors };
  }

  // -------------------------------------------------------------------
  // 1.2 Thermodynamics — van't Hoff
  // -------------------------------------------------------------------
  // S-08 Kc at temperature T (Kelvin) from reference Kc25 and ΔH (J/mol)
  function vanHoff(Kc25, deltaH_J, T_kelvin) {
    // ln(K2/K1) = -ΔH/R * (1/T2 - 1/T1)
    const exponent = (-deltaH_J / R) * (1 / T_kelvin - 1 / T_REF);
    return Kc25 * Math.exp(exponent);
  }

  // S-09 reliability guard for van't Hoff
  function vanHoffWarning(T_kelvin) {
    if (T_kelvin < 200) return `T = ${T_kelvin.toFixed(0)} K is very low — van't Hoff (constant ΔH) is unreliable here.`;
    if (T_kelvin > 1500) return `T = ${T_kelvin.toFixed(0)} K is very high — van't Hoff (constant ΔH) is unreliable here.`;
    return null;
  }

  // -------------------------------------------------------------------
  // 1.3 ICE table solver
  // -------------------------------------------------------------------
  // Reaction quotient as a function of extent x, given starting conc array.
  function Qofx(stoich, conc0, x) {
    let num = 1, den = 1;
    for (let i = 0; i < stoich.length; i++) {
      const c = conc0[i] + stoich[i] * x;
      if (c <= 0) return stoich[i] > 0 ? 0 : Infinity; // product→0 ⇒ Q→0; reactant→0 ⇒ Q→∞
      if (stoich[i] > 0) num *= Math.pow(c, stoich[i]);
      else if (stoich[i] < 0) den *= Math.pow(c, -stoich[i]);
    }
    return num / den;
  }

  // S-11 build f(x) = Q(x) − Kc for a reaction + starting concentrations
  function buildKcPolynomial(rxn, conc0Map, Kc) {
    const conc0 = rxn.species.map(s => conc0Map[s] ?? 0);
    return x => Qofx(rxn.stoich, conc0, x) - Kc;
  }

  // Physical bounds on x: keep every concentration ≥ 0.
  //   reactants (stoich<0) cap x above: x ≤ c0/|stoich|
  //   products  (stoich>0) cap x below: x ≥ -c0/stoich
  function physicalBounds(stoich, conc0) {
    let xMax = Infinity, xMin = -Infinity;
    for (let i = 0; i < stoich.length; i++) {
      if (stoich[i] < 0) xMax = Math.min(xMax, conc0[i] / -stoich[i]);
      else if (stoich[i] > 0) xMin = Math.max(xMin, -conc0[i] / stoich[i]);
    }
    return { xMin, xMax };
  }

  // S-12 locate a sign-change bracket for f within the physical window
  function findBracket(f, lo, hi) {
    const span = hi - lo;
    const a = lo + span * 1e-9;          // nudge off the singular endpoints
    const b = hi - span * 1e-9;
    const fa = f(a), fb = f(b);
    if (!Number.isFinite(fa) || !Number.isFinite(fb)) {
      // Walk inward until both ends are finite
      let aa = a, bb = b;
      for (let k = 0; k < 60 && !Number.isFinite(f(aa)); k++) aa += span * 1e-6;
      for (let k = 0; k < 60 && !Number.isFinite(f(bb)); k++) bb -= span * 1e-6;
      return { lo: aa, hi: bb };
    }
    return { lo: a, hi: b };
  }

  // S-13 bisection root finder
  function bisect(f, lo, hi, tol = 1e-10, maxIter = 200) {
    let flo = f(lo), fhi = f(hi);
    if (flo === 0) return lo;
    if (fhi === 0) return hi;
    if (flo > 0 && fhi > 0) return lo; // already past equilibrium toward reactants
    if (flo < 0 && fhi < 0) return hi;
    let mid = lo;
    for (let i = 0; i < maxIter; i++) {
      mid = 0.5 * (lo + hi);
      const fm = f(mid);
      if (Math.abs(fm) < tol || (hi - lo) < tol * 1e-3) return mid;
      if ((fm < 0) === (flo < 0)) { lo = mid; flo = fm; }
      else { hi = mid; fhi = fm; }
    }
    return mid;
  }

  // S-14 / S-15 / S-16 solve for new equilibrium concentrations
  function solveEquilibrium(rxn, conc0Map, Kc) {
    const conc0 = rxn.species.map(s => conc0Map[s] ?? 0);
    const { xMin, xMax } = physicalBounds(rxn.stoich, conc0);

    // S-15 very large Kc → drive reaction to completion (limiting reagent)
    if (Kc >= LARGE_KC) {
      const x = xMax === Infinity ? 0 : xMax; // consume limiting reactant fully
      return applyExtent(rxn, conc0Map, x);
    }

    const f = buildKcPolynomial(rxn, conc0Map, Kc);

    // S-16 already at equilibrium?
    if (Math.abs(f(0)) < 1e-12) return applyExtent(rxn, conc0Map, 0);

    const { lo, hi } = findBracket(f, xMin, xMax);
    const x = bisect(f, lo, hi);
    return applyExtent(rxn, conc0Map, x);
  }

  // Apply an extent x to a starting concentration map, clamping ≥ 0.
  function applyExtent(rxn, conc0Map, x) {
    const out = {};
    rxn.species.forEach((s, i) => {
      out[s] = Math.max(0, (conc0Map[s] ?? 0) + rxn.stoich[i] * x);
    });
    return out;
  }

  // -------------------------------------------------------------------
  // 1.4 Reaction quotient & shift direction
  // -------------------------------------------------------------------
  // S-19 compute Q from a concentration map
  function computeQ(rxn, concMap) {
    let num = 1, den = 1;
    for (let i = 0; i < rxn.species.length; i++) {
      const c = concMap[rxn.species[i]] ?? 0;
      const s = rxn.stoich[i];
      if (s > 0) { if (c <= 0) return 0; num *= Math.pow(c, s); }
      else if (s < 0) { if (c <= 0) return Infinity; den *= Math.pow(c, -s); }
    }
    return num / den;
  }

  // S-20 shift direction from Q vs Kc
  function shiftDirection(Q, Kc, rel = 1e-6) {
    if (!Number.isFinite(Q)) return 'left';
    if (Kc === 0) return 'left';
    const ratio = Q / Kc;
    if (Math.abs(ratio - 1) <= rel) return 'equilibrium';
    return ratio < 1 ? 'right' : 'left'; // Q<Kc ⇒ forward (right); Q>Kc ⇒ reverse (left)
  }

  // S-21 yield % of key product relative to its theoretical maximum
  function yieldPercent(rxn, concMap, conc0Map) {
    const key = rxn.keyProduct;
    const ki = rxn.species.indexOf(key);
    if (ki < 0 || rxn.stoich[ki] <= 0) return 0;
    const conc0 = rxn.species.map(s => conc0Map[s] ?? 0);
    const { xMax } = physicalBounds(rxn.stoich, conc0);
    if (!(xMax > 0) || !Number.isFinite(xMax)) return 0;
    const maxProduct = (conc0Map[key] ?? 0) + rxn.stoich[ki] * xMax;
    const actual = concMap[key] ?? 0;
    if (maxProduct <= 0) return 0;
    return Math.max(0, Math.min(100, (actual / maxProduct) * 100));
  }

  // -------------------------------------------------------------------
  // 1.5 Stress operations  (each returns a NEW concentration map)
  // -------------------------------------------------------------------
  function applyAddStress(concMap, species, amount) {
    const out = Object.assign({}, concMap);
    out[species] = Math.max(0, (out[species] ?? 0) + amount);
    return out;
  }

  function applyRemoveStress(concMap, species, amount) {
    const out = Object.assign({}, concMap);
    const next = (out[species] ?? 0) - amount;
    out[species] = Math.max(0, next);
    out.__clamped = next < 0;     // signal so UI can warn
    return out;
  }

  // S-24 temperature stress → new Kc (concentrations unchanged by T itself)
  function applyTemperatureStress(rxn, newT) {
    return { newKc: vanHoff(rxn.Kc25, rxn.deltaH, newT), warning: vanHoffWarning(newT) };
  }

  // S-25 pressure/volume stress → scale all concentrations by 1/volumeRatio.
  //   volumeRatio = V_new / V_old. Compressing (ratio<1) concentrates species.
  function applyPressureStress(concMap, volumeRatio) {
    const out = {};
    for (const k in concMap) {
      if (k.startsWith('__')) continue;
      out[k] = concMap[k] / volumeRatio;
    }
    return out;
  }

  // -------------------------------------------------------------------
  // 1.6 History, logging & explanation
  // -------------------------------------------------------------------
  // S-27 snapshot for the time-series graph
  function snapshotState(state) {
    return {
      time: state.history.length,
      concentrations: Object.assign({}, state.concentrations),
      T: state.temperature,
      Kc: state.Kc,
    };
  }

  // S-28 record a stress event for graph annotation
  function logStress(state, label) {
    state.stressLog.push({ time: state.history.length, label });
  }

  // S-29 plain-English explanation generator
  function buildExplanation(rxn, stressType, Q_before, Kc, shiftDir, detail = {}) {
    const dirPhrase = shiftDir === 'right'
      ? 'shifted right (toward products)'
      : shiftDir === 'left'
        ? 'shifted left (toward reactants)'
        : 'stayed at equilibrium';
    const lbl = s => (rxn.labels && rxn.labels[s] ? prettyLabel(rxn.labels[s]) : s);

    const cmp = !Number.isFinite(Q_before)
      ? 'Q was effectively infinite (a reactant was depleted)'
      : Q_before < Kc ? 'Q was below Kc'
      : Q_before > Kc ? 'Q was above Kc'
      : 'Q equalled Kc';

    switch (stressType) {
      case 'add':
        return `Adding ${lbl(detail.species)} changed Q. ${cmp}, so the system ${dirPhrase} ` +
               `to consume the added ${lbl(detail.species)} until Q = Kc again.`;
      case 'remove':
        return `Removing ${lbl(detail.species)} changed Q. ${cmp}, so the system ${dirPhrase} ` +
               `to partially replace the ${lbl(detail.species)} until Q = Kc again.`;
      case 'temperature': {
        const endo = rxn.deltaH > 0;
        const hotter = detail.newT > detail.oldT;
        const heatSide = endo ? 'a reactant' : 'a product';
        return `Temperature changed from ${detail.oldT} K to ${detail.newT} K. ` +
               `The forward reaction is ${endo ? 'endothermic' : 'exothermic'}, so heat acts like ${heatSide}. ` +
               `${hotter ? 'Heating' : 'Cooling'} changed Kc to ${fmtKc(Kc)} and the system ${dirPhrase}.`;
      }
      case 'pressure': {
        const nReact = sumSide(rxn, -1), nProd = sumSide(rxn, +1);
        const compressed = detail.volumeRatio < 1;
        let where;
        if (nReact === nProd) where = 'Both sides have equal moles of gas, so pressure has no net effect.';
        else {
          const fewer = nProd < nReact ? 'products' : 'reactants';
          where = `${compressed ? 'Compressing' : 'Expanding'} the gas favors the side with ${compressed ? 'fewer' : 'more'} moles (${fewer === 'products' ? (compressed ? 'products' : 'reactants') : (compressed ? 'reactants' : 'products')}).`;
        }
        return `Volume changed by ${detail.volumeRatio}×. ${where} The system ${dirPhrase}.`;
      }
      default:
        return `The system ${dirPhrase}.`;
    }
  }

  function sumSide(rxn, sign) {
    return rxn.stoich.filter(c => (sign < 0 ? c < 0 : c > 0))
                     .reduce((a, c) => a + Math.abs(c), 0);
  }

  function prettyLabel(tex) {
    // strip TeX subscript markup for plain-text explanations: H_2O → H2O
    return tex.replace(/\\,/g, '').replace(/[{}]/g, '').replace(/_/g, '')
              .replace(/\\tfrac1212/g, '½').replace(/\\rightleftharpoons/g, '⇌');
  }

  function fmtKc(Kc) {
    if (Kc === 0) return '0';
    if (Kc < 1e-3 || Kc >= 1e4) return Kc.toExponential(2);
    return Kc.toPrecision(3);
  }

  return {
    R, T_REF, LARGE_KC, REACTIONS,
    makeCustomReaction, buildEquationTeX, validateReaction,
    vanHoff, vanHoffWarning,
    Qofx, buildKcPolynomial, physicalBounds, findBracket, bisect,
    solveEquilibrium, applyExtent,
    computeQ, shiftDirection, yieldPercent,
    applyAddStress, applyRemoveStress, applyTemperatureStress, applyPressureStress,
    snapshotState, logStress, buildExplanation,
    fmtKc, prettyLabel,
  };
});
