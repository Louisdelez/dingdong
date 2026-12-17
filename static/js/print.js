// DingDong — affiche A4 à imprimer et plastifier.
// L'affiche est dessinée en A4 à 300 ppp : aperçu à l'échelle de l'écran, impression directe,
// et PDF A4 à partager (menu Partager du téléphone : Imprimer, Fichiers, AirDrop, e-mail…).
"use strict";

(async () => {
  const { icons, esc, api } = DD;
  const $ = (id) => document.getElementById(id);
  const id = location.pathname.split("/").filter(Boolean).pop();
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // App installée sur iPhone : window.print() n'y fait rien, l'impression passe par le menu Partager.
  const iosApp = ios && navigator.standalone === true;

  $("back").innerHTML = icons.back;
  $("back").href = `/admin/#/immeubles/${encodeURIComponent(id)}`;
  $("print").innerHTML = `${icons.print}<span>Imprimer</span>`;
  $("share").innerHTML = `${ios ? icons.iosShare : icons.share}<span>Partager</span>`;

  let pdf = null; // File PDF, prêt avant le clic (le partage doit partir directement du geste)
  const canShareFiles = () => !!(pdf && navigator.canShare && navigator.canShare({ files: [pdf] }));

  function setStatus(text, error = false) {
    $("paper").innerHTML = `<p class="muted pp-status${error ? " error" : ""}">${esc(text)}</p>`;
  }

  function download(file) {
    const url = URL.createObjectURL(file);
    const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function share() {
    if (!pdf) return;
    if (canShareFiles()) {
      try {
        await navigator.share({ files: [pdf] });
      } catch (err) {
        if (err.name !== "AbortError") download(pdf);
      }
    } else {
      download(pdf);
    }
  }

  $("share").addEventListener("click", share);
  $("print").addEventListener("click", () => (iosApp ? share() : window.print()));

  try {
    const { building } = await api("GET", `/api/admin/buildings/${encodeURIComponent(id)}`);
    const res = await fetch(`/api/admin/buildings/${encodeURIComponent(id)}/qr.svg`, { credentials: "same-origin" });
    if (!res.ok) throw new Error("QR code indisponible.");
    const qr = parseQr(await res.text());
    document.title = `Affiche · ${building.name}`;
    $("building-name").textContent = building.name;

    const canvas = drawPoster(building, qr);
    const png = await toBlob(canvas, "image/png");
    const img = new Image();
    img.alt = `Affiche « Sonnez ici » de ${building.name}`;
    img.src = URL.createObjectURL(png);
    await img.decode().catch(() => {});
    $("paper").replaceChildren(img);

    const jpeg = new Uint8Array(await (await toBlob(canvas, "image/jpeg", 0.92)).arrayBuffer());
    const title = `Affiche DingDong - ${building.name}`;
    pdf = new File([pdfFromJpeg(jpeg, canvas.width, canvas.height, title)], `${safeName(title)}.pdf`, {
      type: "application/pdf",
    });
    canvas.width = canvas.height = 1; // libère la mémoire (iPhone)

    if (!canShareFiles()) $("share").innerHTML = `${icons.share}<span>Télécharger le PDF</span>`;
    $("share").disabled = false;
    $("print").disabled = false;
  } catch (err) {
    if (err.status === 401 || err.status === 403) return void (location.href = "/admin/");
    setStatus(err.message || "Impossible de préparer l'affiche.", true);
  }
})();

// ---------- Dessin de l'affiche (A4, 300 ppp) ----------

const A4 = { w: 210, h: 297 }; // mm
const PX = 300 / 25.4; // pixels par mm à 300 ppp
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const YELLOW = "#ffc21a";
const BELL = [
  "M12 2.5a6.5 6.5 0 0 0-6.5 6.5v3.7l-1.6 2.6A1.2 1.2 0 0 0 4.9 17h14.2a1.2 1.2 0 0 0 1-1.7l-1.6-2.6V9A6.5 6.5 0 0 0 12 2.5Z",
  "M9.2 18.5a2.9 2.9 0 0 0 5.6 0Z",
];

/** QR code SVG (généré par notre serveur) → chemins à dessiner sur le canevas. */
function parseQr(text) {
  const svg = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
  const vb = (svg.getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
  const size = vb.length === 4 && vb[2] > 0 ? vb[2] : parseFloat(svg.getAttribute("width")) || 1;
  const paths = [...svg.querySelectorAll("path")].map((p) => ({
    d: p.getAttribute("d") || "",
    fill: p.getAttribute("fill") || "#111111",
  }));
  return { size, paths };
}

function drawPoster(building, qr) {
  const m = (mm) => mm * PX;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(m(A4.w));
  canvas.height = Math.round(m(A4.h));
  const g = canvas.getContext("2d");
  const font = (weight, mm) => `${weight} ${m(mm).toFixed(1)}px ${FONT}`;
  const margin = 20;
  const inner = A4.w - 2 * margin;

  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.textBaseline = "alphabetic";

  // --- En-tête : marque, « Sonnez ici », nom et adresse ---
  let y = 22;
  g.font = font(800, 5.8);
  const brandW = g.measureText("DingDong").width / PX;
  const mark = 10.6;
  const gap = 2.6;
  const bx = (A4.w - (mark + gap + brandW)) / 2;
  g.fillStyle = YELLOW;
  roundRect(g, m(bx), m(y), m(mark), m(mark), m(3.2));
  g.fill();
  g.save();
  g.translate(m(bx + mark / 2 - 3.2), m(y + mark / 2 - 3.2));
  g.scale(m(6.4) / 24, m(6.4) / 24);
  g.fillStyle = "#111";
  for (const d of BELL) g.fill(new Path2D(d));
  g.restore();
  g.textAlign = "left";
  g.fillStyle = "#111";
  g.fillText("DingDong", m(bx + mark + gap), m(y + mark / 2 + 2.05));
  y += mark;

  g.textAlign = "center";
  const cx = m(A4.w / 2);
  y += 14 + 12.6;
  g.font = font(850, 17);
  g.fillText("Sonnez ici", cx, m(y));
  y += 3;

  const name = fitLines(g, building.name, 650, 6.9, inner, 2, 4.8);
  g.fillStyle = "#444";
  g.font = font(650, name.size);
  y += 5;
  for (const line of name.lines) {
    y += name.size * 0.95;
    g.fillText(line, cx, m(y));
    y += name.size * 0.25;
  }

  if (building.address) {
    const addr = fitLines(g, building.address, 500, 5, inner, 2, 4);
    g.fillStyle = "#666";
    g.font = font(500, addr.size);
    y += 1;
    for (const line of addr.lines) {
      y += addr.size * 0.98;
      g.fillText(line, cx, m(y));
      y += addr.size * 0.27;
    }
  }
  const headerBottom = y;

  // --- Pied de page (placé depuis le bas) ---
  const footSize = 3.7;
  const footLead = 5;
  const foot = wrap(
    g,
    "Aucune application à installer · un message facultatif peut accompagner votre coup de sonnette",
    font(500, footSize),
    inner,
  );
  const footTop = A4.h - 16 - (foot.length - 1) * footLead - footSize;
  g.fillStyle = "#777";
  g.font = font(500, footSize);
  foot.forEach((line, i) => g.fillText(line, cx, m(footTop + footSize + i * footLead)));

  // --- Étapes 1-2-3 ---
  const steps = ["Scannez avec l'appareil photo", "Choisissez la personne", "Appuyez sur la sonnette"];
  const colGap = 8;
  const colW = (inner - 2 * colGap) / 3;
  const stepSize = 4.5;
  const stepLead = 5.85;
  const dot = 12;
  const stepLines = steps.map((s) => wrap(g, s, font(600, stepSize), colW));
  const maxLines = Math.max(...stepLines.map((l) => l.length));
  const stepsTop = footTop - 9 - (dot + 3.5 + maxLines * stepLead);
  stepLines.forEach((lines, i) => {
    const sx = margin + colW / 2 + i * (colW + colGap);
    g.fillStyle = YELLOW;
    g.beginPath();
    g.arc(m(sx), m(stepsTop + dot / 2), m(dot / 2), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#111";
    g.font = font(800, 5.3);
    g.fillText(String(i + 1), m(sx), m(stepsTop + dot / 2 + 1.9));
    g.font = font(600, stepSize);
    lines.forEach((line, j) => g.fillText(line, m(sx), m(stepsTop + dot + 3.5 + stepSize * 0.8 + j * stepLead)));
  });

  // --- QR code : le plus grand possible entre l'en-tête et les étapes ---
  const zoneTop = headerBottom + 9;
  const zoneBottom = stepsTop - 9;
  const box = Math.max(70, Math.min(123, zoneBottom - zoneTop));
  const pad = box * (9 / 123);
  const qx = (A4.w - box) / 2;
  const qy = zoneTop + (zoneBottom - zoneTop - box) / 2;
  g.lineWidth = m(0.8);
  g.strokeStyle = "#111";
  roundRect(g, m(qx), m(qy), m(box), m(box), m(10 * (box / 123)));
  g.stroke();
  const code = box - 2 * pad;
  g.save();
  g.translate(m(qx + pad), m(qy + pad));
  g.scale(m(code) / qr.size, m(code) / qr.size);
  for (const p of qr.paths) {
    g.fillStyle = p.fill;
    g.fill(new Path2D(p.d));
  }
  g.restore();

  return canvas;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Coupe un texte en lignes de largeur maximale `maxMm` (mesurée avec la police donnée). */
function wrap(g, text, font, maxMm) {
  g.font = font;
  const max = maxMm * PX;
  const lines = [];
  let line = "";
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const test = line ? `${line} ${word}` : word;
    if (line && g.measureText(test).width > max) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Texte sur `maxLines` lignes au plus : réduit la taille si besoin, puis coupe avec « … ». */
function fitLines(g, text, weight, size, maxMm, maxLines, minSize) {
  const fontOf = (s) => `${weight} ${(s * PX).toFixed(1)}px ${FONT}`;
  for (let s = size; s >= minSize; s *= 0.94) {
    const lines = wrap(g, text, fontOf(s), maxMm);
    if (lines.length <= maxLines && lines.every((l) => g.measureText(l).width <= maxMm * PX)) return { size: s, lines };
  }
  const lines = wrap(g, text, fontOf(minSize), maxMm).slice(0, maxLines);
  let last = lines[lines.length - 1] || "";
  while (last.length > 1 && g.measureText(`${last}…`).width > maxMm * PX) last = last.slice(0, -1);
  lines[lines.length - 1] = `${last.trimEnd()}…`;
  return { size: minSize, lines };
}

function toBlob(canvas, type, quality) {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Impossible de préparer l'affiche."))), type, quality),
  );
}

function safeName(s) {
  return s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

// ---------- PDF A4 d'une page (image JPEG pleine page) ----------

function pdfFromJpeg(jpeg, width, height, title) {
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [];
  let length = 0;
  const add = (x) => {
    const bytes = typeof x === "string" ? enc.encode(x) : x;
    parts.push(bytes);
    length += bytes.length;
  };
  const obj = (n, body) => {
    offsets[n] = length;
    add(`${n} 0 obj\n`);
    body();
    add("\nendobj\n");
  };
  // Titre en UTF-16BE (accents) : <FEFF…>
  const pdfText = (s) => {
    let hex = "";
    for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, "0");
    return `<FEFF${hex.toUpperCase()}>`;
  };

  const pw = 595.28; // A4 en points
  const ph = 841.89;
  const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
  add("%PDF-1.4\n%âãÏÓ\n");
  obj(1, () => add("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => add("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"));
  obj(3, () =>
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
    ),
  );
  obj(4, () => {
    add(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    );
    add(jpeg);
    add("\nendstream");
  });
  obj(5, () => add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
  obj(6, () => add(`<< /Title ${pdfText(title)} /Producer (DingDong) >>`));
  const xref = length;
  add(`xref\n0 7\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
  add(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
