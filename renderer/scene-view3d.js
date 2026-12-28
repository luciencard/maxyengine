// Vue Scène 3D de l'éditeur : caméra libre, grille, gizmos, sélection et dépôt d'assets.
import * as core from './sc3d-core.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { ViewHelper } from 'three/addons/helpers/ViewHelper.js';

const { THREE } = core;
const R2D = 180 / Math.PI;

// Petite icône (lumière, caméra, objet vide) visible et cliquable dans la vue Scène.
function iconSprite(kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = kind === 'light' ? '#ffd47a' : kind === 'camera' ? '#8bc1ff' : kind === 'particles' ? '#ff9f4a' : '#c8ccd4';
  g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 4;
  g.beginPath();
  if (kind === 'camera') { g.roundRect(8, 18, 34, 28, 6); g.moveTo(42, 32); g.lineTo(56, 22); g.lineTo(56, 42); g.closePath(); }
  else if (kind === 'light') { g.arc(32, 28, 16, 0, Math.PI * 2); g.rect(25, 44, 14, 10); }
  else if (kind === 'particles') { for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 9 : 22; g[i ? 'lineTo' : 'moveTo'](32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } g.closePath(); }
  else { g.arc(32, 32, 12, 0, Math.PI * 2); }
  g.stroke(); g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(0.7, 0.7, 0.7);
  s.renderOrder = 10;
  s.userData.isIcon = true;
  return s;
}

/** La grille du sol : un trait par mètre, un plus marqué tous les 10 m. Un trait trop fin pour l'écran s'efface au lieu de scintiller. */
function grille() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 p; void main() { p = (modelMatrix * vec4(position, 1.0)).xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 p;
      float traits(float pas) { vec2 q = p / pas, f = fwidth(q), d = abs(fract(q - 0.5) - 0.5) / max(f, 1e-5), v = (1.0 - min(d, 1.0)) * (1.0 - smoothstep(0.08, 0.3, f)); return max(v.x, v.y); }
      void main() {
        vec2 a = 1.0 - min(abs(p) / max(fwidth(p), 1e-5), 1.0); float m = traits(1.0) * 0.42, d = traits(10.0) * 0.6, x = max(a.x, a.y) * 0.8, bord = 1.0 - smoothstep(80.0, 100.0, length(p));
        float o = max(max(m, d), x) * bord; if (o < 0.01) discard; gl_FragColor = vec4(mix(vec3(0.04, 0.045, 0.055), vec3(0.1, 0.11, 0.13), x), o);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }), g = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), mat);
  g.raycast = () => {}; g.renderOrder = 3; return g;
}

export class SceneView3D {
  constructor(container, opts) {
    this.el = container;
    this.opts = opts;
    this.world = null;
    this.selected = null;
    this.also = [];
    this.groupDrag = null;
    this.tool = 'translate';
    this.snap = false;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.autoClear = false;
    this.renderer.domElement.style.background = '#000';
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.tabIndex = 0;

    this.camera = new THREE.PerspectiveCamera(55, 1, 0.05, 3000);
    this.camera.position.set(7, 6, 10);
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.18;
    this.orbit.mouseButtons = { LEFT: -1, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.orbit.target.set(0, 0.5, 0);

    this.gizmo = new TransformControls(this.camera, this.renderer.domElement);
    this.gizmo.setSize(0.9);
    this.gizmo.addEventListener('dragging-changed', e => {
      this.orbit.enabled = !e.value;
      if (e.value) {
        this.opts.onBeforeChange && this.opts.onBeforeChange();
        this.groupDrag = this.tool === 'translate' ? this.groupRoots().map(o => { const w = new THREE.Vector3(); o.getWorldPosition(w); return { o, w }; }) : null;
        if (this.groupDrag && this.selected) { this.groupOrigin = new THREE.Vector3(); this.selected.getWorldPosition(this.groupOrigin); }
      } else { this.groupDrag = null; this.commitTransform(); }
    });
    this.gizmo.addEventListener('objectChange', () => {
      if (this.groupDrag && this.selected && this.tool === 'translate') {
        const now = new THREE.Vector3(); this.selected.getWorldPosition(now);
        const d = now.sub(this.groupOrigin);
        for (const g of this.groupDrag) {
          if (g.o === this.selected) continue;
          const dest = g.w.clone().add(d);
          if (g.o.parent) g.o.parent.worldToLocal(dest);
          g.o.position.copy(dest);
        }
      }
      this.opts.onLiveTransform && this.selected && this.opts.onLiveTransform(this.defOf(this.selected));
    });
    this.helperRoot = new THREE.Group();
    this.grid = grille();
    this.helperRoot.add(this.grid);
    this.box = new THREE.Box3Helper(new THREE.Box3(), 0xffa733);
    this.box.visible = false;
    this.helperRoot.add(this.box);
    this.extraBoxes = [];
    // Cercle du pinceau de sculpture du terrain
    this.brush = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 3), 3)), new THREE.LineBasicMaterial({ color: 0xffa733, transparent: true, opacity: 0.95, depthTest: false }));
    this.brush.frustumCulled = false;
    this.brush.renderOrder = 20; this.brush.visible = false;
    this.helperRoot.add(this.brush);
    this.sculpt = null; this.stroke = null; this.hover = null;
    this.viewHelper = new ViewHelper(this.camera, this.renderer.domElement);
    this.viewHelper.center = this.orbit.target;

    this.keys = new Set();
    this.bindInput();
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(container);
    this.clock = new THREE.Clock();
    const loop = () => { this.raf = requestAnimationFrame(loop); this.frame(); };
    loop();
  }

  async load(sceneDef) {
    const world = await core.buildWorld(sceneDef, this.opts.resolveUrl, { onError: m => this.opts.onError && this.opts.onError(m) });
    if (this.world) this.world.scene.remove(this.helperRoot, this.gizmo.getHelper ? this.gizmo.getHelper() : this.gizmo);
    if (this.world) (this.retired = this.retired || []).push(this.world);
    this.world = world;
    world.scene.add(this.helperRoot);
    world.scene.add(this.gizmo.getHelper ? this.gizmo.getHelper() : this.gizmo);
    for (const obj of world.byId.values()) this.decorate(obj);
    if (this.selected) this.selectMany([this.selected.userData.id, ...(this.also || [])], this.selected.userData.id);
    if (!this.placee) { this.placee = true; this.placeVue(sceneDef); }
  }

  /** Première ouverture : devant un grand terrain, la vue part de la caméra du jeu au lieu du centre, qui serait sous la montagne. */
  placeVue(sceneDef) {
    const grand = (sceneDef.objects || []).find(o => o.kind === 'terrain' && o.active !== false && o.terrain && o.terrain.size >= 400); if (!grand) return;
    const def = sceneDef.objects.find(o => o.kind === 'camera' && !o.parent && o.camera && o.camera.main) || sceneDef.objects.find(o => o.kind === 'camera' && !o.parent), cam = def && this.objById(def.id), T = grand.terrain.size;
    const p = new THREE.Vector3(0, T * 0.5, T * 0.8), d = new THREE.Vector3(0, -0.5, -0.8);
    if (cam) { cam.getWorldPosition(p); d.set(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion())); }
    this.camera.position.copy(p).addScaledVector(d, 6); this.orbit.target.copy(p).addScaledVector(d, d.y < -0.05 ? Math.min(T, p.y / -d.y) : T * 0.3);
  }

  /** Objet remplacé ou supprimé : sa mémoire graphique est rendue un peu plus tard, en une fois. */
  forget(obj) { if (!this.removed || !this.removed.length) { this.removed = []; this.removedAt = performance.now(); } this.removed.push(obj); }
  freeMemory() {
    if (this.retired && this.retired.length) { for (const w of this.retired.splice(0)) core.freeWorld(w, this.world); core.trimFiles(); this.removed = []; }
    else if (this.removed && this.removed.length && performance.now() - this.removedAt > 2000) { const list = this.removed; this.removed = []; core.freeRemoved(list, this.world.scene); }
  }

  decorate(obj) {
    const def = obj.userData.def;
    if (def.kind === 'light' || def.kind === 'camera' || def.kind === 'empty' || def.kind === 'particles') {
      const ic = iconSprite(def.kind);
      ic.userData.owner = obj;
      obj.add(ic);
      if (def.kind === 'camera') {
        const helper = new THREE.CameraHelper(new THREE.PerspectiveCamera(def.camera ? +def.camera.fov || 60 : 60, 4 / 3, 0.3, 2));
        helper.userData.isIcon = true;
        obj.add(helper);
        helper.camera.position.set(0, 0, 0);
        helper.matrixAutoUpdate = true;
        helper.update();
      }
    }
  }

  defOf(obj) { return obj && obj.userData.def; }
  objById(id) { return this.world ? this.world.byId.get(id) : null; }

  // Reconstruit un objet après une modification dans l'inspecteur.
  async updateObject(def) {
    if (!this.world) return;
    const old = this.world.byId.get(def.id);
    const obj = await core.buildObject(def, this.opts.resolveUrl, { onError: m => this.opts.onError && this.opts.onError(m) });
    this.decorate(obj);
    const parent = def.parent ? this.world.byId.get(def.parent) : this.world.scene;
    if (old) {
      for (const ch of [...old.children]) if (ch.userData.id) obj.add(ch);
      old.parent && old.parent.remove(old); this.forget(old);
    }
    (parent || this.world.scene).add(obj);
    this.world.byId.set(def.id, obj);
    if (this.selected === old || (this.selected && this.selected.userData.id === def.id)) this.selectMany([def.id, ...(this.also || [])], def.id);
    else if ((this.also || []).includes(def.id) && this.selected) this.selectMany([this.selected.userData.id, ...(this.also || [])], this.selected.userData.id);
  }
  // Mise à jour rapide de la seule transformation (pendant qu'on fait glisser une valeur).
  setTransform(def) {
    const o = this.objById(def.id);
    if (o) core.applyTransform(o, def);
  }
  async addObject(def) { await this.updateObject(def); }
  removeObject(id) {
    const o = this.objById(id);
    if (!o) return;
    if (this.selected === o) this.select(null);
    else this.also = (this.also || []).filter(x => x !== id);
    o.parent && o.parent.remove(o); this.forget(o);
    this.world.byId.delete(id);
  }
  setEnvironment(env) { if (this.world) core.applyEnvironment(this.world, env); }

  select(id) { this.selectMany(id ? [id] : [], id); }
  selectMany(ids, primary) {
    const list = (ids || []).filter(id => this.objById(id));
    this.also = list.filter(id => id !== primary);
    const o = primary ? this.objById(primary) : null;
    this.selected = o;
    if (o) { this.gizmo.attach(o); this.applyTool(); }
    else this.gizmo.detach();
  }
  groupRoots() {
    const ids = new Set([this.selected && this.selected.userData.id, ...(this.also || [])].filter(Boolean));
    const roots = [];
    for (const id of ids) {
      const o = this.objById(id); if (!o) continue;
      let p = o.parent, skip = false;
      while (p) { if (p.userData && ids.has(p.userData.id)) { skip = true; break; } p = p.parent; }
      if (!skip) roots.push(o);
    }
    return roots;
  }
  setTool(t) { this.tool = t; this.applyTool(); }
  /** Pinceau sur le terrain sélectionné : { mode: relief|sol|plante, tool, radius, strength, spacing, size } ou null. */
  setSculpt(s) { this.sculpt = s; if (!s) { this.brush.visible = false; this.stroke = null; } this.applyTool(); }
  sculptTarget() { return this.sculpt && this.selected && this.selected.userData.def.kind === 'terrain' ? this.selected : null; }
  terrainHit(clientX, clientY) {
    const t = this.sculptTarget();
    if (!t) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), this.camera);
    const h = ray.intersectObject(t, false)[0];
    return h ? h.point : null;
  }
  applyBrush(dt) {
    const obj = this.sculptTarget();
    if (!obj || !this.stroke || !this.hover) return;
    const def = obj.userData.def, t = def.terrain, S = this.sculpt, sc = Math.abs(obj.scale.x) || 1, r = Math.max(0.2, S.radius / sc), k = (S.strength || 1) * dt;
    // le trait suit la souris sans trou, même si elle va vite
    const fin = obj.worldToLocal(this.hover.clone()), deb = this.stroke.last || fin, n = Math.min(24, Math.max(1, Math.ceil(Math.hypot(fin.x - deb.x, fin.z - deb.z) / (r * 0.3))));
    for (let i = 1; i <= n; i++) {
      const x = deb.x + (fin.x - deb.x) * i / n, z = deb.z + (fin.z - deb.z) * i / n;
      if (S.mode === 'sol') core.paintTerrain(obj, S.tool, x, z, r, Math.min(1, 9 * k / Math.sqrt(n) + (n > 1 ? 0.12 : 0)));
      else if (S.mode === 'plante') { if (S.tool === 'gomme' || this.stroke.moved || (this.stroke.t = (this.stroke.t || 0) + dt) > 0.08 || !this.stroke.last) { if (core.plante(t, S.tool, x, z, r, Math.max(0.3, S.spacing || 5), S.size || 1, S.tool === 'gomme' ? 1 : 5)) this.stroke.plantes = true; if (i === n) this.stroke.t = 0; } }
      else core.sculptTerrain(t, S.tool, x, z, r, k / Math.sqrt(n), this.stroke.flat);
      // relief et matière ensemble : un canyon peint sa roche, une dune son sable
      if (S.mode !== 'sol' && S.mode !== 'plante' && (S.tool === 'canyon' || S.tool === 'dune')) this.stroke.peint = [S.tool === 'canyon' ? 'canyon' : 'desert', x, z, r * (S.tool === 'canyon' ? 1.25 : 1), Math.min(1, 6 * k)];
    }
    this.stroke.last = fin;
    if (S.mode === 'plante' && S.tool === 'gomme') core.paintTerrain(obj, 'nu', fin.x, fin.z, r, Math.min(1, 9 * k));
    if (S.mode === 'plante') { if (this.stroke.plantes) { this.stroke.plantes = false; this.stroke.fait = true; obj.userData.plantes.change('arbres'); } return; }
    if (S.mode === 'sol') return;
    core.refreshTerrainGeometry(obj.geometry, t);
    if (this.stroke.peint) core.paintTerrain(obj, ...this.stroke.peint);
    if (obj.userData.plantes) obj.userData.plantes.change();
  }
  applyTool() {
    if (this.sculptTarget()) { this.gizmo.enabled = false; if (this.gizmo.getHelper) this.gizmo.getHelper().visible = false; else this.gizmo.visible = false; return; }
    if (!this.selected || this.tool === 'hand') { this.gizmo.enabled = false; if (this.gizmo.getHelper) this.gizmo.getHelper().visible = false; else this.gizmo.visible = false; return; }
    this.gizmo.enabled = true;
    if (this.gizmo.getHelper) this.gizmo.getHelper().visible = true; else this.gizmo.visible = true;
    this.gizmo.setMode(this.tool);
  }
  setSpace(space) { this.gizmo.setSpace(space); }
  setGrid(on) { this.grid.visible = on; }

  commitTransform() {
    const ids = [this.selected && this.selected.userData.id, ...(this.also || [])].filter(Boolean);
    let def = null;
    for (const id of ids) {
      const o = this.objById(id); if (!o) continue;
      const d = o.userData.def;
      d.position = o.position.toArray().map(v => +v.toFixed(4));
      d.rotation = [o.rotation.x, o.rotation.y, o.rotation.z].map(r => +(r * R2D).toFixed(3));
      d.scale = o.scale.toArray().map(v => +v.toFixed(4));
      if (!def) def = d;
    }
    if (def) this.opts.onChange && this.opts.onChange(def);
  }

  focus(id) {
    const o = id ? this.objById(id) : this.selected;
    if (!o) return;
    const b = core.worldBox(o);
    const center = new THREE.Vector3(), size = new THREE.Vector3();
    if (b.isEmpty()) o.getWorldPosition(center), size.set(2, 2, 2);
    else b.getCenter(center), b.getSize(size);
    const r = Math.max(1, size.length());
    const dir = this.camera.position.clone().sub(this.orbit.target).normalize();
    this.orbit.target.copy(center);
    this.camera.position.copy(center).addScaledVector(dir, r * 1.4 + 1);
  }

  fit() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Les dessins d'aide de la scène : cônes des caméras et des lumières. */
  helpers() { const l = []; this.world.scene.traverse(o => { if (/Helper$/.test(o.type) || o.isLineSegments && o.userData.isHelper) l.push(o); }); return l; }

  frame() {
    if (!this.world || !this.el.offsetParent) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.fly(dt);
    if (this.viewHelper.animating) this.viewHelper.update(dt);
    this.orbit.update();
    core.updateEffects(this.world.scene, dt, true, this.world);
    core.updateNature(this.world, dt, { camera: this.camera, renderer: this.renderer, playing: false });
    if (this.stroke) this.applyBrush(dt);
    if (this.sculptTarget() && this.hover) {
      this.brush.visible = true;
      const o = this.sculptTarget(), t = o.userData.def.terrain, P = this.brush.geometry.attributes.position, v = new THREE.Vector3(), R = this.sculpt.radius;
      for (let i = 0; i < 96; i++) { const a = i / 96 * Math.PI * 2; v.set(this.hover.x + Math.cos(a) * R, this.hover.y, this.hover.z + Math.sin(a) * R); const h = core.terrainHeightWorld(o, v.x, v.z); P.setXYZ(i, v.x, (h == null ? this.hover.y : h) + 0.06, v.z); }
      P.needsUpdate = true;
    } else this.brush.visible = false;
    if (this.selected && !this.sculptTarget()) { this.box.box.copy(core.worldBox(this.selected)); this.box.visible = !this.box.box.isEmpty(); }
    else this.box.visible = false;
    const extras = (this.also || []).map(id => this.objById(id)).filter(Boolean);
    while (this.extraBoxes.length < extras.length) { const b = new THREE.Box3Helper(new THREE.Box3(), 0xffa733); this.helperRoot.add(b); this.extraBoxes.push(b); }
    this.extraBoxes.forEach((b, i) => {
      const o = extras[i];
      if (o && !this.sculptTarget()) { b.box.copy(core.worldBox(o)); b.visible = !b.box.isEmpty(); }
      else b.visible = false;
    });
    const r = this.renderer;
    const w = this.el.clientWidth, h = this.el.clientHeight;
    r.setViewport(0, 0, w, h); r.setScissorTest(false);
    r.clear();
    const icons = [];
    this.world.scene.traverse(o => { if (o.userData.isIcon) icons.push(o); });
    icons.forEach(o => { o.visible = true; });
    // Aperçu d'une cinématique : l'image du jeu, sans grille, icônes ni repères
    const hidden = this.clean ? [this.grid, this.box, this.gizmo.getHelper ? this.gizmo.getHelper() : this.gizmo, ...this.extraBoxes, ...icons, ...this.helpers()].filter(o => o.visible) : [];
    hidden.forEach(o => { o.visible = false; });
    core.drawWorld(r, this.world, this.camera);
    hidden.forEach(o => { o.visible = true; });
    if (this.clean) { this.freeMemory(); return; }
    this.viewHelper.render(r);
    // Aperçu de la caméra sélectionnée, comme dans Unity
    const cam = this.selected && this.selected.isCamera ? this.selected : null;
    if (cam) {
      const pw = Math.round(w * 0.28), ph = Math.round(pw * 3 / 4);
      cam.aspect = 4 / 3; cam.updateProjectionMatrix();
      icons.forEach(o => { o.visible = false; });
      const gh = this.gizmo.getHelper ? this.gizmo.getHelper() : this.gizmo;
      const vis = [this.grid.visible, this.box.visible, gh.visible, ...this.extraBoxes.map(b => b.visible)];
      this.grid.visible = this.box.visible = gh.visible = false; this.extraBoxes.forEach(b => { b.visible = false; });
      r.setScissorTest(true);
      r.setViewport(12, 12, pw, ph); r.setScissor(12, 12, pw, ph);
      r.clear();
      r.render(this.world.scene, cam);
      r.setScissorTest(false);
      [this.grid.visible, this.box.visible, gh.visible] = vis; this.extraBoxes.forEach((b, i) => { b.visible = vis[3 + i]; });
      icons.forEach(o => { o.visible = true; });
    }
    this.freeMemory();
  }

  // Déplacement façon Unity : clic droit maintenu + ZQSD/WASD, A/E pour monter et descendre.
  fly(dt) {
    if (!this.rmb || !this.keys.size) return;
    const speed = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 18 : 6) * dt;
    const fwd = new THREE.Vector3(); this.camera.getWorldDirection(fwd);
    const right = new THREE.Vector3().crossVectors(fwd, this.camera.up).normalize();
    const mv = new THREE.Vector3();
    if (this.keys.has('KeyW')) mv.add(fwd);
    if (this.keys.has('KeyS')) mv.sub(fwd);
    if (this.keys.has('KeyD')) mv.add(right);
    if (this.keys.has('KeyA')) mv.sub(right);
    if (this.keys.has('KeyE')) mv.y += 1;
    if (this.keys.has('KeyQ')) mv.y -= 1;
    if (!mv.lengthSq()) return;
    mv.normalize().multiplyScalar(speed);
    this.camera.position.add(mv);
    this.orbit.target.add(mv);
  }

  pickAt(clientX, clientY) {
    if (!this.world) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const targets = [...this.world.byId.values()];
    const hits = ray.intersectObjects(targets, true).filter(h => !(h.object.isLine || h.object.isPoints || h.object.type === 'CameraHelper' || (h.object.parent && h.object.parent === this.brush)));
    for (const h of hits) {
      let o = h.object.userData.owner || h.object;
      while (o && !o.userData.id) o = o.parent;
      if (o) return { obj: o, point: h.point };
    }
    return { obj: null, point: ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()) };
  }

  bindInput() {
    const c = this.renderer.domElement;
    let down = null;
    c.addEventListener('pointerdown', e => {
      c.focus();
      if (e.button === 2) this.rmb = true;
      if (e.button === 0) down = { x: e.clientX, y: e.clientY, add: e.ctrlKey || e.metaKey };
      if (e.button === 0 && this.sculptTarget()) {
        const p = this.terrainHit(e.clientX, e.clientY);
        if (p) {
          const obj = this.sculptTarget();
          const lp = obj.worldToLocal(p.clone());
          this.opts.onBeforeChange && this.opts.onBeforeChange();
          this.hover = p;
          this.stroke = { flat: core.terrainHeightLocal(obj.userData.def.terrain, lp.x, lp.z) ?? 0 };
          down = null;
          c.setPointerCapture(e.pointerId);
        }
      }
    });
    c.addEventListener('pointermove', e => { if (this.sculptTarget()) this.hover = this.terrainHit(e.clientX, e.clientY) || (this.stroke ? this.hover : null); });
    c.addEventListener('pointerleave', () => { if (!this.stroke) this.hover = null; });
    addEventListener('pointerup', e => {
      if (e.button === 2) this.rmb = false;
      if (e.button === 0 && this.stroke) {
        this.stroke = null;
        const obj = this.sculptTarget();
        if (obj) {
          const t = obj.userData.def.terrain;
          if (!this.sculpt.mode || this.sculpt.mode === 'relief') { core.setTerrainHeights(t, core.terrainHeights(t)); if (obj.userData.plantes) obj.userData.plantes.change(); }
          if (this.sculpt.mode !== 'plante' || this.sculpt.tool === 'gomme') core.savePaint(t);
          this.opts.onChange && this.opts.onChange(obj.userData.def);
        }
        return;
      }
      if (e.button !== 0 || !down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4, add = down.add;
      down = null;
      if (moved || this.gizmo.dragging || e.target !== c) return;
      if (this.gizmo.axis) return;
      const hit = this.pickAt(e.clientX, e.clientY);
      const id = hit && hit.obj ? hit.obj.userData.id : null;
      if (!id && add) return;
      this.opts.onSelect && this.opts.onSelect(id, { add });
    });
    c.addEventListener('pointerdown', e => { if (e.button === 0 && this.viewHelper.handleClick(e)) down = null; });
    c.addEventListener('dblclick', () => this.focus());
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('keydown', e => { this.keys.add(e.code); if (e.key === 'Control') this.setSnap(true); });
    c.addEventListener('keyup', e => { this.keys.delete(e.code); if (e.key === 'Control') this.setSnap(this.snap); });
    c.addEventListener('blur', () => { this.keys.clear(); this.rmb = false; });
    // Dépôt d'un asset du panneau Projet
    c.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/sc-asset')) { e.preventDefault(); this.el.classList.add('drop'); } });
    c.addEventListener('dragleave', () => this.el.classList.remove('drop'));
    c.addEventListener('drop', e => {
      this.el.classList.remove('drop');
      const rel = e.dataTransfer.getData('text/sc-asset');
      if (!rel) return;
      e.preventDefault();
      const hit = this.pickAt(e.clientX, e.clientY);
      this.opts.onDropAsset && this.opts.onDropAsset(rel, hit && hit.point ? hit.point.toArray() : [0, 0, 0], hit && hit.obj ? hit.obj.userData.id : null);
    });
  }
  setSnap(on) {
    const s = on || this.snap;
    this.gizmo.setTranslationSnap(s ? 0.5 : null);
    this.gizmo.setRotationSnap(s ? THREE.MathUtils.degToRad(15) : null);
    this.gizmo.setScaleSnap(s ? 0.1 : null);
  }
  setSnapMode(on) { this.snap = on; this.setSnap(on); }
}
