// Stockage en mémoire : ne touche ni aux parties de l'éditeur, ni au profil d'un joueur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { slots, services } from '../renderer/maxy-save.js';
import { gameBridge } from '../renderer/maxywasm.js';
import { readGameText } from '../renderer/maxycs.js';
import { rattleScript } from '../renderer/rattle.js';
import { MAXYCODE_PY } from '../renderer/maxypy.js';
import { buildWww } from '../export/stores/www.js';
import { fileURLToPath } from 'node:url';

function store() {
  const data = new Map();
  return { data, getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) };
}
test('emplacements, versions, relecture, effacement et séparation des projets', () => {
  const fs = store(), a = slots('éditeur/A', fs), b = slots('éditeur/B', fs);
  assert.ok(a.saveSlot('1', 'été : 100', 2)); assert.ok(a.saveSlot('2', 'test'));
  assert.equal(slots('éditeur/A', fs).loadSlot('1', 2), 'été : 100');
  assert.equal(b.slotVersion('1'), 0); assert.equal(a.slotVersion('1'), 2);
  assert.equal(a.loadSlot('1', 1), ''); assert.equal(a.loadSlot('2'), 'test');
  assert.ok(!a.saveSlot('1', 'interdit', -1)); assert.equal(a.loadSlot('1'), 'été : 100');
  assert.ok(a.deleteSlot('1')); assert.equal(a.slotVersion('1'), 0); assert.equal(a.loadSlot('2'), 'test');
});
test('JSON tronqué, altération silencieuse, deux copies perdues et quota saturé', () => {
  const fs = store(), s = slots('jeu', fs);
  s.saveSlot('A', 'hier', 1); s.saveSlot('A', 'demain', 2);
  const k = [...fs.data.keys()].find(n => fs.data.get(n).includes('demain')), other = [...fs.data.keys()].find(n => n !== k);
  fs.data.set(k, fs.data.get(k).replace('demain', 'matin'));
  assert.equal(s.loadSlot('A'), 'hier'); assert.equal(s.slotVersion('A'), 1);
  s.saveSlot('A', 'encore', 3); assert.equal(s.loadSlot('A'), 'encore');
  fs.data.set(k, '{'); assert.equal(s.loadSlot('A'), 'hier');
  fs.setItem = () => { throw Error('quota'); };
  assert.equal(s.saveSlot('A', 'perdu'), false); assert.equal(s.loadSlot('A'), 'hier');
  fs.data.set(other, '!'); assert.equal(s.loadSlot('A'), ''); assert.equal(s.slotVersion('A'), 0);
  assert.equal(slots('privé', null).saveSlot('A', 'x'), false);
});

globalThis.window = { __scProject: { base: 'app://studio/project/A/' }, localStorage: store() };
test('cinématiques, dialogues et quêtes facultatifs, même chargés tard', () => {
  const s = services, events = [];
  s.playCine('a'); s.stopCine(); s.startDialogue('x'); s.nextDialogue(); s.chooseDialogue(1); s.stopDialogue(); s.setQuest('a', 'b');
  assert.equal(s.cinePlaying(), false); assert.equal(s.dialogueActive(), false); assert.equal(s.quest('a'), '');
  window.__maxyCine = { play(n) { events.push(n); this.playing = true; }, stop() { this.playing = false; } };
  window.__maxyDialogue = { start(n) { events.push(n); this.active = true; }, next: () => events.push('suite'), choose: i => events.push(i),
    stop() { this.active = false; }, quest(n, v) { if (v !== undefined) this[n] = v; return this[n]; } };
  s.playCine('intro'); assert.ok(s.cinePlaying()); s.stopCine(); assert.ok(!s.cinePlaying());
  s.startDialogue('salut'); assert.ok(s.dialogueActive()); s.nextDialogue(); s.chooseDialogue(0); s.stopDialogue();
  assert.deepEqual(events, ['intro', 'salut', 'suite', 0]); assert.ok(!s.dialogueActive());
  s.setQuest('clé', 'finie'); assert.equal(s.quest('clé'), 'finie');
});
test('blocs MaxyCode et JavaScript partagent la sauvegarde, même après changement de scène', async () => {
  let ext;
  const scratch = { Cast: { toString: String, toNumber: Number }, vm: { runtime: { on() {} } }, extensions: { register(e) { ext = e; } },
    ArgumentType: {}, BlockType: {}, external: { importModule: () => import('../renderer/maxy-save.js') } };
  new Function('Scratch', 'location', readFileSync(new URL('../renderer/maxy-ext.js', import.meta.url), 'utf8'))(scratch, { href: 'app://studio/' });
  await ext.saveSlot({ K: 'A', V: 'donnée', N: 3 });
  window.__scProject = { ...window.__scProject, scene: {} };
  assert.equal(services.loadSlot('A'), 'donnée'); assert.equal(ext.slotVersion({ K: 'A' }), 3);
  window.__scProject.base = '/jeux-cache/jeu/'; assert.equal(ext.loadSlot({ K: 'A', N: 0 }), '');
  services.saveSlot('A', 'export'); assert.equal(ext.loadSlot({ K: 'A', N: 1 }), 'export');
});
test('Rattle exécute les nouvelles commandes et partage le même emplacement', () => {
  const src = `#![dialect(Rust)]
use maxy::*;
#[derive(Default)]
struct Pilote {}
impl Script for Pilote {
    fn start(&mut self, me: &mut Object) {
        me.drive(1.0, 0.5, 0.0, false);
        me.animation_state(3.0, false, "Idle", "Walk", "Run", "Jump");
        play_cine("intro"); start_dialogue("a"); set_quest("porte", "ouverte");
        save_slot("R", "bonjour", 2); println!("{}", load_slot("R", 2));
    }
}`;
  const events = [], me = { drive: (...a) => events.push(a), animationState: (...a) => events.push(a) };
  rattleScript({ src, rel: 'Pilote.rt', maxy: services, me, print: t => events.push(t) }).start();
  assert.deepEqual(events, [[1, 0.5, 0, false], [3, false, 'Idle', 'Walk', 'Run', 'Jump'], 'bonjour']);
  assert.equal(services.quest('porte'), 'ouverte'); assert.equal(services.slotVersion('R'), 2);
});
test('ponts compilés, noms accentués et textes contenant le séparateur', () => {
  const calls = [], obj = { drive: (...a) => calls.push(a) }, maxy = { ...services, find: n => n === 'Héros' ? obj : null, vars: { score: 3 } };
  const b = gameBridge({ maxy }), g = { maxy, b };
  const call = (head, ...fields) => readGameText(g, '\u0001maxy4:' + head + ':' + fields.map(s => s.length + ':' + s).join(''));
  call('0:1:0.5:0:1', 'Héros', '', '', '', ''); assert.deepEqual(calls, [[1, 0.5, 0, true]]);
  assert.equal(call('7:4:0:0:0', '', 'a:b', 'été:\nà', '', ''), '1');
  assert.equal(b.command(8, null, 'a:b', '', 4), 'été:\nà');
  assert.equal(readGameText(g, 'score'), '3');
});
test('le lecteur exporté inclut les trois modules et conserve Rapier à la demande', () => {
  const dir = p => fileURLToPath(new URL('../' + p, import.meta.url));
  const out = buildWww({ root: dir(''), ui: dir('renderer'), three: dir('node_modules/three') }, { 'scenes/Main.scene': Buffer.from('{"environment":{"physics":"rapier"}}') }, { type: '3d' });
  for (const file of ['maxy-save.js', 'sc3d-vehicule.js', 'sc3d-ragdoll.js', 'rapier/rapier.mjs']) assert.ok(out['studio/' + file], file);
});
test('Python embarqué, dictionnaire et méthodes en snake_case', async () => {
  const { loadPyodide } = await import('pyodide');
  const py = await loadPyodide({ jsglobals: { Maxy: services, Reflect, Object, Array } });
  py.runPython(MAXYCODE_PY);
  const events = [];
  py.globals.set('acteur', { drive: (...a) => events.push(a), standUp: t => events.push(t) });
  py.runPython(`s = _make(Script, acteur, [])
s.drive(0.5, 0, 0, False)
s.stand_up(0.3)
maxy.save_slot("P", {"vies": 3}, 2)
assert maxy.slot_version("P") == 2`);
  assert.deepEqual(events, [[0.5, 0, 0, false], 0.3]); assert.equal(JSON.parse(services.loadSlot('P')).vies, 3);
});
