// node check for lib/ves.js: forward model vs exact two-layer series, and inversion of a synthetic 4-layer sounding
import { apparent, twoLayerExact, invert, rhoFromVI, verdict } from "../lib/ves.js";
let worst = 0;
for (const [r1, r2, h] of [[100, 10, 10], [20, 200, 5], [50, 15, 30], [8, 60, 3]]) {
  for (const s of [1.5, 3, 6, 10, 20, 40, 80, 150]) {
    const a = apparent(s, [r1, r2], [h]), e = twoLayerExact(s, r1, r2, h), err = Math.abs(a - e) / e;
    worst = Math.max(worst, err);
  }
}
console.log("two-layer forward max error %", (worst * 100).toFixed(3));
const s = [1.5, 2, 3, 4, 6, 8, 10, 15, 20, 30, 40, 60, 80, 100, 150];
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
const cases = [
  ["dry/sweet/marginal/salty", { rho: [150, 70, 30, 8], h: [4, 36, 15] }],
  ["sweet deep then salty", { rho: [40, 90, 12], h: [3, 50] }],
  ["shallow salty (bad site)", { rho: [30, 10, 5], h: [2, 10] }],
  ["all sweet", { rho: [200, 80, 60], h: [5, 40] }],
  ["clay cap, sweet, salty", { rho: [15, 60, 10], h: [6, 30] }],
];
for (const [name, truth] of cases) {
  const data = s.map((x) => apparent(x, truth.rho, truth.h) * (1 + 0.03 * rnd()));
  const t0 = Date.now(); const r = invert(s, data); const v = verdict(r.layers, 150);
  let z = 0; const tz = truth.rho.map((rh, i) => { const L = `${z.toFixed(0)}-${i < truth.h.length ? (z += truth.h[i]).toFixed(0) : "..."}m:${rh}`; return L; }).join(" ");
  console.log(`\n${name}  [truth ${tz}]  ${Date.now() - t0} ms misfit ${r.misfitPct}%`);
  console.log("   found", r.layers.map((L) => `${L.top.toFixed(0)}-${L.bottom == null ? "..." : L.bottom.toFixed(0)}m:${L.rho.toFixed(0)}`).join(" "));
  console.log("   verdict", JSON.stringify(v, (k, x) => (typeof x === "number" ? Math.round(x * 10) / 10 : x)));
}
