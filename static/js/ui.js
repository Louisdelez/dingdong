// DingDong — outils d'interface communs aux deux applications (DingDong et DingDong Admin).
"use strict";

const UI = (() => {
  const { esc, toast } = DD;

  const on = (root, sel, fn, ev = "click") =>
    root.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, (e) => fn(el, e)));

  const fmtCode = (c) => (c ? `${c.slice(0, 4)}-${c.slice(4)}` : "");
  const fullName = (u) => `${u.first_name} ${u.last_name}`.trim();
  const initials = (label) => {
    const p = String(label || "").trim().split(/\s+/).filter(Boolean);
    return esc(((p[0]?.[0] || "") + (p[1]?.[0] || "")).toUpperCase() || "•");
  };

  function fmtTime(iso) {
    const d = new Date(iso);
    const now = new Date();
    const mins = Math.round((now - d) / 60000);
    const hm = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    if (mins < 1) return "À l'instant";
    if (mins < 60) return `Il y a ${mins} min`;
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(now) - day(d)) / 86400000);
    if (diff === 0) return `Aujourd'hui, ${hm}`;
    if (diff === 1) return `Hier, ${hm}`;
    return `${d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}, ${hm}`;
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copié");
    } catch {
      window.prompt("Copiez ce texte :", text);
    }
  }

  function sheet(html, mount) {
    const backdrop = document.createElement("div");
    backdrop.className = "sheet-backdrop";
    backdrop.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
    const el = backdrop.firstElementChild;
    const close = () => backdrop.remove();
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });
    document.body.append(backdrop);
    on(el, "[data-close]", close);
    mount?.(el, close);
    el.querySelector("input:not([type=radio]):not([type=checkbox])")?.focus({ preventScroll: true });
    return { el, close };
  }

  function confirmSheet(title, text, okLabel, danger = false) {
    return new Promise((resolve) => {
      let answered = false;
      const s = sheet(`
        <div class="stack">
          <h2>${esc(title)}</h2>
          <p class="muted">${esc(text)}</p>
          <button class="btn block ${danger ? "" : "accent"}" data-ok ${danger ? 'style="background:var(--danger);color:#fff"' : ""}>${esc(okLabel)}</button>
          <button class="btn block ghost" data-close>Annuler</button>
        </div>`, (el, close) => {
        on(el, "[data-ok]", () => { answered = true; resolve(true); close(); });
      });
      new MutationObserver((_, obs) => {
        if (!document.body.contains(s.el)) { obs.disconnect(); if (!answered) resolve(false); }
      }).observe(document.body, { childList: true });
    });
  }

  // ---------- Téléchargement de l'app ----------

  const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  // Trois boutons façon store : iPhone, Android, Ordinateur. `base` précède #ios / #android / #desktop.
  function platformBadges(base) {
    const { icons } = DD;
    const badge = (key, logo, label) =>
      `<a class="dl-badge dl-badge-${key}" href="${base}${key}" data-platform="${key}">${logo}<span><small>Télécharger sur</small>${label}</span></a>`;
    return `<div class="dl-badges">
      ${badge("ios", icons.apple, "iPhone")}
      ${badge("android", icons.android, "Android")}
      ${badge("desktop", icons.desktop, "Ordinateur")}
    </div>`;
  }

  // Bandeau « Télécharger l'application », masqué une fois l'app téléchargée ou le bandeau fermé.
  function downloadBanner({ name, root, icon, tagline, closable = true }) {
    const key = `dd_dl_banner_${root}`;
    if (installed() || (closable && localStorage.getItem(key))) return "";
    return `<aside class="dl-banner" data-banner="${esc(key)}">
      ${closable ? `<button class="dl-banner-close" data-banner-close aria-label="Fermer">${DD.icons.close}</button>` : ""}
      <div class="dl-banner-head">
        <img src="${icon}" alt="" width="44" height="44">
        <div><b>${esc(name)} sur votre téléphone</b><span>${esc(tagline)}</span></div>
      </div>
      ${platformBadges(`${root}telecharger#`)}
    </aside>`;
  }

  function bindDownloadBanner(root) {
    root.querySelectorAll("[data-banner-close]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const el = btn.closest(".dl-banner");
        localStorage.setItem(el.dataset.banner, "1");
        el.remove();
      }),
    );
  }

  return {
    on, fmtCode, fullName, initials, fmtTime, copy, sheet, confirmSheet,
    installed, platformBadges, downloadBanner, bindDownloadBanner,
  };
})();
