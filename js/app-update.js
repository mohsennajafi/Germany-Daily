/* German Daily - خودکار: ثبت Service Worker، بررسی نسخهٔ جدید و به‌روزرسانی با پیام.
 * هر بار فایل sw.js تغییر کند (شمارهٔ CACHE را بالا ببرید) کاربران پیام «نسخهٔ جدید» می‌بینند و برنامه خودکار به‌روز می‌شود.
 */
(function () {
  "use strict";
  if (!("serviceWorker" in navigator)) return;
  const COUNTDOWN = 6;                       // ثانیه تا به‌روزرسانی خودکار
  const hadController = !!navigator.serviceWorker.controller;   // اولین نصب = بدون پیام
  let shown = false, reloading = false, timer = null;

  function reload() { if (reloading) return; reloading = true; location.reload(); }

  function showBanner() {
    if (shown) return; shown = true;
    const bar = document.createElement("div");
    bar.setAttribute("role", "status");
    bar.style.cssText = "position:fixed;left:12px;right:12px;bottom:max(12px,env(safe-area-inset-bottom));z-index:99999;" +
      "background:#1e3a8a;color:#fff;border:1px solid #60a5fa;border-radius:14px;padding:12px 14px;" +
      "box-shadow:0 8px 28px rgba(0,0,0,.45);display:flex;gap:10px;align-items:center;flex-wrap:wrap;direction:rtl;font:14px/1.6 system-ui,Tahoma,sans-serif";
    const msg = document.createElement("span");
    msg.style.cssText = "flex:1;min-width:180px";
    const ok = document.createElement("button"), later = document.createElement("button");
    const btnCss = "border:0;border-radius:10px;padding:8px 14px;font:inherit;cursor:pointer";
    ok.style.cssText = btnCss + ";background:#22c55e;color:#06220f;font-weight:700";
    later.style.cssText = btnCss + ";background:rgba(255,255,255,.15);color:#fff";
    ok.textContent = "به‌روزرسانی"; later.textContent = "بعداً";
    bar.append(msg, ok, later); document.body.appendChild(bar);
    let left = COUNTDOWN;
    const paint = () => { msg.textContent = "🔄 نسخهٔ جدید برنامه آماده است. تا " + left + " ثانیهٔ دیگر خودکار به‌روز می‌شود."; };
    paint();
    timer = setInterval(() => { left--; if (left <= 0) { clearInterval(timer); reload(); } else paint(); }, 1000);
    ok.onclick = reload;
    later.onclick = () => { clearInterval(timer); msg.textContent = "نسخهٔ جدید آماده است؛ با باز کردن دوبارهٔ برنامه یا زدن دکمه به‌روز می‌شود."; later.remove(); };
  }

  // نسخهٔ جدید فعال شد (sw.js جدید: skipWaiting + clients.claim)
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !reloading) showBanner(); });

  navigator.serviceWorker.register("./sw.js").then(reg => {
    const check = () => reg.update().catch(() => {});
    check();
    setInterval(check, 30 * 60 * 1000);                                   // هر ۳۰ دقیقه
    document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
    window.addEventListener("online", check);
  }).catch(() => {});
})();
