// DingDong — application résident / gestionnaire.
"use strict";

(() => {
  const { icons, esc, api, toast } = DD;
  const app = document.getElementById("app");

  const S = {
    me: null,
    rings: [],
    buildings: null,
    detail: null,
    push: "off",
    authMode: "login",
    invite: null, // { code, info }
  };

  DD.unlockOnGesture();

  // ---------- Outils ----------

  const on = (root, sel, fn, ev = "click") =>
    root.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, (e) => fn(el, e)));

  async function busy(btn, fn) {
    if (btn) btn.disabled = true;
    try {
      return await fn();
    } catch (err) {
      if (err.status === 401) return logoutLocal();
      toast(err.message, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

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

  // ---------- Feuilles modales ----------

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

  // ---------- Notifications push ----------

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const pushSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const swReady = "serviceWorker" in navigator
    ? navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready).catch(() => null)
    : Promise.resolve(null);

  function b64ToBytes(b64) {
    const pad = "=".repeat((4 - (b64.length % 4)) % 4);
    const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }

  async function currentSubscription() {
    const reg = await swReady;
    return reg ? reg.pushManager.getSubscription() : null;
  }

  async function refreshPushStatus() {
    if (!pushSupported) S.push = isIOS && !isStandalone() ? "ios-browser" : "unsupported";
    else if (Notification.permission === "denied") S.push = "denied";
    else if (Notification.permission !== "granted") S.push = "off";
    else S.push = (await currentSubscription()) ? "on" : "off";
    return S.push;
  }

  async function enablePush() {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      S.push = perm === "denied" ? "denied" : "off";
      throw new Error("Notifications non autorisées.");
    }
    const reg = await swReady;
    if (!reg) throw new Error("Service worker indisponible.");
    const key = b64ToBytes(S.me.vapid_public_key);
    let sub = await reg.pushManager.getSubscription();
    const current = sub?.options?.applicationServerKey;
    if (sub && current && b64(new Uint8Array(current)) !== b64(key)) {
      await sub.unsubscribe();
      sub = null;
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await api("POST", "/api/push/subscribe", sub.toJSON());
    S.push = "on";
  }
  const b64 = (bytes) => btoa(String.fromCharCode(...bytes));

  async function disablePush() {
    const sub = await currentSubscription();
    if (sub) {
      await api("POST", "/api/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
    S.push = "off";
  }

  // Resynchronise l'abonnement de l'appareil avec le compte connecté.
  async function syncPush() {
    if ((await refreshPushStatus()) !== "on") return;
    const sub = await currentSubscription();
    await api("POST", "/api/push/subscribe", sub.toJSON()).catch(() => {});
  }

  async function testPush(btn) {
    await busy(btn, async () => {
      const r = await api("POST", "/api/push/test");
      toast(r.delivered > 1 ? `Envoyée sur ${r.delivered} appareils` : "Notification envoyée");
    });
  }

  // ---------- Alerte « on sonne » ----------

  let ringingTimer;

  const REPLY_TEXT = { arriving: "J'arrive", absent: "Je ne suis pas là" };

  async function sendReply(id, kind, message = "") {
    await api("POST", `/api/me/rings/${id}/reply`, { kind, message });
    const r = S.rings.find((x) => x.id === id);
    if (r) {
      r.reply_kind = kind;
      r.reply_message = kind === "message" ? message : null;
      r.replied_at = new Date().toISOString();
    }
    toast(kind === "message" ? "Message envoyé au visiteur" : `« ${REPLY_TEXT[kind]} » envoyé au visiteur`);
  }

  // Réponse façon appel : raccrocher (je ne suis pas là), décrocher (j'arrive), ou message personnalisé.
  function replyForm(onAccent = false) {
    return `
      <div class="reply-box ${onAccent ? "on-accent" : ""}">
        <form class="input-wrap" novalidate>
          <input class="input" name="reply" maxlength="80" autocomplete="off" enterkeyhint="send"
                 placeholder="Message personnalisé…" aria-label="Message personnalisé au visiteur">
          <button class="send" type="submit" aria-label="Envoyer le message" disabled>${icons.send}</button>
        </form>
        <div class="call-actions">
          <button class="call-btn decline" type="button" data-kind="absent">
            <span class="circle">${icons.close}</span><span>Je ne suis pas là</span>
          </button>
          <button class="call-btn accept" type="button" data-kind="arriving">
            <span class="circle">${icons.check}</span><span>J'arrive</span>
          </button>
        </div>
      </div>`;
  }

  function bindReplyForm(root, id, done) {
    const form = root.querySelector(".reply-box form");
    const input = form.elements.reply;
    const send = form.querySelector(".send");
    input.addEventListener("input", () => { send.disabled = !input.value.trim(); });
    const submit = (btn, kind) => busy(btn, async () => {
      const message = input.value.trim();
      if (kind === "message" && !message) return;
      await sendReply(id, kind, message);
      done();
    });
    form.addEventListener("submit", (e) => { e.preventDefault(); submit(send, "message"); });
    on(root, "[data-kind]", (btn) => submit(btn, btn.dataset.kind));
    return input;
  }

  function showRinging(p) {
    document.querySelector(".ringing")?.remove();
    clearTimeout(ringingTimer);
    const el = document.createElement("div");
    el.className = "ringing";
    el.setAttribute("role", "alertdialog");
    el.innerHTML = `
      <span class="bell-big">${icons.bell}</span>
      <h1>On sonne !</h1>
      ${p.message ? `<p class="msg">« ${esc(p.message)} »</p>` : ""}
      <p>${esc(p.building || "")}${p.unit ? " · " + esc(p.unit) : ""}</p>
      <p class="small">${p.at ? esc(fmtTime(p.at)) : ""}</p>
      ${p.id ? replyForm(true) : ""}
      <button class="link-plain" data-close-ringing>${p.id ? "Fermer sans répondre" : "Fermer"}</button>`;
    document.body.append(el);
    const dismiss = () => {
      DD.stop();
      clearTimeout(ringingTimer);
      el.remove();
      if (S.me && route().name !== "reglages") render();
    };
    el.querySelectorAll("[data-close-ringing]").forEach((b) => b.addEventListener("click", dismiss));
    if (p.id) {
      const input = bindReplyForm(el, Number(p.id), dismiss);
      // Dès que le résident écrit, on coupe la sonnerie et on garde l'alerte ouverte.
      input.addEventListener("focus", () => { DD.stop(); clearTimeout(ringingTimer); });
    }
    ringingTimer = setTimeout(dismiss, 90000);
    DD.play(S.me?.user.sound || p.sound, 3);
    DD.vibrate([400, 150, 400, 150, 800]);
  }

  function replySheet(r) {
    sheet(`
      <div class="stack">
        <h2>Répondre au visiteur</h2>
        <p class="muted">${r.message ? `« ${esc(r.message)} » · ` : ""}${esc(fmtTime(r.created_at))}</p>
        ${replyForm()}
      </div>`, (el, close) => bindReplyForm(el, r.id, () => { close(); render(); }));
  }

  navigator.serviceWorker?.addEventListener("message", (e) => {
    const msg = e.data;
    if (msg?.type !== "dingdong") return;
    if (msg.payload?.kind === "ring" && document.visibilityState === "visible") showRinging(msg.payload);
    if (S.me) loadRings().then(refreshRingViews);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && S.me) loadRings().then(refreshRingViews);
  });

  // ---------- Données ----------

  async function loadMe() {
    S.me = await api("GET", "/api/me");
  }
  async function loadRings() {
    try {
      const r = await api("GET", "/api/me/rings?limit=30");
      S.rings = r.rings;
      S.ringsMore = r.has_more;
      S.replyWindow = r.reply_window_minutes;
    } catch {}
  }

  async function loadMoreRings() {
    const last = S.rings[S.rings.length - 1];
    const r = await api("GET", `/api/me/rings?limit=30&before=${last.id}`);
    S.rings = S.rings.concat(r.rings);
    S.ringsMore = r.has_more;
  }

  function refreshRingViews() {
    if (document.querySelector(".ringing, .sheet-backdrop")) return;
    if (["accueil", "historique"].includes(route().name)) render();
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
    return { name: name || "accueil", id };
  }
  const go = (hash) => (location.hash === hash ? render() : (location.hash = hash));
  window.addEventListener("hashchange", () => render());

  function tabbar(active) {
    const tab = (name, label, icon) =>
      `<button data-tab="${name}" class="${active === name ? "on" : ""}" aria-label="${label}">${icon}<span>${label}</span></button>`;
    return `<nav class="tabbar">
      ${tab("accueil", "Accueil", icons.bellLine)}
      ${tab("historique", "Historique", icons.clock)}
      ${S.me.user.is_manager ? tab("immeubles", "Immeubles", icons.building) : ""}
      ${tab("reglages", "Réglages", icons.gear)}
    </nav>`;
  }

  function bindTabbar() {
    on(app, "[data-tab]", (el) => go(`#/${el.dataset.tab}`));
  }

  async function render() {
    document.querySelector(".ringing") || window.scrollTo(0, 0);
    if (!S.me) return renderAuth();
    const r = route();
    if (r.name === "immeubles" && S.me.user.is_manager) return r.id ? renderBuilding(r.id) : renderBuildings();
    if (r.name === "reglages") return renderSettings();
    if (r.name === "historique") return renderHistory();
    return renderHome();
  }

  // ---------- Connexion / inscription ----------

  function renderAuth() {
    const signup = S.authMode === "signup";
    const inv = S.invite?.info;
    app.innerHTML = `
      <main class="page auth">
        <div class="auth-hero">
          <div class="bell-hero">${icons.bell}</div>
          <h1>DingDong</h1>
          <p class="muted">La sonnette qui sonne dans votre poche.</p>
        </div>
        ${inv ? `<div class="banner ok" style="margin-bottom:16px"><div>
            <b>Invitation : ${esc(inv.building_name)}</b>
            <div class="small muted">${inv.unit ? esc(inv.unit) + " · " : ""}Créez votre compte ou connectez-vous pour activer votre sonnette.</div>
          </div></div>` : ""}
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
          <label class="field"><span>Mot de passe</span><input class="input" name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" minlength="8" required>
          </label>
          ${signup && !inv ? `
            <div class="choice">
              <label><input type="radio" name="role" value="resident" checked><div><b>Résident</b><div class="small muted">Je reçois les coups de sonnette.</div></div></label>
              <label><input type="radio" name="role" value="manager"><div><b>Gestionnaire</b><div class="small muted">Je gère une maison ou un immeuble.</div></div></label>
            </div>` : ""}
          <p class="error" id="auth-error" role="alert"></p>
          <button class="btn block accent" type="submit">${signup ? "Créer mon compte" : "Se connecter"}</button>
        </form>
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
          await api("POST", "/api/auth/signup", {
            first_name: f.first_name, last_name: f.last_name, email: f.email, password: f.password,
            is_manager: f.role === "manager",
          });
        } else {
          await api("POST", "/api/auth/login", { email: f.email, password: f.password });
        }
        await afterLogin();
      } catch (ex) {
        err.textContent = ex.message;
        btn.disabled = false;
      }
    });
  }

  async function afterLogin() {
    await loadMe();
    await Promise.all([loadRings(), syncPush()]);
    if (!location.hash) history.replaceState(null, "", "/app#/accueil");
    await render();
    if (S.invite) offerInvite();
  }

  // ---------- Invitation ----------

  function offerInvite() {
    const { code, info } = S.invite;
    S.invite = null;
    sessionStorage.removeItem("dd_invite");
    if (!info) return;
    sheet(`
      <div class="stack">
        <h2>Activer votre sonnette</h2>
        <p class="muted">${esc(info.building_name)}${info.building_address ? " — " + esc(info.building_address) : ""}${info.unit ? "<br>" + esc(info.unit) : ""}</p>
        <p class="small muted">Les visiteurs verront <b>${esc(fullName(S.me.user))}</b> sur la page de la sonnette.</p>
        <button class="btn block accent" data-accept>Activer</button>
        <button class="btn block ghost" data-close>Plus tard</button>
      </div>`, (el, close) => {
      on(el, "[data-accept]", (btn) => busy(btn, async () => {
        const r = await api("POST", `/api/invites/${encodeURIComponent(code)}/accept`);
        close();
        await loadMe();
        await render();
        toast(`Sonnette activée : ${r.building_name}`);
        if (S.push !== "on") promptNotifications();
      }));
    });
  }

  function joinWithCode() {
    sheet(`
      <form class="stack" id="join">
        <h2>Rejoindre une sonnette</h2>
        <p class="muted">Saisissez le code reçu de votre gestionnaire.</p>
        <input class="input code" name="code" placeholder="XXXX-XXXX" maxlength="9" autocomplete="off" autocapitalize="characters" required>
        <button class="btn block accent" type="submit">Continuer</button>
      </form>`, (el, close) => {
      el.querySelector("form").addEventListener("submit", (e) => {
        e.preventDefault();
        const code = el.querySelector("input").value.trim();
        if (!code) return;
        busy(el.querySelector("button"), async () => {
          const { invite } = await api("GET", `/api/invites/${encodeURIComponent(code)}`);
          close();
          S.invite = { code, info: invite };
          offerInvite();
        });
      });
    });
  }

  function promptNotifications() {
    if (S.push === "ios-browser" || S.push === "unsupported" || S.push === "denied") return;
    sheet(`
      <div class="stack center">
        <h2>Ne ratez aucun visiteur</h2>
        <p class="muted">Autorisez les notifications pour être prévenu dès qu'on sonne.</p>
        <button class="btn block accent" data-enable>Activer les notifications</button>
        <button class="btn block ghost" data-close>Plus tard</button>
      </div>`, (el, close) => {
      on(el, "[data-enable]", (btn) => busy(btn, async () => {
        await enablePush();
        close();
        render();
        toast("Notifications activées");
      }));
    });
  }

  // ---------- Accueil ----------

  function notifyCard() {
    switch (S.push) {
      case "on":
        return `<div class="card row">
          <span class="dot"></span>
          <div class="grow small"><b>Notifications actives</b><div class="muted">sur cet appareil</div></div>
          <button class="btn small ghost" data-test>Tester</button>
        </div>`;
      case "ios-browser":
        return `<div class="card notify-card">
          <div><h3>Installez DingDong sur l'écran d'accueil</h3>
          <p class="small muted" style="margin-top:4px">Sur iPhone, les notifications fonctionnent uniquement depuis l'app installée.</p></div>
          <ol class="steps">
            <li>Touchez <b>Partager</b> en bas de Safari</li>
            <li>Choisissez <b>Sur l'écran d'accueil</b></li>
            <li>Ouvrez <b>DingDong</b> depuis l'écran d'accueil</li>
          </ol>
        </div>`;
      case "denied":
        return `<div class="card notify-card">
          <div><h3>Notifications bloquées</h3>
          <p class="small muted" style="margin-top:4px">Autorisez-les pour DingDong dans les réglages du téléphone ou du navigateur, puis revenez ici.</p></div>
        </div>`;
      case "unsupported":
        return `<div class="card notify-card">
          <div><h3>Notifications indisponibles</h3>
          <p class="small muted" style="margin-top:4px">Ouvrez DingDong avec Chrome (Android) ou installez-la depuis Safari (iPhone).</p></div>
        </div>`;
      default:
        return `<div class="card notify-card">
          <div><h3>Activez les notifications</h3>
          <p class="small muted" style="margin-top:4px">C'est ainsi que vous saurez qu'on sonne.</p></div>
          <button class="btn block accent" data-enable>${icons.bellLine} Activer</button>
        </div>`;
    }
  }

  function renderHome() {
    const { user, doorbells } = S.me;
    const many = doorbells.length > 1;
    app.innerHTML = `
      <main class="page">
        <div class="topbar">
          <div class="grow"><div class="brand"><span class="brand-mark">${icons.bell}</span>DingDong</div></div>
        </div>
        <h1>Bonjour ${esc(user.first_name)}</h1>
        <div class="section">${notifyCard()}</div>

        <section class="section">
          <div class="section-head"><h2>Mes sonnettes</h2><button class="link" data-join>Ajouter un code</button></div>
          ${doorbells.length ? `<div class="list">${doorbells.map((d) => `
            <button class="item" data-doorbell="${esc(d.id)}">
              <span class="avatar on">${icons.bell}</span>
              <div class="grow">
                <div class="item-title ellipsis">${esc(d.building_name)}</div>
                <div class="item-sub ellipsis">${esc(d.label)}${d.unit ? " · " + esc(d.unit) : ""}</div>
              </div>
              <span class="chev">${icons.chev}</span>
            </button>`).join("")}</div>`
          : `<div class="card empty">
              <p>Aucune sonnette pour l'instant.</p>
              <p class="small" style="margin-top:6px">${user.is_manager ? "Créez un bâtiment dans l'onglet Immeubles ou saisissez un code." : "Saisissez le code envoyé par votre gestionnaire."}</p>
              <button class="btn ghost small" style="margin-top:14px" data-join>${icons.key} Saisir un code</button>
            </div>`}
        </section>

        <section class="section">
          <div class="section-head"><h2>Derniers coups de sonnette</h2>${S.rings.length ? `<button class="link" data-history>Tout voir</button>` : ""}</div>
          ${S.rings.length ? `<div class="list">${S.rings.slice(0, 3).map((r) => ringItem(r, many, true)).join("")}</div>`
          : `<div class="card empty small">Personne n'a encore sonné.</div>`}
        </section>
      </main>
      ${tabbar("accueil")}`;

    bindTabbar();
    on(app, "[data-join]", joinWithCode);
    on(app, "[data-enable]", (btn) => busy(btn, async () => { await enablePush(); render(); toast("Notifications activées"); }));
    on(app, "[data-test]", testPush);
    on(app, "[data-doorbell]", (el) => myDoorbellSheet(doorbells.find((d) => d.id === el.dataset.doorbell)));
    on(app, "[data-history]", () => go("#/historique"));
    bindRingItems();
  }

  // ---------- Historique ----------

  const canReply = (r) =>
    !r.replied_at && Date.now() - new Date(r.created_at) < (S.replyWindow || 15) * 60000;

  function replyLine(r) {
    if (!r.replied_at) return "";
    const text = r.reply_kind === "message" ? `« ${esc(r.reply_message)} »` : REPLY_TEXT[r.reply_kind];
    return `<div class="reply-line ${r.reply_kind}">${icons.reply}<span>Vous : ${text}</span></div>`;
  }

  /** Une ligne d'historique. `relative` : « Il y a 5 min » ; sinon l'heure seule (vue par jour). */
  function ringItem(r, many, relative) {
    const when = relative ? fmtTime(r.created_at)
      : new Date(r.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    const where = many ? `${r.building_name}${r.unit ? " · " + r.unit : ""}` : "";
    return `
      <div class="item ring-item">
        ${relative ? "" : `<span class="ring-time">${esc(when)}</span>`}
        <div class="grow">
          <div class="item-title">${r.message ? `« ${esc(r.message)} »` : "Quelqu'un a sonné"}</div>
          ${relative || where ? `<div class="item-sub">${relative ? esc(when) : ""}${relative && where ? " · " : ""}${esc(where)}</div>` : ""}
          ${replyLine(r)}
        </div>
        ${canReply(r) ? `<button class="btn small ghost" data-reply="${r.id}">Répondre</button>` : ""}
      </div>`;
  }

  function bindRingItems() {
    on(app, "[data-reply]", (b) => replySheet(S.rings.find((x) => x.id === Number(b.dataset.reply))));
  }

  function dayLabel(iso) {
    const d = new Date(iso);
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(new Date()) - day(d)) / 86400000);
    if (diff === 0) return "Aujourd'hui";
    if (diff === 1) return "Hier";
    const label = d.toLocaleDateString("fr-FR", {
      weekday: "long", day: "numeric", month: "long",
      year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    });
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  function renderHistory() {
    const many = S.me.doorbells.length > 1;
    const groups = [];
    for (const r of S.rings) {
      const label = dayLabel(r.created_at);
      if (!groups.length || groups[groups.length - 1].label !== label) groups.push({ label, items: [] });
      groups[groups.length - 1].items.push(r);
    }
    app.innerHTML = `
      <main class="page">
        <div class="topbar"><h1>Historique</h1></div>
        ${groups.length ? groups.map((g) => `
          <section class="day">
            <h2 class="day-label">${esc(g.label)} <span class="muted">· ${g.items.length}</span></h2>
            <div class="list">${g.items.map((r) => ringItem(r, many, false)).join("")}</div>
          </section>`).join("")
        : `<div class="card empty">Personne n'a encore sonné.<br><span class="small">Chaque coup de sonnette apparaîtra ici, avec son message, sa date et son heure.</span></div>`}
        ${S.ringsMore ? `<button class="btn block ghost section" data-more>Afficher plus</button>` : ""}
      </main>
      ${tabbar("historique")}`;
    bindTabbar();
    bindRingItems();
    on(app, "[data-more]", (btn) => busy(btn, async () => {
      const y = window.scrollY;
      await loadMoreRings();
      renderHistory();
      window.scrollTo(0, y);
    }));
  }

  function myDoorbellSheet(d) {
    sheet(`
      <div class="stack">
        <h2>${esc(d.building_name)}</h2>
        <p class="muted">${esc(d.building_address || "")}</p>
        <div class="list">
          <div class="item"><div class="grow"><div class="item-sub">Nom affiché aux visiteurs</div><div class="item-title">${esc(d.label)}</div></div></div>
          ${d.unit ? `<div class="item"><div class="grow"><div class="item-sub">Logement</div><div class="item-title">${esc(d.unit)}</div></div></div>` : ""}
        </div>
        <a class="btn block ghost" href="/b/${esc(d.slug)}" target="_blank" rel="noopener">${icons.eye} Voir la page visiteur</a>
        <button class="btn block danger" data-leave>Quitter cette sonnette</button>
      </div>`, (el, close) => {
      on(el, "[data-leave]", async () => {
        close();
        if (!(await confirmSheet("Quitter cette sonnette ?", "Vous ne recevrez plus les coups de sonnette de cette adresse.", "Quitter", true))) return;
        await busy(null, async () => {
          await api("POST", `/api/me/doorbells/${d.id}/leave`);
          await loadMe();
          render();
          toast("Sonnette quittée");
        });
      });
    });
  }

  // ---------- Immeubles (gestionnaire) ----------

  async function renderBuildings() {
    if (!S.buildings) {
      app.innerHTML = `<main class="page"><div class="topbar"><h1>Immeubles</h1></div></main>${tabbar("immeubles")}`;
      bindTabbar();
      await busy(null, async () => { S.buildings = (await api("GET", "/api/buildings")).buildings; });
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
      </main>
      ${tabbar("immeubles")}`;
    bindTabbar();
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
          const { id } = await api("POST", "/api/buildings", { name, address: f.address, is_my_home: f.kind === "maison" });
          close();
          S.buildings = null;
          if (f.kind === "maison") await loadMe();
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
    await busy(null, async () => { S.detail = await api("GET", `/api/buildings/${id}`); });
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
          <a class="btn accent grow" href="/print/${esc(building.id)}">${icons.print} Affiche QR</a>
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
      </main>
      ${tabbar("immeubles")}`;

    bindTabbar();
    on(app, "[data-back]", () => go("#/immeubles"));
    on(app, "[data-edit]", () => editBuildingSheet(building));
    on(app, "[data-add]", () => addDoorbellSheet(building));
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
          await api("PATCH", `/api/buildings/${b.id}`, f);
          close();
          await reloadDetail();
        });
      });
      on(el, "[data-delete]", async () => {
        close();
        if (!(await confirmSheet("Supprimer ce bâtiment ?", "Toutes ses sonnettes seront supprimées et l'affiche QR ne fonctionnera plus.", "Supprimer", true))) return;
        await busy(null, async () => {
          await api("DELETE", `/api/buildings/${b.id}`);
          S.buildings = null;
          S.detail = null;
          await loadMe();
          go("#/immeubles");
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
          const { id } = await api("POST", `/api/buildings/${b.id}/doorbells`, f);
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
        await api("POST", `/api/doorbells/${d.id}/invite`);
        close();
        await reloadDetail();
        doorbellSheet(S.detail.doorbells.find((x) => x.id === d.id));
      }));
      on(el, "[data-claim]", async () => {
        close();
        if (!(await confirmSheet("Relier à votre compte ?", `Vous recevrez les coups de sonnette de « ${title} ». Votre nom sera affiché aux visiteurs.`, "Relier"))) return;
        await busy(null, async () => {
          await api("POST", `/api/doorbells/${d.id}/claim`);
          await loadMe();
          await reloadDetail();
          toast("Sonnette reliée à votre compte");
          if (S.push !== "on") promptNotifications();
        });
      });
      on(el, "[data-edit]", () => { close(); editDoorbellSheet(d); });
      on(el, "[data-unlink]", async () => {
        close();
        if (!(await confirmSheet("Retirer le résident ?", `${d.resident_name} ne recevra plus les coups de sonnette. Un nouveau code d'invitation sera créé.`, "Retirer", true))) return;
        await busy(null, async () => {
          await api("POST", `/api/doorbells/${d.id}/unlink`);
          await loadMe();
          await reloadDetail();
        });
      });
      on(el, "[data-delete]", async () => {
        close();
        if (!(await confirmSheet("Supprimer la sonnette ?", "Elle disparaîtra de la page visiteur.", "Supprimer", true))) return;
        await busy(null, async () => {
          await api("DELETE", `/api/doorbells/${d.id}`);
          await loadMe();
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
          await api("PATCH", `/api/doorbells/${d.id}`, Object.fromEntries(new FormData(form)));
          close();
          await reloadDetail();
        });
      });
    });
  }

  // ---------- Réglages ----------

  function renderSettings() {
    const { user } = S.me;
    const canToggle = S.push === "on" || S.push === "off";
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

        <section class="section">
          <div class="section-head"><h2>Sonnerie</h2></div>
          <div class="list">
            ${Object.entries(DD.sounds).map(([key, s]) => `
              <label class="item sound-item">
                <input type="radio" name="sound" value="${key}" ${user.sound === key ? "checked" : ""}>
                <div class="grow"><div class="item-title">${esc(s.name)}</div><div class="item-sub">${esc(s.desc)}</div></div>
                <button class="play" type="button" data-play="${key}" aria-label="Écouter ${esc(s.name)}">${icons.play}</button>
              </label>`).join("")}
          </div>
          <p class="tiny muted" style="margin:8px 6px 0">Elle retentit quand DingDong est ouverte. Téléphone verrouillé, c'est le son de notification du téléphone qui joue.</p>
        </section>

        <section class="section">
          <div class="section-head"><h2>Cet appareil</h2></div>
          <div class="list">
            <div class="item">
              <div class="grow"><div class="item-title">Notifications</div><div class="item-sub">${{
                on: "Actives", off: "Désactivées", denied: "Bloquées dans les réglages du téléphone",
                "ios-browser": "Installez d'abord l'app sur l'écran d'accueil", unsupported: "Non prises en charge ici",
              }[S.push]}</div></div>
              ${canToggle ? `<label class="switch"><input type="checkbox" id="push-toggle" ${S.push === "on" ? "checked" : ""} aria-label="Notifications"><span></span></label>` : ""}
            </div>
            ${S.push === "on" ? `<button class="item" data-test><div class="grow item-title">Envoyer une notification de test</div><span class="chev">${icons.chev}</span></button>` : ""}
          </div>
        </section>

        <section class="section">
          <div class="section-head"><h2>Compte</h2></div>
          <div class="list">
            <div class="item">
              <div class="grow"><div class="item-title">Je gère des bâtiments</div><div class="item-sub">Affiche l'onglet Immeubles</div></div>
              <label class="switch"><input type="checkbox" id="manager-toggle" ${user.is_manager ? "checked" : ""} aria-label="Mode gestionnaire"><span></span></label>
            </div>
            <button class="item" data-logout><div class="grow item-title">Se déconnecter</div></button>
            <button class="item" data-delete-account><div class="grow item-title" style="color:var(--danger)">Supprimer mon compte</div></button>
          </div>
        </section>

        <p class="tiny muted center section">DingDong · logiciel libre (licence MIT)</p>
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
        const r = await api("PATCH", "/api/me", Object.fromEntries(new FormData(profile)));
        S.me.user = r.user;
        await loadMe();
        toast("Profil enregistré");
        render();
      });
    });

    on(app, "[data-play]", (btn, e) => { e.preventDefault(); DD.play(btn.dataset.play); });
    on(app, "input[name=sound]", (r) => busy(null, async () => {
      const res = await api("PATCH", "/api/me", { sound: r.value });
      S.me.user = res.user;
      DD.play(r.value);
    }), "change");

    document.getElementById("push-toggle")?.addEventListener("change", (e) => busy(e.target, async () => {
      try {
        if (e.target.checked) await enablePush();
        else await disablePush();
      } finally {
        renderSettings();
      }
    }));
    on(app, "[data-test]", testPush);

    document.getElementById("manager-toggle").addEventListener("change", (e) => busy(e.target, async () => {
      const r = await api("PATCH", "/api/me", { is_manager: e.target.checked });
      S.me.user = r.user;
      renderSettings();
    }));

    on(app, "[data-logout]", (btn) => busy(btn, async () => {
      await disablePush().catch(() => {});
      await api("POST", "/api/auth/logout");
      history.replaceState(null, "", "/app");
      S.authMode = "login";
      logoutLocal();
    }));

    on(app, "[data-delete-account]", () => sheet(`
      <form class="stack" novalidate>
        <h2>Supprimer mon compte ?</h2>
        <p class="muted">Vos sonnettes${user.is_manager ? ", vos bâtiments et leurs affiches" : ""} seront définitivement supprimés. Cette action est irréversible.</p>
        <label class="field"><span>Mot de passe</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
        <button class="btn block" style="background:var(--danger);color:#fff" type="submit">Supprimer définitivement</button>
        <button class="btn block ghost" type="button" data-close>Annuler</button>
      </form>`, (el, close) => {
      const form = el.querySelector("form");
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        busy(form.querySelector("button[type=submit]"), async () => {
          await disablePush().catch(() => {});
          await api("DELETE", "/api/me", { password: form.elements.password.value });
          close();
          history.replaceState(null, "", "/app");
          logoutLocal();
          toast("Compte supprimé");
        });
      });
    }));
  }

  // ---------- Démarrage ----------

  async function boot() {
    const join = location.pathname.match(/^\/join\/([^/?#]+)/);
    const pendingCode = join ? decodeURIComponent(join[1]) : sessionStorage.getItem("dd_invite");
    const ringId = new URLSearchParams(location.search).get("ring");
    if (join || ringId) history.replaceState(null, "", "/app" + location.hash);

    if (pendingCode) {
      sessionStorage.setItem("dd_invite", pendingCode);
      try {
        const { invite } = await api("GET", `/api/invites/${encodeURIComponent(pendingCode)}`);
        S.invite = { code: pendingCode, info: invite };
        S.authMode = "signup";
      } catch (err) {
        sessionStorage.removeItem("dd_invite");
        toast(err.message, true);
      }
    }

    try {
      await loadMe();
    } catch (err) {
      if (err.status !== 401) {
        app.innerHTML = `<main class="page auth"><div class="card empty">${esc(err.message)}<br><br><button class="btn ghost small" data-retry>Réessayer</button></div></main>`;
        on(app, "[data-retry]", () => location.reload());
        return;
      }
    }

    if (!S.me) return render();

    await Promise.all([loadRings(), syncPush()]);
    await render();
    if (S.invite) offerInvite();

    // Ouverture depuis une notification : rejouer l'alerte si elle est récente.
    if (ringId) {
      const r = S.rings.find((x) => String(x.id) === ringId);
      if (r && !r.replied_at && Date.now() - new Date(r.created_at) < 3 * 60000) {
        showRinging({ id: r.id, message: r.message, building: r.building_name, unit: r.unit, at: r.created_at });
      } else if (r && canReply(r)) {
        replySheet(r);
      }
    }
  }

  boot();
})();
