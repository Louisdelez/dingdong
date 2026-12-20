// DingDong — application d'utilisation : recevoir les coups de sonnette et y répondre.
"use strict";

(() => {
  const { icons, esc, api, toast } = DD;
  const { on, fmtCode, fullName, initials, fmtTime, copy, sheet, confirmSheet } = UI;
  const app = document.getElementById("app");

  const S = {
    me: null,
    rings: [],
    push: "off",
    authMode: "login",
    invite: null, // { code, info }
  };

  DD.unlockOnGesture();

  // ---------- Outils ----------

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

  // ---------- Notifications push ----------

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const installed = isStandalone();
  const pushSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const swReady = "serviceWorker" in navigator
    ? navigator.serviceWorker.register("/sw.js", { scope: "/app/" }).then(whenActive).catch(() => null)
    : Promise.resolve(null);

  // `serviceWorker.ready` n'aboutit jamais sur /join/…, hors de la portée /app/ : on attend le worker lui-même.
  function whenActive(reg) {
    if (reg.active) return reg;
    const worker = reg.installing || reg.waiting;
    return new Promise((resolve) => worker.addEventListener("statechange", () => {
      if (worker.state === "activated") resolve(reg);
      else if (worker.state === "redundant") resolve(null);
    }));
  }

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

  /** Réponse vocale : lue sur la page du visiteur si elle est restée ouverte, jamais conservée. */
  async function sendVoice(id, audio) {
    await api("POST", `/api/me/rings/${id}/voice`, audio);
    const r = S.rings.find((x) => x.id === id);
    if (r) Object.assign(r, { reply_kind: "voice", reply_message: null, replied_at: new Date().toISOString() });
    toast("Message vocal envoyé au visiteur");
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
          ${Capture.voiceSupported() ? `<button class="call-btn speak" type="button" data-speak>
            <span class="circle">${icons.mic}</span><span>Message vocal</span>
          </button>` : ""}
          <button class="call-btn accept" type="button" data-kind="arriving">
            <span class="circle">${icons.check}</span><span>J'arrive</span>
          </button>
        </div>
      </div>`;
  }

  /** `onbusy` : le résident compose sa réponse, l'alerte ne doit plus se fermer seule. */
  function bindReplyForm(root, id, done, onbusy) {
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
    input.addEventListener("focus", () => onbusy?.());

    const speak = root.querySelector("[data-speak]");
    let unsent = null; // enregistré mais pas parti (réseau coupé) : un appui le renvoie
    const answer = async (held) => {
      onbusy?.();
      unsent ||= (await Capture.talk({ title: "Votre réponse", held })).audio;
      if (!unsent) return;
      await busy(speak, async () => {
        await sendVoice(id, unsent);
        unsent = null;
        done();
      });
      if (unsent) speak.lastElementChild.textContent = "Renvoyer";
    };
    if (speak) Capture.bindHold(speak, { tap: () => answer(), hold: (point) => answer(point) });
  }

  // ---------- Photo et message vocal du visiteur ----------

  const mediaUrl = (id, kind) => `/api/me/rings/${Number(id)}/${kind}`;

  function mediaHtml(r) {
    if (!r.id || !(r.photo || r.audio)) return "";
    return `<div class="ring-media">
      ${r.photo ? `<button class="ring-photo" type="button" data-photo="${mediaUrl(r.id, "photo")}" aria-label="Agrandir la photo"><img src="${mediaUrl(r.id, "photo")}" alt="Photo du visiteur" loading="lazy"></button>` : ""}
      ${r.audio ? DD.voiceButton(mediaUrl(r.id, "audio")) : ""}
    </div>`;
  }

  document.addEventListener("click", (e) => {
    const photo = e.target.closest("[data-photo]");
    if (photo) {
      const view = document.createElement("button");
      view.className = "photo-view";
      view.setAttribute("aria-label", "Fermer la photo");
      view.innerHTML = `<img src="${esc(photo.dataset.photo)}" alt="Photo du visiteur">`;
      view.addEventListener("click", () => view.remove());
      document.body.append(view);
      view.focus();
    }
  });

  /** Alerte plein écran. `opened` : ouverte depuis la notification, le message vocal part aussitôt. */
  function showRinging(p, opened = false) {
    // Un message vocal s'enregistre : l'alerte attend, pour ne pas sonner dans le micro.
    if (Capture.talking()) return setTimeout(() => showRinging(p, opened), 500);
    const age = p.at ? Date.now() - new Date(p.at) : 0;
    const replyable = p.id && !p.replied_at && age < (S.replyWindow || 15) * 60000;
    document.querySelector(".ringing")?.remove();
    clearTimeout(ringingTimer);
    const el = document.createElement("div");
    el.className = "ringing";
    el.setAttribute("role", "alertdialog");
    el.innerHTML = `
      ${p.photo ? "" : `<span class="bell-big">${icons.bell}</span>`}
      <h1>${age < 3 * 60000 ? "On sonne !" : "On a sonné"}</h1>
      ${p.message ? `<p class="msg">« ${esc(p.message)} »</p>` : ""}
      ${mediaHtml(p)}
      <p>${esc(p.building || "")}${p.unit ? " · " + esc(p.unit) : ""}</p>
      <p class="small">${p.at ? esc(fmtTime(p.at)) : ""}</p>
      ${replyable ? replyForm(true) : ""}
      <button class="link-plain" data-close-ringing>${replyable ? "Fermer sans répondre" : "Fermer"}</button>`;
    document.body.append(el);
    const dismiss = () => {
      DD.stop();
      clearTimeout(ringingTimer);
      el.remove();
      if (S.me && route().name !== "reglages") render();
    };
    el.querySelectorAll("[data-close-ringing]").forEach((b) => b.addEventListener("click", dismiss));
    if (replyable) {
      // Dès que le résident répond, on coupe la sonnerie et on garde l'alerte ouverte.
      bindReplyForm(el, Number(p.id), dismiss, () => { if (!p.audio) DD.stop(); clearTimeout(ringingTimer); });
    }
    ringingTimer = setTimeout(dismiss, 90000);
    const sound = S.me?.user.sound || p.sound;
    const voice = el.querySelector("[data-voice]");
    if (voice && opened) return DD.listen(voice);
    // Avec un message vocal : la sonnerie une seule fois, puis la voix.
    DD.play(sound, voice ? 1 : 3);
    DD.vibrate([400, 150, 400, 150, 800]);
    if (voice) DD.listen(voice, { delay: (DD.sounds[sound] || DD.sounds.classique).duration });
  }

  function replySheet(r) {
    sheet(`
      <div class="stack">
        <h2>Répondre au visiteur</h2>
        <p class="muted">${r.message ? `« ${esc(r.message)} » · ` : ""}${esc(fmtTime(r.created_at))}</p>
        ${mediaHtml(r)}
        ${replyForm()}
      </div>`, (el, close) => bindReplyForm(el, r.id, () => { close(); render(); }));
  }

  navigator.serviceWorker?.addEventListener("message", (e) => {
    const msg = e.data;
    if (msg?.type !== "dingdong") return;
    if (msg.payload?.kind === "ring" && (msg.opened || document.visibilityState === "visible")) showRinging(msg.payload, msg.opened);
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
    if (document.querySelector(".ringing, .sheet-backdrop, .photo-view, .voice.playing")) return;
    if (["accueil", "historique"].includes(route().name)) render();
  }

  function logoutLocal() {
    S.me = null;
    render();
  }

  // ---------- Navigation ----------

  function route() {
    const [name, id] = location.hash.replace(/^#\/?/, "").split("/");
    return { name: name || "accueil", id };
  }
  const go = (hash) => (location.hash === hash ? render() : (location.hash = hash));
  window.addEventListener("hashchange", () => {
    document.querySelectorAll(".sheet-backdrop, .photo-view").forEach((el) => el.remove());
    if (!document.querySelector(".ringing")) DD.stop();
    render();
  });

  function tabbar(active) {
    const tab = (name, label, icon) =>
      `<button data-tab="${name}" class="${active === name ? "on" : ""}" aria-label="${label}">${icon}<span>${label}</span></button>`;
    return `<nav class="tabbar">
      ${tab("accueil", "Accueil", icons.bellLine)}
      ${tab("historique", "Historique", icons.clock)}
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
        ${installed ? "" : `<a class="auth-back" href="/">${icons.back} Accueil</a>`}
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
          <p class="error" id="auth-error" role="alert"></p>
          <button class="btn block accent" type="submit">${signup ? "Créer mon compte" : "Se connecter"}</button>
        </form>
        <p class="small muted center section">Vous gérez une maison ou un immeuble ? <a href="/admin/">DingDong Admin</a></p>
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
          await api("POST", "/api/auth/signup", {
            first_name: f.first_name, last_name: f.last_name, email: f.email, password: f.password,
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
    if (!location.hash) history.replaceState(null, "", "/app/#/accueil");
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
        // Sur iPhone, pas de notifications sans l'app téléchargée : le bandeau reste affiché.
        return banner(false);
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

  const banner = (closable) =>
    UI.downloadBanner({
      name: "DingDong",
      root: "/app/",
      icon: "/icons/icon-192.png",
      tagline: "Une vraie application, sans store",
      closable,
    });

  function renderHome() {
    const { user, doorbells } = S.me;
    const many = doorbells.length > 1;
    app.innerHTML = `
      <main class="page">
        <div class="topbar">
          <div class="grow"><div class="brand"><span class="brand-mark">${icons.bell}</span>DingDong</div></div>
        </div>
        <h1>Bonjour ${esc(user.first_name)}</h1>
        ${S.push === "ios-browser" ? "" : banner(true) && `<div class="section">${banner(true)}</div>`}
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
              <p class="small" style="margin-top:6px">Saisissez le code envoyé par votre gestionnaire.</p>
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
    UI.bindDownloadBanner(app);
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
    const text = r.reply_kind === "message" ? `« ${esc(r.reply_message)} »`
      : r.reply_kind === "voice" ? "Message vocal" : REPLY_TEXT[r.reply_kind];
    return `<div class="reply-line ${r.reply_kind === "voice" ? "" : r.reply_kind}">${icons.reply}<span>Vous : ${text}</span></div>`;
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
          ${mediaHtml(r)}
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
                "ios-browser": "Téléchargez d'abord l'application", unsupported: "Non prises en charge ici",
              }[S.push]}</div></div>
              ${canToggle ? `<label class="switch"><input type="checkbox" id="push-toggle" ${S.push === "on" ? "checked" : ""} aria-label="Notifications"><span></span></label>` : ""}
            </div>
            ${S.push === "on" ? `<button class="item" data-test><div class="grow item-title">Envoyer une notification de test</div><span class="chev">${icons.chev}</span></button>` : ""}
            ${installed ? "" : `<a class="item" href="/app/telecharger"><div class="grow item-title">Télécharger l'application</div><span class="chev">${icons.chev}</span></a>`}
          </div>
        </section>

        <section class="section">
          <div class="section-head"><h2>Compte</h2></div>
          <div class="list">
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

    on(app, "[data-logout]", (btn) => busy(btn, async () => {
      await disablePush().catch(() => {});
      await api("POST", "/api/auth/logout");
      history.replaceState(null, "", "/app/");
      S.authMode = "login";
      logoutLocal();
    }));

    on(app, "[data-delete-account]", () => sheet(`
      <form class="stack" novalidate>
        <h2>Supprimer mon compte ?</h2>
        <p class="muted">Vos sonnettes${user.is_manager ? ", ainsi que vos bâtiments dans DingDong Admin," : ""} seront définitivement supprimées. Cette action est irréversible.</p>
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
          history.replaceState(null, "", "/app/");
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
    const params = new URLSearchParams(location.search);
    const ringId = params.get("ring");
    // Arrivée depuis le site vitrine : ?compte=nouveau (inscription) ou ?compte=connexion.
    const compte = params.get("compte");
    if (compte === "nouveau") S.authMode = "signup";
    if (join || ringId || compte) history.replaceState(null, "", "/app/" + location.hash);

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
      const recent = r && !r.replied_at && Date.now() - new Date(r.created_at) < 3 * 60000;
      if (r && (recent || r.audio || r.photo)) {
        showRinging({ ...r, building: r.building_name, at: r.created_at }, true);
      } else if (r && canReply(r)) {
        replySheet(r);
      }
    }
  }

  boot();
})();
