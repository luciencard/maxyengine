// Disperser : sème des copies de l'objet sélectionné.
import { terrainHeightLocal } from '/studio/sc3d-core.js';

export function activate(api) {
  api.ui.addMenuItem({ label: 'Disperser l\'objet sélectionné…', onClick: open });
  async function open() {
    const src = selected(api); if (!src) return;
    const d = api.storage.get('settings', { count: 30, radius: 20, gap: 1.5, min: 0.7, max: 1.3, turn: true, seed: 1 });
    const o = await form(api, `Disperser « ${src.name} »`, number('count', 'Copies', d.count, 1, 400) + number('radius', 'Rayon de la zone (m)', d.radius, 1, 500) + number('gap', 'Distance minimale (m)', d.gap, 0, 100, 0.1)
      + number('min', 'Taille la plus petite', d.min, 0.05, 20, 0.05) + number('max', 'Taille la plus grande', d.max, 0.05, 20, 0.05) + check('turn', 'Tourner au hasard', d.turn) + number('seed', 'Numéro du tirage', d.seed, 1, 999999), 'Disperser');
    if (!o) return;
    o.count = Math.round(clamp(o.count, 1, 400)); o.radius = clamp(o.radius, 1, 500); o.gap = clamp(o.gap, 0, 100); o.min = clamp(o.min, 0.05, 20); o.max = Math.max(o.min, clamp(o.max, 0.05, 20)); o.seed = Math.round(clamp(o.seed, 1, 999999));
    api.storage.set('settings', o);
    let placed = 0;
    await api.scene.update(scene => { placed = scatter(scene, scene.objects.find(x => x.id === src.id), o); });
    if (placed < o.count) api.ui.toast(`${placed} copies sur ${o.count} : la zone est trop petite pour garder cette distance.`);
    else api.ui.toast(`${placed} copies placées.`);
  }
}

export function scatter(scene, src, o) {
  const rnd = random(o.seed * 7919 + 13), g = group(scene, `${src.name} dispersés`), spots = [[src.position[0], src.position[2]]];
  const land = scene.objects.find(x => x.kind === 'terrain' && x.terrain && !x.parent);
  const ground = (x, z) => { if (!land) return null; const [sx, sy, sz] = land.scale; const lx = (x - land.position[0]) / sx, lz = (z - land.position[2]) / sz; if (Math.max(Math.abs(lx), Math.abs(lz)) > land.terrain.size / 2) return null; return land.position[1] + terrainHeightLocal(land.terrain, lx, lz) * sy; };
  const lift = land ? src.position[1] - (ground(src.position[0], src.position[2]) ?? src.position[1]) : 0;
  scene.objects.push(g);
  let placed = 0;
  for (let tries = 0; placed < o.count && tries < o.count * 40; tries++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * o.radius, x = src.position[0] + Math.cos(a) * r, z = src.position[2] + Math.sin(a) * r;
    if (o.gap && spots.some(s => Math.hypot(s[0] - x, s[1] - z) < o.gap)) continue;
    const y = ground(x, z); if (land && y == null) continue;
    const k = o.min + rnd() * (o.max - o.min), turn = rnd() * 360;
    copyTree(scene, src, g.id, c => {
      // Un objet posé au sol par son centre (cube…) reste posé quand sa taille change
      const half = c.mesh && ['cube', 'sphere', 'cylinder', 'cone', 'capsule'].includes(c.kind) ? c.position[1] * (k - 1) : 0;
      c.position = [round(x), round(y == null ? src.position[1] + half : y + lift * k), round(z)]; c.scale = c.scale.map(v => round(v * k)); if (o.turn) c.rotation = [c.rotation[0], round(turn), c.rotation[2]];
    });
    spots.push([x, z]); placed++;
  }
  return placed;
}

const uid = () => Math.random().toString(36).slice(2, 10);
const round = v => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));
const random = seed => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const field = (k, label, input) => `<label style="display:grid;grid-template-columns:170px 1fr;align-items:center;gap:8px;margin:5px 0">${label}${input}</label>`;
const number = (k, label, v, min, max, step = 1) => field(k, label, `<input class="f" data-k="${k}" type="number" min="${min}" max="${max}" step="${step}" value="${v}">`);
const check = (k, label, v) => field(k, label, `<input data-k="${k}" type="checkbox"${v ? ' checked' : ''}>`);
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
// Copie un objet avec tout ce qu'il contient, sous un nouveau parent
function copyTree(scene, source, parent, change) {
  const out = [], names = new Set(scene.objects.map(o => o.name));
  const name = base => { let n = base, i = 2; while (names.has(n)) n = `${base} ${i++}`; names.add(n); return n; };
  const add = (o, to, first) => {
    const c = JSON.parse(JSON.stringify(o)); c.id = uid(); c.parent = to; c.name = name(o.name);
    if (first) change(c);
    out.push(c);
    for (const k of scene.objects.filter(x => x.parent === o.id)) add(k, c.id, false);
  };
  add(source, parent, true);
  scene.objects.push(...out);
}
function selected(api) {
  if (api.project.type !== '3d') { api.ui.toast('ce plugin marche dans les projets 3D.', true); return null; }
  const o = api.selection.get() && api.scene.find(api.selection.get());
  if (!o) { api.ui.toast('sélectionne d\'abord un objet dans la scène.', true); return null; }
  if (o.parent) { api.ui.toast('choisis un objet qui n\'est pas rangé dans un autre.', true); return null; }
  return o;
}
