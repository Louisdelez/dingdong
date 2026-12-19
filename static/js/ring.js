// DingDong — page visiteur : choisir la personne et sonner.
"use strict";

(() => {
  const { icons, esc, api, toast } = DD;
  const root = document.getElementById("root");
  const composer = document.getElementById("composer");
  const input = document.getElementById("message");
  const count = document.getElementById("count");
  const slug = decodeURIComponent(location.pathname.split("/").filter(Boolean)[1] || "");
  const attachEl = document.getElementById("attach");
  const cameraBtn = document.getElementById("camera");
  const canTalk = Capture.voiceSupported();
  const HINT = canTalk ? "Appuyez pour sonner, maintenez pour parler" : "Appuyez sur la sonnette";
  // Joints au prochain coup de sonnette. Un message vocal n'y reste que si son envoi a échoué.
  const attached = { photo: null, audio: null };
  let data;

  DD.unlockOnGesture();

  // ---------- Photo ----------

  cameraBtn.innerHTML = icons.camera;
  cameraBtn.classList.toggle("hidden", !navigator.mediaDevices?.getUserMedia);
  cameraBtn.addEventListener("click", async () => {
    cameraBtn.disabled = true;
    try {
      const photo = await Capture.photo();
      if (photo) { attached.photo = photo; showAttached(); }
    } catch (err) {
      toast(err.message, true);
    } finally {
      cameraBtn.disabled = false;
    }
  });

  let thumbUrl;
  function showAttached() {
    URL.revokeObjectURL(thumbUrl);
    const { photo, audio } = attached;
    thumbUrl = photo ? URL.createObjectURL(photo) : undefined;
    const chip = (kind, body, label) =>
      `<span class="attached ${kind}">${body}<button type="button" data-remove="${kind}" aria-label="${label}">${icons.close}</button></span>`;
    attachEl.innerHTML =
      (photo ? chip("photo", `<img src="${thumbUrl}" alt="Photo jointe">`, "Retirer la photo") : "") +
      (audio ? chip("audio", `${icons.mic} Message vocal non envoyé`, "Retirer le message vocal") : "");
    attachEl.classList.toggle("hidden", !photo && !audio);
    attachEl.querySelectorAll("[data-remove]").forEach((b) => b.addEventListener("click", () => {
      attached[b.dataset.remove] = null;
      showAttached();
    }));
  }

  // ---------- Localisation (seulement si le gestionnaire l'a activée) ----------

  /** `maxAge` : ancienneté tolérée d'une position déjà connue du téléphone, en millisecondes. */
  function currentPosition(maxAge = 0, precise = true) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error("Ce téléphone ne partage pas sa position."));
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy }),
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            reject(new Error("Localisation refusée. Autorisez-la pour ce site, puis rechargez la page."));
          } else if (precise) {
            currentPosition(maxAge, false).then(resolve, reject);
          } else {
            reject(new Error("Position introuvable. Réessayez."));
          }
        },
        { enableHighAccuracy: precise, timeout: 10000, maximumAge: maxAge },
      );
    });
  }

  function renderLocate(error = "") {
    composer.classList.add("hidden");
    root.innerHTML = `${header(data.building)}
      <section class="card locate">
        <span class="locate-ico">${icons.pin}</span>
        <h2>Êtes-vous sur place ?</h2>
        <p class="muted">Cette sonnette ne fonctionne qu'à proximité. Votre position n'est pas enregistrée.</p>
        <p class="error" role="alert">${esc(error)}</p>
        <button class="btn accent block" id="locate">Partager ma position</button>
      </section>`;
    document.getElementById("locate").addEventListener("click", locate);
  }

  async function locate() {
    const btn = document.getElementById("locate");
    btn.disabled = true;
    btn.textContent = "Localisation…";
    try {
      data = await api("POST", `/api/public/b/${encodeURIComponent(slug)}/locate`, await currentPosition());
      render();
    } catch (err) {
      renderLocate(err.message);
    }
  }

  input.addEventListener("input", () => {
    count.textContent = String(input.maxLength - input.value.length);
  });

  function header(building) {
    return `
      <header class="visitor-head">
        <div class="brand"><span class="brand-mark">${icons.bell}</span>DingDong</div>
        <h1>${esc(building.name)}</h1>
        ${building.address ? `<p class="muted">${esc(building.address)}</p>` : ""}
      </header>`;
  }

  function initials(label) {
    const parts = label.trim().split(/\s+/).filter(Boolean);
    return esc(((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "•");
  }

  function render() {
    const { building, doorbells } = data;
    document.title = `${building.name} · DingDong`;
    input.maxLength = data.message_max || 80;
    count.textContent = String(input.maxLength - input.value.length);

    if (doorbells.length === 0) {
      composer.classList.add("hidden");
      root.innerHTML = `${header(building)}
        <div class="card empty">Personne n'est encore inscrit à cette adresse.</div>`;
      return;
    }
    composer.classList.remove("hidden");

    if (doorbells.length === 1) {
      const d = doorbells[0];
      root.innerHTML = `${header(building)}
        <section class="solo">
          <p class="muted">Sonner chez</p>
          <p class="who">${esc(d.label)}</p>
          ${d.unit ? `<p class="muted">${esc(d.unit)}</p>` : ""}
          <button class="bell big" data-id="${esc(d.id)}" aria-label="Sonner chez ${esc(d.label)}">${icons.bell}</button>
          <p class="muted small" id="solo-hint">${HINT}</p>
        </section>`;
    } else {
      const search = doorbells.length > 6
        ? `<input class="input" id="search" type="search" placeholder="Rechercher un nom" aria-label="Rechercher un nom" autocomplete="off">`
        : "";
      root.innerHTML = `${header(building)}
        ${search}
        ${canTalk ? `<p class="muted small talk-hint">${HINT}</p>` : ""}
        <div class="list residents ${search ? "section" : ""}" id="list" >
          ${doorbells.map((d) => `
            <div class="item" data-name="${esc((d.label + " " + d.unit).toLowerCase())}">
              <span class="avatar">${initials(d.label)}</span>
              <div class="grow">
                <div class="item-title ellipsis">${esc(d.label)}</div>
                ${d.unit ? `<div class="item-sub ellipsis">${esc(d.unit)}</div>` : ""}
              </div>
              <button class="bell" data-id="${esc(d.id)}" aria-label="Sonner chez ${esc(d.label)}">${icons.bell}</button>
            </div>`).join("")}
        </div>
        <p class="empty hidden" id="no-match">Aucun nom ne correspond.</p>`;
      const searchEl = document.getElementById("search");
      searchEl?.addEventListener("input", () => {
        const q = searchEl.value.trim().toLowerCase();
        let shown = 0;
        root.querySelectorAll(".residents .item").forEach((row) => {
          const match = row.dataset.name.includes(q);
          row.classList.toggle("hidden", !match);
          if (match) shown++;
        });
        document.getElementById("no-match").classList.toggle("hidden", shown > 0);
      });
    }

    root.querySelectorAll(".bell").forEach(bindBell);
  }

  // ---------- Sonner (appui bref) ou parler (appui long) ----------

  const HOLD_MS = 450;

  function bindBell(btn) {
    let timer;
    let held = false;
    btn.addEventListener("pointerdown", (e) => {
      held = false;
      clearTimeout(timer);
      if (!canTalk || e.button !== 0 || btn.disabled) return;
      timer = setTimeout(() => { held = true; talk(btn); }, HOLD_MS);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => btn.addEventListener(ev, () => clearTimeout(timer)));
    // Appui long : ni menu contextuel, ni défilement de la page sous le doigt.
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
    btn.addEventListener("touchmove", (e) => { if (held && e.cancelable) e.preventDefault(); }, { passive: false });
    btn.addEventListener("click", () => {
      if (held) held = false;
      else ring(btn);
    });
  }

  let talking = false;

  /**
   * Message vocal de 15 s : on parle doigt appuyé, on relâche pour envoyer. Si le doigt s'est levé
   * pour autoriser le micro, l'enregistrement continue et des boutons prennent le relais.
   */
  async function talk(btn) {
    if (talking) return;
    talking = true;
    let down = true;
    let panel;
    const onUp = (e) => {
      down = false;
      if (e.type === "pointercancel") panel?.handsFree();
      else panel?.release(e);
    };
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);

    let result = "cancel";
    let recorder;
    let audio;
    try {
      const allowed = navigator.permissions?.query({ name: "microphone" })
        .then((p) => p.state === "granted").catch(() => false) ?? false;
      const alreadyAllowed = await allowed;
      recorder = await Capture.voice();
      if (!down && alreadyAllowed) {
        result = "ring"; // simple appui un peu long
      } else {
        DD.vibrate([40]);
        panel = talkPanel(btn, recorder, !down);
        result = await panel.done;
      }
      if (result === "send") audio = await recorder.stop();
      else await recorder.cancel();
    } catch (err) {
      result = "cancel";
      toast(err.message, true);
    } finally {
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      panel?.close();
      talking = false;
    }
    if (audio) attached.audio = audio;
    if (result !== "cancel") ring(btn);
  }

  function talkPanel(btn, recorder, startHandsFree) {
    const max = Capture.VOICE_SECONDS;
    const name = data.doorbells.find((d) => d.id === btn.dataset.id)?.label || "";
    const el = document.createElement("div");
    el.className = "talk";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Message vocal");
    el.innerHTML = `
      <p class="talk-who">Message vocal pour ${esc(name)}</p>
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
        if (document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-cancel]")) finish("cancel");
        else finish(recorder.elapsed() < 0.7 ? "ring" : "send"); // trop court pour un message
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

  async function ring(btn) {
    if (btn.disabled) return;
    const doorbell = data.doorbells.find((d) => d.id === btn.dataset.id);
    btn.disabled = true;
    btn.classList.remove("ringing-anim");
    void btn.offsetWidth;
    btn.classList.add("ringing-anim");
    DD.play("classique");
    DD.vibrate([60]);
    try {
      const form = new FormData();
      form.append("doorbell_id", btn.dataset.id);
      form.append("message", input.value.trim());
      if (data.location_required) form.append("position", JSON.stringify(await currentPosition(30000)));
      if (attached.photo) form.append("photo", attached.photo, "photo");
      if (attached.audio) form.append("audio", attached.audio, "audio");
      const res = await api("POST", `/api/public/b/${encodeURIComponent(slug)}/ring`, form);
      attached.photo = attached.audio = null;
      showAttached();
      btn.classList.add("rung");
      btn.innerHTML = icons.check;
      input.value = "";
      input.dispatchEvent(new Event("input"));
      input.blur();
      const hint = document.getElementById("solo-hint");
      if (hint) hint.textContent = "C'est sonné ! Patientez un instant.";
      toast(`C'est sonné chez ${doorbell.label}.`);
      if (res.ring) watchRing(res.ring, doorbell.label);
      setTimeout(() => {
        btn.classList.remove("rung", "ringing-anim");
        btn.innerHTML = icons.bell;
        btn.disabled = false;
        if (hint) hint.textContent = HINT;
      }, 6000);
    } catch (err) {
      DD.stop();
      btn.disabled = false;
      btn.classList.remove("ringing-anim");
      showAttached(); // photo et message vocal restent prêts pour un nouvel essai
      toast(err.message, true);
    }
  }

  // ---------- Réponse du résident (tant que la page reste ouverte) ----------

  const statusEl = document.getElementById("status");
  let watchTimer;

  function showStatus(kind, html) {
    statusEl.className = `reply-status ${kind}`;
    statusEl.innerHTML = `${html}<button class="x" aria-label="Fermer">${icons.close}</button>`;
    statusEl.querySelector(".x").addEventListener("click", hideStatus);
    root.classList.add("has-status");
  }

  function hideStatus() {
    clearTimeout(watchTimer);
    statusEl.className = "hidden";
    statusEl.innerHTML = "";
    root.classList.remove("has-status");
  }

  function watchRing(token, label) {
    clearTimeout(watchTimer);
    const started = Date.now();
    let seen = null;
    showStatus("waiting", `<span class="pulse"></span><div class="grow"><b>En attente de réponse…</b><span>Sonné chez ${esc(label)}</span></div>`);

    const tick = async () => {
      if (Date.now() - started > 10 * 60000) return;
      try {
        const r = await api("GET", `/api/public/rings/${encodeURIComponent(token)}`);
        if (r.replied_at && r.replied_at !== seen) {
          seen = r.replied_at;
          const name = esc(r.label);
          if (r.kind === "arriving") {
            showStatus("arriving", `<span class="ico">${icons.check}</span><div class="grow"><b>${name} arrive</b><span>Merci de patienter un instant.</span></div>`);
          } else if (r.kind === "absent") {
            showStatus("absent", `<span class="ico">${icons.close}</span><div class="grow"><b>${name} n'est pas là</b><span>Personne ne viendra ouvrir.</span></div>`);
          } else {
            showStatus("message", `<span class="ico">${icons.reply}</span><div class="grow"><span>${name} vous répond :</span><span class="msg">« ${esc(r.message)} »</span></div>`);
          }
          DD.play("douce");
          DD.vibrate([200, 100, 200]);
        } else if (!r.replied_at && Date.now() - started > 3 * 60000 && !seen) {
          showStatus("waiting", `<div class="grow"><b>Pas encore de réponse</b><span>Vous pouvez sonner à nouveau.</span></div>`);
        }
      } catch {}
      // Suivi plus serré au début, puis plus espacé.
      watchTimer = setTimeout(tick, Date.now() - started < 3 * 60000 ? 2500 : 6000);
    };
    watchTimer = setTimeout(tick, 2000);
  }

  async function load() {
    try {
      data = await api("GET", `/api/public/b/${encodeURIComponent(slug)}`);
      if (data.doorbells) return render();
      renderLocate();
      // Déjà autorisé lors d'une visite précédente : inutile de redemander.
      const p = await navigator.permissions?.query({ name: "geolocation" }).catch(() => null);
      if (p?.state === "granted") locate();
    } catch (err) {
      root.innerHTML = `
        <header class="visitor-head"><div class="brand"><span class="brand-mark">${icons.bell}</span>DingDong</div></header>
        <div class="card empty">${err.status === 404 ? "Cette sonnette n'existe pas ou n'est plus active." : esc(err.message)}</div>`;
    }
  }

  load();
})();
