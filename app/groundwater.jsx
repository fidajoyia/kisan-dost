"use client";
// Groundwater for the farmer's tubewell: how deep water is in his district, and is it fit for crops at each depth while boring.
import { useState } from "react";
import { BANDS, districtDepth, toEC, ecLevel, sarLevel, rscLevel, boringAdvice } from "@/lib/groundwater";
import { nearestDistrict } from "@/lib/districts";
import { placeName } from "@/lib/en";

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
