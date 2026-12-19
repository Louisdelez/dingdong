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
    camera: svg('<path d="M4 8h3l1.6-2.4A1.4 1.4 0 0 1 9.8 5h4.4a1.4 1.4 0 0 1 1.2.6L17 8h3a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 4 8Z"/><circle cx="12" cy="13" r="3.4"/>'),
    flip: svg('<path d="M4 11a8 8 0 0 1 14-4.6L20 8.5M20 4v4.5h-4.5"/><path d="M20 13a8 8 0 0 1-14 4.6L4 15.5M4 20v-4.5h4.5"/>'),
    mic: svg('<rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5"/>'),
    pin: svg('<path d="M12 21.5s7-6.1 7-11.5a7 7 0 1 0-14 0c0 5.4 7 11.5 7 11.5Z"/><circle cx="12" cy="10" r="2.6"/>'),
    stop: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="2"/></svg>`,
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    reply: svg('<path d="m9 14-5-5 5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    apple: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>`,
    android: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.4395 5.5586c-.675 1.1664-1.352 2.3318-2.0274 3.498-.0366-.0155-.0742-.0286-.1113-.043-1.8249-.6957-3.484-.8-4.42-.787-1.8551.0185-3.3544.4643-4.2597.8203-.084-.1494-1.7526-3.021-2.0215-3.4864a1.1451 1.1451 0 0 0-.1406-.1914c-.3312-.364-.9054-.4859-1.379-.203-.475.282-.7136.9361-.3886 1.5019 1.9466 3.3696-.0966-.2158 1.9473 3.3593.0172.031-.4946.2642-1.3926 1.0177C2.8987 12.176.452 14.772 0 18.9902h24c-.119-1.1108-.3686-2.099-.7461-3.0683-.7438-1.9118-1.8435-3.2928-2.7402-4.1836a12.1048 12.1048 0 0 0-2.1309-1.6875c.6594-1.122 1.312-2.2559 1.9649-3.3848.2077-.3615.1886-.7956-.0079-1.1191a1.1001 1.1001 0 0 0-.8515-.5332c-.5225-.0536-.9392.3128-1.0488.5449zm-.0391 8.461c.3944.5926.324 1.3306-.1563 1.6503-.4799.3197-1.188.0985-1.582-.4941-.3944-.5927-.324-1.3307.1563-1.6504.4727-.315 1.1812-.1086 1.582.4941zM7.207 13.5273c.4803.3197.5506 1.0577.1563 1.6504-.394.5926-1.1038.8138-1.584.4941-.48-.3197-.5503-1.0577-.1563-1.6504.4008-.6021 1.1087-.8106 1.584-.4941z"/></svg>`,
    desktop: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3.5" width="19" height="13" rx="2"/><path d="M8 20.5h8M12 16.5v4"/></svg>`,
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  };

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  async function api(method, path, body) {
    const opts = { method, headers: {}, credentials: "same-origin" };
    if (body instanceof FormData || body instanceof Blob) {
      opts.body = body;
    } else if (body !== undefined) {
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
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    return ctx;
  }

  // Gestes qui autorisent le son. iOS n'accepte que la fin du toucher, pas son début.
  const GESTURES = ["pointerdown", "touchend", "click", "keydown"];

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
        if (c.state !== "running") return;
      }
      GESTURES.forEach((g) => window.removeEventListener(g, unlock));
    };
    GESTURES.forEach((g) => window.addEventListener(g, unlock));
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
    stopVoice();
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

  // ---------- Messages vocaux ----------

  let voiceNow = null; // lecture en cours : { source, onend, cancelled }
  const voiceCache = new Map(); // adresse → son décodé

  function stopVoice() {
    const v = voiceNow;
    if (!v) return;
    voiceNow = null;
    v.cancelled = true;
    clearTimeout(v.timer);
    v.ungesture?.();
    try { v.source?.stop(); } catch {}
    if (navigator.audioSession) navigator.audioSession.type = "auto";
    v.onend?.();
  }

  async function loadVoice(url) {
    if (!voiceCache.has(url)) {
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok) throw new Error(res.status === 404 ? "Ce message a été effacé." : "Message vocal indisponible.");
      const bytes = await res.arrayBuffer();
      let buffer;
      try {
        buffer = await audio().decodeAudioData(bytes);
      } catch {
        throw new Error("Ce téléphone ne peut pas lire ce message vocal.");
      }
      if (voiceCache.size > 20) voiceCache.delete(voiceCache.keys().next().value);
      voiceCache.set(url, buffer);
    }
    return voiceCache.get(url);
  }

  /**
   * Lit un message vocal, après `delay` secondes (le temps de la sonnerie).
   * Si le navigateur refuse le son sans geste (iPhone, app tout juste ouverte), `onwait` est
   * appelé et la lecture part au premier toucher, où qu'il soit.
   */
  async function playVoice(url, { delay = 0, onload, onstart, onwait, onend } = {}) {
    if (delay) stopVoice(); else stop();
    const v = { onend, cancelled: false };
    voiceNow = v;
    const c = audio();
    if (!c) return stopVoice();
    const after = performance.now() + delay * 1000;
    let buffer;
    try {
      buffer = await loadVoice(url);
    } catch (err) {
      if (!v.cancelled) { stopVoice(); toast(err.message, true); }
      return;
    }
    onload?.();
    if (v.cancelled) return;

    const start = () => {
      if (v.cancelled) return;
      // iPhone : se faire entendre même avec le bouton silencieux, le temps du message.
      if (navigator.audioSession) navigator.audioSession.type = "playback";
      v.source = c.createBufferSource();
      v.source.buffer = buffer;
      v.source.connect(c.destination);
      v.source.onended = () => { if (voiceNow === v) stopVoice(); };
      v.source.start();
      onstart?.(buffer.duration);
    };
    const ready = async () => {
      if (c.state !== "running") {
        await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
      }
      if (v.cancelled) return;
      if (c.state === "running") return start();
      onwait?.(buffer.duration);
      const go = () => c.resume().then(() => {
        if (c.state !== "running" || !v.ungesture) return;
        v.ungesture();
        start();
      }).catch(() => {});
      v.ungesture = () => {
        v.ungesture = null;
        GESTURES.forEach((g) => window.removeEventListener(g, go));
      };
      GESTURES.forEach((g) => window.addEventListener(g, go));
    };
    v.timer = setTimeout(ready, Math.max(0, after - performance.now()));
  }

  /** Bouton d'écoute d'un message vocal ; un appui le lit ou l'arrête. */
  const voiceButton = (url) => `
    <button class="voice" type="button" data-voice="${esc(url)}" aria-label="Écouter le message vocal">
      <span class="voice-ico">${icons.play}</span><span class="voice-bar"><i></i></span><span class="voice-label">Écouter</span>
    </button>`;

  /** Lecture depuis un bouton d'écoute. `onload` : le son est reçu en entier. */
  function listen(btn, { delay = 0, onload } = {}) {
    const ico = btn.querySelector(".voice-ico");
    const bar = btn.querySelector(".voice-bar i");
    const label = btn.querySelector(".voice-label");
    playVoice(btn.dataset.voice, {
      delay,
      onload,
      onwait() {
        btn.classList.add("waiting");
        label.textContent = "Touchez pour écouter";
      },
      onstart(duration) {
        btn.classList.remove("waiting");
        btn.classList.add("playing");
        btn.dataset.since = String(performance.now());
        ico.innerHTML = icons.stop;
        label.textContent = `${Math.max(1, Math.round(duration))} s`;
        bar.style.transition = `width ${duration}s linear`;
        bar.style.width = "100%";
      },
      onend() {
        btn.classList.remove("playing", "waiting");
        ico.innerHTML = icons.play;
        label.textContent = "Écouter";
        bar.style.transition = "none";
        bar.style.width = "0";
      },
    });
  }

  document.addEventListener("click", (e) => {
    const voice = e.target.closest("[data-voice]");
    if (voice) {
      // Ce toucher vient peut-être de lancer la lecture qui attendait un geste.
      const justStarted = performance.now() - Number(voice.dataset.since || -1e9) < 600;
      if (voice.classList.contains("waiting") || (voice.classList.contains("playing") && justStarted)) return;
      if (voice.classList.contains("playing")) stop();
      else listen(voice);
    }
  });

  function vibrate(pattern = [300, 120, 300]) {
    try { navigator.vibrate?.(pattern); } catch {}
  }

  return { icons, esc, api, toast, sounds, play, voiceButton, listen, stop, vibrate, unlockOnGesture };
})();
