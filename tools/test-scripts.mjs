// Cycle de vie des scripts sans navigateur. Le jeu, les entrées et les images sont simulés.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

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
