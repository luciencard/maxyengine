// Cycle de vie des scripts sans navigateur. Le jeu, les entrées et les images sont simulés.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';

globalThis.window = globalThis;
globalThis.addEventListener = globalThis.requestAnimationFrame = () => {};
// Les deux minuteries du moteur ne doivent pas retenir Node à la fin des essais.
const interval = setInterval, timeout = setTimeout;
globalThis.setInterval = (...args) => interval(...args).unref();
globalThis.setTimeout = (f, ms, ...args) => ms === 20000 ? timeout(f, ms, ...args).unref() : timeout(f, ms, ...args);
const scripts = await import('../renderer/maxyjs.js');
const moduleJs = source => 'data:text/javascript,' + encodeURIComponent(source + '\n//');

function partie(t) {
  const events = globalThis.appels = [], runtime = new EventEmitter(), target = {};
  runtime.getSpriteTargetByName = () => target;
  runtime.on('SC_PRINT', e => events.push(e.text));
  const obj = { userData: { id: 1 } }, W = window.__sc3d = { objects: new Map([[1, obj]]), api: { listen(life) { W.life = life; } } };
  const project = { type: '3d', scene: { objects: [{ id: 1, name: 'Cube', script: 'Cube.js' }] } };
  const base = moduleJs(`export default {
    start() { appels.push('start'); }, update() { appels.push('image'); }, fixedUpdate() { appels.push('pas'); },
    onMessage() { appels.push('message'); }, onCollision() { appels.push('collision'); },
    onClick() { appels.push('clic'); }, onDestroy() { appels.push('fin'); }, __free() { appels.push('libéré'); }
  }`);
  t.after(() => scripts.stop());
  return { events, obj, W, target, options: { runtime, project, base } };
}

test('après destruction, aucun rappel et une seule libération', async t => {
  const { events, obj, W, target, options } = partie(t);
  await scripts.start(options);
  const envoyer = () => {
    window.__maxyStep(1 / 60); W.life.fixed(1 / 60);
    scripts.hat('event_whenbroadcastreceived', { BROADCAST_OPTION: 'test' });
    W.life.hit(obj, {}); scripts.hat('sc3dengine_whenClicked', {}, target);
  };
  envoyer();
  assert.deepEqual(events, ['start', 'image', 'pas', 'message', 'collision', 'clic']);
  events.length = 0;
  W.objects.delete(1); W.life.removed(obj);
  envoyer(); W.life.removed(obj); scripts.stop();
  assert.deepEqual(events, ['fin', 'libéré']);
});

test('arrêter pendant le chargement annule le démarrage et libère la physique', async t => {
  const { events, W, options } = partie(t);
  let ouvrir;
  W.ready = new Promise(resolve => { ouvrir = resolve; });
  const lancement = scripts.start(options);
  await new Promise(resolve => timeout(resolve, 0));
  scripts.stop(); ouvrir(); await lancement;
  assert.deepEqual(events, []); assert.ok(!W.life); assert.ok(!W.hold);
});

test('un redémarrage immédiat garde seulement la nouvelle partie', async t => {
  const { events, W, options } = partie(t);
  const ancien = scripts.start({ ...options, base: moduleJs('export default { start() { appels.push("ancien"); } }') });
  scripts.stop();
  await Promise.all([ancien, scripts.start(options)]);
  W.life.fixed(1 / 60); scripts.stop();
  assert.deepEqual(events, ['start', 'pas', 'fin', 'libéré']); assert.ok(!W.hold);
});

test('arrêt avant la fin de l’import de scui-ext, puis relance', async t => {
  const { events, options: { runtime, project } } = partie(t);
  window.__scProject = project;
  // L’extension importe un module témoin par une URL en mémoire. La promesse reste en attente jusqu’au feu vert.
  let ouvrir;
  globalThis.attente = new Promise(resolve => { ouvrir = resolve; });
  const url = moduleJs('await attente; export function start() { appels.push("début"); } export function stop() { appels.push("arrêt"); }');
  const src = readFileSync(new URL('../renderer/scui-ext.js', import.meta.url), 'utf8');
  const charger = new Function('Scratch', 'URL', 'location', src);
  charger({ vm: { runtime }, extensions: { register() {} } }, class { href = url; }, { href: 'app://studio' });
  runtime.emit('PROJECT_START'); runtime.emit('PROJECT_STOP_ALL');
  ouvrir(); await import(url); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, []);
  runtime.emit('PROJECT_START'); await new Promise(resolve => setImmediate(resolve));
  runtime.emit('PROJECT_STOP_ALL');
  assert.deepEqual(events, ['début', 'arrêt']);
});
