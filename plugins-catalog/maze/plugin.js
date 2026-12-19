// Labyrinthe : creusé case par case, donc toutes les cases communiquent et il y a toujours un chemin.
export function activate(api) {
  api.ui.addMenuItem({ label: 'Construire un labyrinthe…', onClick: open });
  async function open() {
    if (api.project.type !== '3d') return api.ui.toast('ce plugin marche dans les projets 3D.', true);
    const d = api.storage.get('settings', { w: 10, h: 10, cell: 3, height: 2.5, color: '#8d8a84', floor: '#55585e', seed: 1 });
    const color = (k, label) => field(k, label, `<input class="f" data-k="${k}" type="color" value="${d[k]}">`);
    const o = await form(api, 'Construire un labyrinthe', number('w', 'Cases en largeur', d.w, 3, 40) + number('h', 'Cases en longueur', d.h, 3, 40) + number('cell', 'Largeur des couloirs (m)', d.cell, 1, 20, 0.5) + number('height', 'Hauteur des murs (m)', d.height, 0.5, 20, 0.5) + color('color', 'Couleur des murs') + color('floor', 'Couleur du sol') + number('seed', 'Numéro du labyrinthe', d.seed, 1, 999999), 'Construire');
    if (!o) return;
    o.w = Math.round(clamp(o.w, 3, 40)); o.h = Math.round(clamp(o.h, 3, 40)); o.cell = clamp(o.cell, 1, 20); o.height = clamp(o.height, 0.5, 20); o.seed = Math.round(clamp(o.seed, 1, 999999));
    api.storage.set('settings', o);
    let n = 0;
    await api.scene.update(scene => { n = build(scene, o); });
    api.ui.toast(`labyrinthe n° ${o.seed} construit (${n} murs). Le départ est vert, l\'arrivée est rouge.`);
  }
}

/** Murs restants : right[y][x] sépare (x,y) de (x+1,y), down[y][x] sépare (x,y) de (x,y+1). */
export function carve(w, h, seed) {
  const rnd = random(seed * 48271 % 2147483646 + 1), right = [], down = [], seen = [];
  for (let y = 0; y < h; y++) { right.push(Array(w).fill(true)); down.push(Array(w).fill(true)); seen.push(Array(w).fill(false)); }
  const stack = [[0, 0]]; seen[0][0] = true;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1], next = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < w && b < h && !seen[b][a]);
    if (!next.length) { stack.pop(); continue; }
    const [a, b] = next[Math.floor(rnd() * next.length)];
    if (a !== x) right[y][Math.min(a, x)] = false; else down[Math.min(b, y)][x] = false;
    seen[b][a] = true; stack.push([a, b]);
  }
  return { right, down };
}

export function build(scene, o) {
  const { right, down } = carve(o.w, o.h, o.seed), g = group(scene, `Labyrinthe ${o.seed}`), t = Math.min(0.3, o.cell / 5), out = [g], X = o.w * o.cell, Z = o.h * o.cell;
  const names = new Set(scene.objects.map(x => x.name)); names.add(g.name);
  const box = (name, pos, scale, color, collider = true) => {
    let n = name, i = 2; while (names.has(n)) n = `${name} ${i++}`; names.add(n);
    out.push({ ...group(scene, n), name: n, kind: 'cube', parent: g.id, position: pos.map(round), scale: scale.map(round), collider, mesh: { color, texture: '', opacity: 1, metalness: 0, roughness: 0.9, castShadow: true, receiveShadow: true } });
  };
  box('Sol du labyrinthe', [0, -0.1, 0], [X + t, 0.2, Z + t], o.floor);
  let walls = 0;
  // Les murs qui se suivent sont réunis en un seul objet : beaucoup moins d'objets à afficher
  const wall = (x0, z0, x1, z1) => { walls++; box('Mur', [(x0 + x1) / 2 - X / 2, o.height / 2, (z0 + z1) / 2 - Z / 2], [x1 - x0 + t, o.height, z1 - z0 + t], o.color); };
  wall(0, 0, X, 0); wall(0, 0, 0, Z);
  for (let x = 0; x < o.w; x++) for (let y = 0, from = -1; y <= o.h; y++) { const on = y < o.h && right[y][x]; if (on && from < 0) from = y; if (!on && from >= 0) { wall((x + 1) * o.cell, from * o.cell, (x + 1) * o.cell, y * o.cell); from = -1; } }
  for (let y = 0; y < o.h; y++) for (let x = 0, from = -1; x <= o.w; x++) { const on = x < o.w && down[y][x]; if (on && from < 0) from = x; if (!on && from >= 0) { wall(from * o.cell, (y + 1) * o.cell, x * o.cell, (y + 1) * o.cell); from = -1; } }
  const s = o.cell * 0.6;
  box('Départ', [o.cell / 2 - X / 2, 0.03, o.cell / 2 - Z / 2], [s, 0.06, s], '#3fa45b', false); box('Arrivée', [X / 2 - o.cell / 2, 0.03, Z / 2 - o.cell / 2], [s, 0.06, s], '#c24a3d', false);
  scene.objects.push(...out);
  return walls;
}

const uid = () => Math.random().toString(36).slice(2, 10);
const round = v => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));
const random = seed => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const field = (k, label, input) => `<label style="display:grid;grid-template-columns:170px 1fr;align-items:center;gap:8px;margin:5px 0">${label}${input}</label>`;
const number = (k, label, v, min, max, step = 1) => field(k, label, `<input class="f" data-k="${k}" type="number" min="${min}" max="${max}" step="${step}" value="${v}">`);
async function form(api, title, html, ok) {
  let body = null;
  if (!await api.ui.dialog(title, html, { ok, onOpen: b => { body = b; } }) || !body) return null;
  return Object.fromEntries([...body.querySelectorAll('[data-k]')].map(el => [el.dataset.k, el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value]));
}
function freeName(scene, name) {
  const names = new Set(scene.objects.map(o => o.name));
  let n = name, i = 2;
  while (names.has(n)) n = `${name} ${i++}`;
  return n;
}
const group = (scene, name) => ({ id: uid(), name: freeName(scene, name), kind: 'empty', parent: null, active: true, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], script: '', collider: false, rigidbody: { enabled: false, gravity: 1, bounce: 0 } });
