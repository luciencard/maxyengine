// Essai des nouveautés de la 4.0 dans un jeu exporté : node tools/essai-v4.js <dossier de sortie>, puis electron tools/essai-v4.js <dossier de sortie>
// Voiture à suspension (JS), chute et relevé (C++), cinématique et dialogue (C#), sauvegarde (Rattle). Le témoin écrit V4_OK.
'use strict';
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..'), out = path.resolve(process.argv[process.argv.length - 1]), P = path.join(out, 'projet'), W = path.join(out, 'www');
const o = (id, name, kind, position, plus) => ({ id, name, kind, position, rotation: [0, 0, 0], scale: [1, 1, 1], active: true, parent: null, script: '', collider: false, rigidbody: { enabled: false, gravity: 1, bounce: 0 }, ...plus });
const cube = (color, plus) => ({ mesh: { color, roughness: 0.6 }, ...plus });
const files = {
  'project.maxycode': JSON.stringify({ name: 'Essai 4', type: '3d', mainScene: 'scenes/Main.scene' }),
  'scenes/Main.scene': JSON.stringify({ format: 'scratchcode-scene', version: 1, type: '3d', worldScript: 'scripts/Temoin.js', environment: { physics: 'rapier', gravity: 9.81, ambient: 0.8, sun: { color: '#ffffff', intensity: 1.6, direction: [-0.6, -1, -0.4], shadows: true } }, objects: [
    o('c', 'Main Camera', 'camera', [0, 5, 13], { rotation: [-16, 0, 0], camera: { fov: 60, main: true } }),
    o('s', 'Sol', 'cube', [0, -0.5, 0], { ...cube('#5f8a4a'), scale: [200, 1, 200], collider: true }),
    o('v', 'Voiture', 'cube', [-3, 1.2, 4], { ...cube('#c8312b'), scale: [1.7, 0.7, 3.6], collider: true, rigidbody: { enabled: true, gravity: 1, bounce: 0 }, script: 'scripts/Voiture.js' }),
    o('p', 'Perso', 'model', [3, 0, 3], { model: 'assets/perso.glb', scale: [2, 2, 2], script: 'scripts/Perso.cpp' }),
    o('r', 'Realisateur', 'empty', [0, 0, 0], { script: 'scripts/Realisateur.cs' }), o('g', 'Memoire', 'empty', [0, 0, 0], { script: 'scripts/Memoire.rt' })] }),
  'scripts/Voiture.js': `export default class Voiture extends Maxy.Script {
  start() { this.ok = this.vehicle({ grip: 2.2, power: 8 }); this.z0 = this.z; }
  update() { this.drive(1, 0.15, 0, false); Maxy.vars.vitesse = Math.max(Maxy.vars.vitesse || 0, Math.abs(this.vehicleSpeed)); }
}
`,
  'scripts/Perso.cpp': `#include <maxy.hpp>
using namespace maxy;
struct Perso : Script {
  float t = 0; int etape = 0;
  void update(float dt) override {
    t += dt;
    if (etape == 0 && t > 2) { vars["chute"] = me.ragdoll(1, 1, 0) ? 1 : 0; etape = 1; }
    if (etape == 1 && t > 5) { me.stand_up(0.4f); vars["releve"] = 1; etape = 2; }
  }
};
MAXY_SCRIPT(Perso)
`,
  'scripts/Realisateur.cs': `using Maxy;
public class Realisateur : Script {
  bool lance;
  public override void Update(float dt) { if (!lance) { lance = true; PlayCine("Essai"); } if (CinePlaying()) Vars["cine"] = 1; if (DialogueActive()) Vars["dialogue"] = 1; }
  public override void OnMessage(string message) { if (message == "fini") StartDialogue("Garde"); }
}
`,
  'scripts/Memoire.rt': `#![dialect(Rust)]
use maxy::*;

struct Memoire { fait: bool }

impl Script for Memoire {
    fn new() -> Self { Memoire { fait: false } }
    fn start(&mut self, me: &mut Object) {
        save_slot("essai", "bonjour", 1);
        if load_slot("essai", 1) == "bonjour" { self.fait = true; set_number_var("sauve", 1.0); }
    }
}
`,
  'scripts/Temoin.js': `export default class Temoin extends Maxy.Script {
  start() { this.t = 0; }
  update(dt) {
    this.t += dt; const v = Maxy.vars, manque = ['chute', 'releve', 'cine', 'dialogue', 'sauve'].filter(k => +v[k] !== 1); if (!(v.vitesse > 3)) manque.push('voiture');
    if (!this.dit && !manque.length) { this.dit = true; console.log('V4_OK vitesse ' + (+v.vitesse).toFixed(1) + ' m/s'); }
    if (!this.dit && this.t > 14) { this.dit = true; console.log('V4_ECHEC manque : ' + manque.join(', ')); }
  }
}
`,
  'assets/cinematiques/Essai.cine': JSON.stringify({ format: 'maxy-cine', version: 1, duration: 4, bars: true, skip: true, lock: false, blendIn: 0, blendOut: 0.5, tracks: [
    { type: 'camera', keys: [{ t: 0, p: [8, 3, 12], look: 'Voiture', fov: 45 }, { t: 4, p: [2, 2, 9], look: 'Voiture', fov: 55 }] }, { type: 'texte', items: [{ t: 0.5, d: 2.5, text: 'Essai 4.0', style: 'titre' }] }, { type: 'message', items: [{ t: 3.5, name: 'fini' }] }] }),
  'assets/dialogues/Garde.dialogue': JSON.stringify({ format: 'maxy-dialogue', version: 1, name: 'Garde', start: 'a', nodes: [{ id: 'a', type: 'text', speaker: 'Garde', text: 'Bienvenue dans la 4.0.', choices: [{ text: 'Merci.', next: null }] }] }),
};
if (process.versions.electron) {      // le vrai lanceur des jeux exportés, avec un témoin qui lit la console et prend des photos
  const { app } = require('electron'); app.setPath('userData', path.join(out, 'profil'));
  app.on('web-contents-created', (e, c) => {
    const photo = async n => { const i = await c.capturePage(); fs.writeFileSync(path.join(out, n + '.png'), i.toPNG()); };
    c.on('console-message', (e, l, m) => { if (l >= 2 && !/Security Warning/.test(m) || /V4_/.test(m)) console.log(m.slice(0, 400)); if (/V4_/.test(m)) photo('fin').then(() => app.exit(/V4_OK/.test(m) ? 0 : 1)); });
    c.once('did-finish-load', () => { for (let i = 0; i < 9; i++) setTimeout(() => photo('p' + i).catch(() => {}), 3000 + i * 1500); });
    setTimeout(() => photo('fin').then(() => { console.log('délai dépassé'); app.exit(2); }), 40000);
  });
  require(path.join(out, 'app-main.js'));
} else (async () => {
  const { buildWww } = require('../export/stores/www.js'), tools = process.env.MAXY_TOOLS || path.join(out, 'outils');
  for (const k in files) { files[k] = Buffer.from(files[k]); }
  files['assets/perso.glb'] = fs.readFileSync(path.join(R, 'library/modeles/mini-characters/character-female-a.glb')); files['assets/Textures/colormap.png'] = fs.readFileSync(path.join(R, 'library/modeles/mini-characters/Textures/colormap.png'));
  for (const k in files) { const f = path.join(P, k); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, files[k]); }
  const C = new (require('../compilers/cpp.js').CppCompiler)({ tools, cache: path.join(out, 'cache-cpp') }), S = new (require('../compilers/csharp.js').CsharpCompiler)({ tools, cache: path.join(out, 'cache-cs') });
  for (const c of [C, S]) if (!c.installed()) await c.install();
  await C.addCompiled(P, files); await S.addCompiled(P, files);
  const www = buildWww({ root: R, ui: path.join(R, 'renderer'), three: path.join(R, 'node_modules/three'), pyodide: path.join(R, 'node_modules/pyodide'), dotnet: n => S.runtimeFile(n) }, files, { name: 'Essai 4', type: '3d', id: 'com.haydar.essai4', version: '1.0.0', orientation: 'paysage' });
  for (const k in www) { const f = path.join(W, k); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, www[k]); }
  fs.writeFileSync(path.join(out, 'package.json'), '{"type":"commonjs"}'); fs.copyFileSync(path.join(R, 'export/app-main.js'), path.join(out, 'app-main.js'));
  console.log('jeu prêt :', Object.keys(www).length, 'fichiers');
})().catch(e => { console.error(e); process.exit(1); });
