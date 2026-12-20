"use client";
// Groundwater for the farmer's tubewell: how deep water is in his district, and is it fit for crops at each depth while boring.
import { useState } from "react";
import { BANDS, districtDepth, toEC, ecLevel, sarLevel, rscLevel, boringAdvice } from "@/lib/groundwater";
import { nearestDistrict } from "@/lib/districts";
import { placeName } from "@/lib/en";
import { invert, verdict, waterClass, FT } from "@/lib/ves";

const pick = (lang, ur, en) => (lang === "ur" ? ur : en);
// census districts that the app's district list does not have
const MORE_UR = {"Cholistan": "چولستان", "Chiniot": "چنیوٹ", "Jamshoro": "جامشورو", "Tando Muhammad Khan": "ٹنڈو محمد خان", "Sujawal": "سجاول", "Karachi East": "کراچی شرقی", "Malir": "ملیر", "Karachi Central": "کراچی وسطی", "Karachi South": "کراچی جنوبی", "Keamari": "کیماڑی", "Kashmore": "کشمور", "Kambar Shahdad Kot": "قمبر شہداد کوٹ", "Shikarpur": "شکارپور", "Umer Kot": "عمرکوٹ", "Naushahro Feroze": "نوشہرو فیروز", "North Waziristan": "شمالی وزیرستان", "South Waziristan": "جنوبی وزیرستان", "Hangu": "ہنگو", "Karak": "کرک", "Kurram": "کرم", "Buner": "بونیر", "Lower Dir": "لوئر دیر", "Malakand Protected": "ملاکنڈ", "Bajaur": "باجوڑ", "Khyber": "خیبر", "Mohmand": "مہمند", "Awaran": "آواران", "Khuzdar": "خضدار", "Surab": "سوراب", "Gwadar": "گوادر", "Panjgur": "پنجگور", "Jhal Magsi": "جھل مگسی", "Kachhi": "کچھی", "Nasirabad": "نصیر آباد", "Killa Abdullah": "قلعہ عبداللہ", "Chaman": "چمن", "Dera Bugti": "ڈیرہ بگٹی", "Harnai": "ہرنائی", "Kohlu": "کوہلو", "Sibi": "سبی", "Ziarat": "زیارت", "Sherani": "شیرانی", "Barkhan": "بارکھان", "Musakhel": "موسیٰ خیل", "Duki": "دکی", "Washuk": "واشک", "Nushki": "نوشکی"};
const n0 = (x) => Math.round(x).toLocaleString("en");
const bandTxt = (i, lang) => { const [a, b] = BANDS[i]; return b == null ? pick(lang, `${a} فٹ سے زیادہ`, `over ${a} ft`) : pick(lang, `${a} سے ${b} فٹ`, `${a}–${b} ft`); };
const rangeTxt = (lo, hi, lang) => {
  if (lo === hi) return bandTxt(lo, lang);
  const a = BANDS[lo][0], b = BANDS[hi][1];
  return b == null ? pick(lang, `${a} فٹ سے زیادہ`, `over ${a} ft`) : pick(lang, `${a} سے ${b} فٹ`, `${a}–${b} ft`);
};
const LV = [["ٹھیک (میٹھا)", "Fit (sweet)", "ok"], ["گزارے لائق", "Marginal", "mod"], ["ناقص (کھارا)", "Unfit (salty)", "sev"]];
const LV2 = [["ٹھیک", "Fit", "ok"], ["گزارے لائق", "Marginal", "mod"], ["ناقص", "Unfit", "sev"]];

export function GroundWater({ lang, loc, coords }) {
  const near = coords ? nearestDistrict(coords.lat, coords.lon) : null;
  const d = districtDepth(loc?.district, near?.district);
  const title = d ? d.key.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : null;
  const name = d ? (lang === "ur" && MORE_UR[title]) || placeName(title) : null;
  return (
    <div className="stack" style={{ gap: 14 }}>
      <h3 className="sec-title" id="groundwater">{pick(lang, "زیرِ زمین پانی (ٹیوب ویل)", "Groundwater (tubewell)")}</h3>
      <section className="card gw">
        <h4 className="gw-h">{pick(lang, "پانی زمین میں کتنا نیچے ہے", "How deep is the water")}</h4>
        {!d ? <p className="hint">{pick(lang, "اپنا ضلع چنیں تو یہاں آپ کے ضلع میں پانی کی گہرائی آئے گی۔", "Choose your district to see the water depth there.")}</p> : (
          <>
            <p className="gw-big">
              {pick(lang, `${name} میں ٹیوب ویل لگاتے وقت پانی زیادہ تر `, `In ${name}, tubewells mostly found water at `)}
              <b className="num">{rangeTxt(d.lo, d.hi, lang)}</b>
              {pick(lang, " پر ملا۔", ".")}
            </p>
            <div className="gw-bars">
              {d.pct.map((p, i) => p >= 0.5 ? (
                <div key={i} className={`gw-bar${i >= d.lo && i <= d.hi ? " on" : ""}`}>
                  <span>{bandTxt(i, lang)}</span><i><em style={{ width: `${Math.max(2, p)}%` }} /></i><b className="num">{Math.round(p)}{pick(lang, "٪", "%")}</b>
                </div>
              ) : null)}
            </div>
            <p className="hint">{pick(lang, `2024 کی زرعی مردم شماری · ضلع کے ${n0(d.tubewells)} ٹیوب ویل`, `Agricultural Census 2024 · ${n0(d.tubewells)} tubewells in the district`)}</p>
          </>
        )}
      </section>
      <VesReport lang={lang} coords={coords} />
      <BoringTest lang={lang} />
      <LabReport lang={lang} />
    </div>
  );
}

// While boring: water sample at each depth, meter reading -> how deep the water stays fit for crops.
function BoringTest({ lang }) {
  const [unit, setUnit] = useState("ec");
  const [rows, setRows] = useState([{ depth: "", v: "" }, { depth: "", v: "" }, { depth: "", v: "" }]);
  const set = (i, k, val) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: val } : r)));
  const data = rows.map((r) => ({ depth: Number(r.depth), ec: toEC(r.v, unit) }));
  const adv = boringAdvice(data);
  return (
    <section className="card gw">
      <h4 className="gw-h">{pick(lang, "بورنگ کے وقت: پانی کہاں تک فصل کے لیے ٹھیک ہے", "While boring: how deep is the water fit for crops")}</h4>
      <p className="hint" style={{ marginTop: 0 }}>{pick(lang, "ہر گہرائی پر پانی کا نمونہ لیں اور میٹر کی ریڈنگ لکھیں۔", "Take a water sample at each depth and write the meter reading.")}</p>
      <div className="gw-unit" role="radiogroup" aria-label={pick(lang, "میٹر", "Meter")}>
        {[["ec", "EC (µS/cm)"], ["tds", "TDS (ppm)"]].map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={unit === k} className={unit === k ? "on" : ""} onClick={() => setUnit(k)}>{l}</button>
        ))}
      </div>
      <div className="gw-rows">
        <div className="gw-row head"><span>{pick(lang, "گہرائی (فٹ)", "Depth (ft)")}</span><span>{unit === "ec" ? "EC" : "TDS"}</span><span /></div>
        {rows.map((r, i) => {
          const ec = toEC(r.v, unit), L = ecLevel(ec);
          return (
            <div key={i} className="gw-row">
              <input type="number" inputMode="numeric" min="0" placeholder={String((i + 1) * 50)} value={r.depth} onChange={(e) => set(i, "depth", e.target.value)} aria-label={pick(lang, "گہرائی (فٹ)", "Depth (ft)")} />
              <input type="number" inputMode="decimal" min="0" placeholder={unit === "ec" ? "900" : "580"} value={r.v} onChange={(e) => set(i, "v", e.target.value)} aria-label={unit === "ec" ? "EC" : "TDS"} />
              {L != null ? <span className={`gw-lv lv-${LV[L][2]}`}>{pick(lang, LV[L][0], LV[L][1])}</span> : <span />}
            </div>
          );
        })}
      </div>
      <button type="button" className="btn ghost" style={{ marginTop: 8 }} onClick={() => setRows([...rows, { depth: "", v: "" }])}>{pick(lang, "+ ایک اور گہرائی", "+ Another depth")}</button>
      {adv ? (
        <div className={`gw-res lv-${adv.okTo == null ? "sev" : adv.fitTo == null ? "mod" : "ok"}`}>
          {adv.okTo == null ? (
            <p><b>{pick(lang, `${adv.rows[0].depth} فٹ پر بھی پانی کھارا ہے۔`, `The water is already salty at ${adv.rows[0].depth} ft.`)}</b> {pick(lang, "یہ پانی اکیلا فصل کو نہ لگائیں؛ نہری پانی کے ساتھ ملا کر ہی استعمال کریں۔", "Do not give this water to crops on its own; use it only mixed with canal water.")}</p>
          ) : (
            <>
              <p><b>{adv.fitTo === adv.okTo
                ? pick(lang, `${adv.okTo} فٹ تک پانی فصل کے لیے ٹھیک ہے۔`, `Water is fit for crops down to ${adv.okTo} ft.`)
                : adv.fitTo != null
                  ? pick(lang, `${adv.fitTo} فٹ تک پانی میٹھا ہے، ${adv.okTo} فٹ تک گزارے لائق۔`, `Water is sweet down to ${adv.fitTo} ft and marginal down to ${adv.okTo} ft.`)
                  : pick(lang, `${adv.okTo} فٹ تک پانی گزارے لائق ہے۔`, `Water is marginal down to ${adv.okTo} ft.`)}
                {adv.allGood ? null : pick(lang, ` ${adv.badFrom} فٹ پر کھارا پانی شروع ہے۔`, ` Salty water starts at ${adv.badFrom} ft.`)}</b></p>
              <p>{adv.allGood
                ? pick(lang, `فلٹر ${adv.fitTo ?? adv.okTo} فٹ تک کی میٹھی تہہ میں لگائیں۔`, `Put the filter in the sweet layer down to ${adv.fitTo ?? adv.okTo} ft.`)
                : pick(lang, `فلٹر ${adv.fitTo ?? adv.okTo} فٹ تک کی تہہ میں لگائیں اور بور ${adv.badFrom} فٹ تک نہ لے جائیں، ورنہ کھارا پانی آ جائے گا۔`, `Put the filter in the layer down to ${adv.fitTo ?? adv.okTo} ft and do not take the bore to ${adv.badFrom} ft, or salty water will come in.`)}</p>
              {adv.fitTo == null ? <p>{pick(lang, "پانی گزارے لائق ہے: نہری پانی کے ساتھ ملا کر لگائیں؛ گندم، جو اور کپاس ایسا پانی بہتر برداشت کرتی ہیں۔", "The water is marginal: mix it with canal water; wheat, barley and cotton tolerate it better.")}</p> : null}
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

// Lab report of tubewell water: EC, SAR, RSC -> one answer for crops.
function LabReport({ lang }) {
  const [ec, setEc] = useState(""), [sar, setSar] = useState(""), [rsc, setRsc] = useState("");
  const parts = [["EC", ecLevel(toEC(ec, "ec")), "µS/cm"], ["SAR", sarLevel(sar), ""], ["RSC", rscLevel(rsc), "meq/L"]];
  const known = parts.filter((p) => p[1] != null);
  const worst = known.length ? Math.max(...known.map((p) => p[1])) : null;
  const sodic = (sarLevel(sar) ?? 0) === 2 || (rscLevel(rsc) ?? 0) === 2, salty = ecLevel(toEC(ec, "ec")) === 2;
  return (
    <section className="card gw">
      <h4 className="gw-h">{pick(lang, "پانی کا معیار (لیبارٹری رپورٹ)", "Water quality (lab report)")}</h4>
      <p className="hint" style={{ marginTop: 0 }}>{pick(lang, "ٹیوب ویل کے پانی کی رپورٹ کے یہ تین نمبر لکھیں۔", "Write these three numbers from the tubewell water report.")}</p>
      <div className="gw-lab">
        {[["EC (µS/cm)", ec, setEc, "900"], ["SAR", sar, setSar, "4"], ["RSC (meq/L)", rsc, setRsc, "1.0"]].map(([l, v, s, ph], i) => (
          <label key={l}><span>{l}</span><input type="number" inputMode="decimal" min="0" step="any" placeholder={ph} value={v} onChange={(e) => s(e.target.value)} />
            {parts[i][1] != null ? (() => { const T = i === 0 ? LV : LV2, x = T[parts[i][1]]; return <em className={`gw-lv lv-${x[2]}`}>{pick(lang, x[0], x[1])}</em>; })() : null}
          </label>
        ))}
      </div>
      {worst != null ? (
        <div className={`gw-res lv-${LV[worst][2]}`}>
          <p><b>{[pick(lang, "یہ پانی فصل کے لیے ٹھیک ہے۔", "This water is fit for crops."), pick(lang, "یہ پانی گزارے لائق ہے۔", "This water is marginal."), pick(lang, "یہ پانی فصل کے لیے ناقص ہے۔", "This water is unfit for crops.")][worst]}</b></p>
          {worst === 1 ? <p>{pick(lang, "نہری پانی کے ساتھ ملا کر لگائیں؛ گندم، جو اور کپاس ایسا پانی بہتر برداشت کرتی ہیں۔", "Mix it with canal water; wheat, barley and cotton tolerate it better.")}</p> : null}
          {salty ? <p>{pick(lang, "نمکیات زیادہ ہیں: اکیلا نہ لگائیں، نہری پانی ملا کر لگائیں اور کھیت کو اچھی طرح سیراب کریں تاکہ نمک نیچے بہہ جائے۔", "Too salty: do not use it alone; mix with canal water and irrigate well so the salt washes down.")}</p> : null}
          {sodic ? <p>{pick(lang, "سوڈیم یا کاربونیٹ زیادہ ہے: زمین سخت ہو جاتی ہے؛ کھیت میں جپسم ڈالیں اور ٹیوب ویل کے پانی کے ساتھ جپسم استعمال کریں۔", "Too much sodium or carbonate: the soil gets hard; apply gypsum to the field and with the tubewell water.")}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

// Paani-check report (VES): the AB/2 and resistivity readings of a sounding at this spot -> layers -> sweet water depth.
const STEPS = [1.5, 3, 5, 8, 12, 20, 30, 45, 65, 90, 120, 150];
const ft5 = (m) => Math.max(5, Math.round((m * FT) / 5) * 5);
const CLS = [["میٹھا", "Sweet", "ok"], ["گزارے لائق", "Marginal", "mod"], ["کھارا", "Salty", "sev"]];
function VesReport({ lang, coords }) {
  const [rows, setRows] = useState(STEPS.map((s) => ({ s: String(s), r: "" })));
  const [res, setRes] = useState(null), [msg, setMsg] = useState("");
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(() => { try { return JSON.parse(localStorage.getItem("kd-ves") || "[]"); } catch { return []; } });
  const set = (i, k, v) => { setRes(null); setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r))); };
  const run = () => {
    const pts = rows.map((r) => [Number(r.s), Number(r.r)]).filter(([a, b]) => a > 0 && b > 0).sort((a, b) => a[0] - b[0]);
    if (pts.length < 6) { setMsg(pick(lang, "کم از کم 6 ریڈنگز لکھیں۔", "Write at least 6 readings.")); setRes(null); return; }
    const out = invert(pts.map((x) => x[0]), pts.map((x) => x[1]));
    if (out.misfitPct > 12) { setMsg(pick(lang, "ریڈنگز آپس میں نہیں ملتیں۔ نمبر دوبارہ چیک کریں یا یہ ریڈنگ دوبارہ لیں۔", "The readings do not fit together. Check the numbers or take them again.")); setRes(null); return; }
    setMsg(""); setRes({ ...out, v: verdict(out.layers, pts[pts.length - 1][0]) });
  };
  const save = () => {
    const item = { name: name || pick(lang, "کھیت", "Field"), date: new Date().toISOString().slice(0, 10), at: coords ? [coords.lat, coords.lon] : null, v: res.v, layers: res.layers };
    const next = [item, ...saved].slice(0, 30); setSaved(next); localStorage.setItem("kd-ves", JSON.stringify(next)); setName("");
  };
  const v = res?.v;
  return (
    <section className="card gw">
      <h4 className="gw-h">{pick(lang, "پانی چیک والوں کی رپورٹ: اس ایکڑ میں میٹھا پانی کہاں ہے", "Paani-check report: where is sweet water under this acre")}</h4>
      <p className="hint" style={{ marginTop: 0 }}>{pick(lang, "بورنگ سے پہلے پانی چیک والے زمین میں سلاخیں لگا کر جو ریڈنگز لیتے ہیں، وہ یہاں لکھیں: ہر فاصلے (AB/2، میٹر) پر ریزسٹیویٹی (اوہم میٹر)۔", "Before boring, the paani-check team puts rods in the ground and takes readings. Write them here: resistivity (ohm-m) at each spacing (AB/2, metres).")}</p>
      <div className="gw-rows">
        <div className="gw-row ves head"><span>AB/2 (m)</span><span>{pick(lang, "ریزسٹیویٹی (Ω·m)", "Resistivity (Ω·m)")}</span></div>
        {rows.map((r, i) => (
          <div key={i} className="gw-row ves">
            <input type="number" inputMode="decimal" min="0" step="any" value={r.s} onChange={(e) => set(i, "s", e.target.value)} aria-label="AB/2" />
            <input type="number" inputMode="decimal" min="0" step="any" placeholder="—" value={r.r} onChange={(e) => set(i, "r", e.target.value)} aria-label={pick(lang, "ریزسٹیویٹی", "Resistivity")} />
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn ghost" onClick={() => setRows([...rows, { s: "", r: "" }])}>{pick(lang, "+ ایک اور ریڈنگ", "+ Another reading")}</button>
        <button type="button" className="btn" onClick={run}>{pick(lang, "نتیجہ دیکھیں", "Show result")}</button>
      </div>
      {msg ? <div className="gw-res lv-mod"><p>{msg}</p></div> : null}
      {v ? (
        <>
          <div className="ves-col" aria-hidden="true">
            {res.layers.filter((L) => L.top < v.reach).map((L, i) => {
              const bot = L.bottom == null ? v.reach : Math.min(L.bottom, v.reach), c = i === 0 ? null : waterClass(L.rho);
              return (
                <div key={i} className={`ves-l ${c == null ? "top" : "lv-" + CLS[c][2]}`} style={{ flexGrow: Math.max(0.6, bot - L.top) }}>
                  <span className="num">{i === 0 ? 0 : ft5(L.top)}–{L.bottom == null || L.bottom > v.reach ? "…" : ft5(bot)} {pick(lang, "فٹ", "ft")}</span>
                  <b>{c == null ? pick(lang, "اوپر کی مٹی", "Topsoil") : pick(lang, CLS[c][0], CLS[c][1])}</b>
                </div>
              );
            })}
          </div>
          <div className={`gw-res lv-${v.sweetTop == null ? "sev" : v.saltyFrom != null || v.marginalFrom != null ? "mod" : "ok"}`}>
            {v.sweetTop == null ? (
              <p><b>{pick(lang, `اس جگہ ${ft5(v.reach)} فٹ تک میٹھا پانی نہیں ملا۔`, `No sweet water here down to ${ft5(v.reach)} ft.`)}</b> {pick(lang, "یہاں بور نہ کریں؛ کھیت میں کسی اور جگہ ریڈنگ لیں۔", "Do not bore here; take readings at another spot in the field.")}</p>
            ) : (
              <>
                <p><b>{pick(lang, `میٹھا پانی ${ft5(v.sweetTop)} سے ${ft5(v.sweetBottom)} فٹ تک ہے۔`, `Sweet water from ${ft5(v.sweetTop)} to ${ft5(v.sweetBottom)} ft.`)}
                  {v.saltyFrom != null ? pick(lang, ` ${ft5(v.saltyFrom)} فٹ سے کھارا۔`, ` Salty from ${ft5(v.saltyFrom)} ft.`) : v.marginalFrom != null ? pick(lang, ` ${ft5(v.marginalFrom)} فٹ سے گزارے لائق۔`, ` Marginal from ${ft5(v.marginalFrom)} ft.`) : ""}</b></p>
                {(() => {
                  const stop = v.saltyFrom ?? v.marginalFrom;
                  const limit = stop != null ? stop - Math.max(6, stop * 0.15) : v.sweetBottom;
                  const from = Math.max(v.sweetTop + 3, v.sweetTop + (limit - v.sweetTop) * 0.35);
                  return limit > from + 3
                    ? <p>{pick(lang, `فلٹر ${ft5(from)} سے ${ft5(limit)} فٹ کے درمیان لگائیں${stop != null ? ` اور بور ${ft5(limit)} فٹ سے نیچے نہ لے جائیں` : ""}۔`, `Put the filter between ${ft5(from)} and ${ft5(limit)} ft${stop != null ? ` and do not bore below ${ft5(limit)} ft` : ""}.`)}</p>
                    : <p>{pick(lang, "میٹھی تہہ پتلی ہے: بور زیادہ گہرا نہ کریں اور کم پانی والا (چھوٹا) پمپ لگائیں تاکہ نیچے کا کھارا پانی اوپر نہ کھنچے۔", "The sweet layer is thin: keep the bore shallow and use a smaller pump so the salty water below is not pulled up.")}</p>;
                })()}
                {v.saltyFrom == null && v.marginalFrom == null ? <p>{pick(lang, `${ft5(v.reach)} فٹ سے نیچے کا ان ریڈنگز سے پتا نہیں چلتا۔`, `These readings do not show below ${ft5(v.reach)} ft.`)}</p> : null}
              </>
            )}
            <p className="hint" style={{ margin: "6px 0 0" }}>{pick(lang, "بورنگ کے وقت نیچے والا \"بورنگ ٹیسٹ\" بھی کریں تاکہ پانی ہر گہرائی پر چکھ کر پکا ہو جائے۔", "While boring, also do the \"boring test\" below to confirm the water at each depth.")}</p>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <input className="ves-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={pick(lang, "کھیت کا نام (مثلاً شمالی ایکڑ)", "Field name (e.g. north acre)")} />
            <button type="button" className="btn ghost" onClick={save}>{pick(lang, "محفوظ کریں", "Save")}</button>
          </div>
        </>
      ) : null}
      {saved.length ? (
        <div className="ves-saved">
          <h5>{pick(lang, "میرے کھیتوں کے نتیجے", "My fields")}</h5>
          {saved.map((x, i) => (
            <div key={i} className="ves-item">
              <b>{x.name}</b><span className="num">{x.date}</span>
              <span>{x.v.sweetTop == null ? pick(lang, "میٹھا پانی نہیں", "No sweet water") : pick(lang, `میٹھا ${ft5(x.v.sweetTop)}–${ft5(x.v.sweetBottom)} فٹ`, `Sweet ${ft5(x.v.sweetTop)}–${ft5(x.v.sweetBottom)} ft`)}{x.v.saltyFrom != null ? pick(lang, ` · کھارا ${ft5(x.v.saltyFrom)} فٹ سے`, ` · salty from ${ft5(x.v.saltyFrom)} ft`) : ""}</span>
              <button type="button" aria-label={pick(lang, "ہٹائیں", "Remove")} onClick={() => { const n = saved.filter((_, j) => j !== i); setSaved(n); localStorage.setItem("kd-ves", JSON.stringify(n)); }}>×</button>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
