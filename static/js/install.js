// DingDong — page « Installer l'app » (locataire ou admin) : étapes selon l'appareil.
"use strict";

(() => {
  const { icons, esc } = DD;
  const app = document.getElementById("app");
  const admin = document.body.dataset.app === "admin";
  const A = admin
    ? {
        name: "DingDong Admin",
        root: "/admin/",
        icon: "/icons/admin-192.png",
        pitch: "Vos immeubles et vos sonnettes en un geste : l'app s'ouvre en plein écran, sans la barre du navigateur.",
        after: "Ouvrez ensuite DingDong Admin depuis son icône et connectez-vous.",
      }
    : {
        name: "DingDong",
        root: "/app/",
        icon: "/icons/icon-192.png",
        pitch: "DingDong s'ouvre en plein écran, comme une app, et vous prévient quand on sonne à votre porte.",
        after: "Ouvrez ensuite DingDong depuis son icône, connectez-vous et activez les notifications.",
        ios: "Sur iPhone, les notifications ne fonctionnent que depuis l'app installée.",
      };

  // Déjà lancée depuis l'écran d'accueil : aller directement à l'app.
  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) {
    location.replace(A.root);
    return;
  }

  const ua = navigator.userAgent;
  const isAndroid = /Android/i.test(ua);
  const isIOS = !isAndroid && (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
  const platform = isAndroid ? "android" : isIOS ? "ios" : "desktop";

  const short = admin ? "DingDong Admin" : "DingDong";
  const guides = {
    ios: {
      title: "iPhone et iPad",
      steps: [
        "Ouvrez cette page dans <b>Safari</b>.",
        `Touchez <b>Partager</b> <span class="inline-ico">${icons.iosShare}</span> en bas de l'écran.`,
        "Choisissez <b>Sur l'écran d'accueil</b>, puis <b>Ajouter</b>.",
      ],
      note: A.ios,
    },
    android: {
      title: "Android",
      steps: [
        "Ouvrez cette page dans <b>Chrome</b>.",
        "Touchez <b>Installer</b> ci-dessus, ou le menu <b>⋮</b> puis <b>Installer l'application</b>.",
        "Confirmez avec <b>Installer</b>.",
      ],
    },
    desktop: {
      title: "Ordinateur",
      steps: [
        "Ouvrez cette page dans <b>Chrome</b> ou <b>Edge</b>.",
        "Cliquez sur <b>Installer</b> ci-dessus, ou sur l'icône d'installation dans la barre d'adresse.",
        `${esc(short)} s'ouvre dans sa propre fenêtre.`,
      ],
    },
  };

  const guide = (key) => {
    const g = guides[key];
    return `<ol class="steps install-steps">${g.steps.map((s) => `<li>${s}</li>`).join("")}</ol>
      ${g.note ? `<p class="tiny muted">${esc(g.note)}</p>` : ""}`;
  };

  const others = Object.keys(guides).filter((k) => k !== platform);

  app.innerHTML = `
    <main class="page install">
      <div class="topbar"><a class="icon-btn" href="${A.root}" aria-label="Retour">${icons.back}</a></div>
      <section class="card install-hero">
        <img src="${A.icon}" alt="" width="64" height="64">
        <h1>${esc(A.name)} sur votre écran d'accueil</h1>
        <p class="muted">${esc(A.pitch)} Gratuit, sans store, toujours à jour.</p>
        <button class="btn block accent hidden" id="install">Installer</button>
      </section>

      <section class="section">
        <div class="section-head"><h2>${guides[platform].title}</h2></div>
        <div class="card">${guide(platform)}</div>
        <p class="tiny muted install-after">${esc(A.after)}</p>
      </section>

      <section class="section">
        ${others.map((k) => `
          <details class="card install-other">
            <summary>${guides[k].title}<span class="chev">${icons.chev}</span></summary>
            ${guide(k)}
          </details>`).join("")}
      </section>

      <p class="tiny muted center section">${esc(short)} n'est pas sur l'App Store ni sur le Play Store : elle s'installe depuis cette page.</p>
    </main>`;

  // Chrome, Edge (Android et ordinateur) : installation en un geste.
  const btn = document.getElementById("install");
  let deferred = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
    btn.classList.remove("hidden");
  });
  btn.addEventListener("click", async () => {
    if (!deferred) return;
    deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null;
    btn.classList.add("hidden");
    if (outcome === "accepted") DD.toast(`${short} est installée`);
  });
  window.addEventListener("appinstalled", () => btn.classList.add("hidden"));
})();
