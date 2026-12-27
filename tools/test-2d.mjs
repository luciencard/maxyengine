// Cartes de tuiles et ombres des lumières 2D : node tools/test-2d.mjs
import * as d from '../renderer/sc2d.js';
let ok = 0, bad = 0; const t = (name, cond, info = '') => { cond ? ok++ : bad++; console.log((cond ? 'ok  ' : 'RATÉ') + ' ' + name + (info ? ' : ' + info : '')); };
const m = d.defaultTilemap('t', 'Tuiles');
t('sol de départ', d.cellOf(m, 0, 13) === 0 && d.cellOf(m, 5, 14) === 1 && d.cellOf(m, 5, 2) === -1);
t('hors de la carte', d.cellOf(m, -1, 0) === -1 && d.cellOf(m, 20, 0) === -1);
let c = d.cellAt(m, -240 + 1, 180 - 1); t('coin haut-gauche', c.c === 0 && c.r === 0, JSON.stringify(c));
c = d.cellAt(m, 239, -179); t('coin bas-droit', c.c === 19 && c.r === 14, JSON.stringify(c));
m.sx = 48; c = d.cellAt(m, -240 + 1, 180 - 1); t('défilement', c.c === 2, JSON.stringify(c)); m.sx = 0;
t('changer une tuile', d.setCell(m, 3, 3, 2) && d.cellOf(m, 3, 3) === 2 && !d.setCell(m, 3, 3, 2));
t('effacer', d.setCell(m, 3, 3, -1) && d.cellOf(m, 3, 3) === -1);
d.setCell(m, 4, 4, 9); d.resize(m, 30, 10); t('agrandir garde les tuiles', m.cells.length === 300 && d.cellOf(m, 4, 4) === 9);
d.resize(m, 20, 15);
const e = d.occluders([m]); t('sol : peu de segments (fusionnés)', e.length / 4 <= 8, e.length / 4 + ' segments');
// mur vertical entre la lumière et un point : le point est dans l'ombre
const w = d.defaultTilemap('w', 'Mur'); w.cells.fill(-1); for (let r = 0; r < 15; r++) d.setCell(w, 10, r, 2);
const segs = d.occluders([w]), poly = d.visibility(-100, 0, 400, segs);
const inside = (px, py) => { let s = false; for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) { const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1]; if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) s = !s; } return s; };
t('éclairé devant le mur', inside(-50, 10)); t('ombre derrière le mur', !inside(100, 10));
// coin rentrant (une caisse posée sur le sol) : la lumière ne doit pas passer sous la caisse et entrer dans le sol
const g = d.defaultTilemap('g', 'Sol'); g.cells.fill(-1); for (let c = 0; c < 20; c++) d.setCell(g, c, 12, 1); d.setCell(g, 10, 11, 15);
const pg = d.visibility(-60, 60, 400, d.occluders([g]));
const inG = (px, py) => { let s = false; for (let i = 0, j = pg.length - 2; i < pg.length; j = i, i += 2) { const xi = pg[i], yi = pg[i + 1], xj = pg[j], yj = pg[j + 1]; if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) s = !s; } return s; };
t('coin rentrant : la face du sol est éclairée', inG(-30, 110)); t('coin rentrant : pas de lumière dans le sol', !inG(41.8, 142.6));
// Coût par image, une fois le code chaud : le meilleur de 12 passages, pour ne pas mesurer la compilation du JavaScript ni la mise en veille du processeur.
const big = d.defaultTilemap('b', 'B'); for (let i = 0; i < big.cells.length; i++) big.cells[i] = (i * 7919 % 13) < 4 ? 2 : -1;
let ms = Infinity, S; for (let k = 1; k <= 12; k++) { big.version = k; const t0 = performance.now(); S = d.occluders([big]); for (let n = 0; n < 8; n++) d.visibility(-200 + n * 50, 0, 180, S); ms = Math.min(ms, performance.now() - t0); }
 t('8 lumières sur une carte en damier : moins de 8 ms', ms < 8, ms.toFixed(2) + ' ms, ' + S.length / 4 + ' segments');
const { readFileSync } = await import('node:fs');
for (const f of ['../main.js', '../export/www/site/player.js']) {
  const src = readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\r\n/g, '\n'), fn = new Function(src.slice(src.indexOf('function withViewBox'), src.indexOf('\n}\n', src.indexOf('function withViewBox')) + 2) + '; return withViewBox;')();
  const nu = '<?xml version="1.0"?>\n<svg xmlns="x" width="480px" height=\'360\'><rect width="5" height="5"/></svg>', deja = '<svg width="9" height="9" viewBox="1 2 3 4"/>', pour = '<svg width="100%" height="100%"/>';
  t('SVG sans viewBox complété, les autres intacts : ' + f, fn(nu).includes('<svg viewBox="0 0 480 360" xmlns') && fn(deja) === deja && fn(pour) === pour && fn('') === '');
}
const c1 = d.defaultTilemap('u', 'U'); c1.cells.fill(-1); c1.cells[25] = 2; const n1 = d.occluders([c1]).length, c2 = JSON.parse(JSON.stringify(c1)); c2.cells[25] = -1;
t('une carte copiée a ses propres ombres, rien de calculé dans la carte', n1 > 0 && d.occluders([c2]).length === 0 && !Object.keys(c1).some(k => k.startsWith('_')));

// Zoom sous la souris, déplacement et cadrage de départ
const L0 = d.viewLayout(800, 600, { zoom: 1, x: 0, y: 0 });
t('vue 2D au départ : centrée sur 480 × 360', L0.ox === 400 && L0.oy === 300 && Math.abs(L0.k - (600 - 40) / 360) < 1e-9);
let cam = { zoom: 1, x: 0, y: 0 };
const px = 610, py = 190, before = d.screenToStage(L0, px, py);
cam = d.zoomView(cam, 800, 600, px, py, 2.5);
const after = d.screenToStage(d.viewLayout(800, 600, cam), px, py);
t('zoom sous la souris : le point visé ne bouge pas', Math.abs(after.x - before.x) < 1e-9 && Math.abs(after.y - before.y) < 1e-9 && Math.abs(cam.zoom - 2.5) < 1e-9);
const clamped = d.zoomView({ zoom: d.ZOOM_MAX, x: 120, y: -40 }, 800, 600, px, py, 4);
t('zoom borné sans dérive', clamped.zoom === d.ZOOM_MAX && Math.abs(clamped.x - 120) < 1e-9 && Math.abs(clamped.y + 40) < 1e-9);
const panned = d.panView({ zoom: 2, x: 0, y: 0 }, 800, 600, 100, -50);
const Lpan = d.viewLayout(800, 600, panned);
t('déplacement : la scène suit la souris', Math.abs(Lpan.ox - 500) < 1e-9 && Math.abs(Lpan.oy - 250) < 1e-9);

// Peinture hors du cadre 480 × 360 et fluidité sur une carte de 1000 × 1000 cases
const huge = d.defaultTilemap('h', 'Grande'); d.resize(huge, 1000, 1000);
const farCam = { zoom: 1, x: 15000, y: -10000 }, Lfar = d.viewLayout(800, 600, farCam);
const farPt = d.screenToStage(Lfar, 400, 300), farCell = d.cellAt(huge, farPt.x, farPt.y);
t('peindre hors du cadre 480 × 360', farPt.x > 240 && farPt.y < -180 && d.setCell(huge, farCell.c, farCell.r, 5) && d.cellOf(huge, farCell.c, farCell.r) === 5);
let draws = 0, drewFar = false;
const fakeCtx = { imageSmoothingEnabled: true, drawImage(_im, _sx, _sy, _sw, _sh, dx, dy) { draws++; if (Math.abs(dx - (huge.x + farCell.c * huge.size)) < 0.1 && Math.abs(dy - (-huge.y + farCell.r * huge.size)) < 0.1) drewFar = true; } };
const fakeImg = { width: 128, height: 128 };
const tDraw0 = performance.now();
d.drawTiles(fakeCtx, huge, fakeImg, Lfar.clip);
const dtDraw = performance.now() - tDraw0;
t('carte 1000 × 1000 : dessine la tuile hors cadre sans parcourir le million', drewFar && draws === 1 && dtDraw < 10, `${draws} dessin en ${dtDraw.toFixed(2)} ms`);
huge.cells.fill(2); draws = 0;
const tFull0 = performance.now();
d.drawTiles(fakeCtx, huge, fakeImg, Lfar.clip);
const dtFull = performance.now() - tFull0;
t('carte 1000 × 1000 pleine : ne dessine que les tuiles visibles', draws > 100 && draws < 1000 && dtFull < 20, `${draws} tuiles en ${dtFull.toFixed(2)} ms`);

// Remplissage hors cadre et pas de version incrémentée si rien ne change
const fm = d.defaultTilemap('f', 'Fill'); d.resize(fm, 40, 30); fm.cells.fill(-1);
for (let r = 0; r < 30; r++) d.setCell(fm, 25, r, 2);
const v0 = fm.version;
t('remplissage sans changement ne touche pas la version', !d.floodFill(fm, 25, 10, 2) && fm.version === v0);
t('remplissage hors cadre 480 × 360', d.floodFill(fm, 30, 10, 4) && d.cellOf(fm, 39, 29) === 4 && d.cellOf(fm, 20, 10) === -1 && fm.version === v0 + 1);

// Direction 0 : pointe bien vers le haut (et pas comme 90)
const p0 = d.spritePose(0, 'all around'), p90 = d.spritePose(90, 'all around'), pLeft = d.spritePose(-90, 'left-right'), p270 = d.spritePose(270, 'left-right'), p0lr = d.spritePose(0, 'left-right');
t('direction 0 dessinée vers le haut, 90 à droite, -90 et 270 retournés', Math.abs(p0.angle + Math.PI / 2) < 1e-9 && p90.angle === 0 && pLeft.flipX && p270.flipX && !p0lr.flipX);

console.log(`${ok} réussis, ${bad} ratés`); process.exit(bad ? 1 : 0);
