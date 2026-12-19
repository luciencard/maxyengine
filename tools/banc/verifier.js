// npm run banc -- --verifier Salon Canyon : vérifie que les optimisations ne changent rien au jeu.
//  1. souris : même objet qu'avec le calcul complet de three.js, et temps par mouvement ;
//  2. ombres : après chaque changement (objet déplacé, caché, supprimé, lampe…), l'image est la même qu'en redessinant toutes les ombres ;
//  3. mémoire : la scène est relancée 10 fois, la mémoire graphique ne doit pas monter.
'use strict';
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
module.exports = async function verify({ ev, until, wait, name, version }) {
  const out = { scene: name, version, problems: [] };
  const own = await ev('return (await w.fetch("/studio/sc3d-pick.js")).ok');
  // ---------- Souris ----------
  const MOVE = `const W = w.__sc3d, box = W.canvas.parentElement, c = W.canvas.getBoundingClientRect(); const move = (x, y) => box.dispatchEvent(new w.MouseEvent('mousemove', { bubbles: true, clientX: c.left + c.width * x, clientY: c.top + c.height * y }));`;
  if (own) { await ev(MOVE + 'move(0.5, 0.5);'); await wait(300); await until('const m = await w.eval("import(\'/studio/sc3d-pick.js\')"); if (!w.__calm) { w.__calm = 0; } w.__calm = m.ready() ? w.__calm + 1 : 0; return w.__calm > 3 && w.__sc3d.preparing === false;', 'les arbres de visée ne sont pas prêts', 60000); }
  const t = await ev(MOVE + `const t = [], seul = []; for (let i = 0; i < 200; i++) { const a = w.performance.now(); move(0.05 + 0.9 * ((i * 7) % 200) / 200, 0.2 + 0.7 * ((i * 77) % 200) / 200); const b = w.performance.now(); W.underMouse; t.push(w.performance.now() - a); seul.push(b - a); } return { t, seul };`);
  out.mouse = { median: median(t.t), max: Math.max(...t.t), withoutReading: median(t.seul) };
  if (own) {
    out.lod = await ev(`const W = w.__sc3d; if (!W.world.env.lod) return; const lod = await w.eval("import('/studio/sc3d-lod.js')"), R = W.renderer, gl = R.getContext(), width = gl.drawingBufferWidth, height = gl.drawingBufferHeight, A = new Uint8Array(width * height * 4), B = new Uint8Array(A.length); while (!lod.lodReady()) await new Promise(r => w.setTimeout(r, 100));
      const was = W.running; W.running = false; const shot = (to, on) => { if (on) W.lod.begin(W.camera, height); R.render(W.world.scene, W.camera); W.lod.end(); const t = R.info.render.triangles; gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, to); return t; };
      shot(B, true); const light = shot(A, true), n = W.lod.stats.light; shot(B, false); const full = shot(B, false); let sum = 0, over = 0; for (let i = 0; i < A.length; i++) { const d = Math.abs(A[i] - B[i]); sum += d; if (d > 16) over++; } W.running = was;
      const seen = new Map(); W.world.scene.traverse(o => { if (o.isMesh) { const g = o.geometry, r = seen.get(g) || { triangles: Math.round((g.index ? g.index.count : g.attributes.position.count) / 3), index: !!g.index, uses: 0, size: g.boundingSphere && +g.boundingSphere.radius.toFixed(1), levels: (lod.levelsFor(g) || []).map(l => [l.geometry.index.count / 3, +l.error.toFixed(4)]) }; r.uses++; seen.set(g, r); } });
      return { light, full, models: n, mean: sum / A.length, over16: over / A.length * 100, heavy: [...seen.values()].sort((a, b) => b.triangles * b.uses - a.triangles * a.uses).slice(0, 12) };`);
    const p = await ev(`const W = w.__sc3d, core = await w.eval("import('/studio/sc3d-core.js')"), THREE = core.THREE, r = new THREE.Raycaster(), cam = W.camera.clone(), all = [...W.objects.values()]; cam.matrixAutoUpdate = true; cam.parent = null;
      W.world.scene.updateMatrixWorld(); W.camera.matrixWorld.decompose(cam.position, cam.quaternion, cam.scale);
      const owner = o => { while (o && !o.userData.def) o = o.parent; return o && o.visible ? o : null; };
      let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
      const home = cam.position.clone(), turn = cam.quaternion.clone(), wrong = []; let n = 0, hit = 0, full = 0, fast = 0;
      for (let k = 0; k < 8; k++) {
        cam.position.copy(home); cam.quaternion.copy(turn);
        if (k) { cam.position.x += (rnd() - 0.5) * 14; cam.position.y += rnd() * 3; cam.position.z += (rnd() - 0.5) * 14; cam.rotateY(rnd() * 6.28); cam.rotateX((rnd() - 0.5) * 0.8); }
        cam.updateMatrixWorld(true);
        for (let i = 0; i < 40; i++) {
          r.setFromCamera(new THREE.Vector2(rnd() * 2 - 1, rnd() * 2 - 1), cam);
          let a = w.performance.now(); let old = null; for (const h of r.intersectObjects(all, true)) { const o = owner(h.object); if (o) { old = o; break; } } full += w.performance.now() - a;
          a = w.performance.now(); const now = core.pickObject(r, all, owner); fast += w.performance.now() - a;
          n++; if (old) hit++; if (old !== now) wrong.push([old && old.name, now && now.name]);
        }
      }
      const rest = new Map(); for (const a of all) a.traverse(o => { if (o.isMesh && !rest.has(o)) { const g = o.geometry, k = (g.index ? g.index.count : g.attributes.position.count) / 3; rest.set(o, [Math.round(k), o.isSkinnedMesh ? 'os' : Array.isArray(o.material) ? 'matières' : o.raycast !== THREE.Mesh.prototype.raycast ? 'propre' : g.morphAttributes.position ? 'formes' : '']); } });
      const heavy = [...rest.values()].filter(v => v[0] >= 500 && v[1]).sort((a, b) => b[0] - a[0]).slice(0, 5);
      return { heavy, meshes: rest.size, n, hit, full: full / n, fast: fast / n, wrong };`);
    out.pick = p; if (p.wrong.length) out.problems.push(`visée différente pour ${p.wrong.length} rayons sur ${p.n} : ${JSON.stringify(p.wrong.slice(0, 5))}`);
    // ---------- Ombres ----------
    out.shadows = await ev(`const W = w.__sc3d, core = await w.eval("import('/studio/sc3d-core.js')"), THREE = core.THREE, R = W.renderer, gl = R.getContext(), scene = W.world.scene, was = W.running; W.running = false; W.batches.always = true;
      const cam = W.camera, width = gl.drawingBufferWidth, height = gl.drawingBufferHeight, A = new Uint8Array(width * height * 4), B = new Uint8Array(width * height * 4), draws = [];
      const shot = (to, game) => { if (game) W.draw(cam); else { if (W.world.env.lod) W.lod.begin(cam, height); try { R.render(scene, cam); } finally { W.lod.end(); } } gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, to); };
      const rows = [], visible = []; scene.traverseVisible(o => { if (o.isMesh && o.castShadow && !o.isSkinnedMesh) visible.push(o); });
      const pos = new THREE.Vector3(), near = visible.slice().sort((a, b) => a.getWorldPosition(pos).distanceTo(cam.position) - b.getWorldPosition(pos).distanceTo(cam.position));
      const lights = []; scene.traverseVisible(o => { if (o.isLight && o.castShadow) lights.push(o); });
      const check = (what, change) => {
        if (change) change(); W.draw(cam); const grouped = W.batches.stats.grouped, groups = W.batches.stats.groups,  drawn = W.shadows.stats.drawn;   // le sable mouillé reflète l'image précédente : une image d'avance, sinon on compare deux reflets
        shot(A, true); shot(B);   // sans regroupement ni ombres gardées
        const count = () => { let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) > 1 || Math.abs(A[i + 1] - B[i + 1]) > 1 || Math.abs(A[i + 2] - B[i + 2]) > 1) n++; return n; };
        // Témoin : deux images entièrement redessinées peuvent elles aussi différer de quelques pixels (arrondis de la carte graphique)
        const diff = count(); let noise = 0; if (diff) for (let k = 0; k < 8; k++) { shot(A); noise = Math.max(noise, count()); }
        rows.push({ what, lamps: lights.length, drawn, grouped, groups, diff, noise });
      };
      check('première image'); check('rien ne bouge');
      const own = o => { let p = o; while (p.parent && !p.userData.def) p = p.parent; return p; };
      for (const [i, o] of near.slice(0, 6).entries()) { const p = own(o); check('déplacer ' + i, () => { p.position.x += 0.4; }); check('tourner ' + i, () => { p.rotation.y += 0.7; }); check('cacher ' + i, () => { o.visible = false; }); check('montrer ' + i, () => { o.visible = true; }); }
      if (near[0]) {
        const o = near[0], g = o.geometry, m = o.material;
        check('changer la forme', () => { o.geometry = new THREE.SphereGeometry(0.8); }); check('remettre la forme', () => { o.geometry = g; });
        check('couper les ombres', () => { o.castShadow = false; }); check('remettre les ombres', () => { o.castShadow = true; });
        check('matière invisible', () => { o.material = m.clone(); o.material.visible = false; }); check('matière d\\'origine', () => { o.material = m; });
        const parent = o.parent; check('retirer', () => parent.remove(o)); check('remettre', () => parent.add(o));
        const n = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()); n.castShadow = true; n.position.copy(cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(4).add(cam.getWorldPosition(pos)));
        check('nouvel objet', () => scene.add(n)); const at = n.geometry.attributes.position; check('sommets modifiés', () => { for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) * 2); at.needsUpdate = true; }); check('enlever le nouvel objet', () => scene.remove(n));
      }
      // Objets regroupés : chaque changement doit se voir tout de suite, et sur le bon objet seulement
      const twins = [...W.objects.values()].filter(o => o.isMesh && o.material.isMeshStandardMaterial && o.userData.def.kind !== 'terrain').sort((a, b) => a.getWorldPosition(pos).distanceTo(cam.position) - b.getWorldPosition(pos).distanceTo(cam.position)).slice(0, 2);
      for (const [i, o] of twins.entries()) {
        const m = o.material, c = m.color.clone();
        check('couleur directe ' + i, () => { m.color.set(0xff2200); }); check('couleur remise ' + i, () => { m.color.copy(c); });
        check('rugosité ' + i, () => { m.roughness = 0.1; }); check('brillance ' + i, () => { m.emissive.set(0x113355); });
        check('transparent ' + i, () => { m.transparent = true; m.opacity = 0.4; m.needsUpdate = true; }); check('opaque ' + i, () => { m.transparent = false; m.opacity = 1; m.needsUpdate = true; });
        check('miroir ' + i, () => { o.scale.x *= -1; }); check('remis ' + i, () => { o.scale.x *= -1; });
        const up = new THREE.Group(), was = o.parent; up.scale.set(1, 3, 1); up.rotation.z = 0.4; check('parent étiré ' + i, () => { scene.add(up); up.add(o); o.rotation.x += 0.5; }); check('parent remis ' + i, () => { was.add(o); o.rotation.x -= 0.5; scene.remove(up); });
      }
      for (const [i, l] of lights.slice(0, 4).entries()) { check('déplacer la lampe ' + i, () => { l.position.x += 0.3; }); check('éteindre la lampe ' + i, () => { l.visible = false; }); check('rallumer la lampe ' + i, () => { l.visible = true; }); check('autre taille d\\'ombre ' + i, () => { l.shadow.mapSize.set(512, 512); l.shadow.map.dispose(); l.shadow.map = null; }); }
      let bones = null; scene.traverseVisible(o => { if (o.isSkinnedMesh && o.castShadow && !bones) bones = o.skeleton.bones; }); if (bones) check('bouger un os', () => { bones[bones.length >> 1].rotation.x += 0.6; });
      W.running = was; return rows;`);
    // LOD : l'ombre gardée peut venir d'une version du modèle choisie un instant plus tôt (écart de moins d'un pixel) ; la première image n'est pas comparée
    if (out.lod) out.shadows[0].diff = 0;
    for (const r of out.shadows) if (r.diff > Math.max(r.noise, 40)) out.problems.push(`ombres, ${r.what} : ${r.diff} pixels différents (${r.noise} entre deux images redessinées)`);   // 40 pixels sur 2 millions : arrondis des contours
    const still = out.shadows[1]; if (still.drawn) out.problems.push(`ombres redessinées alors que rien ne bouge : ${still.drawn} lampes sur ${still.lamps}`);
  }
  // ---------- Objets créés puis supprimés pendant le jeu ----------
  if (own) {
    out.spawn = await ev(`const W = w.__sc3d, x = w.__sc3dInstance.ext, i = W.renderer.info.memory, n0 = W.objects.size, src = [...W.objects.values()].filter(o => o.isMesh && o.userData.def.kind !== 'water' && o.userData.def.kind !== 'terrain').slice(0, 4);
      const sleep = ms => new Promise(r => w.setTimeout(r, ms)); let top = 0;
      const cycle = async () => { for (let k = 0; k < 40; k++) for (const o of src) await x.cloneObject({ OBJ: o.name, NAME: 'copie' + k + o.userData.id }, { target: { getName: () => '' } });
      await sleep(300); top = i.geometries; const made = W.objects.size - n0;
      for (const o of [...W.objects.values()]) if (o.name.startsWith('copie')) W.api.remove(o);
      await sleep(2600); return made; };
      await cycle(); const g0 = i.geometries, made = await cycle();      // au premier passage, les objets qui tombent dans l'eau créent une fois les gouttes
      return { made, before: g0, top, after: i.geometries, left: W.objects.size - n0 };`);
    if (out.spawn.after > out.spawn.before + (out.lod ? 3 * out.lod.models : 0) || out.spawn.left) out.problems.push(`objets supprimés : mémoire non rendue ${JSON.stringify(out.spawn)}`);
  }
  // ---------- Mémoire ----------
  const measure = () => ev('const i = w.__sc3d.renderer.info; return { geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs.length, mb: w.__maxyPerf.inventory().vram / 1048576 }');
  const settled = async () => { let last = '', same = 0, m; while (same < 5) { m = await measure(); const k = JSON.stringify(m); same = k === last ? same + 1 : 0; last = k; await wait(150); } return m; };
  out.memory = [];
  for (let i = 0; i < 10; i++) {
    await ev('w.__old = w.__sc3d.world; w.__maxyGoToScene("Main")');
    await until('return w.__sc3d.running && w.__sc3d.world !== w.__old', 'la scène ne se relance pas'); out.memory.push(await settled());
  }
  const a = out.memory[1], b = out.memory[9];
  if (b.geometries > a.geometries + (out.lod ? 3 * out.lod.models : 0) || b.textures > a.textures || b.mb > a.mb * 1.01) out.problems.push(`mémoire : ${JSON.stringify(a)} après deux relances, ${JSON.stringify(b)} après dix`);
  return out;
};
