// DingDong — appareil photo et micro de la page visiteur, compression comprise.
"use strict";

const Capture = (() => {
  const { icons } = DD;

  const PHOTO_SIDE = 640; // plus grand côté, en pixels
  const PHOTO_TARGET = 30 * 1024; // on baisse la qualité jusqu'à passer dessous
  const VOICE_SECONDS = 15;
  const VOICE_BITRATE = 24000;

  const stopTracks = (stream) => stream?.getTracks().forEach((t) => t.stop());

  function deviceError(err, what) {
    const text = err?.name === "NotAllowedError" ? `Autorisez ${what} pour l'utiliser ici.`
      : err?.name === "NotFoundError" ? `Impossible de trouver ${what}.`
      : `Impossible d'ouvrir ${what}.`;
    return new Error(text);
  }

  const media = (constraints) =>
    navigator.mediaDevices?.getUserMedia
      ? navigator.mediaDevices.getUserMedia(constraints)
      : Promise.reject(new Error("indisponible"));

  // ---------- Photo ----------

  const toBlob = (canvas, type, quality) => new Promise((r) => canvas.toBlob(r, type, quality));

  /** Image fixe, réduite et très compressée (WebP si le navigateur sait l'écrire, sinon JPEG). */
  async function compress(source, width, height) {
    const canvas = document.createElement("canvas");
    let blob;
    for (const side of [PHOTO_SIDE, 480, 360]) {
      const scale = Math.min(1, side / Math.max(width, height));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.5, 0.38, 0.28]) {
        blob = await toBlob(canvas, "image/webp", quality);
        if (blob?.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg", quality);
        if (blob && blob.size <= PHOTO_TARGET) return blob;
      }
    }
    if (!blob) throw new Error("La photo n'a pas pu être prise.");
    return blob;
  }

  /** Ouvre l'appareil photo plein écran. Renvoie la photo, ou `null` si le visiteur ferme. */
  async function photo() {
    let facing = "user";
    let stream;
    const open = async () => {
      stopTracks(stream); // un seul appareil à la fois sur la plupart des téléphones
      stream = await media({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 960 } },
      });
      return stream;
    };
    try {
      await open();
    } catch (err) {
      throw deviceError(err, "l'appareil photo");
    }
    const cameras = (await navigator.mediaDevices.enumerateDevices().catch(() => []))
      .filter((d) => d.kind === "videoinput").length;

    return new Promise((resolve, reject) => {
      const el = document.createElement("div");
      el.className = "camera";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-label", "Appareil photo");
      el.innerHTML = `
        <video playsinline muted autoplay></video>
        <div class="camera-bar">
          <button class="camera-btn" data-cancel aria-label="Fermer">${icons.close}</button>
          <button class="shutter" aria-label="Prendre la photo"></button>
          <button class="camera-btn ${cameras > 1 ? "" : "invisible"}" data-flip aria-label="Changer d'appareil photo">${icons.flip}</button>
        </div>`;
      const video = el.querySelector("video");
      const shutter = el.querySelector(".shutter");
      const flip = el.querySelector("[data-flip]");
      const show = () => {
        video.srcObject = stream;
        // L'écran fait miroir à l'avant, comme l'appareil photo du téléphone ; pas la photo envoyée.
        video.classList.toggle("mirror", facing === "user");
        video.play().catch(() => {});
      };
      const finish = (settle, value) => {
        document.removeEventListener("visibilitychange", onHide);
        stopTracks(stream);
        el.remove();
        settle(value);
      };
      const onHide = () => { if (document.hidden) finish(resolve, null); };
      document.addEventListener("visibilitychange", onHide);

      el.querySelector("[data-cancel]").addEventListener("click", () => finish(resolve, null));
      flip.addEventListener("click", async () => {
        flip.disabled = shutter.disabled = true;
        facing = facing === "user" ? "environment" : "user";
        try {
          await open();
          if (!el.isConnected) return stopTracks(stream); // fermé entre-temps
          show();
        } catch (err) {
          return finish(reject, deviceError(err, "l'appareil photo"));
        }
        flip.disabled = shutter.disabled = false;
      });
      shutter.addEventListener("click", async () => {
        if (!video.videoWidth) return; // l'image n'est pas encore arrivée
        shutter.disabled = flip.disabled = true;
        try {
          finish(resolve, await compress(video, video.videoWidth, video.videoHeight));
        } catch (err) {
          finish(reject, err);
        }
      });
      document.body.append(el);
      show();
    });
  }

  // ---------- Message vocal ----------

  // AAC d'abord : tous les téléphones savent le lire. Opus sinon.
  const VOICE_TYPES = [
    "audio/mp4;codecs=mp4a.40.2", "audio/mp4;codecs=opus", "audio/mp4",
    "audio/webm;codecs=opus", "audio/webm",
  ];

  const voiceSupported = () => "MediaRecorder" in window && !!navigator.mediaDevices?.getUserMedia;

  /** Démarre l'enregistrement. `stop()` renvoie le message compressé, `cancel()` l'abandonne. */
  async function voice() {
    let stream;
    try {
      stream = await media({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      throw deviceError(err, "le micro");
    }
    const types = VOICE_TYPES.filter((t) => MediaRecorder.isTypeSupported(t));
    let current; // { recorder, chunks, ended }
    let ending = false;

    // L'encodeur du téléphone peut refuser de démarrer : on passe alors au format suivant.
    const record = () => {
      const type = types.shift();
      if (!type) return false;
      const take = { chunks: [], type };
      try {
        take.recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: VOICE_BITRATE });
        take.ended = new Promise((r) => take.recorder.addEventListener("stop", r, { once: true }));
        take.recorder.addEventListener("dataavailable", (e) => { if (e.data.size) take.chunks.push(e.data); });
        take.recorder.addEventListener("error", () => { if (!ending && !take.chunks.length) record(); });
        take.recorder.start();
      } catch {
        return record();
      }
      current = take;
      return true;
    };
    if (!record()) {
      stopTracks(stream);
      throw deviceError(null, "le micro");
    }
    const started = performance.now();
    const end = async () => {
      ending = true;
      if (current.recorder.state !== "inactive") current.recorder.stop();
      await current.ended;
      stopTracks(stream);
    };
    return {
      elapsed: () => (performance.now() - started) / 1000,
      cancel: end,
      stop: async () => {
        await end();
        const blob = new Blob(current.chunks, { type: current.type });
        // Ne jamais sonner sans le message que le visiteur croit avoir laissé.
        if (!blob.size) throw new Error("Message vocal non enregistré. Réessayez.");
        return blob;
      },
    };
  }

  // ---------- Panneau d'enregistrement ----------

  const HOLD_MS = 450;

  /** Distingue l'appui bref (`tap`) de l'appui long (`hold`, facultatif, reçoit le point touché) sur un bouton. */
  function bindHold(btn, { tap, hold }) {
    let timer;
    let held = false;
    btn.addEventListener("pointerdown", (e) => {
      held = false;
      clearTimeout(timer);
      if (!hold || e.button !== 0 || btn.disabled) return;
      timer = setTimeout(() => { held = true; hold({ x: e.clientX, y: e.clientY }); }, HOLD_MS);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => btn.addEventListener(ev, () => clearTimeout(timer)));
    // Appui long : ni menu contextuel, ni défilement de la page sous le doigt.
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
    btn.addEventListener("touchmove", (e) => { if (held && e.cancelable) e.preventDefault(); }, { passive: false });
    btn.addEventListener("click", () => {
      if (held) held = false;
      else tap();
    });
  }

  let busy = false;
  const talking = () => busy;

  /**
   * Message vocal de 15 s. `held` : point où le doigt est appuyé, le relâcher envoie. Sinon, ou si le doigt
   * s'est levé pour autoriser le micro, des boutons Annuler et Envoyer prennent le relais.
   * Renvoie `{ audio }`, `{ brief: true }` (appui trop court, si `allowBrief`) ou `{}` (annulé).
   */
  async function talk({ title, held = null, allowBrief = false }) {
    if (busy) return {};
    busy = true;
    DD.stop(); // le micro ne doit pas enregistrer une lecture en cours
    let down = !!held;
    let panel;
    const onUp = (e) => {
      if (!down) return;
      down = false;
      if (e.type === "pointercancel") panel?.handsFree();
      else panel?.release(e);
    };
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    let recorder;
    try {
      const allowed = await (navigator.permissions?.query({ name: "microphone" })
        .then((p) => p.state === "granted").catch(() => false) ?? false);
      recorder = await voice();
      let result = "brief";
      if (!(held && !down && allowed && allowBrief)) {
        DD.vibrate([40]);
        panel = talkPanel(recorder, { title, allowBrief, held, handsFree: !down });
        result = await panel.done;
      }
      if (result === "send") return { audio: await recorder.stop() };
      await recorder.cancel();
      return { brief: result === "brief" };
    } catch (err) {
      DD.toast(err.message, true);
      return {};
    } finally {
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      panel?.close();
      busy = false;
    }
  }

  function talkPanel(recorder, { title, allowBrief, held, handsFree: startHandsFree }) {
    const max = VOICE_SECONDS;
    const el = document.createElement("div");
    el.className = "talk";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Message vocal");
    el.innerHTML = `
      <p class="talk-who">${DD.esc(title)}</p>
      <div class="talk-mic" style="--talk-time:${max}s">
        <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="55"/><circle class="left" cx="60" cy="60" r="55" pathLength="100"/></svg>
        ${icons.mic}
      </div>
      <p class="talk-time" role="timer">${max} s</p>
      <p class="talk-hint">Relâchez pour envoyer</p>
      <div class="talk-actions">
        <button class="btn" data-cancel>Annuler</button>
        <button class="btn accent" data-send>${icons.send} Envoyer</button>
      </div>`;
    document.body.append(el);

    let finish;
    const done = new Promise((r) => { finish = r; });
    const time = el.querySelector(".talk-time");
    const timer = setInterval(() => {
      const left = max - recorder.elapsed();
      time.textContent = `${Math.max(0, Math.ceil(left))} s`;
      if (left <= 0) finish("send");
    }, 100);
    const onHide = () => { if (document.hidden) finish("cancel"); };
    document.addEventListener("visibilitychange", onHide);
    el.querySelector("[data-cancel]").addEventListener("click", () => finish("cancel"));
    el.querySelector("[data-send]").addEventListener("click", () => finish("send"));

    let handsFree = false;
    const panel = {
      done,
      handsFree() {
        handsFree = true;
        el.classList.add("hands-free");
      },
      release(e) {
        if (handsFree) return;
        // Annuler demande un vrai glissement : le bouton peut être apparu juste sous le doigt immobile.
        const slid = Math.hypot(e.clientX - held.x, e.clientY - held.y) > 40;
        if (slid && document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-cancel]")) finish("cancel");
        else if (recorder.elapsed() > 0.7) finish("send");
        else if (allowBrief) finish("brief"); // trop court pour un message
        else panel.handsFree();
      },
      close() {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", onHide);
        el.remove();
      },
    };
    if (startHandsFree) panel.handsFree();
    return panel;
  }

  return { photo, talk, talking, bindHold, voiceSupported };
})();
