// Vertical electrical sounding (Schlumberger) for one spot: readings -> layers -> sweet / marginal / salty water by depth.
// Forward model: Pekeris resistivity transform + Hankel integral (Schlumberger limit), checked against the exact
// two-layer image series. Inversion: damped least squares (Levenberg-Marquardt) on log resistivities and log thicknesses.
// Water classes below the water table follow published Punjab VES studies: < 20 ohm-m saline, 20-45 marginal, > 45 fresh.

// ---- Bessel J1 (Numerical Recipes rational approximation, |error| < 1e-8) ----
function j1(x) {
  const ax = Math.abs(x);
  if (ax < 8) {
    const y = x * x;
    const a = x * (72362614232.0 + y * (-7895059235.0 + y * (242396853.1 + y * (-2972611.439 + y * (15704.48260 + y * (-30.16036606))))));
    const b = 144725228442.0 + y * (2300535178.0 + y * (18583304.74 + y * (99447.43394 + y * (376.9991397 + y))));
    return a / b;
  }
  const z = 8 / ax, y = z * z, xx = ax - 2.356194491;
  const a = 1 + y * (0.183105e-2 + y * (-0.3516396496e-4 + y * (0.2457520174e-5 + y * (-0.240337019e-6))));
  const b = 0.04687499995 + y * (-0.2002690873e-3 + y * (0.8449199096e-5 + y * (-0.88228987e-6 + y * 0.105787412e-6)));
  const r = Math.sqrt(0.636619772 / ax) * (Math.cos(xx) * a - z * Math.sin(xx) * b);
  return x < 0 ? -r : r;
}

// resistivity transform of a layered earth: rho[0..n-1], h[0..n-2] (thickness in m)
function transform(lam, rho, h) {
  let T = rho[rho.length - 1];
  for (let i = rho.length - 2; i >= 0; i--) {
    const t = Math.tanh(lam * h[i]);
    T = (T + rho[i] * t) / (1 + (T * t) / rho[i]);
  }
  return T;
}

// Schlumberger apparent resistivity at half-spacing s (AB/2, m):
// rho_a = rho1 + s^2 * integral_0^inf (T(lam) - rho1) J1(lam s) lam dlam   (the rho1 part integrates to rho1 exactly).
// T - rho1 is smooth, so it is sampled at NODES log-spaced lam values and interpolated linearly in log(lam);
// the oscillating J1 part is integrated once per spacing into weights (fine Simpson), then every model costs only
// NODES transforms. Layers thinner than ~0.3 m are below what this resolves (and what a sounding can see).
const NODES = 420, LMIN = 1e-4, LMAX = 160;
const LN = Array.from({ length: NODES }, (_, k) => Math.exp(Math.log(LMIN) + (k * (Math.log(LMAX) - Math.log(LMIN))) / (NODES - 1)));
const kernels = new Map();
function kernel(s) {
  if (kernels.has(s)) return kernels.get(s);
  const W = new Float64Array(NODES), lg = LN.map(Math.log), dlg = lg[1] - lg[0];
  const n = Math.max(6000, Math.ceil(((LMAX * s) / (2 * Math.PI)) * 32) * 2), dl = LMAX / n;
  for (let i = 1; i <= n; i++) {
    const lam = i * dl, w = i === n ? 1 : i % 2 ? 4 : 2, f = w * j1(lam * s) * lam * (dl / 3);
    if (lam <= LMIN) { W[0] += f; continue; }
    const x = (Math.log(lam) - lg[0]) / dlg, k = Math.min(NODES - 2, Math.floor(x)), t = x - k;
    W[k] += f * (1 - t); W[k + 1] += f * t;
  }
  kernels.set(s, W); return W;
}
export function apparentMany(ss, rho, h) {
  const r1 = rho[0];
  if (rho.length === 1) return ss.map(() => r1);
  const D = LN.map((lam) => transform(lam, rho, h) - r1);
  return ss.map((s) => { const W = kernel(s); let a = 0; for (let k = 0; k < NODES; k++) a += W[k] * D[k]; return r1 + s * s * a; });
}
export const apparent = (s, rho, h) => apparentMany([s], rho, h)[0];

// exact two-layer Schlumberger series (image method), used to check `apparent`
export function twoLayerExact(s, r1, r2, h) {
  const k = (r2 - r1) / (r2 + r1); let sum = 0;
  for (let n = 1; n < 400; n++) { const t = k ** n * s ** 3 / (s * s + (2 * n * h) ** 2) ** 1.5; sum += t; if (Math.abs(t) < 1e-9) break; }
  return r1 * (1 + 2 * sum);
}

// readings: V (mV), I (mA), AB/2, MN/2 (m) -> apparent resistivity (ohm-m)
export function rhoFromVI(ab2, mn2, mV, mA) {
  const K = (Math.PI * (ab2 * ab2 - mn2 * mn2)) / (2 * mn2);
  return (K * mV) / mA;
}

// ---- inversion: fixed number of layers, parameters p = [log rho_1..n, log h_1..n-1] ----
function model(p, n) { return { rho: p.slice(0, n).map(Math.exp), h: p.slice(n).map(Math.exp) }; }
function solve(A, b) {   // small dense Gaussian elimination
  const m = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < m; c++) {
    let piv = c; for (let r = c + 1; r < m; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]]; const d = M[c][c] || 1e-12;
    for (let r = 0; r < m; r++) if (r !== c) { const f = M[r][c] / d; for (let k = c; k <= m; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[m] / (M[i][i] || 1e-12));
}

function invertOnce(s, rhoA, n, rho0, z) {
  const d = rhoA.map(Math.log);
  const h0 = z.map((x, i) => Math.max(0.5, x - (i ? z[i - 1] : 0)));
  let p = [...rho0, ...h0].map(Math.log), lambda = 0.1;
  const fwd = (q) => { const m = model(q, n); return apparentMany(s, m.rho, m.h.map((x) => Math.max(0.3, x))).map(Math.log); };
  const misfit = (f) => Math.sqrt(f.reduce((a, v, i) => a + (v - d[i]) ** 2, 0) / f.length);
  let f = fwd(p), err = misfit(f);
  for (let it = 0; it < 30 && err > 0.005; it++) {
    const J = p.map((_, j) => { const q = [...p]; q[j] += 0.02; const g = fwd(q); return g.map((v, i) => (v - f[i]) / 0.02); });
    const P = p.length, JTJ = Array.from({ length: P }, (_, a) => Array.from({ length: P }, (_, b) => J[a].reduce((t, v, i) => t + v * J[b][i], 0)));
    const g = J.map((row) => row.reduce((t, v, i) => t + v * (d[i] - f[i]), 0));
    let improved = false;
    for (let tries = 0; tries < 6 && !improved; tries++) {
      const A = JTJ.map((r, a) => r.map((v, b) => v + (a === b ? lambda * (v + 1e-3) : 0)));
      const step = solve(A, g).map((x) => Math.max(-1, Math.min(1, x)));
      const q = p.map((v, j) => v + step[j]); const fq = fwd(q), eq = misfit(fq);
      if (eq < err) { p = q; f = fq; err = eq; lambda = Math.max(1e-4, lambda / 3); improved = true; } else lambda *= 4;
    }
    if (!improved) break;
  }
  return { p, err, f };
}

// Several layer counts (3-5) and several starting models; keep the simplest model that fits nearly as well as the best.
export function invert(s, rhoA) {
  const zMax = s[s.length - 1] / 2.5, runs = [];
  const at = (f) => rhoA[Math.min(rhoA.length - 1, Math.max(0, Math.round(f * (rhoA.length - 1))))];
  for (const n of [3, 4, 5]) {
    for (const shape of [1.0, 1.5, 0.7]) {
      const rho0 = Array.from({ length: n }, (_, i) => at(i / (n - 1)));
      const z = Array.from({ length: n - 1 }, (_, i) => zMax * ((i + 1) / n) ** shape);
      const r = invertOnce(s, rhoA, n, rho0, z); runs.push({ n, ...r });
    }
  }
  const best = Math.min(...runs.map((r) => r.err));
  const pickRun = runs.filter((r) => r.err <= best * 1.15 + 0.004).sort((a, b) => a.n - b.n || a.err - b.err)[0];
  const n = pickRun.n, m = model(pickRun.p, n);
  let top = 0; const layers = m.rho.map((r, i) => { const L = { top, bottom: i < n - 1 ? top + m.h[i] : null, rho: r }; if (i < n - 1) top += m.h[i]; return L; });
  return { layers, misfitPct: Math.round((Math.exp(pickRun.err) - 1) * 1000) / 10, fitted: pickRun.f.map(Math.exp) };
}

export const waterClass = (rho) => (rho < 20 ? 2 : rho <= 45 ? 1 : 0);   // 0 sweet, 1 marginal, 2 salty
export const FT = 3.28084;

// layers -> the answer for the farmer. The top layer is the dry / topsoil layer and is skipped.
// Depth reach of a sounding is about a third of the largest AB/2; nothing is claimed below it.
export function verdict(layers, maxAB2) {
  const reach = maxAB2 / 3, wet = layers.slice(1).filter((L) => L.top < reach);
  let sweetTop = null, sweetBottom = null, marginalFrom = null, saltyFrom = null;
  for (const L of wet) {
    const c = waterClass(L.rho), bottom = L.bottom == null ? reach : Math.min(L.bottom, reach);
    if (c === 0 && marginalFrom == null && saltyFrom == null) { if (sweetTop == null) sweetTop = L.top; sweetBottom = bottom; }
    else if (c === 1 && marginalFrom == null && saltyFrom == null) marginalFrom = L.top;
    else if (c === 2 && saltyFrom == null) saltyFrom = L.top;
  }
  if (sweetTop == null) { marginalFrom = marginalFrom ?? null; }
  return { sweetTop, sweetBottom, marginalFrom, saltyFrom, reach };
}
