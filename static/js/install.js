// DingDong — page « Télécharger l'application » (DingDong ou DingDong Admin) :
// présentation de l'app, puis la marche à suivre sur iPhone, Android et ordinateur.
"use strict";

(() => {
  const { icons, esc } = DD;
  const app = document.getElementById("app");
  const admin = document.body.dataset.app === "admin";
  const A = admin
    ? {
        name: "DingDong Admin",
        root: "/admin/",
        icon: "/icons/admin-512.png",
        apk: "dingdong-admin.apk",
        pitch: "Gérez vos immeubles, vos sonnettes et vos résidents depuis votre téléphone ou votre ordinateur.",
      }
    : {
        name: "DingDong",
        root: "/app/",
        icon: "/icons/icon-512.png",
        apk: "dingdong.apk",
        pitch: "Recevez une notification dès qu'on sonne à votre porte et répondez au visiteur en un geste.",
      };

  // Ouverte depuis l'app déjà téléchargée : aller directement à l'app.
  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) {
    location.replace(A.root);
    return;
  }

  // Toujours la dernière version publiée sur GitHub.
  const APK = "https://github.com/Louisdelez/dingdong/releases/latest/download/";
  const logo = { apple: icons.apple, android: icons.android, desktop: icons.desktop };

  const ua = navigator.userAgent;
  const isAndroid = /Android/i.test(ua);
  const isIOS = !isAndroid && (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
  const current = isIOS ? "ios" : isAndroid ? "android" : "desktop";
  const share = `<span class="inline-ico">${icons.iosShare}</span>`;

  const platforms = {
    ios: {
      logo: logo.apple,
      title: "iPhone et iPad",
      steps: [
        "Ouvrez cette page dans <b>Safari</b>.",
        `Touchez <b>Partager</b> ${share}, dans le menu en bas de Safari.`,
        "Choisissez <b>Sur l'écran d'accueil</b> (sous <b>En voir plus</b>), puis <b>Ajouter</b>.",
      ],
      demo: { src: "/img/installer-iphone.gif", width: 320, height: 695, alt: "Démonstration sur iPhone : menu de Safari, Partager, Sur l'écran d'accueil, Ajouter" },
      note: "Apple ne permet pas le téléchargement en un clic : il faut passer par Safari.",
    },
    android: {
      logo: logo.android,
      title: "Android",
      // Au choix : l'app Android native (APK) ou l'app web (PWA).
      choices: [
        {
          title: "App Android (APK)",
          action: `<a class="btn block accent" href="${APK}${A.apk}">Télécharger l'APK</a>`,
          steps: ["Ouvrez le fichier téléchargé.", "Autorisez l'installation si Android le demande, puis touchez <b>Installer</b>."],
        },
        {
          title: "App web (PWA)",
          action: isAndroid ? `<button class="btn block ghost" data-install>Installer l'app web</button>` : "",
          steps: ["Ouvrez cette page dans <b>Chrome</b>.", "Touchez le menu <b>⋮</b>, puis <b>Installer l'application</b>."],
        },
      ],
    },
    desktop: {
      logo: logo.desktop,
      title: "Ordinateur",
      steps: [
        "Ouvrez cette page dans <b>Chrome</b> ou <b>Edge</b>.",
        "Cliquez sur <b>Télécharger</b> en haut de cette page, ou sur l'icône d'installation dans la barre d'adresse.",
        `Confirmez avec <b>Installer</b> : ${esc(A.name)} s'ouvre dans sa propre fenêtre.`,
      ],
    },
  };

  // Plateforme mise en avant : celle choisie dans le bandeau (#ios, #android, #desktop), sinon l'appareil utilisé.
  const chosen = location.hash.slice(1);
  const focus = ["ios", "android", "desktop"].includes(chosen) ? chosen : current;
  const order = [focus, ...["ios", "android", "desktop"].filter((k) => k !== focus)];

  const list = (steps) => `<ol class="dl-steps">${steps.map((s) => `<li>${s}</li>`).join("")}</ol>`;
  const choice = (c) => `<div class="dl-choice"><h3>${c.title}</h3>${c.action}${list(c.steps)}</div>`;

  const card = (key) => {
    const p = platforms[key];
    const mine = key === current;
    return `
      <section class="dl-card ${key === focus ? "mine" : ""}" id="dl-${key}">
        <div class="dl-card-head">
          <span class="dl-logo dl-logo-${key}">${p.logo}</span>
          <h2>${p.title}</h2>
          ${mine ? `<span class="chip ok">Votre appareil</span>` : ""}
        </div>
        ${p.choices ? p.choices.map(choice).join("") : list(p.steps)}
        ${p.demo ? `<figure class="dl-demo"><img src="${p.demo.src}" width="${p.demo.width}" height="${p.demo.height}" alt="${esc(p.demo.alt)}" loading="lazy" decoding="async"></figure>` : ""}
        ${p.note ? `<p class="tiny muted">${esc(p.note)}</p>` : ""}
      </section>`;
  };

  app.innerHTML = `
    <main class="download">
      <a class="dl-back" href="${A.root}">${icons.back} ${esc(A.name)}</a>

      <section class="dl-hero">
        <img src="${A.icon}" alt="" width="88" height="88">
        <div class="dl-hero-text">
          <h1>Télécharger ${esc(A.name)}</h1>
          <p class="muted">${esc(A.pitch)}</p>
          ${UI.platformBadges("#")}
          <button class="btn accent dl-get" id="get">${icons.share} Télécharger</button>
        </div>
      </section>

      <p class="dl-notice">${esc(A.name)} n'est pas sur l'App Store ni sur le Play Store : elle se télécharge gratuitement depuis cette page.</p>

      <div class="dl-grid">${order.map(card).join("")}</div>

      <p class="tiny muted center dl-after">Une fois téléchargée, ouvrez ${esc(A.name)} depuis son icône${admin ? "" : " et activez les notifications"}.</p>
    </main>`;

  const highlight = (key) => {
    const el = document.getElementById(`dl-${key}`);
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
  };
  app.querySelectorAll(".dl-badge").forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      history.replaceState(null, "", a.getAttribute("href"));
      highlight(a.dataset.platform);
    }),
  );
  // Arrivée depuis le bandeau d'une app : aller à la plateforme choisie.
  if (focus === chosen) setTimeout(() => highlight(focus), 150);

  // Chrome et Edge sur ordinateur : téléchargement en un clic.
  // Sur Android, le bouton mène au choix entre APK et app web ; sur iPhone, à la marche à suivre.
  let deferred = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
  });
  const install = async () => {
    if (!deferred) return highlight(current);
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
  };
  document.getElementById("get").addEventListener("click", () => (isAndroid ? highlight("android") : install()));
  app.querySelector("[data-install]")?.addEventListener("click", install);
  window.addEventListener("appinstalled", () => {
    DD.toast(`${A.name} est téléchargée. Ouvrez-la depuis son icône.`);
  });
})();
