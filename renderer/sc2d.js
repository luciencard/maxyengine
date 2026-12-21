// 2D de MaxyEngine : cartes de tuiles et lumières 2D, partagées par la vue Scène de l'éditeur et par le jeu (sc2d-ext.js).
// Repère « écran de scène » : x vers la droite, y vers le BAS, la scène Scratch va de -240 à 240 et de -180 à 180.
// Une carte a son coin haut-gauche en (map.x, map.y) dans le repère Scratch (y vers le haut).

export const TILESET = 'tuiles/base.png';      // jeu de tuiles fourni, copié dans le projet à la création d'une carte
export const TILE_NAMES = ['Herbe', 'Terre', 'Pierre', 'Brique', 'Bois', 'Sable', 'Eau', 'Glace', 'Lave', 'Métal', 'Feuillage', 'Pavés', 'Roche', 'Pics', 'Échelle', 'Caisse'];
export const BASE_SOLID = [0, 1, 2, 3, 4, 5, 7, 9, 11, 12, 15];

export function defaultTilemap(id, name) {
  const cols = 20, rows = 15, cells = new Array(cols * rows).fill(-1);
  for (let c = 0; c < cols; c++) { cells[(rows - 2) * cols + c] = 0; cells[(rows - 1) * cols + c] = 1; }      // un sol pour commencer
  return { id, name, kind: 'tilemap', x: -240, y: 180, visible: true, tileset: 'assets/Tuiles.png', tile: 32, size: 24, cols, rows, cells, solid: BASE_SOLID.slice(), shadows: true, script: '' };
}
export function defaultLight2d(id, name) {
  return { id, name, kind: 'light2d', x: 0, y: 0, visible: true, color: '#ffd9a0', radius: 160, intensity: 1, glow: 0.3, flicker: 0, follow: '', shadows: true };
}
export function defaultLighting() { return { enabled: false, ambient: '#141a2e', darkness: 0.8 }; }

// ------------------------------------------------------------------ Cartes de tuiles
export const cellOf = (m, c, r) => (c >= 0 && r >= 0 && c < m.cols && r < m.rows ? m.cells[r * m.cols + c] ?? -1 : -1);
export function setCell(m, c, r, v) { if (c < 0 || r < 0 || c >= m.cols || r >= m.rows) return false; const i = r * m.cols + c, n = Math.round(+v); const w = Number.isFinite(n) && n >= 0 ? n : -1; if (m.cells[i] === w) return false; m.cells[i] = w; m.version = (m.version || 0) + 1; return true; }
/** Change la taille de la carte en gardant les tuiles en place. */
export function resize(m, cols, rows) {
  cols = Math.max(1, Math.min(1000, Math.round(cols) || 1)); rows = Math.max(1, Math.min(1000, Math.round(rows) || 1));
  const out = new Array(cols * rows).fill(-1);
  for (let r = 0; r < Math.min(rows, m.rows); r++) for (let c = 0; c < Math.min(cols, m.cols); c++) out[r * cols + c] = m.cells[r * m.cols + c] ?? -1;
  m.cols = cols; m.rows = rows; m.cells = out; m.version = (m.version || 0) + 1;
}
/** Colonne et rangée sous un point de la scène (repère Scratch), avec le défilement. */
export function cellAt(m, x, y) { const s = +m.size || 24; return { c: Math.floor((x - m.x + (m.sx || 0)) / s), r: Math.floor((m.y - y + (m.sy || 0)) / s) }; }
export const isSolid = (m, v) => v >= 0 && (m.solid || BASE_SOLID).includes(v);

/** Dessine la carte dans ctx (repère écran de scène). img : le jeu de tuiles chargé. clip : [x0, y0, x1, y1] à couvrir. */
export function drawTiles(ctx, m, img, clip = [-240, -180, 240, 180]) {
  if (!img || !img.width) return;
  const s = +m.size || 24, t = +m.tile || 32, per = Math.max(1, Math.floor(img.width / t)), left = m.x - (m.sx || 0), top = -m.y - (m.sy || 0);
  const c0 = Math.max(0, Math.floor((clip[0] - left) / s)), c1 = Math.min(m.cols - 1, Math.floor((clip[2] - left) / s));
  const r0 = Math.max(0, Math.floor((clip[1] - top) / s)), r1 = Math.min(m.rows - 1, Math.floor((clip[3] - top) / s));
  const smooth = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const v = m.cells[r * m.cols + c]; if (!(v >= 0)) continue;
    // un rien plus grand : pas de fente claire entre deux tuiles quand la scène est agrandie
    ctx.drawImage(img, (v % per) * t, Math.floor(v / per) * t, t, t, left + c * s, top + r * s, s + 0.04, s + 0.04);
  }
  ctx.imageSmoothingEnabled = smooth;
}

/** Bords des tuiles pleines (repère de la carte, en tuiles), fusionnés : peu de segments, gardés tant que la carte ne change pas.
 *  Chaque bord : x0, y0, x1, y1, la direction de l'intérieur de la tuile, et si chaque bout est un coin rentrant
 *  (la tuile continue après le bout : il faut prolonger le bord décalé, sinon la lumière passe par le coin). */
const EDGES = new WeakMap();      // à part de la carte : rien de calculé ne va dans le fichier de la scène
function edges(m) {
  const memo = EDGES.get(m), solid = String(m.solid); if (memo && memo.version === m.version && memo.solid === solid) return memo.out;
  const S = (c, r) => isSolid(m, cellOf(m, c, r)), out = [];
  for (let r = 0; r < m.rows; r++) {      // bords horizontaux (haut puis bas)
    for (const dr of [-1, 1]) { let run = -1; for (let c = 0; c <= m.cols; c++) { const on = c < m.cols && S(c, r) && !S(c, r + dr); if (on && run < 0) run = c; if (!on && run >= 0) { const y = dr < 0 ? r : r + 1; out.push(run, y, c, y, 0, -dr, +S(run - 1, r), +S(c, r)); run = -1; } } }
  }
  for (let c = 0; c < m.cols; c++) {
    for (const dc of [-1, 1]) { let run = -1; for (let r = 0; r <= m.rows; r++) { const on = r < m.rows && S(c, r) && !S(c + dc, r); if (on && run < 0) run = r; if (!on && run >= 0) { const x = dc < 0 ? c : c + 1; out.push(x, run, x, r, -dc, 0, +S(c, run - 1), +S(c, r)); run = -1; } } }
  }
  EDGES.set(m, { version: m.version, solid, out }); return out;
}
/** Segments qui arrêtent la lumière, en repère écran de scène : bords des cartes « Fait de l'ombre » et rectangles donnés (lutins). */
export function occluders(maps, rects = []) {
  const segs = [];
  for (const m of maps) {
    if (m.visible === false || m.shadows === false) continue;
    // L'ombre commence un peu à l'intérieur des tuiles : la face tournée vers la lumière est éclairée, comme un vrai mur
    const s = +m.size || 24, left = m.x - (m.sx || 0), top = -m.y - (m.sy || 0), e = edges(m), k = Math.min(8, s * 0.3);
    for (let i = 0; i < e.length; i += 8) {
      const ix = e[i + 4] * k, iy = e[i + 5] * k, ax = iy ? k : 0, ay = ix ? k : 0;      // ax, ay : le long du bord
      segs.push(left + e[i] * s + ix - ax * e[i + 6], top + e[i + 1] * s + iy - ay * e[i + 6], left + e[i + 2] * s + ix + ax * e[i + 7], top + e[i + 3] * s + iy + ay * e[i + 7]);
    }
  }
  for (const [x0, y0, x1, y1] of rects) segs.push(x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0);
  return segs;
}

/** Zone vue depuis (lx, ly) jusqu'à la distance R : polygone (x, y, x, y…). Rayons lancés vers chaque coin des segments proches. */
export function visibility(lx, ly, R, all) {
  const segs = [lx - R, ly - R, lx + R, ly - R, lx + R, ly - R, lx + R, ly + R, lx + R, ly + R, lx - R, ly + R, lx - R, ly + R, lx - R, ly - R];
  for (let i = 0; i < all.length; i += 4) {
    const ax = all[i], ay = all[i + 1], bx = all[i + 2], by = all[i + 3];
    if (Math.max(ax, bx) < lx - R || Math.min(ax, bx) > lx + R || Math.max(ay, by) < ly - R || Math.min(ay, by) > ly + R) continue;
    segs.push(ax, ay, bx, by);
  }
  const angles = [];
  for (let i = 0; i < segs.length; i += 2) { const a = Math.atan2(segs[i + 1] - ly, segs[i] - lx); angles.push(a - 1e-4, a, a + 1e-4); }
  angles.sort((a, b) => a - b);
  const pts = []; let last = NaN;
  for (const a of angles) {
    if (a === last) continue; last = a;
    const dx = Math.cos(a), dy = Math.sin(a); let best = Infinity;
    for (let i = 0; i < segs.length; i += 4) {
      const sx = segs[i + 2] - segs[i], sy = segs[i + 3] - segs[i + 1], den = dx * sy - dy * sx; if (Math.abs(den) < 1e-9) continue;
      const qx = segs[i] - lx, qy = segs[i + 1] - ly, t = (qx * sy - qy * sx) / den, u = (qx * dy - qy * dx) / den;
      if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t;
    }
    if (best < Infinity) pts.push(lx + dx * best, ly + dy * best);
  }
  return pts;
}

const rgb = h => { const n = parseInt(String(h || '#ffffff').replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const wobble = (t, seed) => Math.sin(t * 9.1 + seed) * 0.5 + Math.sin(t * 23.7 + seed * 2.3) * 0.3 + Math.sin(t * 3.3 + seed * 5.1) * 0.2;

/** Baisse de la lumière du centre au bord : elle arrive à zéro en douceur, sans cercle visible. */
const FALLOFF = Array.from({ length: 17 }, (_, n) => { const t = n / 16, u = t * t; return [t, (1 - u) ** 2 / (1 + 2 * u)]; });
/**
 * Lumières 2D. ctx : image de la lumière (mode « multiply » au-dessus de la scène), glow : halo (mode « screen ») ou null.
 * Les deux couvrent la scène 480 × 360, avec k pixels par unité. lights : [{ x, y (écran), color, radius, intensity, glow, flicker, shadows }].
 */
export function drawLighting(ctx, glow, lighting, lights, segs, k = 1, time = 0) {
  const W = ctx.canvas.width, H = ctx.canvas.height, d = Math.max(0, Math.min(1, +lighting.darkness)), a = rgb(lighting.ambient);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = `rgb(${a.map(v => Math.round(255 + (v - 255) * d)).join(',')})`; ctx.fillRect(0, 0, W, H);
  if (glow) { glow.setTransform(1, 0, 0, 1, 0, 0); glow.clearRect(0, 0, glow.canvas.width, glow.canvas.height); }
  ctx.setTransform(k, 0, 0, k, 240 * k, 180 * k); ctx.globalCompositeOperation = 'lighter';
  if (glow) { glow.setTransform(k, 0, 0, k, 240 * k, 180 * k); glow.globalCompositeOperation = 'lighter'; }
  lights.forEach((L, n) => {
    const f = +L.flicker ? 1 + wobble(time, n * 7.3 + L.x * 0.01) * 0.12 * L.flicker : 1;
    const R = Math.max(1, (+L.radius || 160) * f), I = Math.max(0, L.intensity == null ? 1 : +L.intensity || 0) * (f > 1 ? 1 : f), c = rgb(L.color);
    const col = (al) => `rgba(${c.join(',')},${Math.max(0, Math.min(1, al))})`;
    const grad = (g, i) => { const gr = g.createRadialGradient(L.x, L.y, 0, L.x, L.y, R); for (const [t, f] of FALLOFF) gr.addColorStop(t, col(i * f)); return gr; };
    const poly = L.shadows !== false && segs.length ? visibility(L.x, L.y, R, segs) : null;
    if (poly && poly.length >= 6) {
      ctx.fillStyle = grad(ctx, I * 0.1); ctx.fillRect(L.x - R, L.y - R, R * 2, R * 2);      // un peu de lumière passe dans les ombres et sur les murs
      ctx.save(); ctx.beginPath(); ctx.moveTo(poly[0], poly[1]); for (let i = 2; i < poly.length; i += 2) ctx.lineTo(poly[i], poly[i + 1]); ctx.closePath(); ctx.clip();
      ctx.fillStyle = grad(ctx, I); ctx.fillRect(L.x - R, L.y - R, R * 2, R * 2); ctx.restore();
    } else { ctx.fillStyle = grad(ctx, I); ctx.fillRect(L.x - R, L.y - R, R * 2, R * 2); }
    const gl = Math.max(0, +L.glow || 0) * Math.min(1.5, I);
    if (glow && gl > 0) { const r2 = R * 0.45, g2 = glow.createRadialGradient(L.x, L.y, 0, L.x, L.y, r2); for (const [t, f] of FALLOFF) g2.addColorStop(t, col(gl * 0.55 * f * f)); glow.fillStyle = g2; glow.fillRect(L.x - r2, L.y - r2, r2 * 2, r2 * 2); }
  });
  ctx.globalCompositeOperation = 'source-over'; if (glow) glow.globalCompositeOperation = 'source-over';
}
