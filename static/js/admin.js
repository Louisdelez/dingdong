// DingDong Admin — application de gestion (bâtiments, sonnettes, comptes), séparée de l'app DingDong.
"use strict";

(() => {
  const { icons, esc, api, toast } = DD;
  const { on, fmtCode, fullName, initials, copy, sheet, confirmSheet } = UI;
  const app = document.getElementById("app");
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  const S = {
    me: null, // { user, resident_doorbells, public_url }
    buildings: null,
    detail: null,
    authMode: "login",
  };

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/admin/sw.js", { scope: "/admin/" }).catch(() => {});

  async function busy(btn, fn) {
    if (btn) btn.disabled = true;
    try {
      return await fn();
    } catch (err) {
      if (err.status === 401 || err.status === 403) return logoutLocal();
      toast(err.message, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function loadMe() {
    S.me = await api("GET", "/api/admin/me");
  }

  function logoutLocal() {
    S.me = null;
    S.buildings = null;
    S.detail = null;
    render();
  }

  // ---------- Navigation ----------

  function route() {
    const [name, id] = location.hash.replace(/^#\/?/, "").split("/");
    return { name: name || "immeubles", id };
  }
  const go = (hash) => (location.hash === hash ? render() : (location.hash = hash));
  window.addEventListener("hashchange", () => {
    document.querySelectorAll(".sheet-backdrop").forEach((el) => el.remove());
    render();
  });

  function tabbar(active) {
    const tab = (name, label, icon) =>
      `<button data-tab="${name}" class="${active === name ? "on" : ""}" aria-label="${label}">${icon}<span>${label}</span></button>`;
    return `<nav class="tabbar">
      ${tab("immeubles", "Immeubles", icons.building)}
      ${tab("reglages", "Réglages", icons.gear)}
    </nav>`;
  }

  function bindTabbar() {
    on(app, "[data-tab]", (el) => go(`#/${el.dataset.tab}`));
  }

  async function render() {
    if (!document.querySelector(".sheet-backdrop")) window.scrollTo(0, 0);
    if (!S.me) return renderAuth();
    const r = route();
    if (r.name === "reglages") return renderSettings();
    return r.id ? renderBuilding(r.id) : renderBuildings();
  }

  const banner = (closable) =>
    UI.downloadBanner({
      name: "DingDong Admin",
      root: "/admin/",
      icon: "/icons/admin-192.png",
      tagline: "Une vraie application, sans store",
      closable,
    });

  // ---------- Connexion / inscription ----------

  function renderAuth() {
    const signup = S.authMode === "signup";
    app.innerHTML = `
      <main class="page auth">
        ${installed ? "" : `<a class="auth-back" href="/">${icons.back} Accueil</a>`}
        <div class="auth-hero">
          <div class="bell-hero admin-hero">${icons.building}</div>
          <h1>DingDong <span class="admin-tag">Admin</span></h1>
          <p class="muted">Gérez vos immeubles, vos sonnettes et vos résidents.</p>
        </div>
        <div class="segmented" role="tablist">
          <button data-mode="login" class="${signup ? "" : "on"}">Connexion</button>
          <button data-mode="signup" class="${signup ? "on" : ""}">Créer un compte</button>
        </div>
        <form class="stack" id="auth-form" style="margin-top:18px" novalidate>
          ${signup ? `
            <div class="row">
              <label class="field grow"><span>Prénom</span><input class="input" name="first_name" autocomplete="given-name" required></label>
              <label class="field grow"><span>Nom</span><input class="input" name="last_name" autocomplete="family-name" required></label>
            </div>` : ""}
          <label class="field"><span>E-mail</span><input class="input" name="email" type="email" autocomplete="email" inputmode="email" required></label>
          <label class="field"><span>Mot de passe</span><input class="input" name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" minlength="8" required></label>
          <p class="error" id="auth-error" role="alert"></p>
          <button class="btn block accent" type="submit">${signup ? "Créer mon compte" : "Se connecter"}</button>
        </form>
        <p class="small muted center section">Pour recevoir les coups de sonnette : <a href="/app/">app DingDong</a></p>
        <div class="section">${banner(false)}</div>
      </main>`;

    on(app, "[data-mode]", (el) => { S.authMode = el.dataset.mode; renderAuth(); });
    const form = document.getElementById("auth-form");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      const err = document.getElementById("auth-error");
      err.textContent = "";
      const btn = form.querySelector("button[type=submit]");
      btn.disabled = true;
      try {
        if (signup) {
          await api("POST", "/api/admin/auth/signup", {
            first_name: f.first_name, last_name: f.last_name, email: f.email, password: f.password,
          });
        } else {
          await api("POST", "/api/admin/auth/login", { email: f.email, password: f.password });
        }
        await loadMe();
        if (!location.hash) history.replaceState(null, "", "/admin/#/immeubles");
        await render();
      } catch (ex) {
        err.textContent = ex.message;
        btn.disabled = false;
      }
    });
  }

  // ---------- Immeubles ----------

  async function renderBuildings() {
    if (!S.buildings) {
      app.innerHTML = `<main class="page"><div class="topbar"><h1>Immeubles</h1></div></main>${tabbar("immeubles")}`;
      bindTabbar();
      await busy(null, async () => { S.buildings = (await api("GET", "/api/admin/buildings")).buildings; });
      if (!S.buildings) return;
    }
    const list = S.buildings;
    app.innerHTML = `
      <main class="page">
        <div class="topbar">
          <h1>Immeubles</h1>
          <button class="icon-btn" data-new aria-label="Nouveau bâtiment">${icons.plus}</button>
        </div>
        ${list.length ? `<div class="list">${list.map((b) => `
          <button class="item" data-open="${esc(b.id)}">
            <span class="avatar">${icons.building}</span>
            <div class="grow">
              <div class="item-title ellipsis">${esc(b.name)}</div>
              <div class="item-sub ellipsis">${esc(b.address || "Sans adresse")}</div>
            </div>
            <span class="chip ${b.doorbells && b.active === b.doorbells ? "ok" : ""}">${b.active}/${b.doorbells}</span>
            <span class="chev">${icons.chev}</span>
          </button>`).join("")}</div>`
        : `<div class="card empty">
            <p>Créez votre premier bâtiment : une maison ou un immeuble.</p>
            <button class="btn accent" style="margin-top:16px" data-new>${icons.plus} Nouveau bâtiment</button>
          </div>`}
        ${banner(true) && `<div class="section">${banner(true)}</div>`}
      </main>
      ${tabbar("immeubles")}`;
    bindTabbar();
    UI.bindDownloadBanner(app);
    on(app, "[data-new]", newBuildingSheet);
    on(app, "[data-open]", (el) => go(`#/immeubles/${el.dataset.open}`));
  }

  function newBuildingSheet() {
    sheet(`
      <form class="stack" novalidate>
        <h2>Nouveau bâtiment</h2>
        <div class="choice">
          <label><input type="radio" name="kind" value="immeuble" checked><div><b>Immeuble</b><div class="small muted">Plusieurs logements. J'invite les résidents.</div></div></label>
          <label><input type="radio" name="kind" value="maison"><div><b>Maison</b><div class="small muted">Une seule sonnette : la mienne.</div></div></label>
        </div>
        <label class="field"><span>Nom</span><input class="input" name="name" maxlength="60" placeholder="Ex. Résidence des Tilleuls" required></label>
        <label class="field"><span>Adresse <span class="muted">(facultatif)</span></span><input class="input" name="address" maxlength="120" autocomplete="street-address"></label>
        <button class="btn block accent" type="submit">Créer</button>
      </form>`, (el, close) => {
      const form = el.querySelector("form");
      const nameInput = form.elements.name;
      on(form, "input[name=kind]", (r) => {
        if (r.value === "maison" && !nameInput.value) nameInput.placeholder = `Ex. Maison ${S.me.user.last_name}`;
        if (r.value === "immeuble") nameInput.placeholder = "Ex. Résidence des Tilleuls";
      }, "change");
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(form));
        busy(form.querySelector("button[type=submit]"), async () => {
          const name = f.name.trim() || (f.kind === "maison" ? `Maison ${S.me.user.last_name}` : "");
          const { id } = await api("POST", "/api/admin/buildings", { name, address: f.address, is_my_home: f.kind === "maison" });
          close();
          S.buildings = null;
          if (f.kind === "maison") toast("Pour recevoir vos coups de sonnette, connectez-vous à l'app DingDong.");
          go(`#/immeubles/${id}`);
        });
      });
    });
  }

  async function renderBuilding(id) {
    if (S.detail?.building.id !== id) {
      S.detail = null;
      app.innerHTML = `<main class="page"><div class="topbar"><button class="icon-btn" data-back aria-label="Retour">${icons.back}</button></div></main>${tabbar("immeubles")}`;
      bindTabbar();
      on(app, "[data-back]", () => go("#/immeubles"));
    }
    await busy(null, async () => { S.detail = await api("GET", `/api/admin/buildings/${id}`); });
    if (!S.detail) return go("#/immeubles");
    const { building, doorbells } = S.detail;

    const status = (d) => {
      if (!d.user_id) return `<span class="chip">Invitation</span>`;
      if (!d.devices) return `<span class="chip warn">Notif. off</span>`;
      return `<span class="chip ok">Active</span>`;
    };

    app.innerHTML = `
      <main class="page">
        <div class="topbar">
          <button class="icon-btn" data-back aria-label="Retour">${icons.back}</button>
          <h1 class="ellipsis">${esc(building.name)}</h1>
          <button class="icon-btn" data-edit aria-label="Modifier">${icons.edit}</button>
        </div>
        ${building.address ? `<p class="muted" style="margin:-8px 0 18px">${esc(building.address)}</p>` : ""}
        <div class="row">
          <a class="btn accent grow" href="/admin/print/${esc(building.id)}">${icons.print} Affiche QR</a>
          <a class="btn ghost grow" href="/b/${esc(building.slug)}" target="_blank" rel="noopener">${icons.eye} Aperçu</a>
        </div>
        <section class="section">
          <div class="section-head"><h2>Sonnettes · ${doorbells.length}</h2><button class="btn small ghost" data-add>${icons.plus} Ajouter</button></div>
          ${doorbells.length ? `<div class="list">${doorbells.map((d) => `
            <button class="item" data-bell="${esc(d.id)}">
              <span class="avatar ${d.user_id ? "on" : ""}">${initials(d.label || d.unit)}</span>
              <div class="grow">
                <div class="item-title ellipsis">${esc(d.label || d.unit || "Nouvelle sonnette")}</div>
                <div class="item-sub ellipsis">${d.user_id ? esc(d.unit || d.resident_email || "") : `En attente${d.invite_code ? " · " + fmtCode(d.invite_code) : ""}`}</div>
              </div>
              ${status(d)}
            </button>`).join("")}</div>`
          : `<div class="card empty small">Ajoutez une sonnette par logement, puis invitez chaque résident.</div>`}
        </section>
        <section class="section">
          <div class="list">
            <button class="item" data-location>
              <span class="avatar ${building.geo_enabled ? "on" : ""}">${icons.pin}</span>
              <div class="grow">
                <div class="item-title">Sonner sur place uniquement</div>
                <div class="item-sub">${building.geo_enabled ? `Activé · ${fmtRadius(building.radius_m)} autour du bâtiment` : "Désactivé"}</div>
              </div>
              <span class="chev">${icons.chev}</span>
            </button>
          </div>
        </section>
      </main>
      ${tabbar("immeubles")}`;

    bindTabbar();
    on(app, "[data-back]", () => go("#/immeubles"));
    on(app, "[data-edit]", () => editBuildingSheet(building));
    on(app, "[data-add]", () => addDoorbellSheet(building));
    on(app, "[data-location]", () => locationSheet(building));
    on(app, "[data-bell]", (el) => doorbellSheet(doorbells.find((d) => d.id === el.dataset.bell)));
  }

  async function reloadDetail() {
    S.buildings = null;
    await render();
  }

  function editBuildingSheet(b) {
    sheet(`
      <form class="stack" novalidate>
        <h2>Modifier le bâtiment</h2>
        <label class="field"><span>Nom</span><input class="input" name="name" maxlength="60" value="${esc(b.name)}" required></label>
        <label class="field"><span>Adresse</span><input class="input" name="address" maxlength="120" value="${esc(b.address)}"></label>
        <button class="btn block accent" type="submit">Enregistrer</button>
        <button class="btn block danger" type="button" data-delete>Supprimer ce bâtiment</button>
      </form>`, (el, close) => {
      const form = el.querySelector("form");
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(form));
        busy(form.querySelector("button[type=submit]"), async () => {
          await api("PATCH", `/api/admin/buildings/${b.id}`, f);
          close();
          await reloadDetail();
        });
      });
      on(el, "[data-delete]", async () => {
        close();
        if (!(await confirmSheet("Supprimer ce bâtiment ?", "Toutes ses sonnettes seront supprimées et l'affiche QR ne fonctionnera plus.", "Supprimer", true))) return;
        await busy(null, async () => {
          await api("DELETE", `/api/admin/buildings/${b.id}`);
          S.buildings = null;
          S.detail = null;
          go("#/immeubles");
        });
      });
    });
  }

  // ---------- Sonner sur place uniquement (anti-abus, désactivé par défaut) ----------

  const RADII = [100, 250, 500, 1000];
  const fmtRadius = (m) => (m >= 1000 ? `${m / 1000} km` : `${m} m`);

  /** Coordonnées collées : « 46.2044, 6.1432 » ou lien Google Maps / Plans / OpenStreetMap. */
  function parsePosition(text) {
    const n = "(-?\\d{1,3}(?:\\.\\d+)?)";
    const found = [`!3d${n}!4d${n}`, `@${n},${n}`, `[?&](?:q|ll|query|coordinate)=${n}(?:,|%2C)\\s*${n}`, `mlat=${n}&mlon=${n}`, `^\\s*${n}\\s*[,; ]\\s*${n}\\s*$`]
      .map((re) => text.match(new RegExp(re, "i"))).find(Boolean);
    if (!found) return null;
    const [lat, lon] = [Number(found[1]), Number(found[2])];
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
  }

  function locationSheet(b) {
    let pos = b.latitude == null ? null : { lat: b.latitude, lon: b.longitude };
    const radii = RADII.includes(b.radius_m) ? RADII : [...RADII, b.radius_m].sort((x, y) => x - y);
    sheet(`
      <form class="stack" novalidate>
        <div class="row">
          <h2 class="grow">Sonner sur place uniquement</h2>
          <label class="switch"><input type="checkbox" name="enabled" ${b.geo_enabled ? "checked" : ""} aria-label="Sonner sur place uniquement"><span></span></label>
        </div>
        <p class="muted small">Contre les abus : le visiteur partage sa position et doit être près du bâtiment pour sonner.</p>
        <div class="stack" id="zone">
          <label class="field"><span>Position du bâtiment</span>
            <input class="input" name="position" inputmode="text" autocomplete="off" placeholder="Coordonnées ou lien Google Maps"></label>
          <button class="btn block ghost" type="button" data-here>${icons.pin} Je suis sur place</button>
          <a class="link hidden" data-map target="_blank" rel="noopener noreferrer">Vérifier sur la carte</a>
          <div class="field"><span>Distance maximale</span>
            <div class="segmented radii">${radii.map((m) => `<button type="button" data-radius="${m}" class="${m === b.radius_m ? "on" : ""}">${fmtRadius(m)}</button>`).join("")}</div></div>
        </div>
        <p class="error" role="alert"></p>
        <button class="btn block accent" type="submit">Enregistrer</button>
      </form>`, (el, close) => {
      const form = el.querySelector("form");
      const { enabled, position } = form.elements;
      const error = el.querySelector(".error");
      const map = el.querySelector("[data-map]");
      let radius = b.radius_m;
      position.blur();

      const showMap = () => {
        map.classList.toggle("hidden", !pos);
        if (pos) map.href = `https://www.openstreetmap.org/?mlat=${pos.lat}&mlon=${pos.lon}#map=18/${pos.lat}/${pos.lon}`;
      };
      const setPos = (p) => {
        pos = p;
        position.value = p ? `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}` : "";
        showMap();
      };
      const toggle = () => el.querySelector("#zone").classList.toggle("hidden", !enabled.checked);
      setPos(pos);
      toggle();
      enabled.addEventListener("change", toggle);
      position.addEventListener("input", () => { pos = parsePosition(position.value); error.textContent = ""; showMap(); });

      on(el, "[data-radius]", (btn) => {
        radius = Number(btn.dataset.radius);
        el.querySelectorAll("[data-radius]").forEach((x) => x.classList.toggle("on", x === btn));
      });
      on(el, "[data-here]", (btn) => {
        btn.disabled = true;
        error.textContent = "";
        const end = (text = "") => { btn.disabled = false; error.textContent = text; };
        if (!navigator.geolocation) return end("Cet appareil ne partage pas sa position.");
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            if (coords.accuracy > 200) return end("Position trop imprécise ici. Collez plutôt les coordonnées du bâtiment.");
            setPos({ lat: coords.latitude, lon: coords.longitude });
            end();
          },
          (err) => end(err.code === err.PERMISSION_DENIED ? "Autorisez la localisation pour DingDong Admin." : "Position introuvable. Réessayez."),
          { enableHighAccuracy: true, timeout: 15000 },
        );
      });
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (enabled.checked && !pos) {
          error.textContent = position.value.trim() ? "Position non reconnue. Collez des coordonnées, ex. 46.2044, 6.1432." : "Indiquez la position du bâtiment.";
          return;
        }
        busy(form.querySelector("button[type=submit]"), async () => {
          await api("PATCH", `/api/admin/buildings/${b.id}`, {
            location: { enabled: enabled.checked, latitude: pos?.lat ?? null, longitude: pos?.lon ?? null, radius_m: radius },
          });
          close();
          await reloadDetail();
          toast(enabled.checked ? "Activé : il faut être sur place pour sonner" : "Désactivé");
        });
      });
    });
  }

  function addDoorbellSheet(b) {
    sheet(`
      <form class="stack" novalidate>
        <h2>Nouvelle sonnette</h2>
        <p class="muted small">Une sonnette par logement. Le nom du résident s'affichera automatiquement quand il aura activé son invitation.</p>
        <label class="field"><span>Logement <span class="muted">(facultatif)</span></span><input class="input" name="unit" maxlength="40" placeholder="Ex. 2e étage gauche"></label>
        <label class="field"><span>Nom du résident <span class="muted">(facultatif)</span></span><input class="input" name="label" maxlength="60" placeholder="Ex. Marie Dupont"></label>
        <button class="btn block accent" type="submit">Créer et inviter</button>
      </form>`, (el, close) => {
      const form = el.querySelector("form");
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(form));
        busy(form.querySelector("button[type=submit]"), async () => {
          const { id } = await api("POST", `/api/admin/buildings/${b.id}/doorbells`, f);
          close();
          await reloadDetail();
          const d = S.detail?.doorbells.find((x) => x.id === id);
          if (d) doorbellSheet(d);
        });
      });
    });
  }

  function doorbellSheet(d) {
    const { building, join_base_url } = S.detail;
    const link = d.invite_code ? join_base_url + d.invite_code : "";
    const expires = d.invite_expires_at
      ? new Date(d.invite_expires_at).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })
      : "";
    const title = d.label || d.unit || "Nouvelle sonnette";

    const pending = `
      <p class="muted">Envoyez cette invitation au résident : il crée son compte (ou se connecte) et sa sonnette s'active.</p>
      ${d.invite_code ? `
        <div class="code-box">${fmtCode(d.invite_code)}</div>
        <p class="tiny muted center">Valable jusqu'au ${esc(expires)}</p>
        <button class="btn block accent" data-share>${icons.share} Envoyer l'invitation</button>
        <button class="btn block ghost" data-copy>${icons.copy} Copier le lien</button>`
      : `<button class="btn block accent" data-renew>Créer un code d'invitation</button>`}
      <div class="row">
        ${d.invite_code ? `<button class="btn small ghost grow" data-renew>Nouveau code</button>` : ""}
        <button class="btn small ghost grow" data-claim>C'est ma sonnette</button>
      </div>`;

    const active = `
      <div class="list">
        <div class="item"><span class="avatar on">${initials(d.resident_name)}</span>
          <div class="grow"><div class="item-title ellipsis">${esc(d.resident_name)}</div><div class="item-sub ellipsis">${esc(d.resident_email || "")}</div></div>
        </div>
      </div>
      ${d.devices ? `<div class="banner ok small"><span class="dot"></span>Notifications actives sur ${d.devices} appareil${d.devices > 1 ? "s" : ""}.</div>`
        : `<div class="banner small">Ce résident n'a pas encore activé les notifications : il ne sera pas prévenu.</div>`}`;

    sheet(`
      <div class="stack">
        <h2>${esc(title)}</h2>
        ${d.unit && d.label ? `<p class="muted">${esc(d.unit)}</p>` : ""}
        ${d.user_id ? active : pending}
        <div class="row">
          <button class="btn small ghost grow" data-edit>${icons.edit} Modifier</button>
          ${d.user_id ? `<button class="btn small ghost grow" data-unlink>Retirer le résident</button>` : ""}
        </div>
        <button class="btn block danger" data-delete>Supprimer la sonnette</button>
      </div>`, (el, close) => {
      const shareText = `Bonjour ! Voici votre invitation pour activer votre sonnette DingDong — ${building.name}. Code : ${fmtCode(d.invite_code)}`;
      on(el, "[data-share]", async () => {
        if (navigator.share) {
          try { await navigator.share({ title: "Invitation DingDong", text: shareText, url: link }); } catch {}
        } else {
          copy(`${shareText}\n${link}`);
        }
      });
      on(el, "[data-copy]", () => copy(link));
      on(el, "[data-renew]", (btn) => busy(btn, async () => {
        await api("POST", `/api/admin/doorbells/${d.id}/invite`);
        close();
        await reloadDetail();
        doorbellSheet(S.detail.doorbells.find((x) => x.id === d.id));
      }));
      on(el, "[data-claim]", async () => {
        close();
        if (!(await confirmSheet("Relier à votre compte ?", `Vous recevrez les coups de sonnette de « ${title} ». Votre nom sera affiché aux visiteurs.`, "Relier"))) return;
        await busy(null, async () => {
          await api("POST", `/api/admin/doorbells/${d.id}/claim`);
          await reloadDetail();
          toast("Sonnette reliée. Pour être prévenu, connectez-vous à l'app DingDong avec ce compte.");
        });
      });
      on(el, "[data-edit]", () => { close(); editDoorbellSheet(d); });
      on(el, "[data-unlink]", async () => {
        close();
        if (!(await confirmSheet("Retirer le résident ?", `${d.resident_name} ne recevra plus les coups de sonnette. Un nouveau code d'invitation sera créé.`, "Retirer", true))) return;
        await busy(null, async () => {
          await api("POST", `/api/admin/doorbells/${d.id}/unlink`);
          await reloadDetail();
        });
      });
      on(el, "[data-delete]", async () => {
        close();
        if (!(await confirmSheet("Supprimer la sonnette ?", "Elle disparaîtra de la page visiteur.", "Supprimer", true))) return;
        await busy(null, async () => {
          await api("DELETE", `/api/admin/doorbells/${d.id}`);
          await reloadDetail();
        });
      });
    });
  }

  function editDoorbellSheet(d) {
    sheet(`
      <form class="stack" novalidate>
        <h2>Modifier la sonnette</h2>
        <label class="field"><span>Nom affiché</span><input class="input" name="label" maxlength="60" value="${esc(d.label)}"></label>
        <label class="field"><span>Logement</span><input class="input" name="unit" maxlength="40" value="${esc(d.unit)}" placeholder="Ex. 2e étage gauche"></label>
        <button class="btn block accent" type="submit">Enregistrer</button>
      </form>`, (el, close) => {
      const form = el.querySelector("form");
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        busy(form.querySelector("button"), async () => {
          await api("PATCH", `/api/admin/doorbells/${d.id}`, Object.fromEntries(new FormData(form)));
          close();
          await reloadDetail();
        });
      });
    });
  }

  // ---------- Réglages ----------

  function renderSettings() {
    const { user, resident_doorbells } = S.me;
    app.innerHTML = `
      <main class="page">
        <div class="topbar"><h1>Réglages</h1></div>

        <section>
          <div class="section-head"><h2>Profil</h2></div>
          <form class="card stack" id="profile" novalidate>
            <div class="row">
              <label class="field grow"><span>Prénom</span><input class="input" name="first_name" maxlength="40" value="${esc(user.first_name)}" autocomplete="given-name"></label>
              <label class="field grow"><span>Nom</span><input class="input" name="last_name" maxlength="40" value="${esc(user.last_name)}" autocomplete="family-name"></label>
            </div>
            <p class="small muted">${esc(user.email)}</p>
            <button class="btn block hidden" type="submit">Enregistrer</button>
          </form>
        </section>

        ${resident_doorbells ? `
        <section class="section">
          <div class="section-head"><h2>Mes sonnettes</h2></div>
          <div class="card small">
            ${resident_doorbells > 1 ? `${resident_doorbells} sonnettes sont reliées` : "Une sonnette est reliée"} à votre compte.
            Pour être prévenu quand on sonne, téléchargez l'application <b>DingDong</b> et connectez-vous avec le même compte.
            <a class="btn block ghost" style="margin-top:12px" href="/app/telecharger" target="_blank" rel="noopener">${icons.bellLine} Télécharger DingDong</a>
          </div>
        </section>` : ""}

        <section class="section">
          <div class="section-head"><h2>Compte</h2></div>
          <div class="list">
            <button class="item" data-logout><div class="grow item-title">Se déconnecter</div></button>
            <button class="item" data-delete-account><div class="grow item-title" style="color:var(--danger)">Supprimer mon compte</div></button>
          </div>
        </section>

        ${installed ? "" : `<section class="section"><div class="list">
          <a class="item" href="/admin/telecharger"><div class="grow item-title">Télécharger l'application</div><span class="chev">${icons.chev}</span></a>
        </div></section>`}

        <p class="tiny muted center section">DingDong Admin · logiciel libre (licence MIT)</p>
      </main>
      ${tabbar("reglages")}`;

    bindTabbar();

    const profile = document.getElementById("profile");
    const saveBtn = profile.querySelector("button");
    profile.addEventListener("input", () => {
      const f = Object.fromEntries(new FormData(profile));
      saveBtn.classList.toggle("hidden", f.first_name === user.first_name && f.last_name === user.last_name);
    });
    profile.addEventListener("submit", (e) => {
      e.preventDefault();
      busy(saveBtn, async () => {
        await api("PATCH", "/api/admin/me", Object.fromEntries(new FormData(profile)));
        await loadMe();
        toast("Profil enregistré");
        render();
      });
    });

    on(app, "[data-logout]", (btn) => busy(btn, async () => {
      await api("POST", "/api/admin/auth/logout");
      history.replaceState(null, "", "/admin/");
      S.authMode = "login";
      logoutLocal();
    }));

    on(app, "[data-delete-account]", () => sheet(`
      <form class="stack" novalidate>
        <h2>Supprimer mon compte ?</h2>
        <p class="muted">Vos bâtiments, leurs sonnettes et leurs affiches seront définitivement supprimés. Ce compte sera aussi supprimé de l'app DingDong. Cette action est irréversible.</p>
        <label class="field"><span>Mot de passe</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
        <button class="btn block" style="background:var(--danger);color:#fff" type="submit">Supprimer définitivement</button>
        <button class="btn block ghost" type="button" data-close>Annuler</button>
      </form>`, (el, close) => {
      const form = el.querySelector("form");
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        busy(form.querySelector("button[type=submit]"), async () => {
          await api("DELETE", "/api/admin/me", { password: form.elements.password.value });
          close();
          history.replaceState(null, "", "/admin/");
          logoutLocal();
          toast("Compte supprimé");
        });
      });
    }));
  }

  // ---------- Démarrage ----------

  async function boot() {
    // Arrivée depuis le site vitrine : ?compte=nouveau (inscription) ou ?compte=connexion.
    const params = new URLSearchParams(location.search);
    if (params.get("compte") === "nouveau") S.authMode = "signup";
    if (params.has("compte")) history.replaceState(null, "", "/admin/" + location.hash);

    try {
      await loadMe();
    } catch (err) {
      if (err.status !== 401 && err.status !== 403) {
        app.innerHTML = `<main class="page auth"><div class="card empty">${esc(err.message)}<br><br><button class="btn ghost small" data-retry>Réessayer</button></div></main>`;
        on(app, "[data-retry]", () => location.reload());
        return;
      }
    }
    render();
  }

  boot();
})();
