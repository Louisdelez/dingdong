// DingDong — page « Télécharger l'application » (locataire ou admin) : étapes courtes, selon l'appareil.
"use strict";

(() => {
  const { icons, esc } = DD;
  const app = document.getElementById("app");
  const admin = document.body.dataset.app === "admin";
  const A = admin
    ? { name: "DingDong Admin", root: "/admin/", icon: "/icons/admin-512.png", tagline: "Gérez vos immeubles et vos sonnettes." }
    : { name: "DingDong", root: "/app/", icon: "/icons/icon-512.png", tagline: "La sonnette qui sonne dans votre poche." };

  // Ouverte depuis l'app déjà téléchargée : aller directement à l'app.
  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) {
    location.replace(A.root);
    return;
  }

  const ua = navigator.userAgent;
  const isAndroid = /Android/i.test(ua);
  const isIOS = !isAndroid && (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
  const tap = isIOS || isAndroid ? "Touchez" : "Cliquez sur";

  const dots = `<span class="dl-dots">⋮</span>`;
  const step = (ico, html) => `<li><span class="dl-ico">${ico}</span><span>${html}</span></li>`;

  function steps(canPrompt) {
    if (isIOS) {
      return [
        step(icons.iosShare, "Touchez <b>Partager</b>"),
        step(icons.plus, "Touchez <b>Sur l'écran d'accueil</b>"),
        step(icons.check, "Touchez <b>Ajouter</b>"),
      ];
    }
    if (canPrompt) {
      return [
        step(icons.share, `${tap} <b>Télécharger</b>`),
        step(icons.check, `${tap} <b>Installer</b>`),
      ];
    }
    if (isAndroid) {
      return [
        step(dots, "Touchez le <b>menu</b>"),
        step(icons.share, "Touchez <b>Installer l'application</b>"),
        step(icons.check, "Touchez <b>Installer</b>"),
      ];
    }
    return [
      step(icons.share, "Cliquez sur l'icône <b>Installer</b> dans la barre d'adresse"),
      step(icons.check, "Cliquez sur <b>Installer</b>"),
    ];
  }

  let deferred = null;

  function render() {
    app.innerHTML = `
      <main class="page download">
        <img class="download-icon" src="${A.icon}" alt="" width="112" height="112">
        <h1>${esc(A.name)}</h1>
        <p class="muted">${esc(A.tagline)}</p>
        ${deferred ? `<button class="btn block accent download-btn" id="get">Télécharger</button>` : ""}
        <ol class="download-steps">${steps(!!deferred).join("")}</ol>
        <p class="tiny muted">Gratuit</p>
      </main>`;
    document.getElementById("get")?.addEventListener("click", async () => {
      if (!deferred) return;
      deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      render();
    });
  }

  // Chrome et Edge (Android, ordinateur) : téléchargement en un geste.
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
    render();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    app.querySelector(".download-steps").outerHTML =
      `<p class="download-done"><b>C'est téléchargé.</b><br>Ouvrez ${esc(A.name)} depuis vos applications.</p>`;
  });

  render();
})();
