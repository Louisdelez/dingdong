// DingDong — page visiteur : choisir la personne et sonner.
"use strict";

(() => {
  const { icons, esc, api, toast } = DD;
  const root = document.getElementById("root");
  const composer = document.getElementById("composer");
  const input = document.getElementById("message");
  const count = document.getElementById("count");
  const slug = decodeURIComponent(location.pathname.split("/").filter(Boolean)[1] || "");
  let data;

  DD.unlockOnGesture();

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
          <p class="muted small" id="solo-hint">Appuyez sur la sonnette</p>
        </section>`;
    } else {
      const search = doorbells.length > 6
        ? `<input class="input" id="search" type="search" placeholder="Rechercher un nom" aria-label="Rechercher un nom" autocomplete="off">`
        : "";
      root.innerHTML = `${header(building)}
        ${search}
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

    root.querySelectorAll(".bell").forEach((btn) => btn.addEventListener("click", () => ring(btn)));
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
      await api("POST", `/api/public/b/${encodeURIComponent(slug)}/ring`, {
        doorbell_id: btn.dataset.id,
        message: input.value.trim(),
      });
      btn.classList.add("rung");
      btn.innerHTML = icons.check;
      input.value = "";
      input.dispatchEvent(new Event("input"));
      input.blur();
      const hint = document.getElementById("solo-hint");
      if (hint) hint.textContent = "C'est sonné ! Patientez un instant.";
      toast(`C'est sonné chez ${doorbell.label}.`);
      setTimeout(() => {
        btn.classList.remove("rung", "ringing-anim");
        btn.innerHTML = icons.bell;
        btn.disabled = false;
        if (hint) hint.textContent = "Appuyez sur la sonnette";
      }, 6000);
    } catch (err) {
      DD.stop();
      btn.disabled = false;
      btn.classList.remove("ringing-anim");
      toast(err.message, true);
    }
  }

  async function load() {
    try {
      data = await api("GET", `/api/public/b/${encodeURIComponent(slug)}`);
      render();
    } catch (err) {
      root.innerHTML = `
        <header class="visitor-head"><div class="brand"><span class="brand-mark">${icons.bell}</span>DingDong</div></header>
        <div class="card empty">${err.status === 404 ? "Cette sonnette n'existe pas ou n'est plus active." : esc(err.message)}</div>`;
    }
  }

  load();
})();
