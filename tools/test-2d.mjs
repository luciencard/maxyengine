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
console.log(`${ok} réussis, ${bad} ratés`); process.exit(bad ? 1 : 0);
