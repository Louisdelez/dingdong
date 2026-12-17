// DingDong — affiche A4 à imprimer et plastifier.
"use strict";

(async () => {
  const { icons, esc, api } = DD;
  const poster = document.getElementById("poster");
  const id = location.pathname.split("/").filter(Boolean).pop();
  document.getElementById("back").href = `/admin/#/immeubles/${encodeURIComponent(id)}`;
  document.getElementById("print").addEventListener("click", () => window.print());

  try {
    const { building } = await api("GET", `/api/admin/buildings/${encodeURIComponent(id)}`);
    const res = await fetch(`/api/admin/buildings/${encodeURIComponent(id)}/qr.svg`, { credentials: "same-origin" });
    if (!res.ok) throw new Error("QR code indisponible.");
    const qr = await res.text();
    document.title = `Affiche · ${building.name}`;
    poster.innerHTML = `
      <div class="p-brand"><span class="brand-mark">${icons.bell}</span>DingDong</div>
      <h1 class="p-title">Sonnez ici</h1>
      <p class="p-building">${esc(building.name)}</p>
      ${building.address ? `<p class="p-address">${esc(building.address)}</p>` : ""}
      <div class="p-qr" id="qr"></div>
      <div class="p-steps">
        <div class="p-step"><b>1</b><span>Scannez avec l'appareil photo</span></div>
        <div class="p-step"><b>2</b><span>Choisissez la personne</span></div>
        <div class="p-step"><b>3</b><span>Appuyez sur la sonnette</span></div>
      </div>
      <p class="p-foot">Aucune application à installer · un message facultatif peut accompagner votre coup de sonnette</p>`;
    // Le SVG vient de notre propre serveur (généré en Rust) : insertion sûre.
    const doc = new DOMParser().parseFromString(qr, "image/svg+xml");
    const svg = doc.documentElement;
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    document.getElementById("qr").append(document.importNode(svg, true));
  } catch (err) {
    if (err.status === 401 || err.status === 403) location.href = "/admin/";
    poster.innerHTML = `<p class="error">${esc(err.message)}</p>`;
  }
})();
