// Essais du pont WebAssembly : garde des boucles, table des lignes, chargeur. node tools/test-wasm.mjs
// Les modules sont assemblés ici, octet par octet : aucun compilateur n'est nécessaire, et rien de tout cela ne prouve que le C++ compile.
import { createRequire } from 'node:module';
import { wasmScript, gameBridge, lineAt } from '../renderer/maxywasm.js';
const { guard, lines, strip, lineMap } = createRequire(import.meta.url)('../compilers/wasm-guard.js');

let ok = 0, ko = 0;
const test = (name, f) => { try { f(); ok++; console.log('  ok  ' + name); } catch (e) { ko++; console.log('  NON ' + name + ' : ' + (e.stack || e)); } };
const eq = (a, b, m = '') => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${m} attendu ${y}, reçu ${x}`); };
const fails = f => { try { f(); } catch (e) { return e; } throw new Error('aucune erreur'); };

// ---------- Petit assembleur ----------
const I = 0x7f, D = 0x7c, VOID = 0x40;
const u = n => { const o = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return o; };
const s = n => { const o = []; for (;;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && (b & 64))) { o.push(b); return o; } o.push(b | 128); } };
const str = t => { const b = [...Buffer.from(t)]; return [...u(b.length), ...b]; };
const f64 = v => [0x44, ...new Uint8Array(new Float64Array([v]).buffer)], i32 = v => [0x41, ...s(v)];
const vec = list => [...u(list.length), ...list.flat()], sect = (id, body) => [id, ...u(body.length), ...body];
const custom = (name, body) => sect(0, [...str(name), ...body]);
/** imports : [[nom, params, résultats]], funcs : [{ name, p, r, locals, code }], data : [[adresse, octets]] */
function wasm({ imports = [], funcs, data = [], globals = [], extra = [], from = 'maxy' }) {
  const types = [...imports.map(i => [i[1], i[2]]), ...funcs.map(f => [f.p || [], f.r || []])];
  return Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...sect(1, vec(types.map(([p, r]) => [0x60, ...vec(p.map(x => [x])), ...vec(r.map(x => [x]))]))),
    ...sect(2, vec(imports.map((i, k) => [...str(from), ...str(i[0]), 0, ...u(k)]))),
    ...sect(3, vec(funcs.map((_, k) => u(imports.length + k)))), ...sect(5, [1, 0, 1]),
    ...(globals.length ? sect(6, vec(globals.map(v => [I, 1, ...i32(v), 0x0b]))) : []),
    ...sect(7, vec([[...str('memory'), 2, 0], ...funcs.filter(f => f.name).map(f => [...str(f.name), 0, ...u(imports.length + funcs.indexOf(f))])])),
    ...sect(10, vec(funcs.map(f => { const b = [...vec((f.locals || []).map(t => [1, t])), ...f.code, 0x0b]; return [...u(b.length), ...b]; }))),
    ...(data.length ? sect(11, vec(data.map(([at, b]) => [0, ...i32(at), 0x0b, ...u(b.length), ...b]))) : []), ...extra]);
}
const TICK = ['tick', [], []];
const compile = b => new WebAssembly.Module(b);

console.log('Garde des boucles');
/** somme de 0 à n-1, avec deux boucles imbriquées et toutes sortes d'instructions autour */
const sum = { name: 'sum', p: [I], r: [I], locals: [I, I], code: [0x02, VOID, 0x03, VOID, 0x20, 1, 0x20, 0, 0x4e, 0x0d, 1, 0x20, 2, 0x20, 1, 0x6a, 0x21, 2, 0x20, 1, ...i32(1), 0x6a, 0x21, 1, 0x0c, 0, 0x0b, 0x0b, 0x20, 2] };
const endless = { name: 'endless', code: [0x03, VOID, 0x0c, 0, 0x0b] };
const mixed = { name: 'mixed', p: [I], r: [D], code: [...i32(64), 0x20, 0, 0x36, 2, 0, 0x02, VOID, 0x02, VOID, 0x20, 0, 0x0e, 1, 0, 1, 0x0b, 0x0b, ...i32(8), ...i32(0), ...i32(16), 0xfc, 11, 0, ...f64(3), ...i32(64), 0x28, 2, 0, 0xb7, 0xa0] };
test('le résultat des fonctions ne change pas, avec ou sans variable globale', () => {
  for (const globals of [[], [7, 9]]) {
    const g = guard(wasm({ imports: [TICK], funcs: [sum, mixed], globals })); let n = 0;
    const e = new WebAssembly.Instance(compile(g.bytes), { maxy: { tick: () => { n++; } } }).exports;
    eq(e.sum(1000), 499500); eq(e.mixed(5), 8); eq(n, 0); e.sum(200000); eq(n, 3, 'vérifications pour 200 001 tours :');
  }
});
test('une boucle sans fin est arrêtée par la garde', () => {
  const g = guard(wasm({ imports: [TICK], funcs: [endless] })); let n = 0;
  const e = new WebAssembly.Instance(compile(g.bytes), { maxy: { tick: () => { if (++n === 5) throw new Error('assez'); } } }).exports;
  eq(fails(() => e.endless()).message, 'assez');
});
test('un fichier sans garde ou qui n\'est pas du WebAssembly est refusé', () => {
  eq(/garde des boucles/.test(fails(() => guard(wasm({ imports: [['log', [I, I, I], []]], funcs: [endless] }))).message), true);
  eq(/pas du WebAssembly/.test(fails(() => guard(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]))).message), true);
});

console.log('Table des lignes');
const n4 = v => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255], z = t => [...Buffer.from(t), 0];
const LENS = [0, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 1];
/** rows : [[adresse, fichier, ligne]…], écrits avec les instructions étendues, normales et « spéciales » */
function program(rows, end) {
  const o = [0, 5, 2, ...n4(rows[0][0]), 4, ...u(rows[0][1]), 3, ...s(rows[0][2] - 1), 1]; let [a, f, l] = rows[0];
  for (const [x, y, w] of rows.slice(1)) {
    if (y !== f) o.push(4, ...u(y)); const da = x - a, dl = w - l, sp = da * 14 + dl + 5 + 13;
    if (dl >= -5 && dl < 9 && sp < 256) o.push(sp); else o.push(2, ...u(da), 3, ...s(dl), 1);
    a = x; f = y; l = w;
  }
  return [...o, 2, ...u(end - a), 0, 1, 1];
}
const unit = (ver, tables, prog) => { const rest = [1, 1, 1, 256 - 5, 14, 13, ...LENS, ...tables], body = [ver, 0, ...(ver >= 5 ? [4, 0] : []), ...n4(rest.length), ...rest, ...prog]; return [...n4(body.length), ...body]; };
const ROWS = [[10, 1, 4], [14, 1, 5], [30, 1, 3], [400, 1, 90], [402, 2, 7]];
const v4 = custom('.debug_line', unit(4, [...z('/src/scripts'), ...z('/usr/include'), 0, ...z('A.cpp'), 1, 0, 0, ...z('vector'), 2, 0, 0, 0], program(ROWS, 420)));
const v5 = [...custom('.debug_line', unit(5, [1, 1, 0x1f, 2, ...n4(0), ...n4(13), 2, 1, 0x1f, 2, 0x0b, 3, ...n4(26), 0, ...n4(26), 0, ...n4(32), 1], program(ROWS, 420))), ...custom('.debug_line_str', [...z('/src/scripts'), ...z('/usr/include'), ...z('A.cpp'), ...z('vector')])];
for (const [name, extra] of [['DWARF 4', v4], ['DWARF 5', v5]]) test(`${name} : fichiers et lignes`, () => {
  const t = lines(wasm({ imports: [TICK], funcs: [sum], extra })), f = t.table.map(([a, i, l]) => [a, i < 0 ? '' : t.files[i], l]);
  eq(f, [...ROWS.map(([a, i, l]) => [a, i === 1 ? '/src/scripts/A.cpp' : '/usr/include/vector', l]), [420, '', 0]]);
});
test('après la garde, une erreur retrouve sa ligne', () => {
  // deux fonctions ; la seconde s'arrête après sa boucle, au « unreachable »
  const boom = { name: 'boom', code: [0x02, VOID, 0x03, VOID, 0x0b, 0x0b, 0x01, 0x01, 0x00] }, plain = wasm({ imports: [TICK], funcs: [sum, boom] });
  const body = plain.lastIndexOf(0x0b), start = new WebAssembly.Module(plain) && codeStart(plain), trap = body - 1 - start;
  const extra = custom('.debug_line', unit(4, [...z('/src/scripts'), 0, ...z('A.cpp'), 1, 0, 0, 0], program([[trap - 8, 1, 11], [trap, 1, 12]], trap + 2)));
  const raw = wasm({ imports: [TICK], funcs: [sum, boom], extra }), g = guard(raw), map = lineMap(raw, g.moved, f => f.startsWith('/src/')), small = strip(g.bytes);
  const e = fails(() => new WebAssembly.Instance(compile(small), { maxy: { tick() {} } }).exports.boom());
  const at = parseInt(/wasm-function\[\d+\]:0x([0-9a-f]+)/.exec(e.stack)[1], 16) - (codeStart(g.bytes) - codeStart(small));
  eq(lineAt({ ...map, at: map.at.map(a => a - (codeStart(g.bytes) - codeStart(small))) }, at), { file: '/src/scripts/A.cpp', line: 12 });
});
test('une erreur dans le code du moteur recopié donne la ligne du script, sans sortir de la fonction', () => {
  const map = { files: ['a.cpp'], at: [10, 20, 30, 40, 50, 60], line: [4, 5, 0, 0, 0, 9], file: [0, 0, -1, -2, -1, 0] };
  eq([lineAt(map, 5), lineAt(map, 25).line, lineAt(map, 35).line, lineAt(map, 45), lineAt(map, 55), lineAt(map, 60).line], [null, 5, 5, null, null, 9]);
});
function codeStart(b) { let i = 8; const rd = () => { let r = 0, k = 0, x; do { x = b[i++]; r |= (x & 127) << k; k += 7; } while (x & 128); return r; }; for (;;) { const id = b[i++], n = rd(); if (id === 10) return i; i += n; } }

console.log('Chargeur');
const IMPORTS = [TICK, ['log', [I, I, I], []], ['panic', [I, I], []], ['object_get', [I, I], [D]], ['object_set', [I, I, D], []], ['object_find', [I, I], [I]], ['var_set', [I, I, D], []], ['var_get', [I, I], [D]], ['object_name', [I, I, I], [I]], ['object_text', [I, I, I, I, D], [D]]];
const FN = Object.fromEntries(IMPORTS.map((i, k) => [i[0], k])), go = n => [0x10, FN[n]], own = k => [0x10, IMPORTS.length + k];
const script = (over = {}, abi = 1) => wasm({
  imports: IMPORTS, globals: [0], data: [[0, [...Buffer.from('né score Porte')]]],
  funcs: [{ name: 'maxy_abi', r: [I], code: i32(abi) }, { name: 'maxy_create', p: [I], code: [0x20, 0, 0x24, 0] }, { name: 'maxy_text', p: [I], r: [I], code: i32(1024) },
    { name: 'maxy_start', r: [I], code: over.start || i32(1) }, { name: 'maxy_update', p: [D], r: [I], code: over.update || i32(1) },
    { name: 'maxy_message', p: [I], r: [I], code: over.message || i32(1) }, { name: 'maxy_collision', p: [I], r: [I], code: over.collision || i32(1) }, ...(over.more || [])]
});
function world(over, abi) {
  const said = [], porte = { o: { parent: {}, rotation: {}, scale: {} }, name: 'Porte', x: 5 }, me = { o: { parent: {}, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } }, name: 'Héros', x: 1, y: 2, z: 3, velocity: null, touching: t => t === 'Porte' };
  const maxy = { vars: {}, find: n => (n === 'Porte' ? porte : null), time: 0 }; let blocked = false;
  const build = () => wasmScript({ module: compile(guard(script(over, abi), 1000).bytes), rel: 'scripts/A.cpp', me, maxy, say: (t, l) => said.push([l, t]), stuck: () => blocked });
  return { said, me, porte, maxy, build, block: () => { blocked = true; } };
}
const me = [0x23, 0];
test('lire et écrire un objet, une variable, la console', () => {
  const w = world({ start: [...i32(0), ...i32(0), ...i32(3), ...go('log'), ...me, ...i32(0), ...me, ...i32(0), ...go('object_get'), ...f64(2.5), 0xa0, ...go('object_set'), ...me, ...i32(4), ...f64(90), ...go('object_set'), ...i32(4), ...i32(5), ...f64(12), ...go('var_set'), ...i32(0)] });
  w.build().start(); eq(w.said, [['log', 'né']]); eq(w.me.x, 3.5); eq(w.me.o.rotation.y, Math.PI / 2); eq(w.maxy.vars, { score: 12 });
});
test('find() : le même objet garde le même numéro, un nom inconnu donne 0', () => {
  const find = n => [...i32(10), ...i32(n), ...go('object_find')];
  const w = world({ start: [...i32(4), ...i32(5), ...find(5), ...find(5), 0x46, ...find(4), 0x45, 0x6a, 0xb7, ...go('var_set'), ...i32(0)] }); w.build().start(); eq(w.maxy.vars.score, 2);
});
test('une méthode non écrite n\'est appelée qu\'une fois', () => { const a = world({}).build(); a.update(0.1); eq('update' in a, false); });
test('message reçu en UTF-8, collision avec le bon objet', () => {
  const w = world({ message: [...i32(0), ...i32(1024), 0x20, 0, ...go('log'), ...i32(0)], collision: [0x20, 0, ...i32(0), ...f64(8), ...go('object_set'), ...i32(0)] }), a = w.build();
  a.onMessage('départ'); a.onMessage(''); eq(w.said.map(x => x[1]), ['départ', '']); a.onCollision(w.porte); eq(w.porte.x, 8); eq(w.me.x, 1);
});
test('panic, objet vide, mémoire hors limites, division par zéro, NaN : une phrase simple', () => {
  const said = (code, re) => { const e = fails(() => world({ start: code }).build().start()); if (!re.test(e.message)) throw new Error('message : ' + e.message); };
  said([...i32(4), ...i32(5), ...go('panic'), ...i32(0)], /^score$/); said([...i32(0), ...i32(0), ...go('object_get'), 0x1a, ...i32(0)], /objet vide/);
  said([...i32(-8), 0x28, 2, 0], /mémoire hors limites/); said([...i32(1), ...i32(0), 0x6d], /division entière par zéro/); said([0x00], /arrêté lui-même/);
  said([...me, ...i32(0), ...f64(NaN), ...go('object_set'), ...i32(0)], /nombre impossible/);
});
test('boucle sans fin et récursion sans fin', () => {
  const w = world({ start: [0x03, VOID, 0x0c, 0, 0x0b, ...i32(0)] }), a = w.build(); w.block(); eq(/boucle sans fin/.test(fails(() => a.start()).message), true);
  const r = world({ start: own(3) }).build(); eq(/appels imbriqués/.test(fails(() => r.start()).message), true);
});
test('autre version de l\'interface, demande inconnue, fichier étranger : refusés', () => {
  eq(/autre version/.test(fails(() => world({}, 2).build()).message), true);
  const other = b => fails(() => wasmScript({ module: compile(b), me: {}, maxy: {}, say() {}, stuck: () => false })).message;
  eq(/ne connaît pas/.test(other(wasm({ imports: [['fichier_effacer', [], []]], funcs: [sum] }))), true);
  eq(/pas un script/.test(other(wasm({ imports: [TICK], funcs: [sum] }))), true);
});

console.log('Tuiles et lumières 2D');
test('cartes de tuiles : chaque action appelle la bonne fonction, NaN est refusé', () => {
  const J = [], T = Object.fromEntries(['get', 'set', 'at', 'solidAt', 'fill', 'scroll'].map(k => [k, (...a) => { J.push([k, ...a]); return k === 'solidAt' ? true : 7; }]));
  const b = gameBridge({ maxy: { tiles: T }, say() {} }); eq([0, 1, 2, 3, 4, 5].map(a => b.tile(a, 'Sol', 1, 2, 3, 4, 5)), [7, 0, 7, 1, 0, 0]);
  eq(J, [['get', 'Sol', 1, 2], ['set', 'Sol', 1, 2, 3], ['at', 'Sol', 1, 2], ['solidAt', 'Sol', 1, 2], ['fill', 'Sol', 1, 2, 3, 4, 5], ['scroll', 'Sol', 1, 2]]);
  eq(/nombre impossible/.test(fails(() => b.tile(5, 'Sol', NaN, 0, 0, 0, 0)).message), true);
});
test('lumières : créer, régler, suivre, lire, éteindre ; une lumière absente ne casse rien', () => {
  const m = new Map(), L = { enabled: false, darkness: 0.5, ambient: '', get: n => m.get(n) || null, create: (n, x, y, radius, color) => m.set(n, { x, y, radius, color, follow: '' }), remove: n => m.delete(n) };
  const b = gameBridge({ maxy: { lights: L, find: n => (n === 'Zoé' ? { x: 50, y: 60 } : null) }, say() {} }), g = t => b.light(6, 'T', t, 0, 0, 0);
  b.light(0, 'T', '#fff', 1, 2, 90); eq([g('x'), g('y'), g('radius'), g('visible')], [1, 2, 90, 1]); b.light(5, 'T', 'radius', -4, 0, 0); b.light(5, 'T', 'glow', 0.5, 0, 0); b.light(5, 'T', 'constructor', 9, 0, 0); eq([g('radius'), g('glow'), Object.hasOwn(m.get('T'), 'constructor')], [0, 0.5, false]);
  b.light(3, 'T', 'Zoé', 0, 20, 0); eq([g('x'), g('y')], [50, 80]); b.light(2, 'T', '', 5, 6, 0); eq([g('x'), g('y'), m.get('T').follow], [5, 6, '']);
  b.light(5, 'T', 'visible', 0, 0, 0); eq(g('visible'), 0); b.light(7, '', 'enabled', 1, 0, 0); b.light(7, '', 'darkness', 0.9, 0, 0); b.light(9, '', '#123', 0, 0, 0); eq([b.light(8, '', 'enabled', 0, 0, 0), b.light(8, '', 'darkness', 0, 0, 0), L.ambient], [1, 0.9, '#123']);
  b.light(1, 'T', '', 0, 0, 0); eq([m.size, g('radius'), b.light(2, 'Rien', '', 1, 1, 0)], [0, 0, 0]);
});

console.log(`\n${ok} réussis, ${ko} en échec`); process.exit(ko ? 1 : 0);
