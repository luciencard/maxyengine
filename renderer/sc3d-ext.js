// Extension « MaxyCode 3D » : les blocs 3D des projets de MaxyEngine.
// Chaque objet de la scène qui a un script est un lutin du même nom : « this object » désigne cet objet.
(function (Scratch) {
  'use strict';
  const vm = Scratch.vm;
  const runtime = vm.runtime;
  const Cast = Scratch.Cast;
  const BASE = new URL('/studio/', location.href).href;
  let core = null;
  let animations;
  const coreReady = Promise.all(['sc3d-core.js', 'sc3d-ragdoll.js'].map(f => Scratch.external.importModule(BASE + f)))
    .then(([m, rig]) => { core = m; animations = rig.animations; return core; });

  // Changement de scène (et chaque lancement dans MaxyEngine) : le moteur recharge l'extension, mais il exécute toujours
  // les blocs avec la PREMIÈRE copie. On réutilise donc cette copie : sinon deux mondes 3D seraient simulés et dessinés.
  if (window.__sc3dInstance && window.__sc3dInstance.runtime === runtime) { Scratch.extensions.register(window.__sc3dInstance.ext); return; }
  const GEN = window.__sc3dGen = (window.__sc3dGen || 0) + 1;
  const alive = () => GEN === window.__sc3dGen;
  const prev = window.__sc3d;
  if (prev && typeof prev.dispose === 'function') { try { prev.dispose(); } catch (e) { /* ignoré */ } }

  const W = {
    world: null, renderer: null, canvas: null, camera: null, defaultCam: null, objects: new Map(), bodies: new Map(), mixers: new Map(), terrains: new Set(),
    running: false, ready: Promise.resolve(), follow: null, fps: null, keys: new Set(), mdx: 0, mdy: 0, accX: 0, accY: 0, scriptDt: 1 / 30,
    lastStep: 0, hud: null, sounds: [], gravity: 9.81, project: null
  };
  window.__sc3d = W;
  // « objet sous la souris » : calculé seulement quand un script le demande, une fois par mouvement
  let pointer = null, hover = '';
  Object.defineProperty(W, 'underMouse', {
    get() {
      if (!pointer) return hover;
      const P = perf(), e = pointer; pointer = null; if (P) P.begin('souris');
      try { const o = pick(e); hover = o ? o.name : ''; } finally { if (P) P.end(); }
      return hover;
    },
    set(name) { pointer = null; hover = name; }
  });
  // Profiler (maxy-perf.js) : absent des jeux exportés, et null quand il est fermé
  const perf = () => { const P = window.__maxyPerf; return P && P.on ? P : null; };
  if (prev && prev.canvas && prev.canvas.isConnected && prev.renderer) { W.canvas = prev.canvas; W.renderer = prev.renderer; }
  let listening = false;

  const project = () => window.__scProject || { type: '3d', scene: { objects: [] }, base: '' };
  const resolveUrl = rel => /^(https?|app|data|blob):/.test(rel) ? rel : project().base + String(rel).split('/').map(encodeURIComponent).join('/');
  const print = (text, level = 'log', who = '') => runtime.emit('SC_PRINT', { text: String(text), level, who });

  // ---------- Entrées ----------
  addEventListener('keydown', e => W.keys.add(e.code));
  addEventListener('keyup', e => W.keys.delete(e.code));
  addEventListener('blur', () => W.keys.clear());
  addEventListener('mousemove', e => { if (document.pointerLockElement) { W.accX += e.movementX; W.accY += e.movementY; } });
  // Les blocs lisent le mouvement de la souris accumulé pendant la dernière image du moteur Scratch.
  const step = runtime._step;
  runtime._step = function () {
    const now = performance.now();
    W.scriptDt = W.lastStep ? Math.min(0.1, (now - W.lastStep) / 1000) : 1 / 30;
    W.lastStep = now;
    W.mdx = W.accX; W.mdy = W.accY; W.accX = 0; W.accY = 0;
    return step.call(this);
  };

  function gamepadAxis(i) {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    const v = pads.length ? pads[0].axes[i] || 0 : 0;
    return Math.abs(v) < 0.15 ? 0 : v;
  }
  function axis(name) {
    const k = c => W.keys.has(c) ? 1 : 0;
    const vl = vrPads().left, dz = x => Math.abs(x) < 0.15 ? 0 : x;
    let v;
    if (name === 'vertical') v = (k('KeyW') || k('ArrowUp')) - (k('KeyS') || k('ArrowDown')) - gamepadAxis(1) - W.touch.y - (vl ? dz(vl.axes[3] || 0) : 0);
    else v = (k('KeyD') || k('ArrowRight')) - (k('KeyA') || k('ArrowLeft')) + gamepadAxis(0) + W.touch.x + (vl ? dz(vl.axes[2] || 0) : 0);
    return Math.max(-1, Math.min(1, v));
  }

  // ---------- Commandes tactiles (téléphone, tablette) et inclinaison ----------
  // Joystick à gauche, boutons à droite ; glisser le doigt ailleurs sur l'écran tourne la vue en première personne.
  // Le joystick et les boutons envoient aussi les touches (flèches, espace, E) aux scripts : « touche pressée ? » marche en 2D comme en 3D.
  W.touch = { x: 0, y: 0, el: null, arrows: {} };
  W.tilt = { lr: 0, fb: 0 };
  addEventListener('deviceorientation', e => {
    W.tilt.lr = Math.max(-1, Math.min(1, (e.gamma || 0) / 45));
    W.tilt.fb = Math.max(-1, Math.min(1, ((e.beta || 0) - 35) / 45));
  });
  function postKey(key, down) { try { runtime.ioDevices.keyboard.postData({ key, isDown: down }); } catch (e) { /* pas de clavier Scratch */ } }
  function stickArrows() {
    const t = W.touch, want = { ArrowRight: t.x > 0.4, ArrowLeft: t.x < -0.4, ArrowUp: t.y < -0.4, ArrowDown: t.y > 0.4 };
    for (const [k, on] of Object.entries(want)) if (!!t.arrows[k] !== on) { t.arrows[k] = on; postKey(k, on); }
  }
  function touchControls(show) {
    if (!W.touch.el) {
      if (!show) return;
      if (!document.getElementById('mx-touch-css')) {
        const st = document.createElement('style'); st.id = 'mx-touch-css';
        st.textContent = `.mx-touch{position:absolute;inset:0;z-index:4;pointer-events:none;user-select:none;-webkit-user-select:none;touch-action:none}
.mx-stick{position:absolute;left:4%;bottom:6%;width:min(26vmin,150px);aspect-ratio:1;border-radius:50%;background:rgba(20,22,28,.28);border:1.5px solid rgba(255,255,255,.35);pointer-events:auto;touch-action:none}
.mx-knob{position:absolute;left:50%;top:50%;width:42%;aspect-ratio:1;margin:-21% 0 0 -21%;border-radius:50%;background:rgba(255,255,255,.55);box-shadow:0 2px 8px rgba(0,0,0,.35)}
.mx-btns{position:absolute;right:4%;bottom:6%;display:flex;gap:12px;align-items:flex-end}
.mx-btns button{pointer-events:auto;touch-action:none;width:min(15vmin,78px);aspect-ratio:1;border-radius:50%;border:1.5px solid rgba(255,255,255,.4);background:rgba(20,22,28,.32);color:#fff;font:600 12px system-ui,sans-serif;letter-spacing:.02em}
.mx-btns button.big{width:min(19vmin,96px)}
.mx-btns button.on{background:rgba(255,255,255,.35)}`;
        document.head.appendChild(st);
      }
      const el = document.createElement('div'); el.className = 'mx-touch';
      el.innerHTML = '<div class="mx-stick"><div class="mx-knob"></div></div><div class="mx-btns"><button data-key="e">Action</button><button class="big" data-key=" ">Saut</button></div>';
      const stick = el.querySelector('.mx-stick'), knob = el.querySelector('.mx-knob');
      let sid = null;
      const moveStick = e => {
        const r = stick.getBoundingClientRect(), R = r.width / 2;
        let dx = (e.clientX - r.left - R) / R, dy = (e.clientY - r.top - R) / R;
        const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
        W.touch.x = dx; W.touch.y = dy;
        knob.style.transform = `translate(${dx * R * 0.6}px,${dy * R * 0.6}px)`;
        stickArrows();
      };
      stick.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); sid = e.pointerId; stick.setPointerCapture(sid); moveStick(e); });
      stick.addEventListener('pointermove', e => { if (e.pointerId === sid) moveStick(e); });
      const release = e => { if (e.pointerId !== sid) return; sid = null; W.touch.x = 0; W.touch.y = 0; knob.style.transform = ''; stickArrows(); };
      stick.addEventListener('pointerup', release); stick.addEventListener('pointercancel', release);
      el.querySelectorAll('.mx-btns button').forEach(b => {
        const up = () => { if (!b.classList.contains('on')) return; b.classList.remove('on'); postKey(b.dataset.key, false); };
        b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); b.classList.add('on'); postKey(b.dataset.key, true); });
        b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
      });
      // regard au doigt (première personne) : glisser hors du joystick et des boutons
      let look = null;
      const box = stageBox();
      box.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && W.touch.el && W.touch.el.style.display !== 'none') look = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
      box.addEventListener('pointermove', e => {
        if (!look || e.pointerId !== look.id) return;
        if (W.fps) { W.fps.yaw -= (e.clientX - look.x) * 0.006; W.fps.pitch = Math.max(-1.5, Math.min(1.5, W.fps.pitch - (e.clientY - look.y) * 0.006)); }
        W.accX += e.clientX - look.x; W.accY += e.clientY - look.y;
        look.x = e.clientX; look.y = e.clientY;
      });
      const endLook = e => { if (look && e.pointerId === look.id) look = null; };
      box.addEventListener('pointerup', endLook); box.addEventListener('pointercancel', endLook);
      box.appendChild(el); W.touch.el = el;
    }
    W.touch.el.style.display = show ? 'block' : 'none';
    if (!show) { W.touch.x = 0; W.touch.y = 0; stickArrows(); }
  }

  // ---------- Réalité virtuelle (WebXR : Meta Quest, Pico, casques SteamVR…) ----------
  W.vr = { session: null, rig: null, cam: null, hands: [], btn: null, turnReady: true };
  function vrPads() {
    const out = {}, s = W.vr && W.vr.session;
    if (s) for (const src of s.inputSources) if (src.gamepad) out[src.handedness] = src.gamepad;
    return out;
  }
  async function vrSupported() { try { return !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch (e) { return false; } }
  async function vrButton(show) {
    if (!W.vr.btn) {
      if (!show) return;
      const b = document.createElement('button');
      Object.assign(b.style, { position: 'absolute', left: '50%', bottom: '14px', transform: 'translateX(-50%)', zIndex: '5', padding: '7px 16px', borderRadius: '4px', border: '1px solid rgba(255,255,255,.35)', background: 'rgba(16,18,22,.78)', color: '#fff', font: '600 13px system-ui,sans-serif', cursor: 'pointer' });
      b.onclick = e => { e.stopPropagation(); if (W.vr.session) W.vr.session.end(); else enterVR(); };
      b.onmousedown = e => e.stopPropagation();
      stageBox().appendChild(b); W.vr.btn = b;
    }
    if (show) {
      const ok = await vrSupported();
      W.vr.btn.disabled = !ok; W.vr.btn.style.opacity = ok ? '1' : '.6';
      W.vr.btn.textContent = W.vr.session ? 'Quitter la VR' : ok ? 'Entrer en VR' : 'Casque VR non détecté';
    }
    W.vr.btn.style.display = show ? 'block' : 'none';
  }
  function clickObject(o) {
    const t = runtime.targets.find(x => x.isOriginal && !x.isStage && x.getName() === o.name);
    if (t) runtime.startHats('sc3dengine_whenClicked', null, t);
  }
  function vrSelect(c) {
    if (!W.running || !W.world) return;
    const THREE = core.THREE, ray = new THREE.Raycaster();
    ray.ray.origin.setFromMatrixPosition(c.matrixWorld);
    ray.ray.direction.set(0, 0, -1).applyMatrix4(new THREE.Matrix4().extractRotation(c.matrixWorld));
    const o = core.pickObject(ray, W.objects.values(), owner);
    if (o) { W.underMouse = o.name; clickObject(o); }
  }
  async function enterVR() {
    if (!navigator.xr) { print('La VR demande un casque ou un navigateur compatible WebXR.', 'error'); return; }
    if (!W.world || W.vr.session) return;
    const THREE = core.THREE, v = W.vr;
    let s;
    try { s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] }); }
    catch (e) { print('Impossible de démarrer la VR : ' + (e.message || e), 'error'); return; }
    if (!v.rig) {
      v.rig = new THREE.Group(); v.rig.name = '__vrRig';
      v.cam = new THREE.PerspectiveCamera(70, 1, 0.05, 4000);
      v.rig.add(v.cam);
      for (let i = 0; i < 2; i++) {
        const c = W.renderer.xr.getController(i), g = W.renderer.xr.getControllerGrip(i);
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
        line.scale.z = 8; c.add(line);
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), new THREE.MeshStandardMaterial({ color: 0xd8dbe2, roughness: 0.45 })));
        c.addEventListener('connected', e => { c.userData.hand = g.userData.hand = e.data.handedness; });
        c.addEventListener('selectstart', () => vrSelect(c));
        v.rig.add(c, g); v.hands.push({ c, g });
      }
    }
    v.session = s;
    W.world.scene.add(v.rig);
    placeRig(true);
    W.renderer.xr.enabled = true;
    W.renderer.xr.setReferenceSpaceType('local-floor');
    await W.renderer.xr.setSession(s);
    W.renderer.setAnimationLoop(t => frame(t, true));
    if (v.btn) v.btn.textContent = 'Quitter la VR';
    s.addEventListener('end', () => {
      v.session = null; W.renderer.setAnimationLoop(null); W.renderer.xr.enabled = false;
      if (v.rig.parent) v.rig.parent.remove(v.rig);
      if (v.btn) v.btn.textContent = 'Entrer en VR';
      W.last = 0; requestAnimationFrame(frame);
    });
  }
  // Place le joueur VR : sur l'objet suivi par la caméra (ses pieds), sinon là où était la caméra
  const _vrP = { box: null };
  function placeRig(first, dt = 0) {
    const THREE = core.THREE, v = W.vr, f = W.fps || W.follow;
    const pads = vrPads(), dz = x => Math.abs(x) < 0.2 ? 0 : x;
    // rotation par crans de 30° (joystick droit)
    const rx = pads.right ? dz(pads.right.axes[2] || 0) : 0;
    if (Math.abs(rx) > 0.7 && v.turnReady) { v.rig.rotation.y -= Math.sign(rx) * Math.PI / 6; v.turnReady = false; }
    if (Math.abs(rx) < 0.3) v.turnReady = true;
    const look = new THREE.Vector3(); v.cam.getWorldDirection(look); look.y = 0;
    if (look.lengthSq() < 1e-6) look.set(0, 0, -1); look.normalize();
    if (f && f.obj.parent) {
      _vrP.box = _vrP.box || new THREE.Box3();
      const b = _vrP.box.setFromObject(f.obj), p = f.obj.getWorldPosition(new THREE.Vector3());
      v.rig.position.set(p.x, b.isEmpty() ? p.y : b.min.y, p.z);
      // « avancer » suit le regard
      f.obj.rotation.y = Math.atan2(look.x, look.z);
      if (W.fps) W.fps.yaw = f.obj.rotation.y;
      f.obj.visible = false;
    } else if (first) {
      const c = W.defaultCam, p = c.getWorldPosition(new THREE.Vector3());
      v.rig.position.set(p.x, p.y - 1.6, p.z);
    } else if (dt) {
      // pas de joueur : le joystick gauche déplace directement (2 m/s)
      const right = new THREE.Vector3(-look.z, 0, look.x);
      v.rig.position.addScaledVector(look, axis('vertical') * 2 * dt).addScaledVector(right, axis('horizontal') * 2 * dt);
      if (W.terrains.size) { const h = W.api.terrainHeight ? W.api.terrainHeight(v.rig.position.x, v.rig.position.z) : null; if (Number.isFinite(h)) v.rig.position.y = h; }
    }
  }

  // ---------- Monde ----------
  function stageBox() { return Scratch.renderer.canvas.parentElement; }
  function ensureCanvas() {
    if (W.canvas && W.canvas.isConnected) {
      if (!listening) { listening = true; const box = stageBox(); box.addEventListener('mousedown', onPointerDown, true); box.addEventListener('mousemove', onPointerMove, true); }
      return;
    }
    const THREE = core.THREE;
    W.canvas = document.createElement('canvas');
    W.canvas.className = 'sc3d-canvas';
    W.canvas.addEventListener('webglcontextrestored', () => { if (W.shadows) W.shadows.force(); });
    Object.assign(W.canvas.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '1', background: '#000' });   // fond noir : le bord adouci des feuilles laisserait voir la page blanche derrière
    const box = stageBox();
    if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
    box.appendChild(W.canvas);
    W.renderer = new THREE.WebGLRenderer({ canvas: W.canvas, antialias: true, powerPreference: 'high-performance' });
    W.renderer.shadowMap.enabled = true;
    W.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    W.renderer.outputColorSpace = THREE.SRGBColorSpace;
    W.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    box.addEventListener('mousedown', onPointerDown, true);
    box.addEventListener('mousemove', onPointerMove, true);
    listening = true;
  }
  // L'objet du jeu auquel appartient un maillage ; null s'il est caché
  function owner(o) { while (o && !o.userData.def) o = o.parent; return o && o.visible ? o : null; }
  function pick(e) {
    if (!W.world) return null;
    const THREE = core.THREE;
    const r = W.canvas.getBoundingClientRect();
    // Souris capturée : on vise le centre de l'écran (le viseur)
    const ndc = e.locked ? new THREE.Vector2(0, 0)
      : new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, W.camera);
    return core.pickObject(ray, W.objects.values(), owner);
  }
  function onPointerDown(e) {
    if (!W.running || !alive()) return;
    const o = pick(at(e));
    if (o) clickObject(o);
  }
  function onPointerMove(e) {
    if (!W.running || !alive()) return;
    pointer = at(e);
    // Le jeu se sert de la souris : les gros modèles sont préparés, un par un, quand le navigateur a du temps
    if (W.world && W.prepared !== W.world) {
      const world = W.prepared = W.world, list = [...W.objects.values()];
      const next = () => { W.preparing = W.world === world && list.length > 0; if (!W.preparing) return; core.preparePick([list.shift()]); requestIdleCallback(next); };
      requestIdleCallback(next);
    }
  }
  const at = e => ({ clientX: e.clientX, clientY: e.clientY, locked: !!document.pointerLockElement });
  const requestIdleCallback = window.requestIdleCallback ? f => window.requestIdleCallback(f, { timeout: 100 }) : f => setTimeout(f, 16);

  function register(obj) {
    if (W.world) W.world.waterList = null;
    W.objects.set(obj.userData.id, obj);
    const def = obj.userData.def;
    if (def.kind === 'terrain') W.terrains.add(obj);
    if (def.rigidbody && def.rigidbody.enabled) W.bodies.set(obj, { v: new core.THREE.Vector3(), grounded: false, gravity: +def.rigidbody.gravity || 1, bounce: +def.rigidbody.bounce || 0 });
  }

  // Écran de chargement : une barre fine sur fond noir, pour les scènes qui mettent du temps à s'ouvrir
  function loadingScreen() {
    const el = document.createElement('div'), bar = document.createElement('div'), fill = document.createElement('div');
    Object.assign(el.style, { position: 'absolute', inset: '0', zIndex: '3', background: '#0d0e11', display: 'flex', alignItems: 'flex-end', pointerEvents: 'none' });
    Object.assign(bar.style, { width: '100%', height: '3px', background: '#23262d' });
    Object.assign(fill.style, { width: '0%', height: '100%', background: '#e8eaee', transition: 'width .15s linear' });
    bar.appendChild(fill); el.appendChild(bar); stageBox().appendChild(el);
    return { set: (n, total) => { fill.style.width = `${Math.round(100 * n / Math.max(1, total))}%`; }, end: () => el.remove() };
  }

  async function startWorld() {
    await coreReady;
    const THREE = core.THREE;
    stopWorld();
    const p = project();
    W.project = p;
    if (p.type !== '3d') return;
    ensureCanvas();
    W.canvas.style.display = 'block';
    const load = loadingScreen(); let R = null;
    try {
      const world = await core.buildWorld(p.scene || { objects: [] }, resolveUrl, { onError: m => print(m, 'error'), onProgress: load.set });
      R = await rapierFor(world.env);
      if (W.world) retired.push(W.world);
      W.world = world;
    } finally { load.end(); }
    W.shadows = core.cacheShadows(W.world.scene);
    if (W.batches) W.batches.dispose();
    W.batches = core.batchScene(W.world.scene);
    if (W.lod) W.lod.dispose();
    W.lod = core.lodScene(W.world.scene);
    W.gravity = +(W.world.env.gravity ?? 9.81);
    for (const obj of W.world.byId.values()) {
      obj.traverse(o => { if (o.userData.def && o.userData.id) register(o); });
    }
    W.world.scene.traverse(o => {
      if (o.userData.animations && o.userData.animations.length) W.mixers.set(o, { mixer: new THREE.AnimationMixer(o), action: null });
    });
    const camObj = [...W.objects.values()].find(o => o.isCamera && o.userData.def.camera && o.userData.def.camera.main) || [...W.objects.values()].find(o => o.isCamera);
    W.defaultCam = new THREE.PerspectiveCamera(60, 4 / 3, 0.05, 2000);
    W.defaultCam.position.set(0, 4, 9);
    W.defaultCam.lookAt(0, 0, 0);
    W.camera = camObj || W.defaultCam;
    readHats(); startRapier(R);
    W.running = true;
    W.last = performance.now();
  }
  function stopWorld() {
    W.running = false;
    W.follow = null; W.fps = null;
    if (walk) walk.list.clear(); sizes = new WeakMap();
    W.objects.clear(); W.bodies.clear(); W.terrains.clear();
    for (const m of W.mixers.values()) m.mixer.stopAllAction();
    W.mixers.clear();
    W.sounds.forEach(a => a.pause()); W.sounds = [];
    if (W.hud) W.hud.style.display = 'none';
    if (document.pointerLockElement) document.exitPointerLock();
    if (W.rapier) { W.rapier.dispose(); W.rapier = null; }
    if (W.vr.session) W.vr.session.end().catch(() => {});
    if (W.vr.btn) W.vr.btn.style.display = 'none';
    if (W.touch.el) touchControls(false);
  }

  // Mémoire graphique : l'ancienne scène est rendue après la première image de la nouvelle, pour garder ce qui sert aux deux
  const retired = []; let removed = [], removedAt = 0;
  function freeMemory() {
    if (retired.length) {
      for (const w of retired.splice(0)) core.freeWorld(w, W.world);
      core.trimFiles(); removed = [];
    } else if (removed.length && performance.now() - removedAt > 2000) { const list = removed; removed = []; core.freeRemoved(list, W.world.scene); }
  }
  /** Retire un objet du jeu. */
  function removeObject(o) {
    if (o.parent) o.parent.remove(o);
    if (W.world) W.world.waterList = null;
    W.objects.delete(o.userData.id); W.bodies.delete(o); W.mixers.delete(o); if (walk) walk.stop(o);
    if (!removed.length) removedAt = performance.now();
    removed.push(o);
    if (W.running && !o.userData.def.temp) gone.push(o);
  }

  W.dispose = () => { stopWorld(); if (W.batches) W.batches.dispose(); if (W.lod) W.lod.dispose(); if (W.world && core) core.freeWorld(W.world, null); W.world = null; };
  runtime.on('PROJECT_START', () => { if (alive()) W.ready = startWorld().catch(e => print('Erreur 3D : ' + (e.message || e), 'error')); });
  runtime.on('PROJECT_STOP_ALL', () => { if (!alive()) return; W.running = false; W.sounds.forEach(a => a.pause()); if (document.pointerLockElement) document.exitPointerLock(); });

  // ---------- Physique simple (boîtes alignées) ----------
  // Deux moteurs au choix (environment.physics) : « classique » (boîtes droites, sc3d-grid.js) et « rapier » (sc3d-rapier.js).
  let grid = null;
  coreReady.then(() => { grid = core.collisionGrid(core.worldBox); for (const [id, o] of W.objects) grid.objects.set(id, o); W.objects = grid.objects; });
  // ---------- Pas fixe, collisions et destruction : annoncés aux scripts (W.life, maxyjs.js) et aux blocs MaxyCode ----------
  // Les contacts sont notés pendant le calcul et annoncés après : un script peut alors supprimer un objet sans danger.
  const contacts = new Map(); let hits = [], late = [], gone = [], beat = 0, rest = 0, mc = {};
  const spriteOf = o => runtime.targets.find(x => x.isOriginal && !x.isStage && x.getName() === o.name);
  /** Blocs MaxyCode utilisés par ce jeu : on ne calcule rien pour ceux qui n'y sont pas. */
  function readHats() {
    mc = window.__maxyPlus ? window.__maxyPlus.life.used() : {};
    contacts.clear(); late = []; W.life = null; hits = []; gone = []; rest = 0;
  }
  function fixedStep(dt) {
    if (W.life) W.life.fixed(dt);
    if (mc.Step) window.__maxyPlus.life.step();
  }
  function hit(a, b) {
    const x = a.userData.id, y = b.userData.id, k = x < y ? x + '|' + y : y + '|' + x, c = contacts.get(k);
    if (c && beat - c.n <= 3) { c.n = beat; return; }      // toujours en contact : déjà annoncé
    contacts.set(k, { a, b, n: beat }); if (W.life || mc.Collide) hits.push([a, b]);
  }
  /** Les scripts sont prêts (Python met quelques secondes) : ils apprennent aussi les contacts déjà en cours. */
  W.listen = life => {
    W.life = life; late = [];
    if (W.rapier) W.rapier.contacts((a, b) => late.push([a, b])); else for (const c of contacts.values()) if (beat - c.n <= 3) late.push([c.a, c.b]);
  };
  function announce() {
    beat++;
    if (beat % 600 === 0) for (const [k, c] of contacts) if (beat - c.n > 3) contacts.delete(k);
    const list = hits, del = gone, old = late; hits = []; gone = []; late = [];
    if (W.life) for (const [a, b] of old) if (a.parent && b.parent && !list.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) W.life.hit(a, b);
    for (const [a, b] of list) {
      if (!a.parent || !b.parent) continue;
      if (W.life) W.life.hit(a, b);
      if (mc.Collide) for (const [me, o] of [[a, b], [b, a]]) window.__maxyPlus.life.collide(spriteOf(me), o.name);
    }
    for (const o of del) { if (W.life) W.life.removed(o); if (mc.Deleted) window.__maxyPlus.life.deleted(spriteOf(o)); }
  }
  // Déplace un objet axe par axe et le repousse hors des collisions. Retourne les axes bloqués.
  function moveWithCollision(obj, delta, body) {
    const blocked = { x: false, y: false, z: false };
    if (!obj.userData.def.collider) obj.position.add(delta);
    else if (W.rapier) W.rapier.slide(obj, delta, blocked, body);
    else { grid.slide(obj, delta, blocked, body, o => hit(obj, o)); groundOnTerrain(obj, body, blocked); }
    return blocked;
  }
  /** Prépare Rapier si la scène le demande. S'il ne se charge pas, la physique classique prend le relais et la console le dit. */
  async function rapierFor(env) {
    if (!env || env.physics !== 'rapier') return null;
    try { return await core.loadRapier(); } catch (e) { print('Physique Rapier indisponible, la physique classique la remplace : ' + (e.message || e), 'error'); return null; }
  }
  function startRapier(R) {
    W.rapier = R && core.rapierWorld(R, {
      objects: W.objects, bodies: W.bodies, gravity: () => W.gravity,
      terrain: o => { const t = o.userData.def.terrain, heights = core.terrainHeights(t); return { res: Math.round(Math.sqrt(heights.length)) - 1, size: +t.size || 60, heights }; },
      float: (o, body, dt) => floatOnWater(o, body, dt), fixed: fixedStep, hit
    });
  }
  // ---------- Sable qui se déforme (terrain « déformable ») ----------
  const dirtyTerrains = new Set();
  function terrainUnder(x, z) {
    let best = null, bh = -Infinity;
    for (const t of W.terrains) {
      if (!t.parent || !t.visible) continue;
      const h = core.terrainHeightWorld(t, x, z);
      if (h != null && h > bh) { bh = h; best = t; }
    }
    return best ? { t: best, h: bh } : null;
  }
  /** Creuse (depth > 0) ou bombe (depth < 0) le sol des terrains sous (x, z), rayon en mètres. */
  function dig(x, z, radius, depth, mode) {
    const hit = terrainUnder(x, z);
    if (!hit) return false;
    const p = hit.t.worldToLocal(new core.THREE.Vector3(x, 0, z));
    const sc = hit.t.scale.x || 1;
    if (core.deformTerrain(hit.t.userData.def.terrain, p.x, p.z, radius / sc, depth / (hit.t.scale.y || 1), mode)) dirtyTerrains.add(hit.t);
    return true;
  }
  // Un objet qui roule, glisse ou tombe sur un terrain déformable y laisse sa trace (taille et poids selon l'objet).
  function imprint(obj, body) {
    if (!W.terrains.size || W.terrains.has(obj)) return;
    const me = core.worldBox(obj);
    if (me.isEmpty()) return;
    const cx = (me.min.x + me.max.x) / 2, cz = (me.min.z + me.max.z) / 2;
    const hit = terrainUnder(cx, cz);
    if (!hit || !hit.t.userData.def.terrain.deformable || me.min.y - hit.h > 0.06) return;
    const ud = obj.userData, now = performance.now(), sp = Math.hypot(body.v.x, body.v.z);
    const landed = ud.prevVy != null && ud.prevVy < -2.5;
    ud.prevVy = body.v.y;
    const last = ud.lastPrint;
    const w = Math.min(me.max.x - me.min.x, me.max.z - me.min.z), r = Math.max(0.12, w * 0.42);
    if (!landed && (sp < 0.25 || (last && now - last.t < 70) || (last && Math.hypot(cx - last.x, cz - last.z) < r * 0.45))) return;
    const vol = (me.max.x - me.min.x) * (me.max.y - me.min.y) * (me.max.z - me.min.z);
    const depth = Math.min(0.14, 0.015 + Math.cbrt(vol) * 0.035) * (landed ? 1.6 : 1);
    dig(cx, cz, r, depth, 'creux');
    ud.lastPrint = { t: now, x: cx, z: cz };
  }
  // Casser un rocher : deux éclats qui s'écartent, la cassure montre l'intérieur plus clair.
  async function breakRock(obj, dir) {
    const def = obj && obj.userData.def;
    if (!def || def.kind !== 'rock' || (def.rock && def.rock.breakable === false)) return false;
    const THREE = core.THREE;
    const d = dir && dir.length === 3 ? new THREE.Vector3().fromArray(dir) : new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5);
    const halves = core.rockHalves(def.rock, d.toArray());
    const at = obj.position.clone(), rot = [obj.rotation.x, obj.rotation.y, obj.rotation.z].map(r => r * 180 / Math.PI);
    const size = (def.rock.size || 1.2) * (obj.scale.x || 1);
    removeObject(obj);
    const cut = new THREE.Vector3().fromArray(halves[0].cut).normalize();
    const group = core.newId();
    for (const [k, h] of halves.entries()) {
      const sgn = k ? -1 : 1;
      const nd = JSON.parse(JSON.stringify(def));
      nd.id = core.newId(); nd.name = `${def.name} (éclat ${k + 1})`; nd.parent = null;
      nd.rock = { ...h, size: def.rock.size || 1.2 };
      nd.position = at.clone().addScaledVector(cut, -sgn * size * 0.18).toArray();
      nd.rotation = rot; nd.scale = obj.scale.toArray();
      nd.rigidbody = { enabled: true, gravity: 1, bounce: 0.08 };
      nd.breakGroup = group;
      await addObject(nd);
      for (const o of W.objects.values()) if (o.userData.id === nd.id) {
        const b = W.bodies.get(o); if (b) b.v.set(-cut.x * sgn * 1.6, 1.2, -cut.z * sgn * 1.6);
      }
    }
    if (W.world) dig(at.x, at.z, size * 0.5, 0.04, "creux");
    return true;
  }

  // Hauteur du sol des terrains sous un point (la plus haute), ou null
  function groundAt(x, z, except) {
    let best = null;
    for (const t of W.terrains) {
      if (t === except || !t.parent || !t.visible) continue;
      const h = core.terrainHeightWorld(t, x, z);
      if (h != null && (best == null || h > best)) best = h;
    }
    return best;
  }
  // Physique classique : on ne traverse pas les troncs et les rochers peints sur un terrain
  let _tr = null;
  function horsDesTroncs(obj, me) {
    _tr = _tr || new core.THREE.Vector3(); const R = Math.min(me.max.x - me.min.x, me.max.z - me.min.z) / 2; let dx = 0, dz = 0;
    for (const t of W.terrains) {
      const P = t.userData.plantes; if (!P || !P.liste.length || !t.visible) continue; const l = P.troncs || (P.troncs = P.obstacles());
      _tr.set((me.min.x + me.max.x) / 2, me.min.y, (me.min.z + me.max.z) / 2); t.worldToLocal(_tr); const s = t.scale.x || 1;
      for (const o of l) { const x = _tr.x - o.x, z = _tr.z - o.z, d = o.r + R / s; if (x > d || x < -d || z > d || z < -d || _tr.y > o.y + o.h || _tr.y + (me.max.y - me.min.y) / s < o.y) continue; const q = Math.hypot(x, z); if (q < d && q > 1e-4) { dx += x / q * (d - q) * s; dz += z / q * (d - q) * s; } }
    }
    if (dx || dz) { obj.position.x += dx; obj.position.z += dz; me.min.x += dx; me.max.x += dx; me.min.z += dz; me.max.z += dz; }
  }
  function groundOnTerrain(obj, body, blocked) {
    if (!W.terrains.size || W.terrains.has(obj)) return;
    const me = core.worldBox(obj);
    if (me.isEmpty()) return;
    horsDesTroncs(obj, me);
    const cx = (me.min.x + me.max.x) / 2, cz = (me.min.z + me.max.z) / 2;
    let h = groundAt(cx, cz, obj);
    if (h == null) return;
    if (obj.userData.def && obj.userData.def.kind === 'rock') {
      // un rocher repose sur le sol sous toute sa base, pas seulement sous son centre
      const ex = (me.max.x - me.min.x) * 0.3, ez = (me.max.z - me.min.z) * 0.3;
      const hs = [[ex, ez], [-ex, ez], [ex, -ez], [-ex, -ez]].map(([dx, dz]) => groundAt(cx + dx, cz + dz, obj)).filter(v => v != null);
      if (hs.length) h = (h + hs.reduce((a, b) => a + b, 0)) / (hs.length + 1) - 0.03;
    }
    if (me.min.y < h - 1e-4) {
      obj.position.y += h - me.min.y;
      blocked.y = true;
      if (body) body.grounded = true;
      if (W.life || mc.Collide) { const g = terrainUnder(cx, cz); if (g) hit(obj, g.t); }
    } else if (body && me.min.y - h < 0.03 && body.v.y <= 0) body.grounded = true;
  }
  // Eau : poussée vers le haut selon la part de l'objet sous la surface, freinage dans l'eau,
  // éclaboussure quand un objet y tombe vite.
  function floatOnWater(obj, body, dt) {
    const p = obj.getWorldPosition(new core.THREE.Vector3());
    const hit = core.waterAt(W.world, p.x, p.z);
    if (!hit) { obj.userData.inWater = false; return; }
    const def = hit.water.userData.water.def;
    const box = core.worldBox(obj);
    if (box.isEmpty()) return;
    const h = Math.max(0.2, box.max.y - box.min.y);
    // Une coque repose sur toute sa surface : on prend l'eau sous son centre et vers ses quatre bords, pas une seule ride
    let eau = hit.height; const lx = (box.max.x - box.min.x) * 0.35, lz = (box.max.z - box.min.z) * 0.35;
    if (lx + lz > 0.7) { let n = 1; for (const [a, b] of [[lx, 0], [-lx, 0], [0, lz], [0, -lz]]) { const q = core.waterAt(W.world, p.x + a, p.z + b); if (q) { eau += q.height; n++; } } eau /= n; }
    const sub = Math.max(0, Math.min(1, (eau - box.min.y) / h));
    // vitesse à laquelle l'eau monte ou descend sous l'objet : il la suit en douceur au lieu de sautiller
    const w0 = obj.userData.eau, dv = w0 && sub > 0 ? (eau - w0.y) / Math.max(dt, 1e-3) : 0, ve = w0 && Math.abs(dv) < 6 ? w0.v + (dv - w0.v) * Math.min(1, dt * 12) : 0; obj.userData.eau = { y: eau, v: ve };
    const wasIn = obj.userData.inWater;
    obj.userData.inWater = sub > 0;
    // option « Au lancement » décochée : pas d'éclaboussure pour les objets posés au-dessus de l'eau qui y tombent au démarrage
    const debut = def.startSplash === false && (W.world.waterTime || 0) < 4;
    if (sub > 0 && !wasIn && body.v.y < -3 && !debut) core.splash(W.world, p.x, hit.height, p.z, Math.min(3, -body.v.y / 6));
    // un objet qui avance à la surface laisse un sillage
    const wp = obj.userData.wPrev, mv = wp ? Math.hypot(p.x - wp.x, p.z - wp.z) : 0;
    if (def.reactive !== false && sub > 0 && sub < 1 && mv > 0.012 && mv < 4) core.disturb(W.world, p.x, p.z, Math.max(0.35, (box.max.x - box.min.x + box.max.z - box.min.z) * 0.22), Math.min(0.3, (mv / Math.max(dt, 1e-3)) * 0.05), false, wp.x, wp.z);
    if (wp) wp.copy(p); else obj.userData.wPrev = p.clone();
    if (sub <= 0 || def.floating === false) return;
    // Un objet large et plat (barque, radeau, planche) déplace plus d'eau : il flotte plus haut, sans se remplir
    const large = Math.min(1, Math.max(0, Math.min(lx, lz) / 0.35 / h - 0.8) / 0.7);
    body.v.y += W.gravity * body.gravity * sub * (2.1 + 2.1 * large) * dt;
    const k = Math.max(0, 1 - 1.6 * sub * dt);
    body.v.x *= k; body.v.y = ve + (body.v.y - ve) * Math.max(0, 1 - 6 * sub * dt); body.v.z *= k;
    if (sub > 0.15) body.grounded = true;
  }
  // ---------- Marcher vers un but en contournant les obstacles (sc3d-nav.js) ----------
  let walk = null, sizes = new WeakMap();
  const STEP_UP = h => Math.min(0.55, Math.max(0.2, h * 0.3));
  /** Taille d'un objet debout, gardée une seconde. */
  function sizeOf(o) {
    const now = performance.now(), old = sizes.get(o); if (old && now - old.t < 1000) return old;
    const y = o.rotation.y; o.rotation.y = 0; const b = core.worldBox(o); o.rotation.y = y; o.updateWorldMatrix(true, true);
    const p = o.getWorldPosition(new core.THREE.Vector3()), e = b.isEmpty(), w = e ? 0.5 : b.max.x - b.min.x, d = e ? 0.5 : b.max.z - b.min.z, round = W.rapier && ['capsule', 'cylinder', 'cone', 'sphere'].includes(o.userData.def.kind);
    const s = { t: now, r: round ? Math.max(w, d) / 2 + 0.05 : Math.hypot(w, d) / 2 + 0.03, rMin: Math.max(w, d) / 2 + 0.03, h: e ? 1 : Math.max(0.3, b.max.y - b.min.y), foot: e ? 0 : p.y - b.min.y };
    sizes.set(o, s); return s;
  }
  function boxProbe(obj, r, h, but, step) {
    const THREE = core.THREE, col = new THREE.Box3(), body = new THREE.Box3(); grid.update(obj);
    return {
      floor(x, y, z) {
        let best = null; const g = W.terrains.size ? groundAt(x, z, obj) : null; if (g != null) best = g;
        const e = r * 0.5; col.min.set(x - e, y - 1.5, z - e); col.max.set(x + e, y + step, z + e);
        for (const { obj: o, box: b } of grid.near(obj, col)) if (o !== but && b.max.y <= y + step + 1e-3 && (best == null || b.max.y > best)) best = b.max.y;
        return best;
      },
      free(x, y, z) { body.min.set(x - r, y + step + 0.03, z - r); body.max.set(x + r, y + Math.max(h, step + 0.2), z + r); return !grid.near(obj, body).some(e => e.obj !== but); }
    };
  }
  function walker() {
    if (walk) return walk; const THREE = core.THREE, v = new THREE.Vector3();
    return walk = core.walkers({
      size: sizeOf, alive: o => !!o.parent && W.objects.get(o.userData.id) === o, at: o => o.getWorldPosition(v).clone(), body: o => W.bodies.get(o) || null,
      probe: (o, r, h, but) => { if (W.rapier && W.rapier.ready) return W.rapier.probe(o, r, h, but, STEP_UP(h)); if (W.rapier) grid.reset(); return boxProbe(o, r, h, but, STEP_UP(h)); },
      move: (o, x, z) => { const b = moveWithCollision(o, new THREE.Vector3(x, 0, z), W.bodies.get(o)); if (!W.rapier) grid.forget(o); return b; },
      lift: (o, y) => { o.position.y += y; },
      turn: (o, a, dt) => { let d = a - o.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) <= 1e-3) return;
        const old = o.rotation.y, add = d * Math.min(1, dt * 10); if (W.rapier) { o.rotation.y += add; return; }
        // Physique classique : sa boîte grandit quand il tourne. S'il n'a pas la place, il attend, sinon il serait poussé sur la tête du voisin.
        const n = grid.near(o, core.worldBox(o)).length; o.rotation.y += add; if (grid.near(o, core.worldBox(o)).length > n) o.rotation.y = old;
      }
    });
  }
  /** Un objet voit-il l'autre ? Assez près, devant lui (60° de chaque côté), et rien ne le cache. */
  function canSee(me, to, max) {
    const THREE = core.THREE, a = core.worldBox(me), b = core.worldBox(to), eye = me.getWorldPosition(new THREE.Vector3()), at = to.getWorldPosition(new THREE.Vector3());
    if (!a.isEmpty()) eye.y = a.max.y - (a.max.y - a.min.y) * 0.1; if (!b.isEmpty()) b.getCenter(at);
    const dir = at.clone().sub(eye), d = dir.length(); if (d > max) return false; if (d < 1e-3) return true; dir.divideScalar(d);
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(me.getWorldQuaternion(new THREE.Quaternion())), flat = Math.hypot(front.x, front.z) * Math.hypot(dir.x, dir.z);
    if (flat > 1e-6 && (front.x * dir.x + front.z * dir.z) / flat < 0.5) return false;
    const ray = new THREE.Raycaster(eye, dir, 0, d), mine = x => { for (let p = x; p; p = p.parent) if (p === me) return true; return false; };
    const hit = core.pickObject(ray, [...W.objects.values()].filter(x => !mine(x) && !x.isCamera && !x.isLight && x.userData.def.kind !== 'particles'), owner); if (!hit) return true;
    for (let p = hit; p; p = p.parent) if (p === to) return true; for (let p = to; p; p = p.parent) if (p === hit) return true; return false;
  }
  const JOINTS = { fixe: 'fixe', fixed: 'fixe', rotule: 'rotule', ball: 'rotule', corde: 'corde', rope: 'corde', ressort: 'ressort', spring: 'ressort', 'charniere x': 'charniere x', 'charniere y': 'charniere y', 'charniere z': 'charniere z', 'hinge x': 'charniere x', 'hinge y': 'charniere y', 'hinge z': 'charniere z', charniere: 'charniere y', hinge: 'charniere y' };
  let warned = false;
  function attach(a, b, type) {
    const t = JOINTS[String(type || 'fixe').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
    if (!t) { print('Liaison inconnue : ' + type + '. Choisis fixe, rotule, corde, ressort, charnière x, charnière y ou charnière z.', 'error'); return false; }
    if (!W.rapier) { if (!warned) print('Les liaisons demandent la physique Rapier : Réglages de la scène, Environnement, Moteur physique.', 'error'); warned = true; return false; }
    if (!W.rapier.join(a, b, t)) { print(`Impossible de relier « ${a.name} » à « ${b.name} » : les deux objets doivent avoir une collision.`, 'error'); return false; } return true;
  }
  function simulate(dt) {
    const THREE = core.THREE, P = perf();
    if (P) P.begin('physique');
    if (walk && walk.list.size) walk.step(dt);
    if (W.rapier) {
      W.rapier.step(dt);
      if (W.terrains.size) for (const [obj, body] of W.bodies) if (obj.parent) imprint(obj, body);
    } else {
      for (rest = Math.min(rest + dt, 8 / 60); rest >= 1 / 60 - 1e-9; rest -= 1 / 60) fixedStep(1 / 60);
      grid.reset();
    }
    if (!W.rapier) for (const [obj, body] of W.bodies) {
      if (!obj.parent) continue;
      body.v.y -= W.gravity * body.gravity * dt;
      body.grounded = false;
      const blocked = moveWithCollision(obj, new THREE.Vector3().copy(body.v).multiplyScalar(dt), body);
      for (const ax of ['x', 'y', 'z']) if (blocked[ax]) body.v[ax] = -body.v[ax] * body.bounce;
      grid.forget(obj);
      floatOnWater(obj, body, dt);
      imprint(obj, body);
      if (body.grounded && obj.userData.def && obj.userData.def.kind === 'rock') {
        const k = Math.max(0, 1 - 2.2 * dt);
        body.v.x *= k; body.v.z *= k;
        // il roule : rotation selon sa vitesse
        const sp = Math.hypot(body.v.x, body.v.z), rad = Math.max(0.2, (core.worldBox(obj).max.y - core.worldBox(obj).min.y) / 2);
        if (sp > 0.05) { obj.rotateOnWorldAxis(new THREE.Vector3(body.v.z, 0, -body.v.x).normalize(), sp * dt / rad); }
      }
    }
    announce();
    // les terrains creusés sont recalculés une fois par image
    for (const t of dirtyTerrains) { core.refreshTerrainGeometry(t.geometry, t.userData.def.terrain); if (W.rapier) W.rapier.terrainChanged(t); }
    dirtyTerrains.clear();
    if (P) { P.end(); P.begin('effets'); }
    W.rapier?.beforeAnimation();
    for (const m of W.mixers.values()) { m.motion?.step(dt); m.mixer.update(dt); }
    W.rapier?.afterAnimation(dt);
    W.world.roots = roots; core.updateEffects(W.world.scene, dt, false, W.world);
    core.updateNature(W.world, dt, { camera: W.camera, renderer: W.renderer, playing: true });
    for (const o of W.objects.values()) {
      if (o.userData.def.temp && o.userData.fx && o.userData.fx.done) {
        removeObject(o);
      }
    }
    const cine = window.__maxyCine;                       // cinématique : elle se pose par-dessus la caméra du jeu
    if (cine) cine.before(W);
    updateCamera(dt);
    if (cine) { cine.after(W, core, dt); if (cine.playing) crosshair(false); }
    if (P) P.end();
  }
  const roots = () => W.objects.values();
  function crosshair(show) {
    if (!W.cross) {
      if (!show) return;
      W.cross = document.createElement('div');
      W.cross.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M11 3v6M11 13v6M3 11h6M13 11h6" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="11" cy="11" r="1.5" fill="#fff"/></svg>';
      Object.assign(W.cross.style, { position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', zIndex: '3', pointerEvents: 'none', filter: 'drop-shadow(0 0 2px rgba(0,0,0,.6))' });
      stageBox().appendChild(W.cross);
    }
    W.cross.style.display = show ? 'block' : 'none';
  }
  function updateCamera(dt) {
    const THREE = core.THREE, P = perf();
    if (P && P.banc) { W.camera = P.banc.view(); return; }   // mesure : trajet de caméra toujours identique
    if (W.vr.session) { placeRig(false, dt); W.camera = W.vr.cam; return; }
    crosshair(!!(W.fps && W.running && document.pointerLockElement));
    if (W.fps && W.fps.obj.parent) {
      const f = W.fps;
      if (document.pointerLockElement) {
        f.yaw -= W.mdx * 0.0025; f.pitch -= W.mdy * 0.0025;
        f.pitch = Math.max(-1.5, Math.min(1.5, f.pitch));
        W.mdx = 0; W.mdy = 0;
      }
      f.obj.rotation.y = f.yaw;
      const p = new THREE.Vector3(); f.obj.getWorldPosition(p);
      W.camera = W.defaultCam;
      W.camera.position.set(p.x, p.y + f.eye, p.z);
      W.camera.rotation.set(f.pitch, f.yaw + Math.PI, 0, 'YXZ');
    } else if (W.follow && W.follow.obj.parent) {
      const f = W.follow;
      const p = new THREE.Vector3(); f.obj.getWorldPosition(p);
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(f.obj.getWorldQuaternion(new THREE.Quaternion()));
      fwd.y = 0; if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, 1); fwd.normalize();
      const want = p.clone().addScaledVector(fwd, -f.dist).add(new THREE.Vector3(0, f.height, 0));
      W.camera = W.defaultCam;
      W.camera.position.lerp(want, Math.min(1, dt * 6));
      W.camera.lookAt(p.x, p.y + 1, p.z);
    }
  }

  function frame(now, xr) {
    if (!alive()) return;
    if (!xr) { if (W.vr.session) return; requestAnimationFrame(frame); }
    if (!W.world || !W.renderer) return;
    const P = perf();
    const dt = P && P.banc ? P.banc.dt : Math.max(0, Math.min(W.rapier ? 0.1 : 0.05, (now - (W.last || now)) / 1000));   // jamais négatif (horloges différentes, pause)
    W.last = now;
    if (P) P.frameStart(W.renderer);
    try {
      if (W.running && !window.__scPaused && !(W.hold > 0)) simulate(dt);      // hold : les scripts .js, .py, .cpp, .cs se chargent encore
      if (P) P.begin('rendu');
      render();
      freeMemory();
      if (P) P.end();
    } finally { if (P) P.frameEnd(W.renderer); }
  }
  function render() {
    if (W.vr.session) { draw(W.vr.cam); return; }
    const c = W.canvas;
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) W.renderer.setSize(w * dpr, h * dpr, false);
    if (W.camera.isPerspectiveCamera && Math.abs(W.camera.aspect - w / h) > 1e-3) { W.camera.aspect = w / h; W.camera.updateProjectionMatrix(); }
    draw(W.camera);
  }
  /** Dessine la scène, les objets identiques regroupés. Les positions sont calculées une fois, même si l'eau redessine la scène pour ses reflets. */
  function draw(camera) {
    const scene = W.world.scene, auto = scene.matrixWorldAutoUpdate;
    if (auto) scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;
    try {
      W.shadows.begin(W.renderer, camera);
      if (W.world.env.lod) W.lod.begin(camera, W.canvas.height);
      W.batches.begin(); core.drawWorld(W.renderer, W.world, camera);
    } finally { W.batches.end(); W.lod.end(); W.shadows.end(); scene.matrixWorldAutoUpdate = auto; }
  }
  W.draw = draw;
  requestAnimationFrame(frame);
  // Pas à pas depuis l'éditeur (bouton « Image suivante »)
  W.stepOnce = (dt = 1 / 30) => { if (W.world) { simulate(dt); render(); } };   // aussi pour enregistrer une vidéo image par image

  // ---------- API pour les scripts JavaScript (maxyjs.js) ----------
  W.api = {
    touchControls: show => touchControls(show !== false),
    tilt: () => ({ leftRight: W.tilt.lr, frontBack: W.tilt.fb }),
    vrButton: show => vrButton(show !== false),
    inVR: () => !!W.vr.session,
    vrPressed: (btn = 'trigger', hand = 'right') => MaxyCode3D.prototype.vrPressed({ BTN: btn, HAND: hand }),
    vrHand: (hand = 'right') => { const h = W.vr.hands.find(x => x.g.userData.hand === hand); return h && W.vr.session ? h.g.getWorldPosition(new core.THREE.Vector3()) : null; },
    vibrate: ms => MaxyCode3D.prototype.vibrate({ MS: ms }),
    move: (o, v, body) => moveWithCollision(o, v, body),
    touching: (o, name) => touching(o, name),
    listen: life => W.listen(life),
    physics: (o, on) => { if (!on) W.bodies.delete(o); else if (!W.bodies.has(o)) W.bodies.set(o, { v: new core.THREE.Vector3(), grounded: false, gravity: 1, bounce: 0 }); },
    playAnim: (o, name, once) => playAnim(o, name, once),
    vehicle(o, options) {
      if (!W.rapier || !o?.parent) return false;
      if (options !== false) { o.userData.def.collider = true; this.physics(o, true); if (walk) walk.stop(o); }
      return W.rapier.vehicle(o, options);
    },
    drive(o, gas, steer, brake, hand) {
      if (!W.rapier?.cars.has(o) && !this.vehicle(o)) return false;
      W.rapier.cars.get(o).drive(gas, steer, brake, hand); return true;
    },
    vehicleSpeed: o => W.rapier?.cars.get(o)?.speed ?? 0,
    ragdoll(o, x, y, z) { if (!W.rapier?.ragdoll(o, x, y, z)) return false; if (walk) walk.stop(o); return true; },
    standUp: (o, seconds) => W.rapier?.standUp(o, seconds),
    blendAnim: (o, ...args) => !!motion(o)?.blend(...args),
    animState: (o, ...args) => !!motion(o)?.state(...args),
    remove: o => removeObject(o),
    waterHeight: (x, z, swellOnly) => { const r = W.world && core.waterAt(W.world, +x, +z, !!swellOnly); return r ? r.height : null; },
    terrainHeight: (x, z) => groundAt(+x, +z, null),
    splash: (x, y, z, s) => !!(W.world && core.splash(W.world, +x, +y, +z, s)),
    setWeather: w => !!(W.world && core.setWeather(W.world, String(w))),
    setWind: (speed, dir) => !!(W.world && core.setWind(W.world, +speed, dir)),
    wind: () => core.windAt(W.world),
    setOrigin: (x, z) => !!(W.world && core.setOrigin(W.world, +x, +z)),
    underwater: () => core.isUnderwater(W.world),
    tree: (species, seed, height) => core.buildTree({ species: String(species || 'chene'), seed: +seed || 1, height: +height || 9 }),
    setTime: h => !!(W.world && core.setTime(W.world, +h)),
    timeOfDay: () => (W.world ? core.timeOfDay(W.world) : null),
    setWaveHeight: h => W.world && core.setWaveHeight(W.world, h),
    trail: (x, z, w) => !!(W.world && core.trail(W.world, +x, +z, w)),
    spray: (x, y, z, dx, dz, n) => !!(W.world && core.spray(W.world, +x, +y, +z, +dx, +dz, n)),
    // Sable qui se creuse et rochers qui se cassent
    dig: (x, z, radius, depth) => dig(+x, +z, Math.max(0.05, +radius || 0.5), +depth || 0.1, 'creux'),
    breakRock: (o, dir) => breakRock(o, dir),
    // Chemin, vue et liaisons
    walkTo: (o, to, speed) => { if (W.rapier) W.rapier.drive(o); walker().walk(o, to, speed); },
    stopWalking: o => { if (walk) walk.stop(o); },
    walking: o => !!(walk && walk.walking(o)),
    pathLength: (o, to) => walker().measure(o, to),
    canSee: (a, b, max) => canSee(a, b, max == null ? Infinity : +max),
    attach: (a, b, type) => attach(a, b, type),
    detach: (a, b) => { if (W.rapier) W.rapier.unjoin(a, b); },
    imageEffect: (name, v) => core.setImageEffect(W.world, name, v),
    imageEffects: on => { if (W.world) W.world.env.post = { ...core.defaultPost(), ...(W.world.env.post || {}), enabled: !!on }; }
  };

  // ---------- Outils pour les blocs ----------
  function self(util) { return byName(util.target.getName()); }
  function byName(name) {
    name = Cast.toString(name);
    for (const o of W.objects.values()) if (o.name === name && o.parent) return o;
    const low = name.toLowerCase();
    for (const o of W.objects.values()) if (o.name.toLowerCase() === low && o.parent) return o;
    return null;
  }
  function target(name, util) {
    const n = Cast.toString(name).trim();
    return (!n || n === 'myself' || n === 'this object') ? self(util) : byName(n);
  }
  const num = v => Cast.toNumber(v);
  const deg = v => num(v) * Math.PI / 180;
  function withObj(name, util, fn) {
    const go = () => { const o = target(name, util); if (o) return fn(o); };
    return W.world && W.running ? go() : W.ready.then(go);      // au lancement, l'ancien monde est encore là : on attend le nouveau
  }
  function addObject(def, util) {
    return W.ready.then(async () => {
      if (!W.world) return;
      def.collider = def.kind === 'particles' ? false : def.collider !== false;
      const obj = await core.buildObject(def, resolveUrl, { onError: m => print(m, 'error') });
      W.world.scene.add(obj);
      register(obj);
      if (obj.userData.animations && obj.userData.animations.length) W.mixers.set(obj, { mixer: new core.THREE.AnimationMixer(obj), action: null });
    });
  }
  function motion(obj) {
    const m = W.mixers.get(obj);
    if (m) return m.motion ||= animations(m, obj.userData.animations);
  }
  function playAnim(obj, name, once) {
    const m = W.mixers.get(obj);
    if (!m) return;
    if (m.motion) { m.motion.clear(); m.motion = null; }
    const clips = obj.userData.animations;
    const n = Cast.toString(name).toLowerCase();
    const clip = clips.find(c => c.name.toLowerCase() === n) || clips.find(c => c.name.toLowerCase().includes(n)) || clips[Math.max(0, Math.round(num(name)) - 1)] || clips[0];
    if (!clip) return;
    const act = m.mixer.clipAction(clip);
    if (m.action === act && !once && act.isRunning()) return;
    act.reset();
    act.setLoop(once ? core.THREE.LoopOnce : core.THREE.LoopRepeat, Infinity);
    act.clampWhenFinished = !!once;
    if (m.action && m.action !== act) m.action.fadeOut(0.2);
    act.fadeIn(0.2).play();
    m.action = act;
  }
  function hud() {
    if (!W.hud) {
      W.hud = document.createElement('div');
      Object.assign(W.hud.style, { position: 'absolute', left: '50%', top: '6%', transform: 'translateX(-50%)', padding: '6px 14px', borderRadius: '8px', background: 'rgba(20,22,30,.62)', color: '#fff', font: '600 15px/1.35 system-ui,sans-serif', zIndex: '3', pointerEvents: 'none', textAlign: 'center', maxWidth: '86%' });
      stageBox().appendChild(W.hud);
    }
    return W.hud;
  }
  function touching(obj, name, util) {
    const me = core.worldBox(obj).expandByScalar(0.03);
    if (me.isEmpty()) return false;
    const n = Cast.toString(name).trim().toLowerCase();
    grid.reset(); grid.update(obj);
    for (const { obj: o } of grid.near(obj, me)) {
      if (n !== 'anything' && n !== 'any' && o.name.toLowerCase() !== n) continue;
      if (!W.rapier || W.rapier.touch(obj, o, 0.03) !== false) return true;      // Rapier compare les vraies formes, pas les boîtes
    }
    for (const t of W.terrains) {
      if (t === obj || !t.visible || !t.userData.def.collider || !(n === 'anything' || n === 'any' || t.name.toLowerCase() === n)) continue;
      const h = core.terrainHeightWorld(t, (me.min.x + me.max.x) / 2, (me.min.z + me.max.z) / 2);
      if (h != null && me.min.y <= h + 0.06) return true;
    }
    return false;
  }
  const V = (x, y, z) => new core.THREE.Vector3(num(x), num(y), num(z));

  const OBJ = { type: Scratch.ArgumentType.STRING, defaultValue: 'myself' };
  const N = (v = 0) => ({ type: Scratch.ArgumentType.NUMBER, defaultValue: v });
  const S = (v = '') => ({ type: Scratch.ArgumentType.STRING, defaultValue: v });
  const XYZ = (x = 0, y = 0, z = 0) => ({ X: N(x), Y: N(y), Z: N(z) });
  const cmd = (opcode, text, args = {}) => ({ opcode, blockType: Scratch.BlockType.COMMAND, text, arguments: args });
  const rep = (opcode, text, args = {}) => ({ opcode, blockType: Scratch.BlockType.REPORTER, text, arguments: args, disableMonitor: true });
  const bool = (opcode, text, args = {}) => ({ opcode, blockType: Scratch.BlockType.BOOLEAN, text, arguments: args });

  class MaxyCode3D {
    getInfo() {
      return {
        id: 'sc3dengine', name: '3D', color1: '#3d7bd9', color2: '#2f63b3', color3: '#24508f',
        blocks: [
          cmd('setPosition', 'set position to x: [X] y: [Y] z: [Z]', XYZ()),
          cmd('changePosition', 'change position by x: [X] y: [Y] z: [Z]', XYZ(0, 0, 0)),
          cmd('moveForward', 'move forward [D]', { D: N(0.1) }),
          cmd('moveSideways', 'move sideways [D]', { D: N(0.1) }),
          cmd('rotateBy', 'rotate by x: [X] y: [Y] z: [Z] degrees', XYZ(0, 5, 0)),
          cmd('setRotation', 'set rotation to x: [X] y: [Y] z: [Z]', XYZ()),
          cmd('lookAtObject', 'look at object [OBJ]', { OBJ: S('Camera') }),
          cmd('lookAtPoint', 'look at x: [X] y: [Y] z: [Z]', XYZ()),
          cmd('setScale', 'set scale to x: [X] y: [Y] z: [Z]', XYZ(1, 1, 1)),
          rep('prop', '[PROP] of object [OBJ]', { PROP: { type: Scratch.ArgumentType.STRING, menu: 'props', defaultValue: 'x position' }, OBJ }),
          rep('distanceTo', 'distance to object [OBJ]', { OBJ: S('Camera') }),
          cmd('setColor', 'set color to [COLOR]', { COLOR: S('#ff6680') }),
          cmd('setOpacity', 'set opacity to [O] %', { O: N(100) }),
          cmd('setTexture', 'set texture to [ASSET]', { ASSET: S('assets/texture.png') }),
          cmd('showObject', 'show object [OBJ]', { OBJ }),
          cmd('hideObject', 'hide object [OBJ]', { OBJ }),
          cmd('playAnimOnce', 'play animation [NAME] once', { NAME: S('Jump') }),
          cmd('playAnim', 'play animation [NAME]', { NAME: S('Walk') }),
          cmd('stopAnim', 'stop animations'),
          rep('animNames', 'animations of this object'),
          cmd('driveCar', 'drive gas [G] steer [S] brake [B] handbrake [H]', { G: N(1), S: N(0), B: N(0), H: N(0) }),
          rep('carSpeed', 'vehicle speed'),
          cmd('fallDoll', 'ragdoll impulse x: [X] y: [Y] z: [Z]', XYZ()),
          cmd('getUp', 'stand up in [T] seconds', { T: N(0.4) }),
          cmd('fadeAnim', 'fade to animation [A] in [T] seconds', { A: S('Idle'), T: N(0.25) }),
          cmd('blendAnim', 'blend animations [A] and [B] weight [V] in [T] seconds', { A: S('Walk'), B: S('Run'), V: N(0.5), T: N(0.25) }),
          cmd('animState', 'animation speed [V] airborne [J] idle [A] walk [B] run [C] jump [D]', { V: N(0), J: N(0), A: S('Idle'), B: S('Walk'), C: S('Run'), D: S('Jump') }),
          cmd('createShape', 'create [SHAPE] named [NAME] at x: [X] y: [Y] z: [Z]', { SHAPE: { type: Scratch.ArgumentType.STRING, menu: 'shapes', defaultValue: 'cube' }, NAME: S('Cube 2'), ...XYZ(0, 3, 0) }),
          cmd('createModel', 'create model [ASSET] named [NAME] at x: [X] y: [Y] z: [Z]', { ASSET: S('assets/model.glb'), NAME: S('Modèle'), ...XYZ() }),
          cmd('cloneObject', 'clone object [OBJ] as [NAME]', { OBJ, NAME: S('Copie') }),
          cmd('deleteObject', 'delete object [OBJ]', { OBJ: S('Copie') }),
          bool('exists', 'object [OBJ] exists?', { OBJ: S('Copie') }),
          rep('myName', 'name of this object'),
          cmd('setPhysics', 'turn physics [ONOFF]', { ONOFF: { type: Scratch.ArgumentType.STRING, menu: 'onoff', defaultValue: 'on' } }),
          cmd('setVelocity', 'set velocity to x: [X] y: [Y] z: [Z]', XYZ()),
          cmd('changeVelocity', 'change velocity by x: [X] y: [Y] z: [Z]', XYZ(0, 5, 0)),
          cmd('jump', 'jump with force [F]', { F: N(6) }),
          cmd('setGravity', 'set world gravity to [G]', { G: N(9.81) }),
          bool('onGround', 'on ground?'),
          bool('touching', 'touching object [OBJ]?', { OBJ: S('anything') }),
          { opcode: 'whenTouch', blockType: Scratch.BlockType.HAT, isEdgeActivated: true, text: 'when this object touches [OBJ]', arguments: { OBJ: S('anything') } },
          rep('velocity', '[AXIS] velocity', { AXIS: { type: Scratch.ArgumentType.STRING, menu: 'axes3', defaultValue: 'y' } }),
          cmd('camFollow', 'camera follow [OBJ] distance [D] height [H]', { OBJ, D: N(6), H: N(3) }),
          cmd('camFps', 'first person camera on [OBJ] eye height [H]', { OBJ, H: N(1.6) }),
          cmd('camPos', 'set camera position to x: [X] y: [Y] z: [Z]', XYZ(0, 4, 9)),
          cmd('camLook', 'point camera at x: [X] y: [Y] z: [Z]', XYZ()),
          cmd('camFov', 'set camera field of view to [F]', { F: N(60) }),
          cmd('camFree', 'stop camera follow'),
          rep('axis', 'axis [AXIS]', { AXIS: { type: Scratch.ArgumentType.STRING, menu: 'axes', defaultValue: 'horizontal' } }),
          rep('mouseMove', 'mouse movement [XY]', { XY: { type: Scratch.ArgumentType.STRING, menu: 'xy', defaultValue: 'x' } }),
          cmd('lockMouse', 'lock mouse pointer'),
          cmd('unlockMouse', 'unlock mouse pointer'),
          { opcode: 'whenClicked', blockType: Scratch.BlockType.HAT, isEdgeActivated: false, text: 'when this object clicked' },
          rep('underMouse', 'object under mouse'),
          cmd('startParticles', 'start particles [OBJ]', { OBJ: S('Feu') }),
          cmd('stopParticles', 'stop particles [OBJ]', { OBJ: S('Feu') }),
          cmd('burstParticles', 'burst [N] particles from [OBJ]', { N: N(30), OBJ: S('Feu') }),
          cmd('particleRate', 'set particle rate of [OBJ] to [N]', { OBJ: S('Feu'), N: N(50) }),
          cmd('clearMarks', 'clean blood and burn marks', {}),
          cmd('createEffect', 'create effect [EFFECT] named [NAME] at x: [X] y: [Y] z: [Z]', { EFFECT: { type: Scratch.ArgumentType.STRING, menu: 'effects', defaultValue: 'explosion' }, NAME: S('Effet'), ...XYZ(0, 1, 0) }),
          cmd('walkToObject', 'walk to object [OBJ] at speed [S]', { OBJ: S('Joueur'), S: N(3) }),
          cmd('walkToPoint', 'walk to x: [X] y: [Y] z: [Z] at speed [S]', { ...XYZ(), S: N(3) }),
          cmd('stopWalking', 'stop walking'),
          bool('walking', 'walking?'),
          rep('pathLength', 'path length to object [OBJ]', { OBJ: S('Joueur') }),
          bool('canSee', 'object [OBJ] in sight within [D] m?', { OBJ: S('Joueur'), D: N(20) }),
          cmd('attach', 'attach this object to [OBJ] with [JOINT]', { OBJ: S('Cube'), JOINT: { type: Scratch.ArgumentType.STRING, menu: 'joints', defaultValue: 'charnière y' } }),
          cmd('detach', 'detach this object'),
          cmd('imageEffect', 'set image effect [EFFECT] to [N]', { EFFECT: { type: Scratch.ArgumentType.STRING, menu: 'image', defaultValue: 'halo' }, N: N(0.5) }),
          cmd('imageEffects', 'turn image effects [ONOFF]', { ONOFF: { type: Scratch.ArgumentType.STRING, menu: 'onoff', defaultValue: 'on' } }),
          rep('terrainHeight', 'terrain height at x: [X] z: [Z]', { X: N(0), Z: N(0) }),
          cmd('sky', 'set sky colors top [TOP] bottom [BOTTOM]', { TOP: S('#5d9fe8'), BOTTOM: S('#dcecfb') }),
          cmd('setTimeOfDay', 'set time of day to [H] h', { H: N(18) }),
          rep('timeOfDay', 'time of day'),
          cmd('setWeather', 'set weather to [W]', { W: { type: Scratch.ArgumentType.STRING, menu: 'weather', defaultValue: 'pluie' } }),
          rep('waterHeight', 'water height at x: [X] z: [Z]', { X: N(0), Z: N(0) }),
          cmd('splash', 'splash at x: [X] y: [Y] z: [Z] strength [S]', { X: N(0), Y: N(0), Z: N(0), S: N(1) }),
          cmd('digSand', 'dig sand at x: [X] z: [Z] radius [R] depth [D]', { X: N(0), Z: N(0), R: N(0.5), D: N(0.1) }),
          cmd('breakRock', 'break rock [OBJ]', { OBJ }),
          cmd('setWaveHeight', 'set wave height to [H]', { H: N(1.2) }),
          cmd('waterTrail', 'leave foam trail at x: [X] z: [Z] width [W]', { X: N(0), Z: N(0), W: N(0.8) }),
          cmd('setWaves', 'turn waves [ONOFF]', { ONOFF: { type: Scratch.ArgumentType.STRING, menu: 'onoff', defaultValue: 'on' } }),
          cmd('fog', 'set fog from [NEAR] to [FAR]', { NEAR: N(20), FAR: N(90) }),
          cmd('fogOff', 'remove fog'),
          cmd('sun', 'set sun brightness to [B]', { B: N(1.6) }),
          cmd('ambient', 'set ambient light to [B]', { B: N(0.55) }),
          cmd('message', 'show message [TEXT]', { TEXT: S('Bienvenue !') }),
          cmd('hideMessage', 'hide message'),
          cmd('playFile', 'play sound file [ASSET]', { ASSET: S('assets/son.mp3') }),
          cmd('stopFiles', 'stop sound files'),
          rep('deltaTime', 'delta time'),
          cmd('print', 'print [TEXT]', { TEXT: S('Bonjour') }),
          cmd('touchControls', 'show touch controls'),
          cmd('touchControlsOff', 'hide touch controls'),
          rep('tilt', 'device tilt [TILT]', { TILT: { type: Scratch.ArgumentType.STRING, menu: 'tilts', defaultValue: 'left-right' } }),
          cmd('vibrate', 'vibrate for [MS] ms', { MS: N(80) }),
          cmd('vrButton', 'show VR button'),
          cmd('vrButtonOff', 'hide VR button'),
          bool('inVR', 'in VR?'),
          bool('vrPressed', 'VR [BTN] pressed on [HAND] hand?', { BTN: { type: Scratch.ArgumentType.STRING, menu: 'vrbtns', defaultValue: 'trigger' }, HAND: { type: Scratch.ArgumentType.STRING, menu: 'hands', defaultValue: 'right' } }),
          rep('vrHand', '[AXIS] of VR [HAND] hand', { AXIS: { type: Scratch.ArgumentType.STRING, menu: 'axes3', defaultValue: 'x' }, HAND: { type: Scratch.ArgumentType.STRING, menu: 'hands', defaultValue: 'right' } })
        ],
        menus: {
          props: { acceptReporters: false, items: ['x position', 'y position', 'z position', 'x rotation', 'y rotation', 'z rotation', 'x scale', 'y scale', 'z scale'] },
          shapes: { acceptReporters: false, items: ['cube', 'sphere', 'cylinder', 'cone', 'capsule', 'plane', 'torus'] },
          onoff: { acceptReporters: false, items: ['on', 'off'] },
          weather: { acceptReporters: true, items: ['clair', 'nuageux', 'pluie', 'orage', 'brouillard', 'neige'] },
          joints: { acceptReporters: true, items: ['charnière x', 'charnière y', 'charnière z', 'rotule', 'corde', 'ressort', 'fixe'] },
          image: { acceptReporters: true, items: ['halo', 'ombres', 'rayons', 'flou', 'distance', 'exposition', 'contraste', 'couleurs', 'température', 'coins', 'grain'] },
          axes: { acceptReporters: false, items: ['horizontal', 'vertical'] },
          axes3: { acceptReporters: false, items: ['x', 'y', 'z'] },
          xy: { acceptReporters: false, items: ['x', 'y'] },
          tilts: { acceptReporters: false, items: ['left-right', 'front-back'] },
          vrbtns: { acceptReporters: false, items: ['trigger', 'grip', 'A/X', 'B/Y', 'stick'] },
          hands: { acceptReporters: false, items: ['right', 'left'] },
          effects: { acceptReporters: true, items: ['explosion', 'feu', 'fumee', 'etincelles', 'sang', 'magie', 'poussiere', 'pluie', 'neige'] }
        }
      };
    }
    setPosition(a, u) { return withObj('', u, o => { o.position.copy(V(a.X, a.Y, a.Z)); const b = W.bodies.get(o); if (b) b.v.set(0, 0, 0); }); }
    changePosition(a, u) { return withObj('', u, o => moveWithCollision(o, V(a.X, a.Y, a.Z), W.bodies.get(o))); }
    moveForward(a, u) { return withObj('', u, o => { const d = new core.THREE.Vector3(0, 0, 1).applyQuaternion(o.quaternion); d.y = 0; d.normalize().multiplyScalar(num(a.D)); moveWithCollision(o, d, W.bodies.get(o)); }); }
    moveSideways(a, u) { return withObj('', u, o => { const d = new core.THREE.Vector3(-1, 0, 0).applyQuaternion(o.quaternion); d.y = 0; d.normalize().multiplyScalar(num(a.D)); moveWithCollision(o, d, W.bodies.get(o)); }); }
    rotateBy(a, u) { return withObj('', u, o => { o.rotation.x += deg(a.X); o.rotation.y += deg(a.Y); o.rotation.z += deg(a.Z); if (W.fps && W.fps.obj === o) W.fps.yaw = o.rotation.y; }); }
    setRotation(a, u) { return withObj('', u, o => { o.rotation.set(deg(a.X), deg(a.Y), deg(a.Z)); if (W.fps && W.fps.obj === o) W.fps.yaw = o.rotation.y; }); }
    lookAtObject(a, u) {
      return withObj('', u, o => {
        const t = target(a.OBJ, u); if (!t) return;
        const p = new core.THREE.Vector3(); t.getWorldPosition(p);
        o.lookAt(p);
      });
    }
    lookAtPoint(a, u) { return withObj('', u, o => o.lookAt(V(a.X, a.Y, a.Z))); }
    setScale(a, u) { return withObj('', u, o => o.scale.copy(V(a.X, a.Y, a.Z))); }
    prop(a, u) {
      return withObj(a.OBJ, u, o => {
        const [ax, kind] = Cast.toString(a.PROP).split(' ');
        const v = kind === 'rotation' ? o.rotation[ax] * 180 / Math.PI : kind === 'scale' ? o.scale[ax] : o.position[ax];
        return Math.round(v * 1000) / 1000;
      }) ?? 0;
    }
    distanceTo(a, u) {
      return withObj('', u, o => {
        const t = target(a.OBJ, u); if (!t) return 0;
        const p = new core.THREE.Vector3(), q = new core.THREE.Vector3();
        return Math.round(o.getWorldPosition(p).distanceTo(t.getWorldPosition(q)) * 1000) / 1000;
      }) ?? 0;
    }
    setColor(a, u) {
      return withObj('', u, o => o.traverse(m => {
        if (!m.isMesh || !m.material || !m.material.color) return;
        if (!m.userData.ownMat) { m.material = m.material.clone(); m.userData.ownMat = true; }
        m.material.color.set(Cast.toString(a.COLOR));
      }));
    }
    setOpacity(a, u) {
      return withObj('', u, o => o.traverse(m => {
        if (!m.isMesh || !m.material) return;
        if (!m.userData.ownMat) { m.material = m.material.clone(); m.userData.ownMat = true; }
        const op = Math.max(0, Math.min(100, num(a.O))) / 100;
        m.material.transparent = op < 1; m.material.opacity = op;
      }));
    }
    setTexture(a, u) {
      return withObj('', u, o => o.traverse(m => {
        if (!m.isMesh || !m.material) return;
        if (!m.userData.ownMat) { m.material = m.material.clone(); m.userData.ownMat = true; }
        m.material.map = core.loadTexture(resolveUrl(Cast.toString(a.ASSET)));
        m.material.needsUpdate = true;
      }));
    }
    showObject(a, u) { return withObj(a.OBJ, u, o => { o.visible = true; }); }
    hideObject(a, u) { return withObj(a.OBJ, u, o => { o.visible = false; }); }
    playAnim(a, u) { return withObj('', u, o => playAnim(o, a.NAME, false)); }
    playAnimOnce(a, u) { return withObj('', u, o => playAnim(o, a.NAME, true)); }
    stopAnim(a, u) { return withObj('', u, o => { const m = W.mixers.get(o); if (m) { m.motion?.clear(); m.motion = null; m.mixer.stopAllAction(); m.action = null; } }); }
    driveCar(a, u) { return withObj('', u, o => W.api.drive(o, num(a.G), num(a.S), num(a.B), !!num(a.H))); }
    carSpeed(a, u) { return withObj('', u, o => W.api.vehicleSpeed(o)) ?? 0; }
    fallDoll(a, u) { return withObj('', u, o => W.api.ragdoll(o, num(a.X), num(a.Y), num(a.Z))); }
    getUp(a, u) { return withObj('', u, o => W.api.standUp(o, num(a.T))); }
    fadeAnim(a, u) { return withObj('', u, o => W.api.blendAnim(o, a.A, '', 0, num(a.T))); }
    blendAnim(a, u) { return withObj('', u, o => W.api.blendAnim(o, a.A, a.B, num(a.V), num(a.T))); }
    animState(a, u) { return withObj('', u, o => W.api.animState(o, num(a.V), !!num(a.J), a.A, a.B, a.C, a.D)); }
    animNames(a, u) { return withObj('', u, o => (o.userData.animations || []).map(c => c.name).join(', ')) ?? ''; }
    createShape(a) {
      const shape = core && core.SHAPES.includes(a.SHAPE) ? a.SHAPE : 'cube';
      return coreReady.then(() => addObject(core.defaultObject(shape, Cast.toString(a.NAME), { position: [num(a.X), num(a.Y), num(a.Z)] })));
    }
    createModel(a) {
      return coreReady.then(() => addObject(core.defaultObject('model', Cast.toString(a.NAME), { model: Cast.toString(a.ASSET), position: [num(a.X), num(a.Y), num(a.Z)] })));
    }
    cloneObject(a, u) {
      return W.ready.then(() => {
        const o = target(a.OBJ, u); if (!o) return;
        const def = JSON.parse(JSON.stringify(o.userData.def));
        def.id = core.newId(); def.name = Cast.toString(a.NAME); def.parent = null;
        def.position = o.position.toArray(); def.rotation = [o.rotation.x, o.rotation.y, o.rotation.z].map(r => r * 180 / Math.PI); def.scale = o.scale.toArray();
        return addObject(def);
      });
    }
    deleteObject(a, u) {
      return withObj(a.OBJ, u, o => {
        removeObject(o);
      });
    }
    exists(a, u) { return !!target(a.OBJ, u); }
    myName(a, u) { return u.target.getName(); }
    setPhysics(a, u) {
      return withObj('', u, o => {
        if (a.ONOFF === 'off') { W.bodies.delete(o); return; }
        if (!W.bodies.has(o)) W.bodies.set(o, { v: new core.THREE.Vector3(), grounded: false, gravity: 1, bounce: 0 });
      });
    }
    setVelocity(a, u) { return withObj('', u, o => { const b = W.bodies.get(o); if (b) b.v.copy(V(a.X, a.Y, a.Z)); }); }
    changeVelocity(a, u) { return withObj('', u, o => { const b = W.bodies.get(o); if (b) b.v.add(V(a.X, a.Y, a.Z)); }); }
    jump(a, u) { return withObj('', u, o => { const b = W.bodies.get(o); if (b && b.grounded) { b.v.y = num(a.F); b.grounded = false; } }); }
    setGravity(a) { W.gravity = num(a.G); }
    onGround(a, u) { const o = self(u); const b = o && W.bodies.get(o); return !!(b && b.grounded); }
    touching(a, u) { const o = self(u); return !!(o && touching(o, a.OBJ, u)); }
    whenTouch(a, u) { if (!W.running) return false; const o = self(u); return !!(o && touching(o, a.OBJ, u)); }
    velocity(a, u) { const o = self(u); const b = o && W.bodies.get(o); return b ? Math.round(b.v[a.AXIS] * 1000) / 1000 : 0; }
    camFollow(a, u) { return withObj(a.OBJ, u, o => { W.fps = null; W.follow = { obj: o, dist: num(a.D), height: num(a.H) }; if (W.camera !== W.defaultCam) W.defaultCam.position.copy(W.camera.position); }); }
    camFps(a, u) { return withObj(a.OBJ, u, o => { W.follow = null; W.fps = { obj: o, eye: num(a.H), yaw: o.rotation.y, pitch: 0 }; }); }
    camPos(a) { return W.ready.then(() => { if (!W.camera) return; W.follow = W.fps = null; W.camera.position.copy(V(a.X, a.Y, a.Z)); }); }
    camLook(a) { return W.ready.then(() => { if (!W.camera) return; W.follow = W.fps = null; W.camera.lookAt(V(a.X, a.Y, a.Z)); }); }
    camFov(a) {
      return W.ready.then(() => {
        for (const c of [W.camera, W.defaultCam]) if (c && c.isPerspectiveCamera) { c.fov = Math.max(10, Math.min(150, num(a.F))); c.updateProjectionMatrix(); }
      });
    }
    camFree() { W.follow = null; W.fps = null; }
    walkToObject(a, u) { return withObj('', u, o => { const t = target(a.OBJ, u); if (t && t !== o) W.api.walkTo(o, t, num(a.S)); }); }
    walkToPoint(a, u) { return withObj('', u, o => W.api.walkTo(o, { x: num(a.X), y: num(a.Y), z: num(a.Z) }, num(a.S))); }
    stopWalking(a, u) { return withObj('', u, o => W.api.stopWalking(o)); }
    walking(a, u) { const o = self(u); return !!(o && W.api.walking(o)); }
    pathLength(a, u) { return withObj('', u, o => { const t = target(a.OBJ, u); return t && t !== o ? Math.round(W.api.pathLength(o, t) * 100) / 100 : 0; }) ?? -1; }
    canSee(a, u) { const o = self(u), t = o && target(a.OBJ, u); return !!(t && t !== o && canSee(o, t, num(a.D))); }
    attach(a, u) { return withObj('', u, o => { const t = target(a.OBJ, u); if (t && t !== o) attach(o, t, Cast.toString(a.JOINT)); }); }
    detach(a, u) { return withObj('', u, o => W.api.detach(o)); }
    imageEffect(a) { return W.ready.then(() => { if (W.world && !W.api.imageEffect(Cast.toString(a.EFFECT), num(a.N))) print('Effet d\'image inconnu : ' + Cast.toString(a.EFFECT), 'error'); }); }
    imageEffects(a) { return W.ready.then(() => W.api.imageEffects(a.ONOFF !== 'off')); }
    axis(a) { return axis(a.AXIS); }
    touchControls() { touchControls(true); }
    touchControlsOff() { touchControls(false); }
    tilt(a) { return Math.round((a.TILT === 'front-back' ? W.tilt.fb : W.tilt.lr) * 1000) / 1000; }
    vibrate(a) {
      const ms = Math.max(0, Math.min(2000, num(a.MS)));
      try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* pas de vibreur */ }
      for (const g of Object.values(vrPads())) { const h = g.hapticActuators && g.hapticActuators[0]; if (h && h.pulse) h.pulse(0.6, ms).catch(() => {}); }
    }
    vrButton() { return vrButton(true); }
    vrButtonOff() { return vrButton(false); }
    inVR() { return !!W.vr.session; }
    vrPressed(a) {
      const g = vrPads()[a.HAND === 'left' ? 'left' : 'right'];
      const i = { trigger: 0, grip: 1, stick: 3, 'A/X': 4, 'B/Y': 5 }[a.BTN] ?? 0;
      return !!(g && g.buttons[i] && g.buttons[i].pressed);
    }
    vrHand(a) {
      const h = W.vr.hands.find(x => x.g.userData.hand === (a.HAND === 'left' ? 'left' : 'right'));
      if (!h || !W.vr.session) return 0;
      const p = h.g.getWorldPosition(new core.THREE.Vector3());
      return Math.round(p[a.AXIS === 'y' ? 'y' : a.AXIS === 'z' ? 'z' : 'x'] * 1000) / 1000;
    }
    mouseMove(a) { return a.XY === 'y' ? -W.mdy : W.mdx; }
    lockMouse() { const c = Scratch.renderer.canvas; if (c.requestPointerLock && document.pointerLockElement !== c) c.requestPointerLock(); }
    unlockMouse() { if (document.pointerLockElement) document.exitPointerLock(); }
    whenClicked() { return true; }
    underMouse() { return W.underMouse; }
    sky(a) { return W.ready.then(() => { if (!W.world) return; core.applyEnvironment(W.world, { ...W.world.env, skyTop: Cast.toString(a.TOP), skyBottom: Cast.toString(a.BOTTOM) }); }); }
    fog(a) { return W.ready.then(() => { if (!W.world) return; core.applyEnvironment(W.world, { ...W.world.env, fog: { enabled: true, color: W.world.env.skyBottom, near: num(a.NEAR), far: num(a.FAR) } }); }); }
    fogOff() { return W.ready.then(() => { if (W.world) core.applyEnvironment(W.world, { ...W.world.env, fog: { ...W.world.env.fog, enabled: false } }); }); }
    sun(a) { return W.ready.then(() => { if (W.world) core.applyEnvironment(W.world, { ...W.world.env, sun: { ...W.world.env.sun, intensity: num(a.B) } }); }); }
    ambient(a) { return W.ready.then(() => { if (W.world) core.applyEnvironment(W.world, { ...W.world.env, ambient: num(a.B) }); }); }
    startParticles(a, u) { return withObj(a.OBJ, u, o => { const f = o.userData.fx; if (f) { f.playing = true; f.restart(); } }); }
    stopParticles(a, u) { return withObj(a.OBJ, u, o => { const f = o.userData.fx; if (f) f.playing = false; }); }
    burstParticles(a, u) { return withObj(a.OBJ, u, o => { const f = o.userData.fx; if (f) f.burst(Math.max(0, Math.min(3000, Math.round(num(a.N)))), o); }); }
    particleRate(a, u) { return withObj(a.OBJ, u, o => { const f = o.userData.fx; if (f) f.cfg.rate = Math.max(0, num(a.N)); }); }
    clearMarks() { if (W.world && W.world.marks) W.world.marks.clear(); }
    createEffect(a) {
      return coreReady.then(() => {
        const p = core.particlePreset(Cast.toString(a.EFFECT));
        const def = core.defaultObject('particles', Cast.toString(a.NAME) || 'Effet', { particles: p, position: [num(a.X), num(a.Y), num(a.Z)] });
        def.temp = p.loop === false;
        return addObject(def);
      });
    }
    setTimeOfDay(a) { return W.ready.then(() => { if (W.world && !core.setTime(W.world, num(a.H))) print('L\'heure du jour demande le ciel réaliste : Environnement > Nature > Ciel réaliste.', 'warn'); }); }
    timeOfDay() { return W.world && core.timeOfDay(W.world) != null ? Math.round(core.timeOfDay(W.world) * 100) / 100 : 12; }
    setWeather(a) { return W.ready.then(() => { if (W.world && !core.setWeather(W.world, Cast.toString(a.W).toLowerCase())) print('Météo : choisis clair, nuageux, pluie, orage, brouillard ou neige (ciel réaliste activé).', 'warn'); }); }
    waterHeight(a) { if (!W.world) return 0; const r = core.waterAt(W.world, num(a.X), num(a.Z)); return r ? Math.round(r.height * 1000) / 1000 : 0; }
    splash(a) { return W.ready.then(() => { if (W.world) core.splash(W.world, num(a.X), num(a.Y), num(a.Z), num(a.S)); }); }
    digSand(a) { return W.ready.then(() => { if (W.world) W.api.dig(num(a.X), num(a.Z), num(a.R), num(a.D)); }); }
    breakRock(a, u) { return withObj(a.OBJ, u, o => W.api.breakRock(o)); }
    waterTrail(a) { if (W.world) core.trail(W.world, num(a.X), num(a.Z), num(a.W)); }
    setWaveHeight(a) { return W.ready.then(() => { if (W.world) core.setWaveHeight(W.world, num(a.H)); }); }
    setWaves(a) { return W.ready.then(() => { if (W.world) core.setWavesOn(W.world, a.ONOFF !== 'off'); }); }
    terrainHeight(a) {
      const calc = () => { const h = groundAt(num(a.X), num(a.Z), null); return h == null ? 0 : Math.round(h * 1000) / 1000; };
      return W.world ? calc() : W.ready.then(calc);
    }
    message(a) { const h = hud(); h.textContent = Cast.toString(a.TEXT); h.style.display = h.textContent ? 'block' : 'none'; }
    hideMessage() { if (W.hud) W.hud.style.display = 'none'; }
    playFile(a) { const s = new Audio(resolveUrl(Cast.toString(a.ASSET))); W.sounds.push(s); s.play().catch(() => print('Son introuvable : ' + a.ASSET, 'error')); s.onended = () => { W.sounds = W.sounds.filter(x => x !== s); }; }
    stopFiles() { W.sounds.forEach(s => s.pause()); W.sounds = []; }
    deltaTime() { return Math.round(W.scriptDt * 10000) / 10000; }
    print(a, u) { print(Cast.toString(a.TEXT), 'log', u.target.getName()); }
  }
  // Comme les blocs de mouvement de Scratch, chaque commande demande un redessin :
  // une boucle « forever » ne fait alors qu'un tour par image au lieu de milliers.
  const ext = new MaxyCode3D();
  for (const b of ext.getInfo().blocks) {
    if (b.blockType !== Scratch.BlockType.COMMAND || typeof ext[b.opcode] !== 'function') continue;
    const fn = ext[b.opcode].bind(ext);
    ext[b.opcode] = (args, util) => { runtime.requestRedraw(); return fn(args, util); };
  }
  // Un bloc qui attend (monde en cours de chargement, modèle à lire) doit retrouver SON objet : le moteur Scratch, lui, est déjà passé au script suivant.
  for (const b of ext.getInfo().blocks) {
    const fn = ext[b.opcode]; if (typeof fn !== 'function') continue;
    ext[b.opcode] = (args, util) => fn.call(ext, args, util && util.target ? Object.create(util, { target: { value: util.target } }) : util);
  }
  window.__sc3dInstance = { runtime, ext };
  Scratch.extensions.register(ext);
})(Scratch);
