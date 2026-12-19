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

  const bindBell = (btn) => Capture.bindHold(btn, { tap: () => ring(btn), hold: canTalk ? (point) => talk(btn, point) : null });

  async function talk(btn, point) {
    const name = data.doorbells.find((d) => d.id === btn.dataset.id)?.label || "";
    const { audio, brief } = await Capture.talk({ title: `Message vocal pour ${name}`, held: point, allowBrief: true });
    if (audio) attached.audio = audio;
    if (audio || brief) ring(btn);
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
    DD.stop();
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
      if (Date.now() - started > 15 * 60000) return;
      // Le visiteur enregistre un message : sa réponse attendra qu'il ait fini.
      if (Capture.talking()) { watchTimer = setTimeout(tick, 500); return; }
      try {
        const r = await api("GET", `/api/public/rings/${encodeURIComponent(token)}`);
        if (r.replied_at && r.replied_at !== seen && !Capture.talking()) {
          seen = r.replied_at;
          const name = esc(r.label);
          if (r.kind === "arriving") {
            showStatus("arriving", `<span class="ico">${icons.check}</span><div class="grow"><b>${name} arrive</b><span>Merci de patienter un instant.</span></div>`);
          } else if (r.kind === "absent") {
            showStatus("absent", `<span class="ico">${icons.close}</span><div class="grow"><b>${name} n'est pas là</b><span>Personne ne viendra ouvrir.</span></div>`);
          } else if (r.kind === "voice") {
            // Reçue, la réponse n'existe plus que dans cette page : le serveur l'oublie.
            const url = `/api/public/rings/${encodeURIComponent(token)}/voice`;
            showStatus("message", `<div class="grow"><span>${name} vous répond :</span>${DD.voiceButton(url)}</div>`);
            DD.play("douce");
            DD.listen(statusEl.querySelector("[data-voice]"), {
              delay: DD.sounds.douce.duration,
              onload: () => api("DELETE", url).catch(() => {}),
            });
          } else {
            showStatus("message", `<span class="ico">${icons.reply}</span><div class="grow"><span>${name} vous répond :</span><span class="msg">« ${esc(r.message)} »</span></div>`);
          }
          if (r.kind !== "voice") DD.play("douce");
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
