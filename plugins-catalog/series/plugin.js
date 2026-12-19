// Copies en série : ligne, grille ou cercle.
export function activate(api) {
  api.ui.addMenuItem({ label: 'Répéter l\'objet sélectionné…', onClick: open });
  async function open() {
    const src = selected(api); if (!src) return;
    const d = api.storage.get('settings', { shape: 'ligne', count: 5, rows: 3, dx: 2, dy: 0, dz: 2, radius: 5 });
    const pick = field('shape', 'Disposition', `<select class="f" data-k="shape">${['ligne', 'grille', 'cercle'].map(s => `<option value="${s}"${s === d.shape ? ' selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select>`);
    const o = await form(api, `Répéter « ${src.name} »`, pick + number('count', 'Nombre (avec l\'original)', d.count, 2, 200) + number('rows', 'Rangées (grille)', d.rows, 1, 50) + number('dx', 'Écart X (m)', d.dx, -100, 100, 0.1) + number('dy', 'Écart Y (m)', d.dy, -100, 100, 0.1) + number('dz', 'Écart Z (m)', d.dz, -100, 100, 0.1) + number('radius', 'Rayon (cercle, m)', d.radius, 0.1, 500, 0.1), 'Répéter');
    if (!o) return;
    o.count = Math.round(clamp(o.count, 2, 200)); o.rows = Math.round(clamp(o.rows, 1, 50)); for (const k of ['dx', 'dy', 'dz']) o[k] = clamp(o[k], -100, 100); o.radius = clamp(o.radius, 0.1, 500);
    if (o.shape === 'grille' && o.count * o.rows > 600) return api.ui.toast('600 copies au plus dans une grille.', true);
    api.storage.set('settings', o);
    let n = 0;
    await api.scene.update(scene => { n = repeat(scene, scene.objects.find(x => x.id === src.id), o); });
    api.ui.toast(`${n} copie${n > 1 ? 's' : ''} ajoutée${n > 1 ? 's' : ''}.`);
  }
}

export function repeat(scene, src, o) {
  const [x, y, z] = src.position, g = group(scene, `${src.name} en série`), spots = [];
  if (o.shape === 'ligne') for (let i = 1; i < o.count; i++) spots.push([x + i * o.dx, y + i * o.dy, z + i * (o.dz), 0]);
  else if (o.shape === 'grille') { for (let r = 0; r < o.rows; r++) for (let i = 0; i < o.count; i++) if (r || i) spots.push([x + i * o.dx, y, z + r * o.dz, 0]); }
  // L'original est sur le cercle ; les copies tournent avec lui autour du centre
  else for (let i = 1; i < o.count; i++) { const a = i / o.count * Math.PI * 2; spots.push([x + o.radius * Math.sin(a), y + i * o.dy, z - o.radius + o.radius * Math.cos(a), a * 180 / Math.PI]); }
  scene.objects.push(g);
  for (const s of spots) copyTree(scene, src, g.id, c => { c.position = s.slice(0, 3).map(round); c.rotation = [c.rotation[0], round(c.rotation[1] + s[3]), c.rotation[2]]; });
  return spots.length;
}

const uid = () => Math.random().toString(36).slice(2, 10);
const round = v => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));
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
