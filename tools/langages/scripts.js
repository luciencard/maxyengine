// Les scripts des essais : le même comportement écrit dans chaque langage. « @ » = préfixe du langage (mc, js…).
const EXT = { mc: 'mc', js: 'js', py: 'py', rt: 'rt', cpp: 'cpp', cs: 'cs' };
const life = {
  mc: `when app run
change [@_lancement v] by (1)
forever
    change [@_image v] by (1)
end

when physics step
change [@_fixe v] by (1)

when this object collides with [anything]
change [@_collision v] by (1)
set [@_avec v] to (object hit)

when I receive [ping v]
change [@_message v] by (1)

CLIC
change [@_clic v] by (1)

when this object is deleted
change [@_detruit v] by (1)
`,
  js: `const v = Maxy.vars, plus = n => { v['@_' + n] = (+v['@_' + n] || 0) + 1; };
export default class Vie extends Maxy.Script {
  start() { plus('lancement'); }
  update() { plus('image'); }
  fixedUpdate(dt) { if (Math.abs(dt - 1 / 60) < 1e-9) plus('fixe'); }
  onCollision(other) { plus('collision'); v['@_avec'] = other.name; }
  onMessage(m) { if (m === 'ping') plus('message'); }
  onClick() { plus('clic'); }
  onDestroy() { plus('detruit'); }
}
`,
  py: `from maxycode import Script, maxy, vars

def plus(n):
    vars["@_" + n] = (vars.get("@_" + n, 0) or 0) + 1

class Vie(Script):
    def start(self): plus("lancement")
    def update(self, dt): plus("image")
    def fixed_update(self, dt): plus("fixe")
    def on_collision(self, other):
        plus("collision")
        vars["@_avec"] = other.name
    def on_message(self, m, data=None):
        if m == "ping": plus("message")
    def on_click(self): plus("clic")
    def on_destroy(self): plus("detruit")
`,
  rt: `#![dialect(Rust)]
use maxy::*;
#[derive(Default)]
struct Vie { n: i32 }
fn plus(n: &str) { let k = format!("@_{}", n); set_number_var(&k, number_var(&k) + 1.0); }
impl Script for Vie {
    fn start(&mut self, me: &mut Object) { plus("lancement"); }
    fn update(&mut self, me: &mut Object, dt: f32) { plus("image"); }
    fn fixed_update(&mut self, me: &mut Object, dt: f32) { plus("fixe"); }
    fn on_collision(&mut self, me: &mut Object, other: &mut Object) { plus("collision"); set_text_var("@_avec", &other.name()); }
    fn on_message(&mut self, me: &mut Object, message: &str) { if message == "ping" { plus("message"); } }
    fn on_click(&mut self, me: &mut Object) { plus("clic"); }
    fn on_destroy(&mut self, me: &mut Object) { plus("detruit"); }
}
`
};
/** Scripts fautifs : line = ligne attendue dans le message, says = ce qu'il doit dire. */
const crash = {
  js: {
    boucle: { name: 'boucle sans fin', line: 4, says: /boucle sans fin/, src: 'export default class A extends Maxy.Script {\n  start() {\n    let n = 0;\n    while (true) n++;\n  }\n}\n' },
    erreur: { name: 'erreur', line: 3, says: /null|undefined/, src: 'export default class A extends Maxy.Script {\n  update() {\n    Maxy.find("personne").x = 1;\n  }\n}\n' }
  },
  py: {
    boucle: { name: 'boucle sans fin', line: '[56]', says: /boucle sans fin/, src: 'from maxycode import Script\n\nclass A(Script):\n    def start(self):\n        while True:\n            pass\n' },
    erreur: { name: 'erreur', line: 5, says: /ZeroDivisionError/, src: 'from maxycode import Script\n\nclass A(Script):\n    def update(self, dt):\n        self.n = 1 / 0\n' }
  },
  rt: {
    boucle: { name: 'boucle sans fin', line: 7, says: /boucle sans fin/, src: '#![dialect(Rust)]\nuse maxy::*;\n#[derive(Default)]\nstruct A { n: f64 }\nimpl Script for A {\n    fn start(&mut self, me: &mut Object) {\n        loop { self.n += 1.0; }\n    }\n}\n' },
    erreur: { name: 'erreur', line: 8, says: /indice 9/, src: '#![dialect(Rust)]\nuse maxy::*;\n#[derive(Default)]\nstruct A { n: i32 }\nimpl Script for A {\n    fn start(&mut self, me: &mut Object) {\n        let v = vec![1, 2]; let i = 9;\n        self.n = v[i];\n    }\n}\n' }
  }
};
try { require('./scripts-wasm.js')({ life, crash }); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

const obj = (name, kind, position, scale, x = {}) => ({ id: name, name, kind, parent: null, active: true, position, rotation: [0, 0, 0], scale, script: '', collider: true, rigidbody: { enabled: false, gravity: 1, bounce: 0 }, ...(kind === 'camera' ? {} : { mesh: { color: '#88aacc', opacity: 1, roughness: 0.7, metalness: 0 } }), ...x });
const conf = type => JSON.stringify({ format: 'scratchcode', version: 2, engine: '1.2', name: 'Langages', type, mainScene: 'scenes/Main.scene', settings: { title: 'Langages' } });
const env = physics => ({ skyTop: '#5d9fe8', skyBottom: '#dcecfb', ambient: 0.55, sun: { color: '#fff6e5', intensity: 1.6, direction: [-0.6, -1, -0.4], shadows: true }, fog: { enabled: false, color: '#dcecfb', near: 40, far: 160 }, gravity: 9.81, ...(physics ? { physics } : {}) });
const cam = obj('Caméra', 'camera', [0, 4, 12], [1, 1, 1], { camera: { fov: 60, main: true }, rotation: [-15, 0, 0], collider: false });
const svg = c => `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${c}"/></svg>`;

function project(type, physics, langs) {
  const files = { 'project.maxycode': conf(type) }, d3 = type === '3d', names = JSON.stringify(langs);
  for (const l of langs) files[`scripts/${l}.${EXT[l]}`] = life[l].replace(/@/g, l).replace('CLIC', d3 ? 'when this object clicked' : 'when this sprite clicked');
  // Le chef : attend que tout soit chargé, fait tomber (ou avancer) les objets, clique, envoie le message, supprime.
  files['scripts/Chef.js'] = `const noms = ${names}, v = Maxy.vars, dort = s => Maxy.wait(s);
export default class Chef extends Maxy.Script {
  update() { this.images = (this.images || 0) + 1; }
  async start() {
    const rt = window.__maxyPlus.runtime; await dort(${d3 ? 1.5 : 0.5});
    ${d3 ? '' : 'for (const [i, n] of noms.entries()) Maxy.find(n).goTo(-200 + i * 60, 0);'}
    await dort(0.5); Maxy.send('ping'); await dort(0.1);
    for (const n of noms) { const t = rt.getSpriteTargetByName(n); rt.startHats('${d3 ? 'sc3dengine_whenClicked' : 'event_whenthisspriteclicked'}', null, t); }
    await dort(0.5); ${d3 ? 'for (const n of noms) Maxy.find(n).destroy();' : ''}
    const vu = this.images; while (this.images < vu + 10) await dort(0.05);      // en images, pas en secondes : un PC lent en fait peu
    await dort(0.2); v.fini = 1;
  }
}
`;
  if (d3) {
    const objects = [cam, obj('Sol', 'cube', [0, -0.5, 0], [60, 1, 20]), ...langs.map((l, i) => obj(l, 'cube', [(i - 2) * 2.5, 2.5, 0], [1, 1, 1], { script: `scripts/${l}.${EXT[l]}`, rigidbody: { enabled: true, gravity: 1, bounce: 0 } }))];
    files['scenes/Main.scene'] = JSON.stringify({ format: 'scratchcode-scene', version: 1, type, environment: env(physics), worldScript: 'scripts/Chef.js', objects });
  } else {
    Object.assign(files, { 'assets/Fond.svg': svg('#fff'), 'assets/a.svg': svg('#f80'), 'assets/mur.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="470" height="30"><rect width="470" height="30" fill="#048"/></svg>' });
    const sp = (name, x, y, c, script = '') => ({ id: name, name, kind: 'sprite', x, y, size: 100, direction: 90, visible: true, rotationStyle: 'all around', draggable: false, costumes: [c], sounds: [], script });
    files['scenes/Main.scene'] = JSON.stringify({ format: 'scratchcode-scene', version: 1, type, stage: { backdrops: ['assets/Fond.svg'], script: 'scripts/Chef.js' }, objects: [sp('Mur', 0, 0, 'assets/mur.svg'), ...langs.map((l, i) => sp(l, -200 + i * 60, 120, 'assets/a.svg', `scripts/${l}.${EXT[l]}`))] });
  }
  return files;
}
function crashProject(langs) {
  const files = { 'project.maxycode': conf('3d'), 'scripts/Vivant.js': 'export default class V extends Maxy.Script { update() { Maxy.vars.vivant = (+Maxy.vars.vivant || 0) + 1; } }\n' }, objects = [cam, obj('Vivant', 'cube', [0, 3, 0], [1, 1, 1], { script: 'scripts/Vivant.js' })];
  for (const l of langs) for (const [k, c] of Object.entries(crash[l])) { const rel = `scripts/${l}_${k}.${EXT[l]}`; files[rel] = c.src; objects.push(obj(`${l}_${k}`, 'cube', [objects.length * 2 - 10, 0, 0], [1, 1, 1], { script: rel })); }
  files['scenes/Main.scene'] = JSON.stringify({ format: 'scratchcode-scene', version: 1, type: '3d', environment: env(''), worldScript: '', objects });
  return files;
}
module.exports = { life, crash, project, crashProject, EXT };
