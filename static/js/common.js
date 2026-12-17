// DingDong — utilitaires partagés : icônes, API, sonneries synthétisées.
"use strict";

const DD = (() => {
  const svg = (body, vb = "0 0 24 24") =>
    `<svg viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  const icons = {
    bell: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5v3.7l-1.6 2.6A1.2 1.2 0 0 0 4.9 17h14.2a1.2 1.2 0 0 0 1-1.7l-1.6-2.6V9A6.5 6.5 0 0 0 12 2.5Z"/><path d="M9.2 18.5a2.9 2.9 0 0 0 5.6 0Z"/></svg>`,
    bellLine: svg('<path d="M6 9a6 6 0 1 1 12 0v3.6l1.6 2.7a.8.8 0 0 1-.7 1.2H5.1a.8.8 0 0 1-.7-1.2L6 12.6Z"/><path d="M9.5 19.5a2.6 2.6 0 0 0 5 0"/>'),
    building: svg('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3"/>'),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    back: svg('<path d="M15 18l-6-6 6-6"/>'),
    chev: svg('<path d="M9 18l6-6-6-6"/>'),
    check: svg('<path d="M20 6 9 17l-5-5"/>', "0 0 24 24"),
    share: svg('<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>'),
    iosShare: svg('<path d="M12 3v11M8 7l4-4 4 4"/><rect x="5" y="10" width="14" height="11" rx="2"/>'),
    copy: svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>'),
    print: svg('<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>'),
    eye: svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>'),
    play: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.2-6.5a1 1 0 0 0 0-1.7L9.5 4.6A1 1 0 0 0 8 5.5Z"/></svg>`,
    key: svg('<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M14 9l2 2"/>'),
    edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/>'),
    close: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
    send: svg('<path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4Z"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    reply: svg('<path d="m9 14-5-5 5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    apple: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.15 6.9c-.95 0-2.42-1.08-3.96-1.04-2.04.03-3.91 1.18-4.96 3.01-2.12 3.68-.55 9.1 1.52 12.09 1.01 1.45 2.2 3.09 3.79 3.04 1.52-.07 2.09-.99 3.93-.99 1.83 0 2.35.99 3.96.95 1.64-.03 2.68-1.48 3.68-2.95 1.16-1.69 1.64-3.33 1.66-3.42-.04-.01-3.18-1.22-3.22-4.86-.03-3.04 2.48-4.49 2.6-4.56-1.43-2.09-3.62-2.32-4.39-2.38-2-.16-3.68 1.09-4.61 1.09ZM15.53 3.83c.84-1.01 1.4-2.43 1.25-3.83-1.21.05-2.66.8-3.53 1.82-.78.9-1.46 2.34-1.27 3.71 1.34.1 2.71-.69 3.55-1.7Z"/></svg>`,
    android: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.6 9.48 19.44 6.3a.38.38 0 0 0-.66-.38l-1.87 3.23A11.4 11.4 0 0 0 12 8.08c-1.76 0-3.42.39-4.91 1.07L5.22 5.92a.38.38 0 0 0-.66.38L6.4 9.48C3.24 11.2 1.08 14.4.76 18h22.48c-.32-3.6-2.48-6.8-5.64-8.52ZM7 15.25a.95.95 0 1 1 0-1.9.95.95 0 0 1 0 1.9Zm10 0a.95.95 0 1 1 0-1.9.95.95 0 0 1 0 1.9Z"/></svg>`,
    desktop: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3.5" width="19" height="13" rx="2"/><path d="M8 20.5h8M12 16.5v4"/></svg>`,
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  };

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  async function api(method, path, body) {
    const opts = { method, headers: {}, credentials: "same-origin" };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(path, opts);
    } catch {
      throw Object.assign(new Error("Pas de connexion. Vérifiez votre réseau."), { status: 0 });
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || "Une erreur est survenue."), { status: res.status });
    return data;
  }

  let toastTimer;
  function toast(text, isError = false) {
    document.querySelector(".toast")?.remove();
    clearTimeout(toastTimer);
    const el = document.createElement("div");
    el.className = "toast" + (isError ? " error" : "");
    el.setAttribute("role", "status");
    el.textContent = text;
    document.body.append(el);
    toastTimer = setTimeout(() => el.remove(), 3200);
  }

  // ---------- Sonneries (Web Audio, aucun fichier) ----------

  let ctx;
  let master;
  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  // Débloque l'audio au premier geste (exigence iOS / Chrome).
  function unlockOnGesture() {
    const unlock = () => {
      const c = audio();
      if (c) {
        const b = c.createBuffer(1, 1, 22050);
        const s = c.createBufferSource();
        s.buffer = b;
        s.connect(master);
        s.start(0);
      }
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
  }

  let active = [];
  function voice(freq, start, dur, gain, type = "sine") {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(gain, start + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(master);
    o.start(start);
    o.stop(start + dur + 0.05);
    active.push(o);
  }

  // Note de cloche : partiels inharmoniques.
  function chime(freq, start, dur = 1.8, level = 0.32) {
    voice(freq, start, dur, level);
    voice(freq * 2.0, start, dur * 0.6, level * 0.35);
    voice(freq * 2.76, start, dur * 0.4, level * 0.2);
    voice(freq * 5.4, start, dur * 0.15, level * 0.08);
  }

  const sounds = {
    classique: { name: "Classique", desc: "Ding… dong", duration: 2.2, play(t) { chime(659.3, t); chime(523.3, t + 0.55, 2.0); } },
    carillon: { name: "Carillon", desc: "Quatre notes", duration: 3.2, play(t) { [659.3, 523.3, 587.3, 392].forEach((f, i) => chime(f, t + i * 0.42, i === 3 ? 2.4 : 1.4, 0.28)); } },
    cloche: { name: "Cloche", desc: "Grave et ample", duration: 3.2, play(t) {
      const bell = (s) => { voice(440, s, 2.8, 0.3); voice(440 * 2.4, s, 1.6, 0.14); voice(440 * 3.0, s, 1.2, 0.1); voice(440 * 4.5, s, 0.6, 0.06); voice(220, s, 3, 0.16); };
      bell(t); bell(t + 1.1);
    } },
    douce: { name: "Douce", desc: "Trois notes légères", duration: 1.8, play(t) { [523.3, 659.3, 784].forEach((f, i) => { voice(f, t + i * 0.16, 0.9, 0.3); voice(f * 4, t + i * 0.16, 0.2, 0.05); }); } },
    vintage: { name: "Vintage", desc: "Sonnerie électrique", duration: 1.6, play(t) {
      for (let i = 0; i < 22; i++) { voice(1250, t + i * 0.055, 0.12, 0.12, "triangle"); voice(2900, t + i * 0.055, 0.05, 0.04, "triangle"); }
    } },
  };

  let loopTimer;
  function stop() {
    clearTimeout(loopTimer);
    const now = ctx ? ctx.currentTime : 0;
    active.forEach((o) => { try { o.stop(now); } catch {} });
    active = [];
  }

  /** Joue une sonnerie ; `repeat` fois avec une pause entre chaque. */
  function play(name = "classique", repeat = 1) {
    const c = audio();
    if (!c) return;
    stop();
    const sound = sounds[name] || sounds.classique;
    const once = (left) => {
      sound.play(c.currentTime + 0.03);
      if (left > 1) loopTimer = setTimeout(() => once(left - 1), (sound.duration + 0.8) * 1000);
    };
    once(repeat);
  }

  function vibrate(pattern = [300, 120, 300]) {
    try { navigator.vibrate?.(pattern); } catch {}
  }

  return { icons, esc, api, toast, sounds, play, stop, vibrate, unlockOnGesture };
})();
