const { ipcRenderer } = require('electron');
const dire = t => ipcRenderer.send('dire', t);
window.addEventListener('unhandledrejection', e => { dire('ERREUR ' + (e.reason && e.reason.stack || e.reason)); ipcRenderer.send('fini', 1); });
window.addEventListener('error', e => { dire('ERREUR ' + (e.error && e.error.stack || e.message)); ipcRenderer.send('fini', 1); });
const core = await import('/sc3d-core.js'), THREE = core.THREE, { default: plans } = await import('/plans.mjs');
const canvas = document.getElementById('c'), filtre = decodeURIComponent(location.hash.slice(1));
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.setSize(canvas.width, canvas.height, false);
// le même hasard à chaque lancement : deux photos se comparent
let graine = 1; const alea = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };
for (const p of plans) {
  if (filtre && !p.nom.includes(filtre)) continue;
  graine = 12345; Math.random = alea;
  renderer.toneMappingExposure = 1;
  const t0 = performance.now(), world = await core.buildWorld(p.scene, u => u), cree = performance.now() - t0;
  const cam = new THREE.PerspectiveCamera(p.fov || 60, canvas.width / canvas.height, 0.05, 4000); cam.position.set(...p.camera); cam.lookAt(...p.cible); cam.updateMatrixWorld(true); world.scene.add(cam);
  world.labo = { camera: cam, renderer }; if (p.avant) await p.avant(world, core);
  if (p.camera2) { const s = p.camera2(world, core); cam.position.set(...s[0]); cam.lookAt(...s[1]); }
  let t = 0; const dt = 1 / 60, ms = [];
  for (const stop of p.temps || [0.5]) {
    while (t < stop - 1e-6) { if (p.pas) p.pas(world, core, t); const a = performance.now(); core.updateEffects(world.scene, dt, false, world); core.updateNature(world, dt, { camera: cam, renderer, playing: true }); ms.push(performance.now() - a); t += dt; }
    if (world.sun && !world.nature) renderer.toneMappingExposure = 1;
    for (let i = 0; i < (p.images || 0); i++) { core.updateNature(world, 0.001, { camera: cam, renderer, playing: true }); core.drawWorld(renderer, world, cam); }
    const a = performance.now(); core.drawWorld(renderer, world, cam); renderer.getContext().finish();
    ipcRenderer.send('photo', p.nom + (p.temps && p.temps.length > 1 ? '-' + stop : ''), canvas.toDataURL('image/png'));
    ms.sort((x, y) => x - y); dire(`${p.nom} t=${stop} : création ${cree.toFixed(0)} ms, calcul ${(ms[ms.length >> 1] || 0).toFixed(2)} ms, ${renderer.info.render.calls} dessins, ${renderer.info.render.triangles} triangles`);
  }
  core.freeWorld(world);
}
ipcRenderer.send('fini', 0);
