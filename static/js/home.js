// DingDong — site vitrine : démo à essayer (deux téléphones) et lecture de la vidéo.
"use strict";

(() => {
  const { icons } = DD;
  document.querySelectorAll("[data-icon]").forEach((el) => { el.innerHTML = icons[el.dataset.icon]; });

  // ---------- Vidéo ----------

  const player = document.getElementById("player");
  const video = player.querySelector("video");
  player.querySelector(".player-go").addEventListener("click", () => {
    DD.stop();
    player.classList.add("on");
    video.controls = true;
    video.play().catch(() => {});
    video.focus();
  });

  // ---------- Démo : sonner, répondre, recevoir la réponse ----------

  const demo = document.getElementById("demo");
  const visitor = document.getElementById("demo-visiteur");
  const resident = document.getElementById("demo-resident");
  const hint = document.getElementById("demo-hint");
  const NAMES = [["CL", "Camille Laurent", "3e étage"], ["HM", "Hugo Morel", "Rez"], ["IF", "Inès Faure", "1er étage"], ["LB", "Lucas Bernard", "2e étage"]];
  const clock = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  let timers = [];
  let who = NAMES[0][1];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));

  function step(name, text) {
    demo.dataset.step = name;
    hint.textContent = text;
  }

  visitor.innerHTML = `
    <div class="d-page">
      <div class="visitor-head"><h3>Résidence des Tilleuls</h3><p class="muted">Rue des Tilleuls 12</p></div>
      <div class="list residents">${NAMES.map(([i, name, unit], n) => `
        <div class="item">
          <span class="avatar">${i}</span>
          <div class="grow"><div class="item-title">${name}</div><div class="item-sub">${unit}</div></div>
          <button class="bell ${n ? "" : "first"}" type="button" data-name="${name}" aria-label="Démo : sonner chez ${name}">${icons.bell}</button>
        </div>`).join("")}</div>
    </div>
    <div class="d-foot"></div>`;
  const foot = visitor.querySelector(".d-foot");
  const bells = [...visitor.querySelectorAll(".bell")];

  const calm = (body = "") => { resident.innerHTML = `<div class="d-calm"><span class="d-clock">${clock}</span>${body}</div>`; };

  function reset() {
    timers.forEach(clearTimeout);
    timers = [];
    bells.forEach((b) => { b.disabled = false; b.className = `bell ${b === bells[0] ? "first" : ""}`; b.innerHTML = icons.bell; });
    foot.innerHTML = "";
    calm();
    step("sonner", "Essayez : appuyez sur une sonnette.");
  }

  function ring(btn) {
    who = btn.dataset.name;
    bells.forEach((b) => { b.disabled = true; });
    btn.classList.add("ringing-anim", "rung");
    DD.play("classique");
    DD.vibrate([60]);
    later(() => { btn.innerHTML = icons.check; }, 350);
    foot.innerHTML = `<div class="reply-status"><span class="pulse"></span><div class="grow"><b>En attente de réponse…</b><span>Sonné chez ${who}</span></div></div>`;
    later(() => {
      step("repondre", "Votre téléphone sonne. Répondez.");
      resident.innerHTML = `
        <div class="ringing">
          <div class="bell-big">${icons.bell}</div>
          <p class="d-big">On sonne !</p>
          <p class="msg">« C'est le livreur »</p>
          <p>Résidence des Tilleuls</p>
          <div class="call-actions">
            <button class="call-btn decline" type="button" data-kind="absent"><span class="circle">${icons.close}</span><span>Je ne suis pas là</span></button>
            <button class="call-btn accept" type="button" data-kind="arriving"><span class="circle">${icons.check}</span><span>J'arrive</span></button>
          </div>
        </div>`;
      const phone = resident.closest(".tel");
      phone.classList.add("tel-buzz");
      resident.querySelectorAll("[data-kind]").forEach((b) => b.addEventListener("click", () => reply(b.dataset.kind)));
      later(reset, 45000);
    }, 900);
  }

  function reply(kind) {
    timers.forEach(clearTimeout);
    timers = [];
    DD.stop();
    const yes = kind === "arriving";
    calm(`<span class="d-done ${yes ? "" : "no"}">${yes ? icons.check : icons.close}</span><p>Réponse envoyée</p>`);
    later(() => {
      step("recu", "Le visiteur le sait tout de suite.");
      foot.innerHTML = `<div class="reply-status ${kind}"><span class="ico">${yes ? icons.check : icons.close}</span><div class="grow"><b>${who} ${yes ? "arrive" : "n'est pas là"}</b><span>${yes ? "Merci de patienter un instant." : "Personne ne viendra ouvrir."}</span></div></div>`;
      DD.play("douce");
    }, 650);
    later(reset, 7500);
  }

  bells.forEach((b) => b.addEventListener("click", () => ring(b)));
  reset();
})();
