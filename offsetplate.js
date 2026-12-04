// Offset Wizard — płyta drukarki Bambu (H2D): rozmieszczenie części z podglądu 3D na płytach.
// Każda część to jej obrys z góry (rzut trójkątów narysowany na canvasie), zamieniony na maskę z komórek `c` mm i powiększony o pół odstępu.
// Upychanie: części od największej, każda w kilku obrotach, pozycja o najniższym wierzchu (od lewej), pierwsza płyta, na której się zmieści.
// Podstawy, klosze, litery i plasterki idą na osobne płyty. Strefy „tylko lewa / tylko prawa dysza” są używane tylko na życzenie.
const PL = { open: false, src: null, plates: [], sel: -1, skip: [], busy: false, cache: new Map() };          // sel: -1 = wszystkie płyty na raz
const PL_GRP = [['podstawa', 'Podstawy'], ['klosz', 'Klosze'], ['litera', 'Litery pełne'], ['plaster', 'Plasterki']];
const PL_SPR = 4;   // px na mm w obrazku części
const PL_KEY = 'offsetPlyta';

function plOpt() {
  const g = id => num($(id).value), o = { W: g('pl-w') || 350, D: g('pl-d') || 320, H: g('pl-hz') || 325, L: $('pl-l').checked, R: $('pl-r').checked && !$('pl-l').checked, sz: Math.max(0, g('pl-sz')), gap: Math.max(0, g('pl-gap')), mg: Math.max(0, g('pl-mg')), rot: Number($('pl-rot').value), c: Number($('pl-res').value) || 1, flipK: $('pl-fk').checked, grp: {} };
  PL_GRP.forEach(([k]) => { o.grp[k] = $('pl-g' + k).checked; });
  o.xa = (o.L ? 0 : o.sz) + o.mg; o.xb = o.W - (o.R ? 0 : o.sz) - o.mg; o.ya = o.mg; o.yb = o.D - o.mg;
  return o;
}
function plMsg(t) { const m = $('vpl-msg'); m.textContent = t || ''; m.classList.toggle('hidden', !t); }

// części do rozmieszczenia: wierzchołki wyśrodkowane w XY, dół na z = 0 (opcjonalnie obrócone o 180° wokół X)
function plItems(o) {
  const out = [];
  V3.bodies.forEach(b => {
    if (!o.grp[b.part]) return;
    const st = b.numProp || 3, n = b.pos.length / st, flip = b.part === 'klosz' && o.flipK, xyz = new Float32Array(n * 3);
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let v = 0; v < n; v++) {
      let x = b.pos[v * st], y = b.pos[v * st + 1], z = b.pos[v * st + 2]; if (flip) { y = -y; z = -z; }
      xyz[v * 3] = x; xyz[v * 3 + 1] = y; xyz[v * 3 + 2] = z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    if (!n) return;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (let v = 0; v < n; v++) { xyz[v * 3] -= cx; xyz[v * 3 + 1] -= cy; xyz[v * 3 + 2] -= z0; }
    out.push({ name: b.name, grp: b.part, plType: b.plType, xyz, tri: b.tri, w: x1 - x0, h: y1 - y0, zh: z1 - z0 });
  });
  return out;
}

// obrys części z góry: wszystkie trójkąty o jednakowym obiegu, więc zlewają się w jedną plamę
function plSprite(it) {
  if (it.spr) return it.spr;
  const cv = document.createElement('canvas'), sw = Math.ceil(it.w * PL_SPR) + 4, sh = Math.ceil(it.h * PL_SPR) + 4; cv.width = sw; cv.height = sh;
  const x = cv.getContext('2d'), P = it.xyz, T = it.tri; x.fillStyle = x.strokeStyle = '#000'; x.lineWidth = 1; x.lineJoin = 'round'; x.beginPath();
  for (let t = 0; t < T.length; t += 3) {
    let a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
    const ar = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[a]); if (ar === 0) continue;
    if (ar > 0) { const q = b; b = c; c = q; }
    x.moveTo(sw / 2 + P[a] * PL_SPR, sh / 2 - P[a + 1] * PL_SPR); x.lineTo(sw / 2 + P[b] * PL_SPR, sh / 2 - P[b + 1] * PL_SPR); x.lineTo(sw / 2 + P[c] * PL_SPR, sh / 2 - P[c + 1] * PL_SPR); x.closePath();
  }
  x.fill(); x.stroke();
  return (it.spr = { cv, sw, sh });
}

// maska obrotu `ang` (CCW): komórki zajęte po powiększeniu o d komórek; wiersz 0 = najniższy y; środek maski = środek części
function plMask(it, ang, c, d) {
  const sp = plSprite(it), th = ang * Math.PI / 180, cs = Math.abs(Math.cos(th)), sn = Math.abs(Math.sin(th));
  const mw = Math.ceil(it.w * cs + it.h * sn) / c, mh = Math.ceil(it.w * sn + it.h * cs) / c, W = Math.ceil(mw) + 2 * d + 2, H = Math.ceil(mh) + 2 * d + 2;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.translate(W / 2, H / 2); x.rotate(-th); x.scale(1 / (PL_SPR * c), 1 / (PL_SPR * c)); x.drawImage(sp.cv, -sp.sw / 2, -sp.sh / 2);
  const a = x.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H); let n0 = 0;
  for (let r = 0; r < H; r++) for (let i = 0; i < W; i++) if (a[(r * W + i) * 4 + 3] > 8) { m[(H - 1 - r) * W + i] = 1; n0++; }
  let md = m;
  if (d > 0) {
    md = new Uint8Array(W * H); const off = []; for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) if (dx * dx + dy * dy <= d * d + 0.5) off.push([dx, dy]);
    for (let r = 0; r < H; r++) for (let i = 0; i < W; i++) if (m[r * W + i]) for (const [dx, dy] of off) { const rr = r + dy, ii = i + dx; if (rr >= 0 && rr < H && ii >= 0 && ii < W) md[rr * W + ii] = 1; }
  }
  let r0 = H, r1 = -1, c0 = W, c1 = -1; for (let r = 0; r < H; r++) for (let i = 0; i < W; i++) if (md[r * W + i]) { if (r < r0) r0 = r; if (r > r1) r1 = r; if (i < c0) c0 = i; if (i > c1) c1 = i; }
  if (r1 < 0) { r0 = 0; r1 = H - 1; c0 = 0; c1 = W - 1; }
  const W2 = c1 - c0 + 1, H2 = r1 - r0 + 1, rows = [];
  for (let r = r0; r <= r1; r++) { const ru = []; let s = -1; for (let i = c0; i <= c1 + 1; i++) { const v = i <= c1 && md[r * W + i]; if (v && s < 0) s = i - c0; else if (!v && s >= 0) { ru.push(s, i - c0); s = -1; } } rows.push(ru); }
  return { ang, W: W2, H: H2, rows, area: n0 * c * c, cx: W / 2 - c0, cy: H / 2 - r0 };
}

const plFits = (occ, GW, M, px, py) => {
  for (let r = 0; r < M.H; r++) { const ru = M.rows[r], base = (py + r) * GW + px; for (let k = 0; k < ru.length; k += 2) for (let i = ru[k]; i < ru[k + 1]; i++) if (occ[base + i]) return false; }
  return true;
};
function plBest(occ, GW, GH, masks, stride) {
  let best = null, score = Infinity;
  for (const M of masks) {
    for (let py = 0; py + M.H <= GH; py += stride) {
      if ((py + M.H) * GW >= score) break;
      for (let px = 0; px + M.W <= GW; px += stride) if (plFits(occ, GW, M, px, py)) { const s = (py + M.H) * GW + px; if (s < score) { score = s; best = { M, px, py }; } break; }
    }
  }
  if (!best) return null;
  let { M, px, py } = best;   // dosunięcie na pełną dokładność: w dół i w lewo
  for (let moved = true; moved;) { moved = false; if (py > 0 && plFits(occ, GW, M, px, py - 1)) { py--; moved = true; } else if (px > 0 && plFits(occ, GW, M, px - 1, py)) { px--; moved = true; } }
  return { M, px, py };
}
function plMark(occ, GW, M, px, py) { for (let r = 0; r < M.H; r++) { const ru = M.rows[r], base = (py + r) * GW + px; for (let k = 0; k < ru.length; k += 2) for (let i = ru[k]; i < ru[k + 1]; i++) occ[base + i] = 1; } }

async function plPack() {
  if (PL.busy) return; if (!V3.bodies.length) return toast('Najpierw zbuduj bryły w widoku 3D');
  PL.busy = true; $('pl-go').disabled = true;
  try {
    const o = plOpt(); if (!(o.xb - o.xa > 5) || !(o.yb - o.ya > 5)) throw new Error('za mały obszar płyty (sprawdź strefy i marginesy)');
    const c = o.c, d = Math.floor(o.gap / 2 / c), GW = Math.ceil((o.xb - o.xa) / c) + 2 * d, GH = Math.ceil((o.yb - o.ya) / c) + 2 * d, gx0 = o.xa - d * c, gy0 = o.ya - d * c, stride = Math.max(1, Math.round(2 / c)), plates = [], warn = [], skip = [];
    const items = plItems(o); plMsg('Rozmieszczam…'); await new Promise(r => setTimeout(r, 30));
    const angs = []; if (o.rot > 0) for (let a = 0; a < 360; a += o.rot) angs.push(a); else angs.push(0);
    let done = 0;
    for (const [g, label] of PL_GRP) {
      const list = items.filter(i => i.grp === g).sort((a, b) => b.w * b.h - a.w * a.h || (a.name < b.name ? -1 : 1)); if (!list.length) continue;
      const gp = [];
      for (const it of list) {
        plMsg(`Rozmieszczam: ${label} ${++done}/${items.length}`); await new Promise(r => setTimeout(r, 0));
        if (it.zh > o.H + 0.01) warn.push(`${it.name}: wysokość ${fmt(it.zh, 1)} mm przekracza ${fmt(o.H, 0)} mm`);
        const lock = plLocked(it);          // zaznaczony „bez obrotu” (zielony): kładziony tylko tak, jak leży w projekcie
        let masks = (lock ? [0] : angs).map(a => plMask(it, a, c, d)).filter(M => M.W <= GW && M.H <= GH);
        if (!masks.length && lock) { warn.push(`${it.name}: bez obrotu nie mieści się na płycie (${fmt(it.w, 0)} × ${fmt(it.h, 0)} mm) — pominięta; zdejmij zaznaczenie, żeby program mógł ją obrócić`); skip.push(it.name); continue; }
        if (!masks.length) { const P = []; for (let v = 0; v < it.xyz.length; v += 3) P.push([it.xyz[v], it.xyz[v + 1]]); const f = fitBed(P, o.xb - o.xa, o.yb - o.ya), a = Math.round(f.a * 10) / 10;
          masks = [a, -a, a + 90, 90 - a, a + 180, 180 - a].map(x => plMask(it, (x % 360 + 360) % 360, c, d)).filter(M => M.W <= GW && M.H <= GH); }
        if (!masks.length) { warn.push(`${it.name}: nie mieści się na płycie (${fmt(it.w, 0)} × ${fmt(it.h, 0)} mm) — pominięta`); skip.push(it.name); continue; }
        let put = null, plate = null;
        for (const pl of gp) { put = plBest(pl.occ, GW, GH, masks, stride); if (put) { plate = pl; break; } }
        if (!put) { plate = { grp: g, label, no: gp.length + 1, occ: new Uint8Array(GW * GH), items: [], area: 0 }; gp.push(plate); put = plBest(plate.occ, GW, GH, masks, stride); }
        if (!put) { warn.push(`${it.name}: nie udało się ułożyć`); skip.push(it.name); continue; }
        plMark(plate.occ, GW, put.M, put.px, put.py);
        plate.items.push({ it, ang: put.M.ang, x: gx0 + (put.px + put.M.cx) * c, y: gy0 + (put.py + put.M.cy) * c }); plate.area += put.M.area;
      }
      plates.push(...gp);
    }
    PL.plates = plates; PL.src = V3.bodies; PL.o = o; if (PL.sel >= plates.length) PL.sel = -1; PL.warn = warn; PL.skip = skip; PL.cache.clear();
    const use = (o.xb - o.xa) * (o.yb - o.ya);
    $('pl-report').innerHTML = plates.length ? `<b>${plates.length}</b> płyt, ${plates.reduce((s, p) => s + p.items.length, 0)} części<br>` + PL_GRP.map(([k, l]) => { const ps = plates.filter(p => p.grp === k); return ps.length ? `${l}: ${ps.length} ${ps.length === 1 ? 'płyta' : 'płyt'} (${ps.map(p => Math.round(100 * p.area / use) + '%').join(', ')})` : ''; }).filter(Boolean).join('<br>') + (warn.length ? '<br><span style="color:#c53030">' + warn.join('<br>') + '</span>' : '') : 'Brak części do rozmieszczenia.';
    ['pl-e3', 'pl-es', 'pl-bs'].forEach(id => { $(id).disabled = !plates.length; });
    plMsg(''); plTabs(); plDraw();
  } catch (e) { console.error(e); plMsg('Błąd rozmieszczania: ' + (e && e.message || e)); setTimeout(() => plMsg(''), 5000); }
  PL.busy = false; $('pl-go').disabled = false;
}

function plTabs() {
  const t = $('vpl-tabs'); t.innerHTML = '';
  const add = (i, txt) => { const b = document.createElement('button'); b.className = 'btn' + (i === PL.sel ? ' on' : ''); b.textContent = txt; b.onclick = () => plShow(i); t.appendChild(b); };
  if (PL.plates.length) add(-1, `Wszystkie płyty (${PL.plates.length})`);
  PL.plates.forEach((p, i) => add(i, `${p.label} ${p.no} (${p.items.length})`));
}
function plShow(i) { PL.sel = i; plTabs(); plDraw(); }
// ---------------- elementy „bez obrotu”: klik w element na płycie (2D albo 3D); zapamiętane po nazwie części, zapisują się w komplecie DXF
const PL_LOCK = '#2ee66b';
const plKey = it => it.grp + '|' + it.name;
const plLocked = it => !!(W.noRot && W.noRot[plKey(it)]);
let plLTmr = 0;
function plToggle(it) {
  W.noRot = W.noRot || {}; const k = plKey(it);
  if (W.noRot[k]) delete W.noRot[k]; else W.noRot[k] = 1;
  plDraw(); plRepackSoon();
}
function plUnlockAll() { W.noRot = {}; plDraw(); plRepackSoon(); }
// układanie od nowa chwilę po ostatnim kliknięciu, żeby dało się zaznaczyć kilka elementów pod rząd
function plRepackSoon() { clearTimeout(plLTmr); plLTmr = setTimeout(() => { if (PL.busy) return plRepackSoon(); if (PL.open && V3.bodies.length) plPack(); }, 1500); }
function plLockBar() {
  const el = $('vpl-lock'); if (!el) return;
  const n = Object.keys(W.noRot || {}).length;
  el.innerHTML = n ? `<b><i></i>bez obrotu: ${n}</b> <button type="button" class="btn" id="vpl-unl">✕ wyczyść</button>` : '<span class="hint">klik w element = bez obrotu</span>';
  const b = $('vpl-unl'); if (b) b.onclick = plUnlockAll;
}
// ---------------- układ płyt w widoku: jedna wybrana albo wszystkie w siatce (dopasowanej do kształtu okna)
function plGrid(o) {
  const one = PL.plates[PL.sel];
  if (one || !PL.plates.length) return { cells: [{ p: one || null, i: PL.sel, x: 0, y: 0 }], TW: o.W, TD: o.D, lab: 0, key: 'p' + PL.sel };
  const h = $('vpl-c'), asp = (h.clientWidth || 1) / (h.clientHeight || 1), n = PL.plates.length, gap = o.W * 0.07, lab = o.D * 0.11;
  let best = null;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols), TW = cols * o.W + (cols - 1) * gap, TD = rows * (o.D + lab) + (rows - 1) * gap, s = Math.min(asp / TW, 1 / TD);
    if (!best || s > best.s) best = { cols, rows, TW, TD, s };
  }
  const cells = PL.plates.map((p, i) => ({ p, i, x: (i % best.cols) * (o.W + gap), y: (best.rows - 1 - Math.floor(i / best.cols)) * (o.D + lab + gap) }));
  return { cells, TW: best.TW, TD: best.TD, lab, key: 'all' + best.cols + 'x' + best.rows };
}
const plPct = (p, o) => Math.round(100 * p.area / ((o.xb - o.xa) * (o.yb - o.ya)));
const plLabel = (p, o) => `${p.label} ${p.no} · ${p.items.length} cz. · ${plPct(p, o)}%`;
// element pod punktem płyty (mm): najpierw dokładnie w obrys, potem (np. środek litery) najmniejszy prostokąt, który ten punkt obejmuje
function plHitItem(p, mx, my, loose) {
  if (!p) return null;
  const local = q => { const th = q.ang * Math.PI / 180, dx = mx - q.x, dy = my - q.y; return [dx * Math.cos(th) + dy * Math.sin(th), -dx * Math.sin(th) + dy * Math.cos(th)]; };
  const inBox = p.items.filter(q => { const [u, v] = local(q); return Math.abs(u) <= q.it.w / 2 && Math.abs(v) <= q.it.h / 2; });
  if (loose) return inBox.sort((a, b) => a.it.w * a.it.h - b.it.w * b.it.h)[0] || null;
  for (let i = inBox.length - 1; i >= 0; i--) { const q = inBox[i], [u, v] = local(q), sp = plSprite(q.it), g = sp.cv.getContext('2d'); if (g.getImageData(Math.floor(sp.sw / 2 + u * PL_SPR), Math.floor(sp.sh / 2 - v * PL_SPR), 1, 1).data[3] > 20) return q; }
  return null;
}
const plHex = v => '#' + (Number(v) || 0).toString(16).padStart(6, '0');
function plColor(it) { return it.grp === 'klosz' ? plHex($('b3-ck').value) : it.grp === 'plaster' ? (it.plType === 'K' ? '#3182ce' : it.plType === 'W' ? '#805ad5' : '#dd6b20') : plHex($('b3-cp').value); }
function plPaintSprite(it, col) {
  const sp = plSprite(it), cv = document.createElement('canvas'); cv.width = sp.sw; cv.height = sp.sh; const x = cv.getContext('2d');
  x.drawImage(sp.cv, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, sp.sw, sp.sh); return cv;
}
function plTint(it) {
  const col = plColor(it); if (it.col === col && it.tint) return it.tint;
  it.col = col; return (it.tint = plPaintSprite(it, col));
}
const plTintLock = it => it.tintL || (it.tintL = plPaintSprite(it, PL_LOCK));
// zielona poświata wokół elementu „bez obrotu” (płaski obrazek leżący na płycie w widoku 3D)
function plGlow(it) {
  const pad = 14 * PL_SPR, g = plTintLock(it), cv = document.createElement('canvas'); cv.width = g.width + 2 * pad; cv.height = g.height + 2 * pad;
  const x = cv.getContext('2d'); x.shadowColor = PL_LOCK; x.shadowBlur = pad * 0.8;
  for (let i = 0; i < 4; i++) x.drawImage(g, pad, pad);
  return cv;
}
// tło płyty: siatka co 10 mm, strefy jednej dyszy (zakreskowane, gdy nieużywane), obszar roboczy; X/Y zamieniają mm na piksele
function plPaintBed(x, o, s, X, Y) {
  x.fillStyle = '#4d5359'; x.fillRect(X(0), Y(o.D), o.W * s, o.D * s);
  x.strokeStyle = 'rgba(255,255,255,.13)'; x.lineWidth = 1; x.beginPath();
  for (let v = 0; v <= o.W; v += 10) { x.moveTo(X(v), Y(0)); x.lineTo(X(v), Y(o.D)); } for (let v = 0; v <= o.D; v += 10) { x.moveTo(X(0), Y(v)); x.lineTo(X(o.W), Y(v)); } x.stroke();
  const strip = (x0, x1, used, txt) => {
    x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(X(x0), Y(o.D), (x1 - x0) * s, o.D * s);
    if (!used) { x.save(); x.beginPath(); x.rect(X(x0), Y(o.D), (x1 - x0) * s, o.D * s); x.clip(); x.strokeStyle = 'rgba(229,62,62,.55)'; x.lineWidth = 2; x.beginPath(); for (let k = -o.D; k < o.D + (x1 - x0); k += 12) { x.moveTo(X(x0 + k), Y(0)); x.lineTo(X(x0 + k + o.D), Y(o.D)); } x.stroke(); x.restore(); }
    x.save(); x.translate(X((x0 + x1) / 2), Y(o.D / 2)); x.rotate(-Math.PI / 2); x.fillStyle = 'rgba(255,255,255,.6)'; x.font = '600 ' + Math.max(10, 11 * s / 1.3) + 'px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt + (used ? '' : ' — nieużywana (kliknij, aby użyć)'), 0, 0); x.restore();
  };
  if (o.sz > 0) { strip(0, o.sz, o.L, 'tylko lewa dysza'); strip(o.W - o.sz, o.W, o.R, 'tylko prawa dysza'); }
  x.setLineDash([6, 4]); x.strokeStyle = '#9ae66e'; x.lineWidth = 1.5; x.strokeRect(X(o.xa), Y(o.yb), (o.xb - o.xa) * s, (o.yb - o.ya) * s); x.setLineDash([]);
  x.strokeStyle = '#1a202c'; x.lineWidth = 2; x.strokeRect(X(0), Y(o.D), o.W * s, o.D * s);
  x.fillStyle = '#cbd5e0'; x.font = '12px sans-serif'; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText(`${fmt(o.W, 0)} × ${fmt(o.D, 0)} mm`, X(0) + 4, Y(o.D) + 4);
}
function plInfo() {
  const o = PL.o || plOpt(), p = PL.plates[PL.sel], stale = PL.src && PL.src !== V3.bodies ? ' · bryły się zmieniły — naciśnij „Rozmieść”' : '';
  const skip = PL.skip && PL.skip.length ? ` · poza płytami: ${PL.skip.length} (${PL.skip.slice(0, 3).join(', ')}${PL.skip.length > 3 ? '…' : ''})` : '';
  let t = '';
  if (p) t = `${p.label} ${p.no}/${PL.plates.filter(r => r.grp === p.grp).length} · ${p.items.length} części · zapełnienie ${plPct(p, o)}%`;
  else if (PL.plates.length) t = `${PL.plates.length} płyt · ${PL.plates.reduce((a, r) => a + r.items.length, 0)} części`;
  $('vpl-info').textContent = t ? t + skip + stale : skip;
  $('pl-e1').disabled = !p;
  plLockBar();
}
const plDraw = () => { if (PL.mode === '3d') pl3Build(); else plDraw2D(); plInfo(); };
function plDraw2D() {
  const host = $('vpl-c'), cv = $('vpl-cv'), w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  const dpr = window.devicePixelRatio || 1; cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
  const o = PL.o || plOpt(), G = plGrid(o), pad = G.cells.length > 1 ? 14 : 24, s = Math.min((w - 2 * pad) / G.TW, (h - 2 * pad) / G.TD), ox = (w - G.TW * s) / 2, oy = (h - G.TD * s) / 2;
  PL.lay = { s, ox, oy, G };
  const names = $('vpl-n').checked;
  G.cells.forEach(cl => {
    const X = v => ox + (cl.x + v) * s, Y = v => oy + (G.TD - cl.y - v) * s;
    plPaintBed(x, o, s, X, Y);
    if (G.lab) { x.fillStyle = '#1a202c'; x.font = `700 ${Math.max(10, Math.min(14, G.lab * s * 0.55))}px sans-serif`; x.textAlign = 'left'; x.textBaseline = 'bottom'; x.fillText(plLabel(cl.p, o), X(0), Y(o.D) - 4); }
    if (!cl.p) return;
    cl.p.items.forEach(q => {
      const sp = plSprite(q.it), th = q.ang * Math.PI / 180, lock = plLocked(q.it);
      x.save(); x.translate(X(q.x), Y(q.y)); x.rotate(-th); x.scale(s / PL_SPR, s / PL_SPR); x.globalAlpha = 0.95;
      if (lock) { x.shadowColor = PL_LOCK; x.shadowBlur = 18 * dpr; x.drawImage(plTintLock(q.it), -sp.sw / 2, -sp.sh / 2); x.drawImage(plTintLock(q.it), -sp.sw / 2, -sp.sh / 2); }
      else x.drawImage(plTint(q.it), -sp.sw / 2, -sp.sh / 2);
      x.restore();
      if (names && Math.min(q.it.w, q.it.h) * s > 16) { x.fillStyle = '#1a202c'; x.font = '10px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(q.it.name, X(q.x), Y(q.y)); }
    });
  });
}
// punkt kursora na podglądzie 2D → która płyta i gdzie na niej [mm]
function plAt2D(e) {
  const L = PL.lay; if (!L) return null;
  const o = PL.o || plOpt(), r = $('vpl-cv').getBoundingClientRect(), gx = (e.clientX - r.left - L.ox) / L.s, gy = L.G.TD - (e.clientY - r.top - L.oy) / L.s;
  const cl = L.G.cells.find(c => gx >= c.x && gx <= c.x + o.W && gy >= c.y && gy <= c.y + o.D + L.G.lab);
  return cl ? { cl, mx: gx - cl.x, my: gy - cl.y } : null;
}
// co robi klik w tym miejscu: napis płyty → ta płyta; element → „bez obrotu”; strefa jednej dyszy → włącz / wyłącz
function plTarget2D(e) {
  const a = plAt2D(e); if (!a) return null;
  const o = PL.o || plOpt();
  if (a.my > o.D) return { open: a.cl.i };
  const q = plHitItem(a.cl.p, a.mx, a.my) ; if (q) return { item: q.it };
  const strip = plStripAt(a); if (strip) return { strip };
  const q2 = plHitItem(a.cl.p, a.mx, a.my, true); return q2 ? { item: q2.it } : null;
}
// klik w strefę jednej dyszy na podglądzie 2D włącza ją albo wyłącza i układa od nowa
function plStripAt(a) {
  const o = PL.o || plOpt(); if (!(o.sz > 0) || a.my < 0 || a.my > o.D) return 0;
  return a.mx >= 0 && a.mx <= o.sz ? 'pl-l' : a.mx >= o.W - o.sz && a.mx <= o.W ? 'pl-r' : 0;
}

// ===================== podgląd 3D płyty z orbitą =====================
function pl3Init() {
  if (PL.t) return PL.t; const T = V3.THREE, t = PL.t = { scene: new T.Scene(), cam: new T.OrthographicCamera(-1, 1, 1, -1, -100000, 100000), grp: new T.Group(), view: 'iso' };
  t.scene.background = new T.Color(0xeef1f5); t.scene.add(new T.HemisphereLight(0xffffff, 0x8a93a3, 1.5));
  const sun = new T.DirectionalLight(0xffffff, 1.6); sun.position.set(-1, -2, 3); t.scene.add(sun); const fill = new T.DirectionalLight(0xffffff, 0.5); fill.position.set(2, 1, 1); t.scene.add(fill); t.scene.add(t.grp);
  t.ren = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); t.ren.setPixelRatio(window.devicePixelRatio || 1); t.ren.domElement.style.cssText = 'position:absolute;left:0;top:0'; $('vpl-c').appendChild(t.ren.domElement);
  sterowanie3D(t.ren.domElement, t, () => t.ren.render(t.scene, t.cam));
  // klik (bez przeciągania — przeciąganie obraca widok): element = „bez obrotu”, podpis płyty = tylko ta płyta
  let down = null, hov = 0;
  t.ren.domElement.addEventListener('pointerdown', e => { down = e.button === 0 ? [e.clientX, e.clientY] : null; });
  t.ren.domElement.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) plAct(plTarget3D(e)); down = null; });
  t.ren.domElement.addEventListener('pointermove', e => { if (e.buttons || Date.now() - hov < 60) return; hov = Date.now(); t.ren.domElement.style.cursor = plTarget3D(e) ? 'pointer' : 'grab'; });
  return t;
}
function pl3Size() { const t = PL.t; if (!t) return; const h = $('vpl-c'), w = h.clientWidth, ht = h.clientHeight; if (!w || !ht) return; t.ren.setSize(w, ht); pl3Frame(); }
// kadr: wszystkie pokazane płyty mieszczą się w oknie przy bieżącym kierunku patrzenia
function pl3Frame() {
  const t = PL.t, T = V3.THREE, o = PL.o || plOpt(), G = t.G || plGrid(o), h = $('vpl-c'), asp = h.clientWidth / (h.clientHeight || 1) || 1, c = t.cam;
  c.updateMatrixWorld();
  const right = new T.Vector3(1, 0, 0).applyQuaternion(c.quaternion), up = new T.Vector3(0, 1, 0).applyQuaternion(c.quaternion), mid = new T.Vector3(G.TW / 2, G.TD / 2, 0);
  let r = 1;
  for (const x of [0, G.TW]) for (const y of [0, G.TD]) for (const z of [0, 60]) { const v = new T.Vector3(x, y, z).sub(mid); r = Math.max(r, Math.abs(v.dot(up)), Math.abs(v.dot(right)) / asp); }
  r *= 1.05;
  c.left = -r * asp; c.right = r * asp; c.top = r; c.bottom = -r; c.updateProjectionMatrix(); t.ren.render(t.scene, c);
}
function pl3View(name) {
  const t = pl3Init(), o = PL.o || plOpt(), G = t.G || plGrid(o), D = { iso: [1, -1, 0.8], top: [0, 0, 1], front: [0, -1, 0.0001], side: [1, 0, 0.0001] }[name] || [1, -1, 0.8], d = Math.hypot(G.TW, G.TD) * 2;
  if (name === 'iso' && G.cells.length > 1) { D[0] = 0.35; D[1] = -1; D[2] = 1.1; }          // wiele płyt: mniej z boku, siatka lepiej wypełnia okno
  t.view = name; if (name === 'top') t.cam.up.set(0, 1, 0); else t.cam.up.set(0, 0, 1);
  t.cam.position.set(G.TW / 2 + D[0] * d, G.TD / 2 + D[1] * d, D[2] * d); t.cam.zoom = 1; t.ctl.target.set(G.TW / 2, G.TD / 2, 0); t.ctl.update(); t.cam.updateProjectionMatrix();
  document.querySelectorAll('#vpl-views [data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === name)); pl3Frame();
}
function pl3Clear(t) {
  t.grp.traverse(m => { if (m === t.grp) return; if (m.geometry) m.geometry.dispose(); [].concat(m.material || []).forEach(q => { if (q.map) q.map.dispose(); q.dispose(); }); });
  t.grp.clear();
}
function pl3Build() {
  const t = pl3Init(), T = V3.THREE, o = PL.o || plOpt(), G = plGrid(o);
  pl3Clear(t); t.G = G;
  const tx = document.createElement('canvas'); tx.width = Math.round(o.W * 4); tx.height = Math.round(o.D * 4); plPaintBed(tx.getContext('2d'), o, 4, v => v * 4, v => (o.D - v) * 4);
  const bedTex = new T.CanvasTexture(tx), side = new T.MeshStandardMaterial({ color: 0x2d3238, roughness: 0.9 }), top = new T.MeshStandardMaterial({ map: bedTex, roughness: 0.9 });
  const flat = (cv, w, h, opt) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), transparent: true, depthWrite: false, ...(opt || {}) })); m.material.map.colorSpace = T.SRGBColorSpace; return m; };
  G.cells.forEach(cl => {
    const bed = new T.Mesh(new T.BoxGeometry(o.W, o.D, 3), [side, side, side, side, top, side]);
    bed.position.set(cl.x + o.W / 2, cl.y + o.D / 2, -1.5); bed.userData = { cl }; t.grp.add(bed);
    if (G.lab) {          // podpis nad płytą: klik otwiera tę płytę
      const k = 3, cv = document.createElement('canvas'); cv.width = Math.round(o.W * k); cv.height = Math.round(G.lab * k); const g = cv.getContext('2d');
      g.fillStyle = '#1a202c'; g.font = `700 ${Math.round(G.lab * k * 0.58)}px sans-serif`; g.textBaseline = 'middle'; g.fillText(plLabel(cl.p, o), 4, cv.height / 2, cv.width - 8);
      const m = flat(cv, o.W, G.lab); m.position.set(cl.x + o.W / 2, cl.y + o.D + G.lab / 2, 0); m.userData = { open: cl.i }; t.grp.add(m);
    }
    if (!cl.p) return;
    plBodies(cl.p).forEach((b, i) => {
      const q = cl.p.items[i], lock = plLocked(q.it), g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(b.pos, 3)); g.setIndex(new T.BufferAttribute(b.tri, 1)); g.computeVertexNormals();
      const mat = new T.MeshStandardMaterial({ color: lock ? 0x2ee66b : plColor(q.it), flatShading: true, roughness: 0.55, metalness: 0.02, side: T.DoubleSide });
      if (lock) { mat.emissive = new T.Color(0x12a34a); mat.emissiveIntensity = 0.9; }
      const m = new T.Mesh(g, mat); m.position.set(cl.x, cl.y, 0); m.userData = { item: q.it }; t.grp.add(m);
      if (lock) {          // poświata pod elementem
        const cv = plGlow(q.it), gm = flat(cv, cv.width / PL_SPR, cv.height / PL_SPR, { blending: T.NormalBlending });
        gm.position.set(cl.x + q.x, cl.y + q.y, 0.2); gm.rotation.z = q.ang * Math.PI / 180; gm.raycast = () => {}; t.grp.add(gm);
      }
    });
  });
  const h = $('vpl-c'); t.ren.setSize(h.clientWidth || 1, h.clientHeight || 1);
  if (t.key !== G.key) { t.key = G.key; pl3View(t.view); } else pl3Frame();
}
// co leży pod kursorem w widoku 3D
function plTarget3D(e) {
  const t = PL.t, T = V3.THREE, r = t.ren.domElement.getBoundingClientRect(), rc = t.ray || (t.ray = new T.Raycaster());
  t.scene.updateMatrixWorld(); rc.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), t.cam);
  const hit = rc.intersectObjects(t.grp.children, false)[0]; if (!hit) return null;
  const u = hit.object.userData;
  if (u.item) return { item: u.item };
  if (u.open !== undefined) return { open: u.open };
  if (u.cl) { const q = plHitItem(u.cl.p, hit.point.x - u.cl.x, hit.point.y - u.cl.y, true); return q ? { item: q.it } : null; }          // np. środek litery
  return null;
}
function plAct(a) {
  if (!a || PL.busy) return;
  if (a.item) plToggle(a.item);
  else if (a.open !== undefined) plShow(a.open);
  else if (a.strip) { $(a.strip).checked = !$(a.strip).checked; plExclusive(a.strip); plSave(); plPodzial(); }
}
function plMode(m) {
  PL.mode = m; $('vpl-m2').classList.toggle('on', m !== '3d'); $('vpl-m3').classList.toggle('on', m === '3d'); $('vpl-views').classList.toggle('hidden', m !== '3d'); $('vpl-n-l').classList.toggle('hidden', m === '3d');
  $('vpl-cv').style.display = m === '3d' ? 'none' : 'block'; if (PL.t) PL.t.ren.domElement.style.display = m === '3d' ? 'block' : 'none'; plDraw();
}

function plBodies(p) {
  return p.items.map(q => {
    const it = q.it, th = q.ang * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th), n = it.xyz.length / 3, pos = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) { const x = it.xyz[v * 3], y = it.xyz[v * 3 + 1]; pos[v * 3] = q.x + x * cs - y * sn; pos[v * 3 + 1] = q.y + x * sn + y * cs; pos[v * 3 + 2] = it.xyz[v * 3 + 2]; }
    return { name: it.name, pos, tri: it.tri, numProp: 3 };
  });
}
const plFile = p => `${fileBase()}_${p.label.replace(/\s+/g, '')}_${p.no}`;
const plU8 = async blob => new Uint8Array(await blob.arrayBuffer());
async function plExport(kind) {
  if (!PL.plates.length) return;
  const one = kind === '1', plates = one ? [PL.plates[PL.sel]] : PL.plates;
  if (kind === 'stl') {
    const files = []; plates.forEach(p => plBodies(p).forEach(b => files.push({ name: `${plFile(p)}/${b.name}.stl`, data: stlOf(b) })));
    saveBlob(fileBase() + '_plyty_STL.zip', await zipFiles(files, 'application/zip')); return toast(`Zapisano ${files.length} plików STL`);
  }
  if (plates.length === 1) { saveBlob(plFile(plates[0]) + '.3mf', await mf3Blob(plBodies(plates[0]))); return toast(`Zapisano 3MF: ${plates[0].items.length} części`); }
  const files = []; for (const p of plates) files.push({ name: plFile(p) + '.3mf', data: await plU8(await mf3Blob(plBodies(p))) });
  saveBlob(fileBase() + '_plyty_3MF.zip', await zipFiles(files, 'application/zip')); toast(`Zapisano ${files.length} plików 3MF w ZIP`);
}

// ---------------- projekt Bambu Studio: wszystkie płyty w jednym .3mf, dokładnie tak jak tutaj ----------------
// Bambu układa płyty projektu w siatce: kolumn ≈ √n, krok = 1,2 × wymiar płyty, kolejne rzędy w dół (−Y).
// Bez Metadata/project_settings.config Bambu nie czyta płyt, więc plik zawsze niesie ustawienia drukarki:
// domyślne H2D (bambu_h2d.json) albo wzięte z dowolnego projektu .3mf użytkownika (pamiętane w przeglądarce).
const PL_BS_KEY = 'offsetBambuUst';
const PL_EX = { podstawa: 1, klosz: 2, litera: 3, plaster: 4 };          // numer filamentu dla rodzaju części
const plXml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function zipRead(u8, name) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), dec = new TextDecoder();
  let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('to nie jest plik .3mf');
  let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true);
  for (let i = 0; i < n && p + 46 <= u8.length; i++) {
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), at = dv.getUint32(p + 42, true);
    if (dec.decode(u8.subarray(p + 46, p + 46 + nl)) === name) {
      const from = at + 30 + dv.getUint16(at + 26, true) + dv.getUint16(at + 28, true), data = u8.subarray(from, from + size);
      if (!method) return data;
      return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    }
    p += 46 + nl + xl + cl;
  }
  return null;
}
function plBsUser() { try { return JSON.parse(localStorage.getItem(PL_BS_KEY) || 'null'); } catch (e) { return null; } }
async function plBsSettings() {
  const u = plBsUser(); if (u && u.ps) return u;
  const r = await fetch('bambu_h2d.json'); if (!r.ok) throw new Error('nie wczytałem domyślnych ustawień drukarki');
  const ps = await r.json(), col = [$('b3-cp').value, $('b3-ck').value].map(plHex).concat([plHex($('b3-cp').value), '#dd6b20']).map(c => c.toUpperCase());
  ps.filament_colour = col; if (ps.filament_multi_colour) ps.filament_multi_colour = col.slice();
  return { ps, name: '' };
}
function plBsBed(ps) { const a = (ps.printable_area || []).map(s => String(s).split('x').map(Number)); return a.length ? [Math.max(...a.map(q => q[0])), Math.max(...a.map(q => q[1]))] : [0, 0]; }
const plBsCols = n => { const v = Math.sqrt(n), r = Math.round(v); return v > r ? r + 1 : r; };
async function plBsBlob(plates, ps) {
  const [W, D] = plBsBed(ps), cols = plBsCols(plates.length), nf = Math.max(1, [].concat(ps.filament_settings_id || []).length), ver = ps.version || '02.00.00.00';
  const model = [`<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">\n<metadata name="Application">BambuStudio-${plXml(ver)}</metadata>\n<metadata name="BambuStudio:3mfVersion">1</metadata>\n<resources>\n`];
  const build = [], cfg = ['<?xml version="1.0" encoding="UTF-8"?>\n<config>\n'], plc = [];
  let id = 0;
  plates.forEach((p, i) => {
    const ox = (i % cols) * W * 1.2, oy = -Math.floor(i / cols) * D * 1.2, ins = [];
    p.items.forEach(q => {
      const it = q.it, hz = it.zh / 2, th = q.ang * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th), name = plXml(it.name), P = it.xyz, T = it.tri; id++;
      model.push(`<object id="${id}" type="model"><mesh><vertices>`);
      for (let v = 0; v < P.length; v += 3) model.push(`<vertex x="${P[v].toFixed(4)}" y="${P[v + 1].toFixed(4)}" z="${(P[v + 2] - hz).toFixed(4)}"/>`);
      model.push('</vertices><triangles>');
      for (let t = 0; t < T.length; t += 3) model.push(`<triangle v1="${T[t]}" v2="${T[t + 1]}" v3="${T[t + 2]}"/>`);
      model.push('</triangles></mesh></object>\n');
      const m = [cs, sn, 0, -sn, cs, 0, 0, 0, 1].map(v => +v.toFixed(9)).concat([ox + q.x, oy + q.y, hz].map(v => +v.toFixed(5)));
      build.push(`<item objectid="${id}" transform="${m.join(' ')}" printable="1"/>\n`);
      cfg.push(`<object id="${id}"><metadata key="name" value="${name}"/><metadata key="extruder" value="${Math.min(PL_EX[it.grp] || 1, nf)}"/><part id="${id}" subtype="normal_part"><metadata key="name" value="${name}"/><metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/></part></object>\n`);
      ins.push(`<model_instance><metadata key="object_id" value="${id}"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="${100 + id}"/></model_instance>`);
    });
    plc.push(`<plate><metadata key="plater_id" value="${i + 1}"/><metadata key="plater_name" value="${plXml(p.label + ' ' + p.no)}"/><metadata key="locked" value="false"/>${ins.join('')}</plate>\n`);
  });
  model.push('</resources>\n<build>\n', ...build, '</build>\n</model>\n'); cfg.push(...plc, '</config>\n');
  const enc = new TextEncoder(), f = (name, text) => ({ name, data: enc.encode(text) });
  return zipFiles([
    f('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
    f('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    f('3D/3dmodel.model', model.join('')), f('Metadata/model_settings.config', cfg.join('')), f('Metadata/project_settings.config', JSON.stringify(ps, null, 1))], 'model/3mf');
}
async function plBambu() {
  if (!PL.plates.length || PL.busy) return;
  if (PL.src !== V3.bodies) return toast('Bryły się zmieniły — najpierw naciśnij „Rozmieść”');
  try {
    const set = await plBsSettings(), o = PL.o, [W, D] = plBsBed(set.ps);
    if (Math.abs(W - o.W) > 0.5 || Math.abs(D - o.D) > 0.5) return toast(`Ustawienia druku są dla płyty ${fmt(W, 0)} × ${fmt(D, 0)} mm, a tu układasz na ${fmt(o.W, 0)} × ${fmt(o.D, 0)} mm — zmień wymiar płyty albo ustawienia`);
    plMsg('Składam projekt Bambu…'); await new Promise(r => setTimeout(r, 30));
    saveBlob(`${fileBase()}_Bambu_${PL.plates.length}plyt.3mf`, await plBsBlob(PL.plates, set.ps)); plMsg('');
    toast(`Projekt Bambu: ${PL.plates.length} płyt, ${PL.plates.reduce((s, p) => s + p.items.length, 0)} części` + (PL.skip.length ? ` · UWAGA: ${PL.skip.length} nie mieści się i nie ma ich w pliku` : '') + ' · w Bambu: Plik → Otwórz projekt');
  } catch (e) { console.error(e); plMsg(''); toast('Nie udało się złożyć projektu: ' + (e && e.message || e)); }
}
function plBsInfo() {
  const u = plBsUser(), el = $('pl-bs-info'); $('pl-bs-def').classList.toggle('hidden', !u);
  el.innerHTML = 'Ustawienia druku: <b>' + (u ? plXml(u.name) : 'domyślne H2D 0.4, 0,20 mm, PLA') + '</b><br>Filament 1 = podstawy, 2 = klosze, 3 = litery pełne, 4 = plasterki.<br>W Bambu Studio: <b>Plik → Otwórz projekt</b> (nie „Importuj”).';
}
async function plBsLoad(file) {
  try {
    const raw = await zipRead(new Uint8Array(await file.arrayBuffer()), 'Metadata/project_settings.config');
    if (!raw) throw new Error('w tym pliku nie ma ustawień druku (zapisz go w Bambu Studio jako projekt)');
    const ps = JSON.parse(new TextDecoder().decode(raw)), [W, D] = plBsBed(ps); if (!W || !D) throw new Error('nie widzę wymiaru płyty w ustawieniach');
    localStorage.setItem(PL_BS_KEY, JSON.stringify({ ps, name: `${file.name} — ${ps.printer_model || 'drukarka'}, ${[].concat(ps.filament_settings_id || []).length} filam.` }));
    plBsInfo(); const o = plOpt(); toast(Math.abs(W - o.W) > 0.5 || Math.abs(D - o.D) > 0.5 ? `Wczytane. Uwaga: ta drukarka ma płytę ${fmt(W, 0)} × ${fmt(D, 0)} mm — ustaw taki wymiar płyty` : 'Ustawienia druku wczytane i zapamiętane');
  } catch (e) { console.error(e); toast('Nie wczytałem ustawień: ' + (e && e.message || e)); }
}

async function openPL() {
  if (!W.base) return toast('Najpierw wczytaj kontury');
  closePlatePop();
  if (!V3.open || V3.dirty || !V3.bodies.length) await open3D();
  if (!V3.bodies.length) return;
  $('v3d').classList.add('hidden'); $('vpl').classList.remove('hidden'); PL.open = true;
  ['b-2d', 'b-3d'].forEach(id => $(id).classList.remove('on')); $('b-pl').classList.add('on'); showPanel('plyta', true);
  plTabs(); plDraw(); if (!PL.plates.length || PL.src !== V3.bodies) plPack();
}
function closePL() { if (!PL.open) return; PL.open = false; $('vpl').classList.add('hidden'); $('b-pl').classList.remove('on'); }

// ===================== start =====================
$('b-pl').onclick = openPL;
$('b-2d').onclick = () => { closePL(); close3D(); };
$('b-3d').onclick = async () => { if (PL.open) { closePL(); $('v3d').classList.remove('hidden'); $('b-3d').classList.add('on'); showPanel('bryla', true); if (V3.dirty) await open3D(); else { size3D(); render3D(); } } else open3D(); };
$('pl-go').onclick = plPack; $('pl-e1').onclick = () => plExport('1'); $('pl-e3').onclick = () => plExport('3'); $('pl-es').onclick = () => plExport('stl');
$('pl-bs').onclick = plBambu; $('pl-bs-load').onclick = () => $('pl-bs-file').click(); $('pl-bs-def').onclick = () => { localStorage.removeItem(PL_BS_KEY); plBsInfo(); };
$('pl-bs-file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) plBsLoad(f); }; plBsInfo();
$('vpl-n').onchange = plDraw; new ResizeObserver(() => { if (!PL.open) return; if (PL.mode !== '3d') return plDraw2D(); if (PL.t && PL.t.key === plGrid(PL.o || plOpt()).key) pl3Size(); else pl3Build(); }).observe($('vpl-c'));
$('vpl-m2').onclick = () => plMode('2d'); $('vpl-m3').onclick = () => plMode('3d'); document.querySelectorAll('#vpl-views [data-v]').forEach(b => { b.onclick = () => pl3View(b.dataset.v); });
$('vpl-cv').addEventListener('click', e => plAct(plTarget2D(e)));
$('vpl-cv').addEventListener('mousemove', e => { $('vpl-cv').style.cursor = plTarget2D(e) ? 'pointer' : ''; });
['pl-w', 'pl-d', 'pl-hz', 'pl-sz', 'pl-gap', 'pl-mg'].forEach(id => addSpin($(id), { 'pl-w': 5, 'pl-d': 5, 'pl-hz': 5, 'pl-sz': 1, 'pl-gap': 0.5, 'pl-mg': 0.5 }[id], () => { plSave(); if (['pl-w', 'pl-d', 'pl-sz', 'pl-mg'].includes(id)) plPodzial(); else plAuto(); }));
// ustawienia płyty zapamiętane w przeglądarce
const PL_IDS = ['pl-w', 'pl-d', 'pl-hz', 'pl-sz', 'pl-l', 'pl-r', 'pl-gap', 'pl-mg', 'pl-rot', 'pl-res', 'pl-gpodstawa', 'pl-gklosz', 'pl-glitera', 'pl-gplaster', 'pl-fk'];
function plSave() { try { const o = {}; PL_IDS.forEach(id => { const e = $(id); o[id] = e.type === 'checkbox' ? e.checked : e.value; }); localStorage.setItem(PL_KEY, JSON.stringify(o)); } catch (e) { /* bez zapisu */ } }
try { const o = JSON.parse(localStorage.getItem(PL_KEY) || 'null'); if (o) PL_IDS.forEach(id => { const e = $(id); if (e && id in o) { if (e.type === 'checkbox') e.checked = !!o[id]; else e.value = o[id]; } }); } catch (e) { /* domyślne */ }
// każda zmiana ustawień płyty przebudowuje rozmieszczenie (z krótkim opóźnieniem, żeby nie liczyć przy każdym znaku)
let plTmr = 0;
function plAuto() { clearTimeout(plTmr); plTmr = setTimeout(() => { if (PL.busy) return plAuto(); if (PL.open && V3.bodies.length) plPack(); }, 450); }
// strefa lewa i prawa nie mogą działać naraz: albo jedna, albo druga, albo żadna
function plExclusive(id) { if ($(id).checked) $(id === 'pl-l' ? 'pl-r' : 'pl-l').checked = false; }
if ($('pl-l').checked && $('pl-r').checked) $('pl-r').checked = false;
PL_IDS.forEach(id => $(id).addEventListener($(id).type === 'text' ? 'input' : 'change', () => { if (id === 'pl-l' || id === 'pl-r') plExclusive(id); plSave(); if (['pl-w', 'pl-d', 'pl-sz', 'pl-l', 'pl-r', 'pl-mg'].includes(id)) plPodzial(); else plAuto(); }));
// obszar płyty wyznacza też podział liter: po zmianie liczony od nowa (z opóźnieniem), potem nowe bryły i rozmieszczenie
let plPTmr = 0;
function plPodzial() { clearTimeout(plPTmr); plPTmr = setTimeout(() => { if (W.base) recompute(); plAuto(); }, 600); }
