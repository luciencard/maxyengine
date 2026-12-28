// Scripts JavaScript de MaxyEngine : un objet peut avoir un script .js à la place d'un script MaxyCode.
// Le script exporte une classe qui étend Maxy.Script :
//
//   export default class extends Maxy.Script {
//     start() { this.speed = 4; }
//     update(dt) { this.x += Maxy.axis('horizontal') * this.speed; }
//   }
//
// Le code s'exécute tel quel dans le moteur (pas de traduction) : c'est le langage le plus rapide de MaxyEngine.
// Variables de la Scène, messages, interface et clips sont partagés avec MaxyCode.

import { net } from './maxynet.js';
import { services } from './maxy-save.js';
import { pythonScript } from './maxypy.js';
import { rattleScript } from './rattle.js';
import { wasmScript } from './maxywasm.js';
import { csharpGame } from './maxycs.js';

const D2R = Math.PI / 180;
let session = 0;
let state = null;

// ---------- Entrées ----------
const keys = new Set(), pressed = new Set();
const norm = k => String(k).toLowerCase().replace(/^key(?=[a-z]$)/, '').replace(/^digit(?=\d$)/, '');
addEventListener('keydown', e => { const c = norm(e.code), k = norm(e.key === ' ' ? 'space' : e.key); if (!keys.has(c)) { pressed.add(c); pressed.add(k); } keys.add(c); keys.add(k); });
addEventListener('keyup', e => { keys.delete(norm(e.code)); keys.delete(norm(e.key === ' ' ? 'space' : e.key)); });
addEventListener('blur', () => keys.clear());
function pad(i) {
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  const v = pads.length ? pads[0].axes[i] || 0 : 0;
  return Math.abs(v) < 0.15 ? 0 : v;
}

// ---------- Objets ----------
function print(text, level = 'log', who = '') {
  if (state) state.runtime.emit('SC_PRINT', { text: String(text), level, who });
}
const show = v => (typeof v === 'string' ? v : (() => { try { return JSON.stringify(v); } catch { return String(v); } })());

/** Objet 2D : un lutin du moteur Scratch. */
class Sprite2D {
  constructor(target) { this.t = target; }
  get name() { return this.t.getName(); }
  get x() { return this.t.x; } set x(v) { this.t.setXY(+v, this.t.y); }
  get y() { return this.t.y; } set y(v) { this.t.setXY(this.t.x, +v); }
  get direction() { return this.t.direction; } set direction(v) { this.t.setDirection(+v); }
  get size() { return this.t.size; } set size(v) { this.t.setSize(+v); }
  get visible() { return this.t.visible; } set visible(v) { this.t.setVisible(!!v); }
  get costume() { const c = this.t.getCostumes()[this.t.currentCostume]; return c ? c.name : ''; }
  set costume(v) {
    const list = this.t.getCostumes();
    const i = typeof v === 'number' ? v - 1 : list.findIndex(c => c.name === String(v));
    if (i >= 0 && i < list.length) this.t.setCostume(i);
  }
  get ghost() { return this.t.effects.ghost; } set ghost(v) { this.t.setEffect('ghost', +v); }
  goTo(x, y) { this.t.setXY(+x, +y); }
  move(steps) { const a = (90 - this.t.direction) * D2R; this.t.setXY(this.t.x + Math.cos(a) * steps, this.t.y + Math.sin(a) * steps); }
  turn(deg) { this.t.setDirection(this.t.direction + +deg); }
  pointTowards(x, y) { this.t.setDirection(90 - Math.atan2(y - this.t.y, x - this.t.x) / D2R); }
  say(text, seconds) {
    const t = this.t, rt = state.runtime;
    rt.emit('SAY', t, 'say', text == null ? '' : show(text));
    if (seconds) setTimeout(() => rt.emit('SAY', t, 'say', ''), seconds * 1000);
  }
  touching(what = 'anything') {
    const w = String(what).toLowerCase();
    if (w === 'edge' || w === 'bord') return this.t.isTouchingEdge();
    if (w === 'mouse' || w === 'souris') return this.t.isTouchingObject('_mouse_');
    if (w === 'anything' || w === 'tout') return state.runtime.targets.some(o => o !== this.t && o.isOriginal && !o.isStage && this.t.isTouchingSprite(o.getName()));
    return this.t.isTouchingSprite(String(what));
  }
  distanceTo(name) { const o = Maxy.find(name); return o ? Math.hypot(o.x - this.x, o.y - this.y) : Infinity; }
}

/** Objet 3D : un objet three.js du monde de MaxyEngine. */
class Object3D {
  constructor(obj) { this.o = obj; }
  get W() { return window.__sc3d; }
  get name() { return this.o.name; }
  get object3D() { return this.o; }
  get position() { return this.o.position; }
  get rotation() { return this.o.rotation; }
  get scale() { return this.o.scale; }
  get x() { return this.o.position.x; } set x(v) { this.o.position.x = +v; }
  get y() { return this.o.position.y; } set y(v) { this.o.position.y = +v; }
  get z() { return this.o.position.z; } set z(v) { this.o.position.z = +v; }
  get visible() { return this.o.visible; } set visible(v) { this.o.visible = !!v; }
  get body() { return this.W.bodies.get(this.o) || null; }
  get velocity() { const b = this.body; return b ? b.v : null; }
  get onGround() { const b = this.body; return !!(b && b.grounded); }
  /** Déplace l'objet en tenant compte des collisions (comme les blocs de mouvement). */
  move(dx, dy = 0, dz = 0) { const v = this.o.position.clone().set(+dx, +dy, +dz); this.W.api.move(this.o, v, this.body); }
  moveForward(d) {
    const v = this.o.position.clone().set(0, 0, 1).applyQuaternion(this.o.quaternion);
    v.y = 0; if (v.lengthSq() < 1e-9) return; v.normalize().multiplyScalar(+d);
    this.W.api.move(this.o, v, this.body);
  }
  rotate(x = 0, y = 0, z = 0) { this.o.rotation.x += x * D2R; this.o.rotation.y += y * D2R; this.o.rotation.z += z * D2R; }
  lookAt(a, y, z) {
    if (typeof a === 'string') { const t = Maxy.find(a); if (t && t.o) this.o.lookAt(t.o.getWorldPosition(this.o.position.clone())); }
    else this.o.lookAt(+a, +y, +z);
  }
  physics(on = true) { this.W.api.physics(this.o, !!on); }
  jump(force = 6) { const b = this.body; if (b && b.grounded) { b.v.y = +force; b.grounded = false; } }
  setColor(c) {
    this.o.traverse(m => {
      if (!m.isMesh || !m.material || !m.material.color) return;
      if (!m.userData.ownMat) { m.material = m.material.clone(); m.userData.ownMat = true; }
      m.material.color.set(c);
    });
  }
  playAnimation(name, once = false) { this.W.api.playAnim(this.o, name, once); }
  /** Rapier, +Z vers l'avant. Les commandes restent valables jusqu'au prochain appel. */
  vehicle(options) { return !!this.W?.api?.vehicle?.(this.o, options); }
  drive(gas, steer = 0, brake = 0, handbrake = false) { return !!this.W?.api?.drive?.(this.o, gas, steer, brake, handbrake); }
  get vehicleSpeed() { return this.W?.api?.vehicleSpeed?.(this.o) ?? 0; }
  ragdoll(x = 0, y = 0, z = 0) { return !!this.W?.api?.ragdoll?.(this.o, x, y, z); }
  standUp(seconds = 0.4) { this.W?.api?.standUp?.(this.o, seconds); }
  fadeAnimation(name, seconds = 0.25) { return !!this.W?.api?.blendAnim?.(this.o, name, '', 0, seconds); }
  blendAnimation(a, b, weight, seconds = 0.25) { return !!this.W?.api?.blendAnim?.(this.o, a, b, weight, seconds); }
  animationState(speed, airborne = false, ...clips) { return !!this.W?.api?.animState?.(this.o, speed, airborne, ...clips); }
  touching(name = 'anything') { return this.W.api.touching(this.o, name); }
  distanceTo(name) { const t = Maxy.find(name); return t && t.o ? this.o.getWorldPosition(this.o.position.clone()).distanceTo(t.o.getWorldPosition(this.o.position.clone())) : Infinity; }
  destroy() { this.W.api.remove(this.o); }
  /** Rocher : le casse en deux éclats (dir : [x, y, z], direction du coup). */
  breakApart(dir) { return this.W.api.breakRock(this.o, dir); }
  /** Marche vers un objet (son nom) ou un point, en contournant les obstacles. walkTo('Joueur', 3) ou walkTo(x, y, z, 3). */
  walkTo(a, b, c, d) { if (typeof a === 'string') { const t = Maxy.find(a); if (t && t.o && t.o !== this.o) this.W.api.walkTo(this.o, t.o, b ?? 3); } else this.W.api.walkTo(this.o, { x: +a, y: +b, z: +c }, d ?? 3); }
  stopWalking() { this.W.api.stopWalking(this.o); }
  get walking() { return this.W.api.walking(this.o); }
  /** Longueur du chemin jusqu'à un objet, ou -1 s'il est inaccessible. */
  pathLength(name) { const t = Maxy.find(name); return t && t.o ? this.W.api.pathLength(this.o, t.o) : -1; }
  /** Cet objet voit-il l'autre (devant lui, sans mur entre les deux, à max mètres au plus) ? */
  canSee(name, max) { const t = Maxy.find(name); return !!(t && t.o && t.o !== this.o && this.W.api.canSee(this.o, t.o, max)); }
  /** Relie cet objet à un autre (physique Rapier) : 'fixe', 'rotule', 'corde', 'ressort', 'charnière x', 'charnière y', 'charnière z'. */
  attach(name, type = 'fixe') { const t = Maxy.find(name); return !!(t && t.o && t.o !== this.o && this.W.api.attach(this.o, t.o, type)); }
  detach() { this.W.api.detach(this.o); }
}

/** La Scène (script du monde ou de l'arrière-plan). */
class StageHandle {
  constructor(target) { this.t = target; }
  get name() { return 'Scène'; }
}

// ---------- Classe de base des scripts ----------
class Script {
  get name() { return this.$.name; }
  get object() { return this.$; }
  log(...a) { print(a.map(show).join(' '), 'log', this.$.name); }
}
// Raccourcis : this.x, this.move(), this.say()… renvoient vers l'objet du script
for (const C of [Sprite2D, Object3D]) {
  for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(C.prototype))) {
    if (k === 'constructor' || k in Script.prototype) continue;
    if (d.get || d.set) Object.defineProperty(Script.prototype, k, { configurable: true, get() { return this.$[k]; }, set(v) { this.$[k] = v; } });
    else if (typeof d.value === 'function') Object.defineProperty(Script.prototype, k, { configurable: true, writable: true, value(...a) { const f = this.$[k]; if (typeof f !== 'function') throw new Error(`${k}() n'existe pas pour ${this.$.name}`); return f.apply(this.$, a); } });
  }
}
// Propriétés (lecture et écriture) que Python transmet à l'objet : self.x = 3 déplace l'objet
const PY_PROPS = Object.entries(Object.getOwnPropertyDescriptors(Script.prototype)).filter(([, d]) => d.set).map(([k]) => k);
Script.prototype.playClip = function (clip, once = false) { const a = window.__maxyAnim; if (a) return a.play(this.$.name, clip, once); };
Script.prototype.touchingSolidTiles = function (map = 'Tuiles') { const A = window.__sc2d && window.__sc2d.api; return !!(A && this.$.t && A.touchingSolid(this.$.t, map)); };
Sprite2D.prototype.touchingSolidTiles = function (map = 'Tuiles') { const A = window.__sc2d && window.__sc2d.api; return !!(A && A.touchingSolid(this.t, map)); };
Script.prototype.stopClip = function () { const a = window.__maxyAnim; if (a) a.stop(this.$.name); };

// Les objets trouvés par Maxy.find() jouent aussi des clips
for (const C of [Sprite2D, Object3D]) C.prototype.playClip = function (clip, once = false) { const a = window.__maxyAnim; if (a) return a.play(this.name, clip, once); };

// ---------- API globale Maxy ----------
const api2d = () => { const G = window.__sc2d; if (!G || !G.api) { print('Tuiles et lumières 2D : seulement dans un projet 2D.', 'warn'); return null; } return G.api; };
function stage() { return state.runtime.getTargetForStage(); }
const vars = new Proxy({}, {
  get(_o, name) {
    if (typeof name !== 'string' || !state) return undefined;
    const st = stage();
    const v = Object.values(st.variables).find(x => x.name === name && (x.type === '' || x.type === 'list'));
    return v ? v.value : undefined;
  },
  set(_o, name, value) {
    if (!state) return true;
    const st = stage();
    const list = Array.isArray(value);
    let v = Object.values(st.variables).find(x => x.name === name && x.type === (list ? 'list' : ''));
    if (!v) { st.createVariable(`maxyjs_${list ? 'l' : 'v'}_${name}`, name, list ? 'list' : ''); v = Object.values(st.variables).find(x => x.name === name && x.type === (list ? 'list' : '')); }
    if (v) v.value = list ? value.slice() : value;
    return true;
  },
  has(_o, name) { return state ? Object.values(stage().variables).some(x => x.name === name) : false; },
  ownKeys() { return state ? Object.values(stage().variables).filter(x => !x.name.startsWith('_')).map(x => x.name) : []; },
  getOwnPropertyDescriptor(_o, name) { return state && Object.values(stage().variables).some(x => x.name === name) ? { enumerable: true, configurable: true, value: vars[name] } : undefined; }
});
const Maxy = {
  ...services,
  Script,
  vars,
  get dt() { return state ? state.dt : 0; },
  get time() { return state ? (performance.now() - state.t0) / 1000 : 0; },
  get frame() { return state ? state.frame : 0; },
  get scene() { return window.__maxySceneName || ''; },
  get is3D() { return !!(state && state.is3d); },
  get world() { return window.__sc3d || null; },
  /** Cartes de tuiles 2D (sc2d-ext.js) : colonnes et rangées depuis 0, en haut à gauche ; -1 = vide. */
  tiles: {
    get: (map, c, r) => { const A = api2d(); return A ? A.tile(map, c, r) : -1; },
    set: (map, c, r, n) => { const A = api2d(); if (A) A.setTile(map, c, r, n); },
    at: (map, x, y) => { const A = api2d(); return A ? A.tileAt(map, x, y) : -1; },
    solidAt: (map, x, y) => { const A = api2d(); return !!(A && A.solidAt(map, x, y)); },
    fill: (map, c1, r1, c2, r2, n) => { const A = api2d(); if (A) A.fill(map, c1, r1, c2, r2, n); },
    scroll: (map, x, y) => { const A = api2d(); if (A) A.scroll(map, x, y); }
  },
  /** Lumières 2D : Maxy.lights.enabled = true, Maxy.lights.get("Torche").radius = 200. */
  lights: {
    get enabled() { const A = api2d(); return !!(A && A.lights().enabled); }, set enabled(v) { const A = api2d(); if (A) A.lights().enabled = !!v; },
    get darkness() { const A = api2d(); return A ? A.lights().darkness : 0; }, set darkness(v) { const A = api2d(); if (A) A.lights().darkness = Math.max(0, Math.min(1, +v || 0)); },
    get ambient() { const A = api2d(); return A ? A.lights().ambient : ''; }, set ambient(v) { const A = api2d(); if (A) A.lights().ambient = String(v); },
    get: name => { const A = api2d(); return (A && A.light(name)) || null; },
    create: (name, x, y, radius = 160, color = '#ffd9a0') => { const A = api2d(); if (A) A.createLight(name, x, y, radius, color); return A ? A.light(name) : null; },
    remove: name => { const A = api2d(); if (A) A.deleteLight(name); }
  },
  THREE: null,
  key(k) { return keys.has(norm(k)); },
  keyPressed(k) { return pressed.has(norm(k)); },
  axis(name) {
    const k = c => (keys.has(c) ? 1 : 0);
    const v = name === 'vertical'
      ? (k('w') || k('z') || k('arrowup')) - (k('s') || k('arrowdown')) - pad(1)
      : (k('d') || k('arrowright')) - (k('a') || k('q') || k('arrowleft')) + pad(0);
    const W = window.__sc3d, t = W && W.touch;   // joystick tactile
    return Math.max(-1, Math.min(1, v + (t ? (name === 'vertical' ? -t.y : t.x) : 0)));
  },
  /** Téléphone et tablette : joystick, boutons Saut (espace) et Action (E), regard au doigt. */
  touch: {
    show: () => { const W = window.__sc3d; W && W.api && W.api.touchControls(true); },
    hide: () => { const W = window.__sc3d; W && W.api && W.api.touchControls(false); },
    /** Inclinaison de l'appareil, de -1 à 1. */
    tilt: () => { const W = window.__sc3d; return W && W.api ? W.api.tilt() : { leftRight: 0, frontBack: 0 }; },
    vibrate: (ms = 80) => { const W = window.__sc3d; W && W.api && W.api.vibrate(ms); }
  },
  /** Réalité virtuelle (WebXR : Meta Quest, Pico, SteamVR). */
  vr: {
    showButton: (show = true) => { const W = window.__sc3d; W && W.api && W.api.vrButton(show); },
    get active() { const W = window.__sc3d; return !!(W && W.api && W.api.inVR()); },
    /** bouton : 'trigger', 'grip', 'A/X', 'B/Y', 'stick' ; main : 'right' ou 'left'. */
    pressed: (button = 'trigger', hand = 'right') => { const W = window.__sc3d; return !!(W && W.api && W.api.vrPressed(button, hand)); },
    /** Position de la manette dans le monde, ou null hors VR. */
    hand: (hand = 'right') => { const W = window.__sc3d; return W && W.api ? W.api.vrHand(hand) : null; }
  },
  get mouse() {
    const m = state && state.runtime.ioDevices.mouse;
    return m ? { x: m.getScratchX(), y: m.getScratchY(), down: m.getIsDown() } : { x: 0, y: 0, down: false };
  },
  find(name) {
    if (!state) return null;
    if (state.is3d) {
      const W = window.__sc3d; if (!W) return null;
      for (const o of W.objects.values()) if (o.name === name && o.parent) return new Object3D(o);
      return null;
    }
    const t = state.runtime.getSpriteTargetByName(String(name));
    return t ? new Sprite2D(t) : null;
  },
  send(message, data) {
    if (!state) return;
    // Les scripts .js reçoivent le message par hat() (même chemin que les messages de MaxyCode)
    state.msgData = data;
    try { state.runtime.startHats('event_whenbroadcastreceived', { BROADCAST_OPTION: String(message) }); }
    finally { state.msgData = undefined; }
  },
  ui(name) {
    const get = () => (window.__maxyUi ? window.__maxyUi.get(name) : null);
    return {
      get text() { const e = get(); return e ? e.textContent : ''; },
      set text(v) { const e = get(); if (e && e.dataset.ui !== 'bar' && e.dataset.ui !== 'image') e.textContent = show(v); },
      set value(v) { const e = get(); const f = e && e.dataset.ui === 'bar' && e.firstChild; if (f) f.style.width = Math.max(0, Math.min(100, +v)) + '%'; },
      show() { const e = get(); if (e) e.style.display = e.dataset.ui ? 'flex' : ''; },
      hide() { const e = get(); if (e) e.style.display = 'none'; }
    };
  },
  /** Jeu en ligne : salons en temps réel (discussion, multijoueur). */
  net,
  /** Hauteur du sol des terrains au point (x, z) du monde, ou null s'il n'y a pas de terrain dessous (projets 3D). */
  terrainHeight(x, z) { const W = window.__sc3d; return W && W.api && W.api.terrainHeight ? W.api.terrainHeight(x, z) : null; },
  /** Nature (projets 3D) : ciel réaliste, météo, heure, eau. */
  nature: {
    waterHeight: (x, z, swellOnly = false) => { const W = window.__sc3d; return W && W.api ? W.api.waterHeight(x, z, swellOnly) : null; },
    splash: (x, y, z, strength = 1) => { const W = window.__sc3d; return !!(W && W.api && W.api.splash(x, y, z, strength)); },
    /** Creuse le sable (ou la terre) d'un terrain : rayon et profondeur en mètres (profondeur négative : bosse). */
    dig: (x, z, radius = 0.5, depth = 0.1) => { const W = window.__sc3d; return !!(W && W.api && W.api.dig(x, z, radius, depth)); },
    setWeather: w => { const W = window.__sc3d; return !!(W && W.api && W.api.setWeather(w)); },
    setWind: (speed, dir) => { const W = window.__sc3d; return !!(W && W.api && W.api.setWind(speed, dir)); },
    wind: () => { const W = window.__sc3d; return W && W.api ? W.api.wind() : { x: 0, z: 0, speed: 0, dir: 0 }; },
    setOrigin: (x, z) => { const W = window.__sc3d; return !!(W && W.api && W.api.setOrigin(x, z)); },
    underwater: () => { const W = window.__sc3d; return !!(W && W.api && W.api.underwater()); },
    tree: (species, seed, height) => { const W = window.__sc3d; return W && W.api ? W.api.tree(species, seed, height) : null; },
    setTime: h => { const W = window.__sc3d; return !!(W && W.api && W.api.setTime(h)); },
    get time() { const W = window.__sc3d; return W && W.api ? W.api.timeOfDay() : null; },
    setWaveHeight: h => { const W = window.__sc3d; if (W && W.api) W.api.setWaveHeight(h); },
    trail: (x, z, width = 0.8) => { const W = window.__sc3d; return !!(W && W.api && W.api.trail(x, z, width)); },
    spray: (x, y, z, dx = 0, dz = 0, amount = 1) => { const W = window.__sc3d; return !!(W && W.api && W.api.spray(x, y, z, dx, dz, amount)); }
  },
  /** Effets d'image (projets 3D) : Maxy.image.set('halo', 0.5). */
  image: {
    set: (effect, value) => { const W = window.__sc3d; return !!(W && W.api && W.api.imageEffect(effect, value)); },
    on: () => { const W = window.__sc3d; W && W.api && W.api.imageEffects(true); },
    off: () => { const W = window.__sc3d; W && W.api && W.api.imageEffects(false); }
  },
  goToScene(name) { const g = window.__maxyGoToScene; if (typeof g === 'function') setTimeout(() => g(String(name)), 0); },
  random(a = 0, b = 1) { return Number.isInteger(a) && Number.isInteger(b) ? a + Math.floor(Math.random() * (b - a + 1)) : a + Math.random() * (b - a); },
  wait(seconds) { return new Promise(r => setTimeout(r, Math.max(0, seconds) * 1000)); },
  log(...a) { print(a.map(show).join(' ')); },
  warn(...a) { print(a.map(show).join(' '), 'warn'); },
  error(...a) { print(a.map(show).join(' '), 'error'); }
};
window.Maxy = Maxy;

// ---------- Cycle de vie ----------
function where(e, rel) {
  if (e && e.wasm) return e.line ? `, ligne ${e.line}` : '';
  const s = String(e && e.stack || '');
  const file = encodeURI(rel).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = s.match(new RegExp(file + '[^:\\s]*:(\\d+):(\\d+)'));
  return m ? `, ligne ${m[1]}` : '';
}
function fail(inst, what, e) {
  inst.__dead = true;
  if (e === STUCK) e = { message: STUCK.message, stack: STUCK.at || '' };
  print(`${inst.__rel}${e && e.py ? '' : where(e, inst.__rel)} : ${e && e.message || e} (dans ${what}). Ce script est arrêté.`, 'error', inst.__who);
}
// ---------- Garde contre les boucles sans fin ----------
// « beat » avance tant que la page répond. Si un script la bloque plus de 5 s, il est arrêté et l'éditeur reprend la main.
const LIMIT = 5000, STUCK = new Error('boucle sans fin : le script a bloqué le jeu pendant 5 secondes. Vérifie la condition de sortie, ou découpe un long calcul avec await Maxy.wait(0)');
let beat = performance.now(), turns = 0, depth = 0;
setInterval(() => { beat = performance.now(); }, 500);
export const stuck = () => performance.now() - beat > LIMIT;
/** Un script commence : le temps passé avant lui (chargement du jeu) ne compte pas. */
const wake = () => { if (!depth) beat = performance.now(); };
/** Appelée à chaque tour de boucle des scripts JavaScript lancés dans l'éditeur (maxy-guard.js). */
globalThis.__maxyTick = () => { if ((++turns & 1023) === 0 && stuck()) { STUCK.at = new Error().stack; throw STUCK; } };

function call(inst, fn, ...a) {
  if (inst.__dead || (inst.__gone && fn !== 'onDestroy') || typeof inst[fn] !== 'function') return;
  if (!inst.__on) { if (fn === 'onMessage' || fn === 'onClick') (inst.__early ||= []).push([fn, ...a]); return; }      // le jeu charge encore : rien avant start()
  if (!depth++) beat = performance.now();
  const P = window.__maxyPerf, on = P && P.on;   // Profiler : temps par langage (js, py, rt)
  if (on) P.begin(String(inst.__rel).split('.').pop().toLowerCase());
  try {
    const r = inst[fn](...a);
    if (r && typeof r.then === 'function') r.catch(e => fail(inst, fn + '()', e));
  } catch (e) { fail(inst, fn + '()', e); }
  finally { depth--; if (on) P.end(); }
}

/** start() en premier, puis les messages et les clics arrivés avant lui. */
function begin(i) { i.__on = true; call(i, 'start'); const early = i.__early; i.__early = null; if (early) for (const a of early) call(i, ...a); }

// ---------- Pas fixe, collisions, destruction ----------
const STEP = 1 / 60;
const each = (fn, ...a) => { for (const i of state.list) call(i, fn, ...a); };
/** Projets 2D : le pas fixe et les collisions sont calculés ici. En 3D, c'est la physique du monde qui les annonce (W.life). */
function life2d(dt) {
  if (state.is3d) return;
  state.rest = Math.min(state.rest + dt, 8 * STEP);
  while (state.rest >= STEP - 1e-9) { state.rest -= STEP; each('fixedUpdate', STEP); }
  for (const i of state.list) {
    if (i.__dead || typeof i.onCollision !== 'function' || !i.__target || i.__target.isStage) continue;
    const now = new Set(), was = i.__near || now;
    for (const t of state.runtime.targets) if (t !== i.__target && t.isOriginal && !t.isStage && t.visible && i.__target.visible && i.__target.isTouchingSprite(t.getName())) now.add(t);
    i.__near = now;
    for (const t of now) if (was === now || !was.has(t)) call(i, 'onCollision', new Sprite2D(t));
  }
}
const life3d = {
  fixed(dt) { if (state && state.on) each('fixedUpdate', dt); },
  hit(a, b) { if (state && state.on) for (const i of state.list) { const o = i.__obj; if (o && o === a) call(i, 'onCollision', new Object3D(b)); else if (o && o === b) call(i, 'onCollision', new Object3D(a)); } },
  removed(o) {
    if (!state) return;
    // Détacher avant onDestroy : il peut envoyer lui-même un message aux autres scripts.
    const list = state.list;
    state.list = list.filter(i => i.__obj !== o);
    for (const i of list) if (i.__obj === o) bye(i);
  }
};
/** onDestroy : une seule fois, quand l'objet est supprimé ou quand le jeu s'arrête. */
function bye(i) { if (i.__gone) return; i.__gone = true; call(i, 'onDestroy'); if (typeof i.__free === 'function') i.__free(); }
function finish() { if (!state || state.ended) return; state.on = false; state.ended = true; const W = window.__sc3d; if (W && W.life === life3d) W.life = null; for (const i of state.list) bye(i); }
/** Avance les scripts d'une image (enregistrement vidéo image par image, jeu en pause). */
window.__maxyStep = dt => { if (!state) return; state.dt = dt; state.frame++; life2d(dt); each('update', dt); pressed.clear(); };
/** Une boucle par partie : celle d'une partie finie s'arrête, sinon elle ferait avancer la suivante pendant son chargement. */
function tick(now, id) {
  if (id !== session || !state || state.ended) return;
  requestAnimationFrame(t => tick(t, id));
  const P = window.__maxyPerf, dt = P && P.banc ? P.banc.dt : Math.min(0.1, (now - state.last) / 1000);
  state.last = now;
  if (!state.on || window.__scPaused) return;
  state.dt = dt; state.frame++;
  life2d(dt);
  each('update', dt);
  pressed.clear();
}

/** Lance les scripts .js de la scène (appelé par l'extension Interface au démarrage du jeu). */
export async function start({ runtime, project, base, bust = '' }) {
  release(); finish();
  const id = ++session;
  const sc = project.scene || {};
  const is3d = project.type === '3d';
  state = { id, runtime, is3d, list: [], on: true, ended: false, rest: 0, dt: 0, frame: 0, t0: performance.now(), last: performance.now() };
  const jobs = [];
  const stageRel = is3d ? sc.worldScript : sc.stage && sc.stage.script;
  if (stageRel && /\.(js|py|rt|cpp|cs)$/i.test(stageRel)) jobs.push({ rel: stageRel, who: 'Scène', handle: () => new StageHandle(runtime.getTargetForStage()), target: runtime.getTargetForStage() });
  for (const o of sc.objects || []) {
    if (!o.script || !/\.(js|py|rt|cpp|cs)$/i.test(o.script)) continue;
    jobs.push({
      rel: o.script, who: o.name,
      handle: () => {
        if (!is3d) { const t = runtime.getSpriteTargetByName(o.name); return t ? new Sprite2D(t) : null; }
        const W = window.__sc3d;
        for (const ob of (W ? W.objects.values() : [])) if (ob.userData.id === o.id) return new Object3D(ob);
        return null;
      },
      target: () => runtime.getSpriteTargetByName(o.name)
    });
  }
  if (!jobs.length) return;
  if (is3d) {
    await new Promise(r => setTimeout(r, 0));
    if (id !== session) return;
    const W = window.__sc3d;
    if (W) await W.ready;
    if (id !== session) return;
    // La physique attend que les scripts aient démarré (Python et .NET mettent quelques secondes à se charger) :
    // sinon une lampe tombe avant que son script l'accroche. 20 s au plus, même si un chargement reste bloqué.
    if (W) { W.hold = (W.hold || 0) + 1; let done = false; const free = () => { if (!done) { done = true; W.hold = Math.max(0, W.hold - 1); } }; holdFree = free; setTimeout(free, 20000); }
    try { Maxy.THREE = (await import(new URL('/studio/sc3d-core.js', location.href).href)).THREE; } catch { /* sans 3D */ }
  }
  if (id !== session) return;
  const modules = new Map();
  for (const j of jobs) {
    if (/\.(py|rt|cpp|cs)$/i.test(j.rel)) continue;
    if (!modules.has(j.rel)) {
      const url = base + j.rel.split('/').map(encodeURIComponent).join('/') + bust;
      modules.set(j.rel, import(url).catch(e => { if (id === session) print(`${j.rel} : ${e.message || e}`, 'error', j.who); return null; }));
    }
  }
  const pySrc = new Map(), built = new Map();
  /** Script compilé : l'éditeur le compile à la demande, un jeu exporté contient déjà le .wasm. */
  const wasm = rel => fetch(base + rel.split('/').map(encodeURIComponent).join('/') + '.wasm' + bust).then(async r => {
    if (r.status === 422) throw Object.assign(new Error('compilation'), { list: await r.json() });
    if (!r.ok) throw new Error('fichier compilé introuvable'); return WebAssembly.compile(await r.arrayBuffer());
  });
  for (const j of jobs) if (/\.cpp$/i.test(j.rel) && !built.has(j.rel)) { const p = wasm(j.rel); p.catch(() => { /* dit plus bas */ }); built.set(j.rel, p); }
  // Scripts C# : une seule bibliothèque pour tout le jeu ; .NET démarre pendant que les autres scripts se chargent.
  let cs = null; const csErr = new Set();
  if (jobs.some(j => /\.cs$/i.test(j.rel))) {
    cs = fetch(base + 'scripts/csharp.compiled.json' + bust).then(async r => {
      if (!r.ok) throw new Error('bibliothèque C# introuvable'); const data = await r.json();
      if (id !== session) return null;
      const game = data.dll ? await csharpGame({ data, base: new URL('/dotnet/', location.href).href, maxy: Maxy, stuck, wake }) : null; return { data, game };
    }); cs.catch(() => { /* dit plus bas */ });
  }
  for (const j of jobs) {
    if (/\.cs$/i.test(j.rel)) {
      let inst, h;
      try {
        const result = await cs; if (id !== session) return;
        const { data, game } = result;
        for (const x of data.errors) { const k = `${x.file}, ligne ${x.line} : ${x.message}`; if (!csErr.has(k)) { csErr.add(k); print(k, 'error', j.who); } }
        if (!game || data.errors.some(x => x.file === j.rel)) continue;
        h = j.handle(); if (!h) { print(`${j.rel} : objet « ${j.who} » introuvable dans le jeu.`, 'error', j.who); continue; }
        wake(); const it = inst = game.create({ rel: j.rel, me: h, say: (t, level) => print(t, level, j.who), late: e => fail(it, 'await', e) });
      } catch (e) { if (id !== session) return; print(`${j.rel}${where(e, j.rel)} : ${e.message || e}`, 'error', j.who); continue; }
      inst.__rel = j.rel; inst.__who = j.who; inst.__obj = h.o || null; inst.__target = typeof j.target === 'function' ? j.target() : j.target;
      state.list.push(inst); continue;
    }
    if (/\.cpp$/i.test(j.rel)) {
      let inst, h;
      try {
        const module = await built.get(j.rel); if (id !== session) return;
        h = j.handle(); if (!h) { print(`${j.rel} : objet « ${j.who} » introuvable dans le jeu.`, 'error', j.who); continue; }
        wake(); inst = wasmScript({ module, rel: j.rel, me: h, maxy: Maxy, say: (t, level) => print(t, level, j.who), stuck });
      } catch (e) {
        if (id !== session) return;
        if (e.list) { if (!built.said) built.said = new Set(); if (!built.said.has(j.rel)) { built.said.add(j.rel); for (const x of e.list) print(`${x.file}, ligne ${x.line} : ${x.message}`, 'error', j.who); } } else print(`${j.rel}${where(e, j.rel)} : ${e.message || e}`, 'error', j.who);
        continue;
      }
      inst.__rel = j.rel; inst.__who = j.who; inst.__obj = h.o || null; inst.__target = typeof j.target === 'function' ? j.target() : j.target;
      state.list.push(inst); continue;
    }
    if (/\.(py|rt)$/i.test(j.rel)) {
      // Script Python ou Rattle : il est relié à un objet Script (mêmes raccourcis que JavaScript)
      if (!pySrc.has(j.rel)) pySrc.set(j.rel, fetch(base + j.rel.split('/').map(encodeURIComponent).join('/') + bust).then(r => r.ok ? r.text() : Promise.reject(new Error('fichier introuvable'))));
      let inst, h;
      try {
        const src = await pySrc.get(j.rel);
        if (id !== session) return;
        h = j.handle();
        if (!h) { print(`${j.rel} : objet « ${j.who} » introuvable dans le jeu.`, 'error', j.who); continue; }
        const makeBase = () => { const b = new Script(); Object.defineProperty(b, '$', { value: h, enumerable: false }); return b; };
        inst = /\.rt$/i.test(j.rel) ? rattleScript({ src, rel: j.rel, maxy: Maxy, me: makeBase(), print: (t, level) => print(t, level, j.who) })
          : await pythonScript({ src, rel: j.rel, name: j.who, base, print, stuck, wake, sharedProps: PY_PROPS, makeBase });
      } catch (e) { if (id !== session) return; print(`${j.rel} : ${e.message || e}`, 'error', j.who); continue; }
      if (id !== session) return;
      inst.__rel = j.rel; inst.__who = j.who; inst.__obj = h.o || null; inst.__target = typeof j.target === 'function' ? j.target() : j.target;
      state.list.push(inst);
      continue;
    }
    const mod = await modules.get(j.rel);
    if (id !== session) return;
    if (!mod) continue;
    const C = mod.default;
    let inst;
    try {
      if (typeof C === 'function') inst = new C();
      else if (C && typeof C === 'object') inst = Object.assign(new Script(), C);
      else { print(`${j.rel} : le script doit exporter une classe (export default class extends Maxy.Script { … }).`, 'error', j.who); continue; }
    } catch (e) { print(`${j.rel}${where(e, j.rel)} : ${e.message || e}`, 'error', j.who); continue; }
    const h = j.handle();
    if (!h) { print(`${j.rel} : objet « ${j.who} » introuvable dans le jeu.`, 'error', j.who); continue; }
    Object.defineProperty(inst, '$', { value: h, enumerable: false });
    inst.__rel = j.rel; inst.__who = j.who; inst.__obj = h.o || null; inst.__target = typeof j.target === 'function' ? j.target() : j.target;
    state.list.push(inst);
  }
  if (is3d && window.__sc3d && window.__sc3d.api.listen) window.__sc3d.api.listen(life3d);
  for (const i of state.list) { if (id !== session) return; begin(i); }
  if (id !== session) return;
  release();
  requestAnimationFrame(t => { if (state && state.id === id) { state.last = t; tick(t, id); } });
}
let holdFree = null;
function release() { const f = holdFree; holdFree = null; if (f) f(); }
export function stop() { session++; release(); finish(); net.closeAll(); }
/** Clic sur un objet ou message envoyé par MaxyCode : prévient les scripts .js concernés. */
export function hat(opcode, fields, target) {
  if (!state || !state.on) return;
  if (opcode === 'event_whenbroadcastreceived' && fields && fields.BROADCAST_OPTION != null) {
    const msg = String(fields.BROADCAST_OPTION);
    const data = state.msgData;
    for (const i of state.list) call(i, 'onMessage', msg, data);
  } else if ((opcode === 'event_whenthisspriteclicked' || opcode === 'sc3dengine_whenClicked') && target) {
    for (const i of state.list) if (i.__target === target) call(i, 'onClick');
  }
}
