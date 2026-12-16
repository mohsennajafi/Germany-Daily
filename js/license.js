/* German Daily - license tiers + protected content.
 * رایگان: A1 (۲۰۰ لغت) | سطح ۱: A1–A2 | سطح ۲: A1–B1 | سطح ۳: همه‌ی سطوح
 * محتوای پولی داخل برنامه‌ی عمومی نیست؛ بعد از تأیید لایسنس از Supabase Storage (خصوصی)
 * دریافت و در IndexedDB ذخیره می‌شود (قابل استفاده‌ی آفلاین تا ۳۰ روز بدون تأیید مجدد).
 * برای تغییر محدوده‌ی سطح‌ها: TIERS اینجا + LEVEL_FILE در build-protected.py + policy در SQL.
 */
(function () {
  "use strict";
  const KEY = "gd_license_v1", BUCKET = "premium-words";
  const PREMIUM_V = 2;   // نسخهٔ قالب ذخیره‌ی محتوای پولی (با تغییر، دوباره دریافت می‌شود)
  const FEATURE_TIER = { speech: 2 };   // میکروفن + دیکته + مقایسه فقط از لایسنس ۲
  const GRACE_MS = 30 * 24 * 3600 * 1000;
  const TIERS = [
    { id: 0, name: "رایگان",   levels: ["A1"],                         limit: 200, label: "A1 · ۲۰۰ لغت" },
    { id: 1, name: "لایسنس ۱", levels: ["A1", "A2"],                   label: "A1 تا A2" },
    { id: 2, name: "لایسنس ۲", levels: ["A1", "A2", "B1"],             label: "A1 تا B1" },
    { id: 3, name: "لایسنس ۳", levels: ["A1", "A2", "B1", "B2", "C1"], label: "همه‌ی سطوح" }
  ];

  // ---------- IndexedDB (محتوای پولی) ----------
  const idb = () => new Promise((res, rej) => {
    const r = indexedDB.open("gd_premium", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const idbGet = async k => { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); };
  const idbSet = async (k, v) => { const d = await idb(); return new Promise((res, rej) => { const tx = d.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); };
  const idbDel = async k => { const d = await idb(); return new Promise((res, rej) => { const tx = d.transaction("kv", "readwrite"); tx.objectStore("kv").delete(k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); };

  function read() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || "null");
      if (o && Number.isInteger(o.tier) && o.tier >= 1 && o.tier <= 3 &&
          Date.now() - (o.verifiedAt || 0) < GRACE_MS) return o;
    } catch (_) {}
    return null;
  }
  let cur = read(), premium = null;
  const tier = () => (cur ? cur.tier : 0);
  const info = () => TIERS[tier()];
  const allows = lv => info().levels.includes(lv);
  const can = n => tier() >= n;
  const needFor = lv => (lv === "A1" || lv === "A2" ? 1 : lv === "B1" ? 2 : 3);

  // قبل از ساخت لیست‌ها صدا زده می‌شود (loadData)
  async function preload() {
    premium = null;
    if (!cur) return;
    try { premium = (await idbGet("premium")) || null; } catch (_) {}
  }
  const premiumInfo = () => (premium ? { tier: premium.tier, at: premium.at, v: premium.v || 1 } : null);
  const premiumSamples = () => (premium && premium.samples ? premium.samples.filter(x => allows(x.level)) : []);
  const premiumGrammar = () => (premium ? premium.grammar.filter(g => allows(g.level)) : []);

  // دریافت فایل‌های t1..tN از Storage خصوصی (فقط اگر لایسنس معتبر باشد، سرور اجازه می‌دهد)
  async function fetchPremium(client, t) {
    const words = [], grammar = [], samples = [];
    for (let i = 1; i <= t; i++) {
      const { data, error } = await client.storage.from(BUCKET).download(`t${i}.json`);
      if (error) throw error;
      const o = JSON.parse(await data.text());
      words.push(...(o.words || [])); grammar.push(...(o.grammar || [])); samples.push(...(o.samples || []));
    }
    words.forEach(w => { w._prem = true; }); grammar.forEach(g => { g._prem = true; });
    const rec = { v: PREMIUM_V, tier: t, at: Date.now(), words, grammar, samples };
    await idbSet("premium", rec);
    premium = rec;
  }

  // واژه‌های عمومی (رایگان) + محتوای پولی مجاز
  function filterWords(pub) {
    const t = info();
    const all = premium ? pub.concat(premium.words) : pub;
    const ok = all.filter(w => t.levels.includes(w.lv));
    if (!t.limit) return ok;
    const groups = new Map();
    for (const w of ok) { const k = w.c || ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(w); }
    const lists = [...groups.values()], out = [];
    for (let i = 0; out.length < t.limit; i++) {
      let any = false;
      for (const l of lists) { if (i < l.length) { out.push(l[i]); any = true; if (out.length >= t.limit) break; } }
      if (!any) break;
    }
    return out;
  }

  function set(t, userId) {
    t = Number(t) || 0;
    if (t < 1) return clear();
    try { localStorage.setItem(KEY, JSON.stringify({ tier: t, user: userId || null, verifiedAt: Date.now() })); } catch (_) {}
    cur = read();
    return Promise.resolve();
  }
  // پاک‌کردن لایسنس و محتوای پولی دستگاه (Promise برمی‌گرداند)
  function clear() {
    try { localStorage.removeItem(KEY); } catch (_) {}
    cur = null; premium = null;
    return idbDel("premium").catch(() => {});
  }

  function applyUi() {
    const sel = document.getElementById("filter-level");
    if (sel) {
      for (const o of sel.options) {
        if (!o.value) continue;
        const base = o.dataset.base || (o.dataset.base = o.textContent.replace(/\s*🔒$/, ""));
        const locked = !allows(o.value);
        o.disabled = locked;
        o.textContent = locked ? base + " 🔒" : base;
      }
    }
    // دکمهٔ میکروفن (دیکته و مقایسه) فقط با لایسنس ۲
    const mic = document.getElementById("btn-tr-mic");
    if (mic) {
      const ok = can(FEATURE_TIER.speech);
      mic.textContent = ok ? "🎤" : "🔒";
      mic.title = ok ? "دیکته با صدا — متن را بخوانید تا تایپ شود" : "میکروفن، دیکته و مقایسه با لایسنس سطح ۲ باز می‌شود";
    }
    const S = window.GD && GD.state;
    if (S && S.settings && S.settings.level && !allows(S.settings.level)) {
      S.settings.level = ""; GD.saveSettings && GD.saveSettings();
    }
  }

  window.GD_LICENSE = { TIERS, FEATURE_TIER, can, needFor, premiumSamples, tier, info, allows, filterWords, set, clear, applyUi,
                        preload, fetchPremium, premiumInfo, premiumGrammar };
})();
