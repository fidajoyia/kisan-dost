// Groundwater for a tubewell: (1) how deep water is in the farmer's district, from the Agricultural Census 2024
// (PBS table 8.15, depth of water table when each private tubewell was installed); (2) is the water fit for crops,
// from the farmer's own meter reading / lab report, with the Punjab Agriculture Department criteria
// (Soil & Water Testing Laboratories; Malik et al. 1984): EC < 1000 fit, 1000-1250 marginal, > 1250 µS/cm unfit;
// SAR < 6 / 6-10 / > 10; RSC < 1.25 / 1.25-2.5 / > 2.5 meq/L.
import CENSUS from "@/data/groundwater-census-2024.json";

export const BANDS = [[0, 50], [51, 100], [101, 150], [151, 200], [201, 250], [251, 300], [301, 350], [351, 400], [401, 450], [451, null]];
const ALIAS = { NASEERABAD: "NASIRABAD", KARACHI: "MALIR", KARACHIEAST: "KARACHI EAST", JAFARABAD: "JAFFARABAD", KAMBARSHAHDADKOT: "KAMBAR SHAHDAD KOT",
  NAWABSHAH: "SHAHEED BENAZIRABAD", BENAZIRABAD: "SHAHEED BENAZIRABAD", DIKHAN: "DERA ISMAIL KHAN", DGKHAN: "DERA GHAZI KHAN", TURBAT: "KECH", MALAKAND: "MALAKAND PROTECTED" };
const norm = (s = "") => String(s).toUpperCase().replace(/\b(DISTRICT|DIVISION|TEHSIL|AGENCY)\b/g, "").replace(/[^A-Z]/g, "");
const INDEX = Object.fromEntries(Object.keys(CENSUS.districts).map((k) => [norm(k), k]));

export function districtDepth(...names) {
  for (const n of names) {
    const k = norm(n); const key = INDEX[k] || (ALIAS[k] && INDEX[norm(ALIAS[k])]);
    if (key) {
      const d = CENSUS.districts[key];
      let c = 0, lo = null, hi = null, mid = null;
      d.b.forEach((p, i) => { const before = c; c += p; if (lo == null && c >= 25) lo = i; if (mid == null && c >= 50) mid = i; if (hi == null && c >= 75) hi = i; void before; });
      return { key, province: d.p, tubewells: d.n, pct: d.b, lo, hi, mid };
    }
  }
  return null;
}

// one reading -> EC in µS/cm. The meter may show EC in µS/cm, EC in mS/cm or dS/m (small numbers), or TDS in ppm.
export function toEC(value, unit) {
  const v = Number(value); if (!isFinite(v) || v <= 0) return null;
  if (unit === "tds") return v / 0.64;
  return v < 20 ? v * 1000 : v;
}
const lvl = (x, a, b) => (x == null ? null : x < a ? 0 : x <= b ? 1 : 2);
export const ecLevel = (ec) => lvl(ec, 1000, 1250);
export const sarLevel = (s) => lvl(s === "" || s == null ? null : Number(s), 6, 10);
export const rscLevel = (r) => lvl(r === "" || r == null ? null : Number(r), 1.25, 2.5);

// Depth test while boring: rows [{depth, ec}] -> deepest depth with fit water before the first unfit sample.
export function boringAdvice(rows) {
  const r = rows.filter((x) => x.depth > 0 && x.ec != null).sort((a, b) => a.depth - b.depth);
  if (!r.length) return null;
  const firstBad = r.findIndex((x) => ecLevel(x.ec) === 2);
  const good = (firstBad < 0 ? r : r.slice(0, firstBad)).filter((x) => ecLevel(x.ec) < 2);
  const fitOnly = good.filter((x) => ecLevel(x.ec) === 0);
  return { rows: r, okTo: good.length ? good[good.length - 1].depth : null, fitTo: fitOnly.length ? fitOnly[fitOnly.length - 1].depth : null,
           badFrom: firstBad >= 0 ? r[firstBad].depth : null, allGood: firstBad < 0 };
}
