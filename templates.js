// Modèles de projets de MaxyEngine 2.0 (2D, 3D et Application) et guide de syntaxe.
const crypto = require('crypto');
const id = () => crypto.randomBytes(4).toString('hex');
const json = o => JSON.stringify(o, null, 2);

// ---------- Images des modèles 2D (dessins originaux) ----------
const SVG = {
  lutin: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><circle cx="48" cy="50" r="38" fill="#855cd6" stroke="#5b3da8" stroke-width="4"/><ellipse cx="36" cy="44" rx="7" ry="9" fill="#fff"/><ellipse cx="60" cy="44" rx="7" ry="9" fill="#fff"/><circle cx="37" cy="46" r="4" fill="#2a1f4a"/><circle cx="61" cy="46" r="4" fill="#2a1f4a"/><path d="M36 64 Q48 74 60 64" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="26" cy="58" r="5" fill="#ff8fb1" opacity=".7"/><circle cx="70" cy="58" r="5" fill="#ff8fb1" opacity=".7"/></svg>',
  joueur: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="70" viewBox="0 0 60 70"><rect x="4" y="6" width="52" height="58" rx="12" fill="#ff8c1a" stroke="#c96a0e" stroke-width="4"/><rect x="14" y="20" width="10" height="13" rx="4" fill="#fff"/><rect x="36" y="20" width="10" height="13" rx="4" fill="#fff"/><circle cx="20" cy="28" r="3" fill="#33220f"/><circle cx="42" cy="28" r="3" fill="#33220f"/><path d="M20 46 Q30 53 40 46" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/></svg>',
  vaisseau: '<svg xmlns="http://www.w3.org/2000/svg" width="70" height="70" viewBox="0 0 70 70"><path d="M35 4 L60 60 L35 48 L10 60 Z" fill="#4c97ff" stroke="#2a64c4" stroke-width="4" stroke-linejoin="round"/><circle cx="35" cy="32" r="7" fill="#d8ecff"/><path d="M26 58 L35 68 L44 58" fill="#ffb84c"/></svg>',
  laser: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="34" viewBox="0 0 10 34"><rect x="1" y="1" width="8" height="32" rx="4" fill="#ff6680" stroke="#ffd0da" stroke-width="2"/></svg>',
  fondJour: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ec5ff"/><stop offset="1" stop-color="#e6f3ff"/></linearGradient></defs><rect width="480" height="360" fill="url(#c)"/><circle cx="400" cy="70" r="32" fill="#ffe27a"/><ellipse cx="110" cy="80" rx="46" ry="16" fill="#fff" opacity=".9"/><ellipse cx="290" cy="110" rx="60" ry="18" fill="#fff" opacity=".8"/><rect y="300" width="480" height="60" fill="#5cb85c"/><rect y="300" width="480" height="10" fill="#7fd27f"/></svg>',
  fondEspace: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="#14122b"/><g fill="#fff"><circle cx="40" cy="50" r="1.6"/><circle cx="120" cy="20" r="1.2"/><circle cx="200" cy="90" r="1.8"/><circle cx="330" cy="40" r="1.3"/><circle cx="420" cy="120" r="1.7"/><circle cx="80" cy="200" r="1.2"/><circle cx="260" cy="230" r="1.5"/><circle cx="380" cy="280" r="1.2"/><circle cx="150" cy="320" r="1.6"/><circle cx="450" cy="330" r="1.3"/></g><circle cx="390" cy="210" r="40" fill="#9966ff" opacity=".85"/><ellipse cx="390" cy="210" rx="62" ry="12" fill="none" stroke="#cdb6ff" stroke-width="4" opacity=".8"/></svg>',
  fondBlanc: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="#ffffff"/></svg>'
};

function sprite(name, extra) {
  return Object.assign({ id: id(), name, kind: 'sprite', x: 0, y: 0, size: 100, direction: 90, visible: true, rotationStyle: 'all around', draggable: false, costumes: [], sounds: [], script: `scripts/${name}.mc` }, extra);
}
function obj(kind, name, extra) {
  const o = {
    id: id(), name, kind, parent: null, active: true, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], script: '',
    collider: !['light', 'camera', 'empty'].includes(kind), rigidbody: { enabled: false, gravity: 1, bounce: 0 }
  };
  if (['cube', 'sphere', 'cylinder', 'cone', 'capsule', 'plane', 'torus'].includes(kind)) o.mesh = { color: '#c9ccd4', texture: '', opacity: 1, metalness: 0, roughness: 0.75, castShadow: true, receiveShadow: true };
  if (kind === 'camera') o.camera = { fov: 60, main: true };
  if (kind === 'light') o.light = { type: 'point', color: '#ffffff', intensity: 2, range: 12 };
  return deepMerge(o, extra || {});
}
function deepMerge(a, b) {
  for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' ? deepMerge(a[k], v) : v;
  return a;
}
const env = (extra = {}) => deepMerge({
  skyTop: '#5d9fe8', skyBottom: '#dcecfb', ambient: 0.55,
  sun: { color: '#fff6e5', intensity: 1.6, direction: [-0.6, -1, -0.4], shadows: true },
  fog: { enabled: false, color: '#dcecfb', near: 40, far: 160 }, gravity: 9.81
}, extra);
const scene = (type, body) => json(Object.assign({ format: 'scratchcode-scene', version: 1, type }, body));

// ---------- Modèles 2D ----------
const T2D = {
  // Vide : une scène blanche, sans lutin ni code. Les autres modèles sont des exemples.
  vide: () => ({
    'assets/Fond.svg': SVG.fondBlanc,
    'scenes/Main.scene': scene('2d', { stage: { backdrops: ['assets/Fond.svg'], script: '' }, objects: [] })
  }),
  plateforme: () => ({
    'assets/Joueur.svg': SVG.joueur, 'assets/Fond.svg': SVG.fondJour,
    'scripts/Scène.mc': 'when app run\nset [niveau v] to (1)\n',
    'scripts/Joueur.mc': 'when app run\ngo to x: (-180) y: (-110)\nset [vy v] to (0)\nforever\n    change [vy v] by (-1)\n    change y by (vy)\n    if <(y position) < (-110)> then\n        set y to (-110)\n        set [vy v] to (0)\n        if <key (up arrow v) pressed?> then\n            set [vy v] to (14)\n        end\n    end\n    if <key (right arrow v) pressed?> then\n        change x by (6)\n    end\n    if <key (left arrow v) pressed?> then\n        change x by (-6)\n    end\nend\n',
    'scenes/Main.scene': scene('2d', { stage: { backdrops: ['assets/Fond.svg'], script: 'scripts/Scène.mc' }, objects: [sprite('Joueur', { x: -180, y: -110, costumes: ['assets/Joueur.svg'] })] })
  }),
  arcade: () => ({
    'assets/Vaisseau.svg': SVG.vaisseau, 'assets/Laser.svg': SVG.laser, 'assets/Espace.svg': SVG.fondEspace,
    'scripts/Scène.mc': 'when app run\nset [score v] to (0)\n',
    'scripts/Vaisseau.mc': 'when app run\ngo to x: (0) y: (-130)\nforever\n    set x to (mouse x)\n    if <mouse down?> then\n        broadcast [tirer v]\n        wait (0.25) seconds\n    end\nend\n',
    'scripts/Laser.mc': 'when app run\nhide\n\nwhen I receive [tirer v]\ncreate clone of (myself v)\n\nwhen I start as a clone\ngo to (Vaisseau v)\nshow\nrepeat until <(y position) > (170)>\n    change y by (15)\nend\ndelete this clone\n',
    'scenes/Main.scene': scene('2d', {
      stage: { backdrops: ['assets/Espace.svg'], script: 'scripts/Scène.mc' },
      objects: [sprite('Vaisseau', { y: -130, costumes: ['assets/Vaisseau.svg'] }), sprite('Laser', { visible: false, costumes: ['assets/Laser.svg'] })]
    })
  })
};

// ---------- Modèles 3D ----------
const camera = (pos, rot) => obj('camera', 'Main Camera', { position: pos, rotation: rot });
const T3D = {
  // Vide : une caméra et un sol, sans code. Les autres modèles sont des exemples.
  // Les nouveaux projets vides utilisent Rapier ; les exemples et les anciens projets gardent la physique classique.
  vide: () => ({
    'scenes/Main.scene': scene('3d', {
      environment: env({ physics: 'rapier' }), worldScript: '',
      objects: [
        camera([0, 3, 8], [-15, 0, 0]),
        obj('plane', 'Sol', { scale: [20, 1, 20], mesh: { color: '#9aa3b5' } })
      ]
    })
  }),
  aventure: () => {
    const plats = [[4, 1, -3, '#ff8c1a'], [8, 2.2, -7, '#4c97ff'], [3, 3.4, -12, '#59c059'], [-3, 4.6, -10, '#cf63cf']];
    const coins = [[4, 2.3, -3], [8, 3.5, -7], [3, 4.7, -12], [-3, 5.9, -10], [-6, 0.9, 2]];
    return {
      'scripts/Monde.mc': 'when app run\nset [pièces v] to (0)\n\nwhen I receive [gagné v]\nshow message [Bravo, tu as ramassé les 5 pièces !]\n',
      'scripts/Joueur.mc': 'when app run\nturn physics [on v]\ncamera follow [myself] distance (7) height (3.5)\nshow message [Ramasse les 5 pièces. Flèches ou ZQSD pour bouger, espace pour sauter.]\nforever\n    rotate by x: (0) y: ((axis [horizontal v]) * (-3)) z: (0) degrees\n    move forward ((axis [vertical v]) * (0.12))\n    if <key (space v) pressed?> then\n        jump with force (6.5)\n    end\n    if <([y position v] of object [myself]) < (-10)> then\n        set position to x: (0) y: (2) z: (0)\n    end\nend\n',
      'scripts/Pièce.mc': 'when app run\nshow object [myself]\nforever\n    rotate by x: (0) y: (4) z: (0) degrees\nend\n\nwhen this object touches [Joueur]\nhide object [myself]\nchange [pièces v] by (1)\nif <(pièces) = (5)> then\n    broadcast [gagné v]\nend\n',
      'scenes/Main.scene': scene('3d', {
        environment: env({ fog: { enabled: true, near: 30, far: 90 } }), worldScript: 'scripts/Monde.mc',
        objects: [
          camera([0, 4, 9], [-18, 0, 0]),
          obj('plane', 'Sol', { scale: [40, 1, 40], mesh: { color: '#79c06a' } }),
          obj('capsule', 'Joueur', { position: [0, 1, 0], script: 'scripts/Joueur.mc', rigidbody: { enabled: true }, mesh: { color: '#ff6680' } }),
          ...plats.map(([x, y, z, c], i) => obj('cube', `Plateforme ${i + 1}`, { position: [x, y, z], scale: [3, 0.5, 3], mesh: { color: c } })),
          ...coins.map(([x, y, z], i) => obj('torus', `Pièce ${i + 1}`, { position: [x, y, z], script: 'scripts/Pièce.mc', collider: false, mesh: { color: '#ffcc33', metalness: 0.6, roughness: 0.3 } })),
          obj('light', 'Lampe', { position: [-6, 3, 2], light: { color: '#ffd28a', intensity: 3, range: 10 } })
        ]
      })
    };
  },
  fps: () => {
    const targets = [[-4, 1, -8], [0, 2, -12], [4, 1, -8], [7, 3, -14], [-7, 3, -14]];
    return {
      'scripts/Monde.mc': 'when app run\nset [cibles v] to (0)\nshow message [Clique sur la scène pour viser à la souris. Clique sur les cibles !]\n\nwhen stage clicked\nlock mouse pointer\n',
      'scripts/Joueur.mc': 'when app run\nturn physics [on v]\nfirst person camera on [myself] eye height (1.6)\nforever\n    move forward ((axis [vertical v]) * (0.12))\n    move sideways ((axis [horizontal v]) * (0.1))\n    if <key (space v) pressed?> then\n        jump with force (6)\n    end\nend\n',
      'scripts/Cible.mc': 'when app run\nshow object [myself]\n\nwhen this object clicked\nhide object [myself]\nchange [cibles v] by (1)\nshow message (join [Cibles touchées : ] (cibles))\n',
      'scenes/Main.scene': scene('3d', {
        environment: env({ skyTop: '#2f3b63', skyBottom: '#f0a868', ambient: 0.45, sun: { color: '#ffd9a8', intensity: 1.3, direction: [0.7, -0.6, 0.3] } }), worldScript: 'scripts/Monde.mc',
        objects: [
          obj('plane', 'Sol', { scale: [50, 1, 50], mesh: { color: '#8a8f99' } }),
          obj('capsule', 'Joueur', { position: [0, 1, 4], rotation: [0, 180, 0], script: 'scripts/Joueur.mc', rigidbody: { enabled: true }, mesh: { color: '#4c97ff' } }),
          obj('cube', 'Mur', { position: [0, 1.5, -18], scale: [30, 3, 1], mesh: { color: '#b7a07a' } }),
          ...targets.map(([x, y, z], i) => obj('cylinder', `Cible ${i + 1}`, { position: [x, y, z], rotation: [90, 0, 0], scale: [1.2, 0.2, 1.2], script: 'scripts/Cible.mc', mesh: { color: '#ff4d4d' } }))
        ]
      })
    };
  }
};

// Nature réaliste : ciel physique, heure, météo (le moteur calcule soleil, nuages, ombres)
const natureEnv = (time, extra = {}) => env(deepMerge({ nature: { realistic: true, time, daySpeed: 0, weather: 'clair', azimuth: 150, clouds: true, stars: true, moon: true } }, extra));
const MOVE_FPS = 'when app run\nturn physics [on v]\nfirst person camera on [myself] eye height (1.6)\nforever\n    move forward ((axis [vertical v]) * (0.09))\n    move sideways ((axis [horizontal v]) * (0.07))\n    if <key (space v) pressed?> then\n        jump with force (5.5)\n    end\nend\n';
const SNAP = 'when app run\nset position to x: ([x position v] of object [myself]) y: (terrain height at x: ([x position v] of object [myself]) z: ([z position v] of object [myself])) z: ([z position v] of object [myself])\n';
Object.assign(T3D, {
  // Réalité virtuelle : salle d'entraînement, cubes à viser avec la manette (gâchette)
  vr: () => {
    const cubes = [[-1.2, 1.05, -2.5, '#ff8c1a'], [0, 1.05, -2.5, '#4c97ff'], [1.2, 1.05, -2.5, '#cf63cf'], [-2.6, 1.6, -5, '#ff6680'], [0, 2.1, -6, '#0fbd8c'], [2.6, 1.6, -5, '#ffcc33']];
    return {
      'scripts/Monde.mc': 'when app run\nset [score v] to (0)\nshow VR button\nshow message [Mets ton casque, puis clique sur « Entrer en VR ». Joystick gauche : marcher. Joystick droit : tourner. Gâchette : toucher un cube.]\n',
      'scripts/Joueur.mc': MOVE_FPS,
      'scripts/Cube.mc': 'when app run\nforever\n    rotate by x: (0) y: (1) z: (0) degrees\nend\n\nwhen this object clicked\nset color to [#59c059]\nvibrate for (60) ms\nchange [score v] by (1)\nshow message (join [Cubes touchés : ] (score))\n',
      'scenes/Main.scene': scene('3d', {
        environment: natureEnv(10.5), worldScript: 'scripts/Monde.mc',
        objects: [
          camera([0, 1.6, 2], [0, 0, 0]),
          obj('cube', 'Sol', { position: [0, -0.25, 0], scale: [30, 0.5, 30], mesh: { color: '#8f96a3', roughness: 0.9 } }),
          obj('capsule', 'Joueur', { position: [0, 1, 2], rotation: [0, 180, 0], script: 'scripts/Joueur.mc', rigidbody: { enabled: true }, mesh: { color: '#4c97ff' } }),
          obj('cube', 'Table', { position: [0, 0.45, -2.5], scale: [4, 0.9, 1], mesh: { color: '#7a5c44', roughness: 0.7 } }),
          ...cubes.map(([x, y, z, c], i) => obj('cube', `Cube ${i + 1}`, { position: [x, y, z], scale: [0.3, 0.3, 0.3], script: 'scripts/Cube.mc', mesh: { color: c, roughness: 0.4 } })),
          obj('cube', 'Mur du fond', { position: [0, 2, -9], scale: [16, 4, 0.3], mesh: { color: '#d7dbe2' } }),
          obj('light', 'Lampe', { position: [0, 3, -3], light: { color: '#fff1dc', intensity: 3, range: 12 } })
        ]
      })
    };
  },
  // Mobile : joystick et bouton Saut à l'écran (marchent aussi à la souris), vue à la troisième personne
  mobile: () => {
    const plats = [[0, 0.6, -6, '#4c97ff'], [4, 1.4, -10, '#ff8c1a'], [-2, 2.2, -14, '#59c059'], [3, 3, -18, '#cf63cf']];
    const gems = [[0, 1.6, -6], [4, 2.4, -10], [-2, 3.2, -14], [3, 4, -18], [-5, 0.8, -3]];
    return {
      'scripts/Monde.mc': 'when app run\nset [gemmes v] to (0)\nshow touch controls\nshow message [Joystick : bouger. Bouton Saut : sauter. Ramasse les 5 gemmes.]\n\nwhen I receive [gagné v]\nvibrate for (200) ms\nshow message [Bravo, tu as toutes les gemmes !]\n',
      'scripts/Joueur.mc': 'when app run\nturn physics [on v]\ncamera follow [myself] distance (6) height (3)\nforever\n    rotate by x: (0) y: ((axis [horizontal v]) * (-3)) z: (0) degrees\n    move forward ((axis [vertical v]) * (0.11))\n    if <key (space v) pressed?> then\n        jump with force (6.5)\n    end\n    if <([y position v] of object [myself]) < (-10)> then\n        set position to x: (0) y: (2) z: (0)\n    end\nend\n',
      'scripts/Gemme.mc': 'when app run\nforever\n    rotate by x: (0) y: (3) z: (0) degrees\nend\n\nwhen this object touches [Joueur]\nhide object [myself]\nvibrate for (40) ms\nchange [gemmes v] by (1)\nif <(gemmes) = (5)> then\n    broadcast [gagné v]\nend\n',
      'scenes/Main.scene': scene('3d', {
        environment: natureEnv(16.5), worldScript: 'scripts/Monde.mc',
        objects: [
          camera([0, 4, 7], [-18, 0, 0]),
          obj('cube', 'Sol', { position: [0, -0.25, 0], scale: [40, 0.5, 40], mesh: { color: '#7fbf6a' } }),
          obj('capsule', 'Joueur', { position: [0, 1, 0], rotation: [0, 180, 0], script: 'scripts/Joueur.mc', rigidbody: { enabled: true }, mesh: { color: '#ff6680' } }),
          ...plats.map(([x, y, z, c], i) => obj('cube', `Plateforme ${i + 1}`, { position: [x, y, z], scale: [3, 0.4, 3], mesh: { color: c } })),
          ...gems.map(([x, y, z], i) => obj('sphere', `Gemme ${i + 1}`, { position: [x, y, z], scale: [0.45, 0.6, 0.45], script: 'scripts/Gemme.mc', collider: false, mesh: { color: '#5cd6ff', metalness: 0.2, roughness: 0.15 } }))
        ]
      })
    };
  },
  // Plage réaliste : coucher de soleil, vagues sur le sable, rochers à pousser, à casser et sable à creuser
  plage: () => {
    const rocks = [['Galet 1', 'galet', 11, 1.3, [-4, 4, -6]], ['Galet 2', 'galet', 23, 0.9, [2, 4, -4]], ['Rocher', 'casse', 7, 1.6, [6, 4, -7]],
      ['Bloc', 'falaise', 5, 2.2, [-9, 4, -2]], ['Galet 3', 'galet', 31, 0.6, [0, 4, -2]], ['Galet 4', 'galet', 41, 1.1, [-2, 3, 4]]];
    return {
      'scripts/Joueur.mc': MOVE_FPS.replace('end\nend\n', 'end\n    if <key (e v) pressed?> then\n        dig sand at x: ([x position v] of object [myself]) z: (([z position v] of object [myself]) - (1)) radius (0.5) depth (0.03)\n    end\nend\n'),
      'scripts/Monde.mc': 'when app run\nshow message [Pousse les galets, clique sur un rocher pour le casser, E pour creuser le sable.]\nwait (6) seconds\nhide message\n',
      'scripts/Rocher.mc': 'when this object clicked\nbreak rock [myself]\n',
      'scenes/Main.scene': scene('3d', {
        environment: natureEnv(19.4, { nature: { azimuth: 180, wind: 3 } }), worldScript: 'scripts/Monde.mc',
        objects: [
          obj('terrain', 'Plage', { collider: true, terrain: { preset: 'plage', seed: 4, size: 120, res: 192, height: 6, erosion: 0, deformable: true,
            colors: { sand: '#d8bf94', grass: '#c9b48a', rock: '#8a7f72', snow: '#f2f4f7' }, levels: { sand: 6, snow: 400 } } }),
          obj('water', 'Mer', { collider: false, water: { size: 600, detail: 'ultra', waves: true, height: 1.1, length: 36, speed: 1, direction: 0, choppiness: 0.55,
            deep: '#0a3c55', shallow: '#2a9c96', foam: true, opacity: 0.92, floating: false, splashes: true, reactive: true, horizon: true, reflections: true } }),
          ...rocks.map(([name, style, seed, size, pos]) => obj('rock', name, { position: pos, script: 'scripts/Rocher.mc', rock: { style, seed, size, color: '#8d7f70', breakable: true }, rigidbody: { enabled: true, gravity: 1, bounce: 0.05 } })),
          obj('capsule', 'Joueur', { position: [14, 4, -2], rotation: [0, -90, 0], script: 'scripts/Joueur.mc', rigidbody: { enabled: true }, mesh: { color: '#c9ccd4', opacity: 0, castShadow: false } }),
          camera([14, 2, -2], [-6, 90, 0])
        ]
      })
    };
  },
  // Six langages : chaque cube a son script dans un autre langage et passe le relais au suivant par un message
  langages: () => {
    const cubes = [['MaxyCode', 'mc', '#ff8c1a'], ['JavaScript', 'js', '#ffcc33'], ['Python', 'py', '#4c97ff'], ['Rattle', 'rt', '#cf63cf'], ['Cpp', 'cpp', '#0fbd8c'], ['CSharp', 'cs', '#ff6680']];
    return {
      'scripts/MaxyCode.mc': `when app run
set [tours v] to (0)
set [prets v] to (0)
wait until <(prets) = (5)>
broadcast [MaxyCode v]

when I receive [MaxyCode v]
repeat (15)
    change position by x: (0) y: (0.1) z: (0)
    rotate by x: (0) y: (6) z: (0) degrees
end
repeat (15)
    change position by x: (0) y: (-0.1) z: (0)
    rotate by x: (0) y: (6) z: (0) degrees
end
change [tours v] by (1)
show message (join [Tours complets : ] (tours))
broadcast [JavaScript v]
`,
      'scripts/JavaScript.js': `export default class Relais extends Maxy.Script {
  start() { this.temps = 1; this.sol = this.y; Maxy.vars.prets++; }
  onMessage(message) { if (message === 'JavaScript') this.temps = 0; }
  update(dt) {
    if (this.temps >= 1) return;
    this.temps = Math.min(1, this.temps + dt * 2);
    this.y = this.sol + Math.sin(Math.PI * this.temps) * 1.5;
    this.rotate(0, 360 * dt, 0);
    if (this.temps === 1) Maxy.send('Python');
  }
}
`,
      'scripts/Python.py': `import math
from maxycode import Script, maxy, vars

class Relais(Script):
    def start(self):
        self.temps = 1
        self.sol = self.y
        vars["prets"] += 1

    def on_message(self, message, data=None):
        if message == "Python":
            self.temps = 0

    def update(self, dt):
        if self.temps >= 1:
            return
        self.temps = min(1, self.temps + dt * 2)
        self.y = self.sol + math.sin(math.pi * self.temps) * 1.5
        self.rotate(0, 360 * dt, 0)
        if self.temps == 1:
            maxy.send("Rattle")
`,
      'scripts/Rattle.rt': `#![dialect(Rust)]
use maxy::*;

struct Relais { temps: f32, sol: f32 }

impl Script for Relais {
    fn new() -> Self { Relais { temps: 1.0, sol: 0.0 } }
    fn start(&mut self, me: &mut Object) {
        self.sol = me.y;
        set_number_var("prets", number_var("prets") + 1.0);
    }
    fn on_message(&mut self, me: &mut Object, message: &str) {
        if message == "Rattle" { self.temps = 0.0; }
    }
    fn update(&mut self, me: &mut Object, dt: f32) {
        if self.temps >= 1.0 { return; }
        self.temps = (self.temps + dt * 2.0).min(1.0);
        me.y = self.sol + (3.14159 * self.temps).sin() * 1.5;
        me.rotate(0.0, 360.0 * dt, 0.0);
        if self.temps >= 1.0 { send("Cpp"); }
    }
}
`,
      'scripts/Cpp.cpp': `#include <maxy.hpp>
using namespace maxy;

class Relais : public Script {
  float temps = 1, sol = 0;
  void start() override { sol = me.y; vars["prets"] += 1; }
  void on_message(Text message) override { if (message == "Cpp") temps = 0; }
  void update(float dt) override {
    if (temps >= 1) return;
    temps += dt * 2;
    if (temps > 1) temps = 1;
    me.y = sol + sin(3.14159f * temps) * 1.5f;
    me.rotate(0, 360 * dt, 0);
    if (temps >= 1) send("CSharp");
  }
};
MAXY_SCRIPT(Relais)
`,
      'scripts/CSharp.cs': `using Maxy;

public class CSharp : Script
{
    float temps = 1, sol;

    public override void Start() { sol = Me.Y; Vars["prets"] += 1; }
    public override void OnMessage(string message) { if (message == "CSharp") temps = 0; }
    public override void Update(float dt)
    {
        if (temps >= 1) return;
        temps = Math.Min(1, temps + dt * 2);
        Me.Y = sol + MathF.Sin(MathF.PI * temps) * 1.5f;
        Me.Rotate(0, 360 * dt, 0);
        if (temps >= 1) Send("MaxyCode");
    }
}
`,
      'scenes/Main.scene': scene('3d', {
        environment: natureEnv(16), worldScript: '',
        objects: [
          camera([0, 3.2, 10], [-12, 0, 0]),
          obj('cube', 'Sol', { position: [0, -0.25, 0], scale: [24, 0.5, 14], mesh: { color: '#8f96a3', roughness: 0.9 } }),
          ...cubes.map(([n, e, color], i) => obj('cube', n, { position: [(i - 2.5) * 2, 0.5, 0], script: `scripts/${n}.${e}`, mesh: { color, roughness: 0.4 } }))
        ]
      })
    };
  },
  // Grande île : montagne enneigée, forêts, rivière et cascade, baies et îlots, à survoler librement
  ile: () => {
    const nuage = (n, p, k) => obj('particles', n, { position: p, particles: { preset: 'fumee', rate: 2.4, life: 16, speed: 0.5, spread: 60, size: 18 * k, sizeEnd: 36 * k, color: '#ffffff', colorEnd: '#ffffff', opacity: 0.30, gravity: 0, drag: 0.1, shape: 'disc', radius: 22 * k } });
    return {
      'scripts/Survol.mc': 'when app run\nfirst person camera on [myself] eye height (1.6)\nshow message [Clique sur la scène pour regarder à la souris. ZQSD ou flèches pour voler, espace pour monter, C pour descendre.]\nforever\n    move forward ((axis [vertical v]) * (0.7))\n    move sideways ((axis [horizontal v]) * (0.6))\n    if <key (space v) pressed?> then\n        change position by x: (0) y: (0.5) z: (0)\n    end\n    if <key (c v) pressed?> then\n        change position by x: (0) y: (-0.5) z: (0)\n    end\nend\n',
      'scripts/Monde.mc': 'when stage clicked\nlock mouse pointer\n',
      'scenes/Main.scene': scene('3d', {
        environment: natureEnv(10.5, { nature: { azimuth: 125 } }), worldScript: 'scripts/Monde.mc',
        objects: [
          obj('terrain', 'Grande île', { collider: true, terrain: { gen: 2, rel: 3, preset: 'grandeile', seed: 1, size: 1200, res: 512, height: 235, erosion: 0.5, main: false, horizon: true, colors: { sand: '#e3cda0', grass: '#5c8038', rock: '#a09789', snow: '#f4f6f9' }, levels: { sand: 1.6, snow: 101 }, foret: { densite: 0.45 }, data: '' } }),
          obj('water', 'Océan', { position: [0, 0, 0], water: { horizon: true, height: 0.3 } }),
          nuage('Nuage 1', [-165, 82, -40], 1), nuage('Nuage 2', [-125, 95, -52], 0.8), nuage('Nuage 3', [165, 108, -95], 0.9),
          obj('capsule', 'Survol', { position: [150, 72, 500], rotation: [0, 197, 0], script: 'scripts/Survol.mc', collider: false, mesh: { color: '#4c97ff' } }),
          camera([-20, 620, 960], [-33, 0, 0])
        ]
      })
    };
  },
  // Monde ouvert : vallée érodée, forêt, première personne
  monde: () => {
    const trees = [];
    let r = 7;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2, d = 14 + rnd() * 70;
      trees.push(obj('tree', `Arbre ${i + 1}`, { position: [Math.cos(a) * d, 0, Math.sin(a) * d], script: 'scripts/Arbre.mc', tree: { species: ['pin', 'chene', 'bouleau'][i % 3], seed: i + 1, height: 7 + rnd() * 6 } }));
    }
    return {
      'scripts/Joueur.mc': 'when app run\nset position to x: (0) y: ((terrain height at x: (0) z: (0)) + (3)) z: (0)\n' + MOVE_FPS.replace('when app run\n', ''),
      'scripts/Arbre.mc': SNAP,
      'scripts/Monde.mc': 'when app run\nshow message [Clique sur la scène pour regarder à la souris. ZQSD ou flèches pour marcher, espace pour sauter.]\n\nwhen stage clicked\nlock mouse pointer\n',
      'scenes/Main.scene': scene('3d', {
        environment: natureEnv(9.5, { nature: { daySpeed: 0.02 } }), worldScript: 'scripts/Monde.mc',
        objects: [
          obj('terrain', 'Vallée', { collider: true, terrain: { preset: 'vallee', seed: 12, size: 260, res: 192, height: 38, erosion: 0.7, colors: { sand: '#cdb98a', grass: '#5b8f3e', rock: '#80786c', snow: '#f2f4f7' }, levels: { sand: -60, snow: 30 }, data: '' } }),
          ...trees,
          obj('capsule', 'Joueur', { position: [0, 30, 0], script: 'scripts/Joueur.mc', rigidbody: { enabled: true }, mesh: { color: '#4c97ff' } }),
          camera([0, 32, 6], [-10, 0, 0])
        ]
      })
    };
  }
});

// ---------- Modèles Application ----------
const TAPP = {
  // Vide : un fond blanc, sans code. Le modèle Quiz est un exemple.
  vide: () => ({
    'assets/Fond.svg': SVG.fondBlanc,
    'scenes/Main.scene': scene('app', { stage: { backdrops: ['assets/Fond.svg'], script: '' }, objects: [] })
  }),
  quiz: () => ({
    'scripts/App.mc': 'when app run\nset [score v] to (0)\nset app background to [#eef7ff]\nadd title [titre] text [Quiz des capitales]\nadd label [question] text [Quelle est la capitale du Japon ?]\nadd button [r1] text [Kyoto]\nadd button [r2] text [Tokyo]\nadd button [r3] text [Osaka]\nadd label [résultat] text [ ]\n\nwhen button [r2] clicked\nchange [score v] by (1)\nset text of [résultat] to [Bonne réponse !]\nshow notification (join [Score : ] (score))\n\nwhen button [r1] clicked\nset text of [résultat] to [Non, essaie encore.]\n\nwhen button [r3] clicked\nset text of [résultat] to [Non, essaie encore.]\n',
    'assets/Fond.svg': SVG.fondBlanc,
    'scenes/Main.scene': scene('app', { stage: { backdrops: ['assets/Fond.svg'], script: 'scripts/App.mc' }, objects: [] })
  })
};

function build(type, template) {
  const t = type === '3d' ? '3d' : type === 'app' ? 'app' : '2d';
  const set = t === '3d' ? T3D : t === 'app' ? TAPP : T2D;
  const make = set[template] || set.vide;
  return { type: t, files: make() };
}

function legacyScene(names, hasStage) {
  return {
    format: 'scratchcode-scene', version: 1, type: '2d',
    stage: { backdrops: [], script: hasStage ? 'stage.sc' : '' },
    objects: names.map(n => sprite(n, { script: `sprites/${n}.sc` }))
  };
}

const BLOCKS_3D = `
## Blocs 3D (projets 3D)
« myself » désigne l'objet qui exécute le script. Les noms d'objets s'écrivent entre crochets : \`[Joueur]\`.
- Transformation : \`set position to x: (0) y: (1) z: (0)\`, \`change position by x: () y: () z: ()\`, \`move forward (0.1)\`, \`move sideways (0.1)\`,
  \`rotate by x: (0) y: (5) z: (0) degrees\`, \`set rotation to x: () y: () z: ()\`, \`look at object [Joueur]\`, \`look at x: () y: () z: ()\`,
  \`set scale to x: (1) y: (1) z: (1)\`, \`([x position v] of object [Joueur])\`, \`(distance to object [Joueur])\`
- Apparence : \`set color to [#ff6680]\`, \`set opacity to (50) %\`, \`set texture to [assets/bois.png]\`, \`show object [myself]\`, \`hide object [myself]\`,
  \`play animation [Walk]\`, \`play animation [Jump] once\`, \`stop animations\`, \`(animations of this object)\`
- Objets : \`create [cube v] named [Caisse] at x: (0) y: (3) z: (0)\`, \`create model [assets/arbre.glb] named [Arbre] at x: () y: () z: ()\`,
  \`clone object [myself] as [Copie]\`, \`delete object [Copie]\`, \`<object [Copie] exists?>\`, \`(name of this object)\`
- Physique : \`turn physics [on v]\`, \`set velocity to x: () y: () z: ()\`, \`change velocity by x: () y: () z: ()\`, \`jump with force (6)\`,
  \`set world gravity to (9.81)\`, \`<on ground?>\`, \`<touching object [anything]?>\`, \`when this object touches [Joueur]\`, \`([y v] velocity)\`
- Moteur physique (Inspecteur de la scène, ou \`"environment": { "physics": "rapier" }\` dans la scène) : Rapier fait basculer, rouler et empiler les objets avec leur vraie forme, et donne le même résultat à 30 ou 144 images par seconde. Champs d'un objet : \`"rigidbody": { "enabled": true, "gravity": 1, "bounce": 0.2, "mass": 5, "friction": 0.6, "upright": false }\`. Un objet déplacé par un script (move) reste debout tout seul. Sans ce réglage, la scène garde la physique classique : des boîtes droites qui ne basculent pas.
- Se déplacer tout seul : \`walk to object [Joueur] at speed (3)\` et \`walk to x: (4) y: (0) z: (8) at speed (3)\` trouvent un chemin qui contourne les murs, monte les marches et suit le terrain. Un seul appel suffit : l'objet suit le but s'il bouge. \`stop walking\`, \`<walking?>\` (faux quand il est arrivé ou bloqué), \`(path length to object [Joueur])\` (-1 : inaccessible), \`<object [Joueur] in sight within (20) m?>\` (devant lui, sans mur entre les deux). En JavaScript et Python : walkTo('Joueur', 3), stopWalking(), walking, pathLength('Joueur'), canSee('Joueur', 20).
- Liaisons (physique Rapier) : \`attach this object to [Montant] with [charnière y v]\` (charnière x, y ou z, rotule, corde, ressort, fixe), \`detach this object\`. Le point de liaison est le centre de l'autre objet : une porte se relie à son montant, une lampe pendue à son crochet. En JavaScript : attach('Montant', 'charnière y'), detach().
- Voitures (physique Rapier) : \`drive gas (axis [vertical v]) steer (axis [horizontal v]) brake (0) handbrake (0)\` dans une boucle \`forever\` : quatre roues avec suspension, l'avant de la voiture regarde vers -z. \`(vehicle speed)\` en m/s.
  JavaScript : \`this.vehicle({ grip: 2.2, power: 8 })\` dans start, puis \`this.drive(gaz, direction, frein, frein_main)\` dans update, \`this.vehicleSpeed\`. L'objet doit avoir la physique activée.
- Personnages (modèle avec squelette, physique Rapier) : \`ragdoll impulse x: (0) y: (2) z: (1)\` le fait tomber, \`stand up in (0.4) seconds\` le relève. \`fade to animation [Idle] in (0.25) seconds\`, \`blend animations [Walk] and [Run] weight (0.5) in (0.25) seconds\`.
  JavaScript : \`this.ragdoll(0, 2, 1)\`, \`this.standUp(0.4)\`. C++ : \`me.ragdoll(0, 2, 1)\`, \`me.stand_up()\`, \`me.drive(gaz, direction)\`. C# : \`Me.Ragdoll(0, 2, 1)\`, \`Me.StandUp()\`, \`Me.Drive(gaz, direction)\`.
- Effets d'image (Inspecteur de la scène, Effets d'image) : halo lumineux, ombres de contact, rayons du soleil, flou de profondeur, exposition, contraste, couleurs, température, coins sombres, grain. \`set image effect [halo v] to (0.5)\`, \`turn image effects [on v]\` ; en JavaScript Maxy.image.set('halo', 0.5). Une forme peut émettre de la lumière : \`"mesh": { "emission": 5, "emissionColor": "#ff9a3c" }\`.
- Caméra : \`camera follow [myself] distance (7) height (3)\`, \`first person camera on [myself] eye height (1.6)\`, \`set camera position to x: () y: () z: ()\`,
  \`point camera at x: () y: () z: ()\`, \`set camera field of view to (60)\`, \`stop camera follow\`
- Entrées : \`(axis [horizontal v])\` et \`(axis [vertical v])\` (ZQSD, WASD, flèches, manette), \`(mouse movement [x v])\`, \`lock mouse pointer\`,
  \`unlock mouse pointer\`, \`when this object clicked\`, \`(object under mouse)\`
- Monde : \`set sky colors top [#5d9fe8] bottom [#dcecfb]\`, \`set fog from (20) to (90)\`, \`remove fog\`, \`set sun brightness to (1.6)\`,
  \`set ambient light to (0.5)\`, \`show message [Texte]\`, \`hide message\`, \`play sound file [assets/son.mp3]\`, \`stop sound files\`, \`(delta time)\`, \`print [Texte]\`
- Nature réaliste : dans l'Inspecteur de la scène, Nature > Ciel réaliste (soleil, lune, étoiles, nuages réels), l'heure, le jour/nuit qui avance et la météo (clair, nuageux, pluie, orage avec éclairs, brouillard, neige). \`set time of day to (19.5) h\`, \`(time of day)\`, \`set weather to [orage v]\`. Réglages de la scène (\`environment.nature\`) : \`cloudType\` (sorte de nuages), \`cloudAmount\` (0 à 1), \`aurora\` (0 à 2), \`rainbow\`, \`bolts\` (éclairs ramifiés), \`sound\` (sons de la nature). Eau : \`water.glow\` (plancton lumineux), \`water.tide\` (marée en mètres).
- Eau : Objet > Monde > Océan ou Lac. Dans l'Inspecteur : état de la mer (miroir, calme, petites vagues, agitée, tempête), ou réglage fin des vagues (hauteur, longueur, vitesse, direction, crêtes, rides du vent ; hauteur 0 : eau lisse comme un miroir), couleurs, écume, et la physique : flottaison des objets avec physique, éclaboussures, ronds dans l'eau. \`(water height at x: (0) z: (0))\` donne la surface, \`splash at x: (0) y: (0) z: (0) strength (1)\` fait une éclaboussure (un tir dans l'eau), \`set wave height to (2)\`, \`turn waves [off v]\`, \`leave foam trail at x: (0) z: (0) width (0.8)\` (sillage d'une planche ou d'un bateau, à répéter pendant qu'il avance). Les petites vagues sont du vrai relief 3D (grille fine autour de la caméra) et l'eau reflète le ciel, les nuages et les objets (option Reflets). En JavaScript : \`Maxy.nature.waterHeight(x, z)\` (avec \`true\` en 3e valeur : la houle seule, sans le petit clapot, utile pour la pente d'une vague), \`Maxy.terrainHeight(x, z)\` (hauteur du sol d'un terrain), \`Maxy.nature.splash(x, y, z, force)\`, \`Maxy.nature.setWeather('pluie')\`, \`Maxy.nature.setTime(21)\`, \`Maxy.nature.trail(x, z, largeur)\` (sillage), \`Maxy.nature.spray(x, y, z, dx, dz, force)\` (gerbe d'eau sur le côté dans un virage). Vent : \`Maxy.nature.setWind(vitesse, direction)\` (m/s, degrés) et \`Maxy.nature.wind()\` ({ x, z, speed, dir }, avec les rafales : à ajouter à la vitesse d'un avion). Nuages en volume : couche à partir de « Base des nuages » (380 m par défaut), on peut y entrer en avion. Arbres : Objet > Monde > Arbre (espèce, graine, hauteur), ils bougent avec le vent. Très grandes cartes : \`Maxy.nature.setOrigin(x, z)\` (la scène reste près de 0, l'eau et les nuages continuent sans saut). Forêts en JavaScript : \`Maxy.nature.tree('sapin', graine, hauteur)\` renvoie un arbre (tronc et feuillage) à placer ou à copier en InstancedMesh. Plugin « Nature » (gestionnaire de plugins) : terrain réaliste avec érosion, océan et forêt en un clic. Près d'un terrain, l'eau devient transparente et turquoise sur le sable et la vague monte sur la plage avec de l'écume.
- Terrain : Créer > Terrain. Choisis un relief (collines, montagnes, hautes montagnes, vallée, canyon, désert de mesas, dunes, plage, île, archipel, falaises, volcan ou au hasard) et clique sur « Autre » pour un nouveau paysage. Puis sculpte-le dans l'Inspecteur (Lever, Abaisser, Lisser, Aplatir). Les objets avec la physique marchent dessus. \`(terrain height at x: (0) z: (0))\` donne la hauteur du sol.
- Particules : Créer > Particules (feu, fumée, étincelles, pluie, neige, explosion, magie, poussière). \`start particles [Feu]\`, \`stop particles [Feu]\`, \`burst (30) particles from [Feu]\`,
  \`set particle rate of [Feu] to (50)\`, \`create effect [explosion v] named [Boum] at x: (0) y: (1) z: (0)\` (une explosion disparaît seule quand elle est finie ; \`sang\` laisse des taches, des coulures et une flaque, l'explosion laisse une brûlure), \`clean blood and burn marks\`
`;
const BLOCKS_2D = `
## Tuiles et lumières 2D (projets 2D)
- Carte de tuiles : Créer > Carte de tuiles (ou add_object kind "tilemap"). Une grille de tuiles d'une image (assets/Tuiles.png : 0 herbe, 1 terre,
  2 pierre, 3 brique, 4 bois, 5 sable, 6 eau, 7 glace, 8 lave, 9 métal, 10 feuillage, 11 pavés, 12 roche, 13 pics, 14 échelle, 15 caisse ; -1 = vide).
  Dans la scène : clic pour peindre, clic droit pour gommer, outil Remplir. Les colonnes et rangées commencent à 0, en haut à gauche.
  En jeu, la carte est un lutin du même nom : \`<touching [Tuiles v]?>\` marche avec toutes les tuiles.
- Blocs des tuiles : \`<touching solid tiles of [Tuiles]?>\` (seulement les tuiles pleines : pour marcher sur le sol et buter contre les murs),
  \`set tile at column (3) row (5) of [Tuiles] to (2)\`, \`(tile at column (3) row (5) of [Tuiles])\`, \`(tile at x: (0) y: (0) of [Tuiles])\`,
  \`<solid tile at x: (0) y: (0) of [Tuiles]?>\`, \`(column at x: (0) of [Tuiles])\`, \`(row at y: (0) of [Tuiles])\`,
  \`fill tiles of [Tuiles] from column (0) row (0) to column (3) row (0) with (2)\`, \`scroll tile map [Tuiles] to x: (0) y: (0)\`, \`(scroll [x v] of tile map [Tuiles])\`
- Lumières 2D : Créer > Lumière 2D (ou add_object kind "light2d"), puis Inspecteur de la scène > Lumières 2D (obscurité, couleur de l'ombre).
  Les tuiles pleines et les lutins cochés « Ombre » font de vraies ombres. Vacillement : torche ou feu.
- Blocs des lumières : \`turn 2D lights [on v]\`, \`set darkness to (80) %\`, \`set ambient light color to [#141a2e]\`,
  \`create light named [Torche] at x: (0) y: (0) radius (160) color [#ffd9a0]\`, \`delete light [Torche]\`, \`move light [Lumière] to x: (0) y: (0)\`,
  \`light [Lumière] follows [Joueur]\`, \`set light [Lumière] [radius v] to (200)\` (radius, intensity, glow, flicker), \`set light [Lumière] color to [#ffffff]\`, \`turn light [Lumière] [off v]\`
- JavaScript : \`Maxy.tiles.set("Tuiles", c, r, n)\`, \`Maxy.tiles.get("Tuiles", c, r)\`, \`Maxy.tiles.at("Tuiles", x, y)\`, \`Maxy.tiles.solidAt("Tuiles", x, y)\`,
  \`this.touchingSolidTiles("Tuiles")\`, \`Maxy.lights.create("Torche", x, y, 160, "#ffd9a0")\`, \`Maxy.lights.get("Lumière").radius = 200\`, \`Maxy.lights.enabled = true\`
- C++ : \`me.touching_solid_tiles()\`, \`tilemap("Tuiles").set(c, r, n)\` (\`tile(c, r)\`, \`tile_at(x, y)\`, \`solid_at(x, y)\`, \`fill(c1, r1, c2, r2, n)\`, \`scroll(x, y)\`),
  \`lights2d.enable()\`, \`lights2d.set_darkness(0.8f)\`, \`create_light2d("Torche", x, y, 160, "#ffd9a0").set_flicker(0.3f)\`, \`light2d("Lumière").set_radius(200)\` (\`set_position\`, \`set_color\`, \`follow\`, \`set_visible\`, \`remove\`)
- C# : \`Me.TouchingSolidTiles()\`, \`Tilemap("Tuiles").Set(c, r, n)\` (\`Tile\`, \`TileAt\`, \`SolidAt\`, \`Fill\`, \`Scroll\`),
  \`Lights2D.Enabled = true\`, \`Lights2D.Darkness = 0.8f\`, \`CreateLight2D("Torche", x, y, 160, "#ffd9a0").Flicker = 0.3f\`, \`Light2D("Lumière").Radius = 200\` (\`SetPosition\`, \`SetColor\`, \`Follow\`, \`Visible\`, \`Remove\`)
`;

const BLOCKS_4 = `
## Cinématiques, dialogues, quêtes et sauvegardes (tous les projets)
- Cinématique : onglet Cinématique, en bas (caméra, objets, sons, textes, fondus, animations, messages). Fichier \`assets/cinematiques/<nom>.cine\`, en JSON :
  \`{"format":"maxy-cine","version":1,"duration":6,"bars":true,"skip":true,"lock":true,"blendIn":0,"blendOut":1,"tracks":[...]}\`. Pistes :
  \`{"type":"camera","look":"Joueur","keys":[{"t":0,"p":[8,3,9],"q":[0,0,0,1],"fov":50}]}\` (3D ; en 2D : \`x\`, \`y\`, \`zoom\`), \`{"type":"objet","name":"Porte","keys":[{"t":1,"rotation":[0,90,0]}]}\`,
  \`{"type":"texte","items":[{"t":1,"d":2.5,"text":"Chapitre 1","style":"titre"}]}\` (titre, sous-titre, bas), \`{"type":"son","items":[{"t":0,"file":"assets/sons/vent.ogg","volume":1}]}\`,
  \`{"type":"fondu","color":"#000000","keys":[{"t":0,"v":1},{"t":1,"v":0}]}\`, \`{"type":"anim","name":"Garde","items":[{"t":0,"clip":"Walk"}]}\`, \`{"type":"message","items":[{"t":5.5,"name":"fini"}]}\`.
  \`"ease"\` d'une clé : fluide, lineaire, douce, depart, arrivee ou coupe. Blocs : \`play cinematic [Intro]\`, \`stop cinematic\`, \`<cinematic playing?>\` ; le message est reçu par \`when I receive [fini v]\`, même si le joueur passe la scène.
- Dialogue : Créer > Dialogue, puis double-clic pour ouvrir l'éditeur (répliques, choix, conditions, quêtes). Fichier \`assets/dialogues/<nom>.dialogue\`. Dans une réplique, \`{variable}\` affiche une variable du jeu.
  Blocs : \`start dialogue [Accueil]\`, \`next dialogue line\`, \`choose dialogue option (0)\`, \`stop dialogue\`, \`<dialogue active?>\`, \`(quest state [Trésor])\`, \`set quest [Trésor] to [active]\`
- Sauvegardes à emplacements : \`save (100) to slot [A] version (1)\`, \`(load slot [A] version (0))\`, \`(version of slot [A])\`, \`delete slot [A]\`
- JavaScript : \`Maxy.playCine("Intro")\`, \`Maxy.cinePlaying()\`, \`Maxy.startDialogue("Accueil")\`, \`Maxy.dialogueActive()\`, \`Maxy.quest("Trésor")\`, \`Maxy.setQuest("Trésor", "active")\`, \`Maxy.saveSlot("A", {...}, 1)\`, \`Maxy.loadSlot("A")\`
- Rattle et C++ : \`play_cine("Intro")\`, \`start_dialogue("Accueil")\`, \`quest("Trésor")\`, \`save_slot("A", "texte", 1)\`, \`load_slot("A", 0)\`. C# : \`PlayCine\`, \`StartDialogue\`, \`Quest\`, \`SaveSlot\`, \`LoadSlot\`.
`;

const BLOCKS_UI = `
## Blocs Interface (projets Application)
- \`add title [id] text [Mon application]\`, \`add label [id] text [Bonjour]\`, \`add button [id] text [OK]\`, \`add text field [id] hint [Ton prénom]\`, \`add image [id] from [assets/logo.png]\`
- \`when button [ok] clicked\`, \`set text of [id] to [..]\`, \`(text of [id])\`, \`set [color v] of [id] to [#4c97ff]\`
- \`remove element [id]\`, \`clear interface\`, \`arrange elements in [row v]\`, \`set app background to [#f4f1ff]\`, \`show notification [Enregistré]\`
`;

/** Fonctions offertes aux scripts Rattle, lues dans le traducteur : le guide ne peut pas oublier une fonction. */
const rattleApi = () => new Function(require('fs').readFileSync(require('path').join(__dirname, 'renderer', 'rattle.js'), 'utf8').replace(/^export (const|function|class) /gm, '$1 ') + '\nreturn rattleApi();')();
/** Consignes lues automatiquement par Claude Code et les autres assistants qui ouvrent le dossier du projet. */
const assistant = () => `# Consignes pour un assistant IA

Ce dossier est un projet de jeu MaxyEngine. Lis MAXYCODE.md avant d'écrire du code : c'est le guide complet du moteur.

- Langage conseillé : Rattle (scripts/*.rt), dont les erreurs sont renvoyées avec leur ligne avant le lancement.
- Si le serveur MCP « maxyengine » est disponible : create_script, check_script jusqu'à zéro erreur, run_game pour lire la console, screenshot pour voir le résultat.
- Les scènes (scenes/*.scene) sont du JSON : préfère add_object et update_object à une modification à la main.
- Les fichiers modifiés sont rechargés tout seuls dans MaxyEngine.
`;
function guide(type) {
  const api = rattleApi(), cpp = require('./compilers/cpp.js').cppApi(), cs = require('./compilers/csharp.js').csApi();
  return `# Projet MaxyEngine 4.0 (${type === '3d' ? '3D' : type === 'app' ? 'Application' : '2D'})

Ce dossier est un projet **MaxyEngine** : des blocs Scratch écrits en texte, dans un moteur de jeu.

## Structure
- \`project.maxycode\` : configuration du projet (JSON)
- \`scenes/Main.scene\` : les objets de la scène (position, couleur, script...)
- \`scripts/<Nom>.mc\` : le code d'un objet. Plusieurs objets peuvent partager le même script.
- \`assets/\` : modèles 3D (.glb, .gltf, .obj, .fbx, .stl, .ply, .dae), images et sons importés

MaxyEngine surveille ce dossier : une modification faite par un autre outil (éditeur, assistant IA) est rechargée automatiquement.
Pour partager le projet, utilise Fichier > Exporter : tout le dossier devient un seul fichier \`.maxycode\`.

## Syntaxe
- Un bloc par ligne. Un script commence par un bloc chapeau, par exemple \`when app run\` (le drapeau vert de Scratch). Scripts séparés par une ligne vide.
- Entrées : \`(10)\` nombre, \`[bonjour]\` texte, \`[score v]\` menu, \`<...>\` condition, \`(x position)\` reporter.
- Blocs C (\`forever\`, \`repeat\`, \`if\`, \`repeat until\`, \`if/else\`) : indenter de 4 espaces et fermer avec \`end\`.
- Variables créées automatiquement par \`set [nom v] to (..)\`. Une variable créée dans le script du monde est partagée par tous les objets.
- Blocs personnalisés : \`define sauter (hauteur)\` puis \`sauter (10)\`. \`define!\` = sans rafraîchissement d'écran.
- Fonctions qui renvoient une valeur (MaxyCode) : dans un \`define\`, \`return (valeur)\` renvoie un résultat. On appelle la fonction dans une expression : \`set [aire v] to (carre (5))\`, \`say (salut [Maxy])\`, \`if <(fib (6)) = (8)> then\`. La récursion marche (une fonction peut s'appeler elle-même). Une fonction qui renvoie une valeur s'exécute d'un coup : pas de \`wait\` dedans, et pas d'appel dans \`repeat until\` ou \`wait until\` (range d'abord le résultat dans une variable). Une fonction n'existe que dans le script où elle est définie.
  Exemple : \`define carre (n)\` puis, à la ligne suivante, \`return ((n) * (n))\`. Une condition renvoie 1 (vrai) ou 0 (faux) : \`if <(est pair (4)) = (1)> then\`.
- Modules (MaxyCode) : \`import [scripts/outils.mc]\`, en haut d'un script, ajoute les fonctions (\`define\`) d'un autre script du projet ; ses \`when\` sont ignorés. Une fonction déjà définie dans le script est gardée. Un module peut en importer un autre.
- Jeu en ligne (discussion, multijoueur), avec le compte en ligne du joueur : \`join room [general]\` entre dans un salon (même nom = même salon pour tous les joueurs du jeu), \`send [Salut !] to room [general]\` envoie un message gardé (100 derniers), \`send instant [x:10] to room [general]\` envoie un message non gardé (positions), \`when message received in room [general]\` se lance à chaque message, avec \`(last message)\`, \`(last message author)\`, \`(last message author id)\` et \`<last message instant?>\`. Aussi \`(my player name)\`, \`(my player id)\`, \`(players in room [general])\`, \`<connected to room [general]?>\`, \`(new private room code)\` (salon privé à partager) et \`leave room [general]\`. En JavaScript : \`const salon = await Maxy.net.join('general')\`, \`salon.on('message', m => ...)\`, \`salon.send(texte)\`, \`salon.live(données)\`. Limites : 2 000 caractères par message, 8 messages gardés toutes les 10 secondes, 40 messages instantanés par seconde ; les gros mots sont masqués. Le jeu en ligne marche dans MaxyEngine (compte MaxyGame connecté) et sur MaxyGame, pas encore dans les applications exportées.
- Scènes (niveaux) : Fichier > Nouvelle scène crée un niveau (scenes/Niveau 2.scene). En jeu, \`go to scene [Niveau 2]\` charge cette scène ; \`(scene name)\` donne le nom de la scène en cours. Les variables de la Scène (score, vies…) gardent leur valeur d'un niveau à l'autre : ne les remets à zéro que dans la scène de départ (Fichier > Définir comme scène de départ).
- Prefabs : clic droit sur un objet > Créer un prefab (assets/prefabs/Nom.prefab, avec ses enfants et son script). Double-clique sur le prefab, ou glisse-le dans la scène, pour en placer une instance. Dans l'Inspecteur : Appliquer au prefab, puis Mettre à jour les instances.
- Interface (tous les projets) : onglet Interface. Ajoute textes, boutons, images, barres et panneaux par-dessus le jeu ; le nom de l'élément sert dans les blocs : \`set text of [Score] to (join [Score : ] (score))\`, \`when button [Jouer] clicked\`, \`set bar [Vie] to (50) %\`, \`set image of [Icone] to [assets/coeur.png]\`, \`show element [Menu]\`, \`hide element [Menu]\`.
- Animation : onglet Animation en bas. Sélectionne un objet, « Nouveau clip », place le curseur du temps, déplace l'objet puis « Image clé » (K). Le clip (assets/animations/Nom.anim) joue au démarrage si l'objet a le composant Animation. Blocs : \`play clip [Porte]\`, \`play clip [Porte] once\`, \`stop clip\`, \`<clip playing?>\`.
- Débogueur : clique dans la marge d'un script (à gauche des numéros de ligne) pour poser un point d'arrêt, puis lance avec Déboguer (F5). Le jeu s'arrête sur cette ligne : l'onglet Débogueur montre les variables (double-clic pour changer une valeur) et les lignes les plus exécutées. F10 passe à la ligne suivante, F8 continue.
- Bibliothèque standard : \`import [maths]\` donne \`(max (a) (b))\`, \`(min (a) (b))\`, \`(borne (x) (bas) (haut))\`, \`(distance (x1) (y1) (x2) (y2))\`, \`(interpoler (a) (b) (t))\`, \`(signe (x))\`, \`(arrondir (x) (chiffres))\`, \`(pourcentage (part) (total))\`. \`import [texte]\` donne \`(repeter [ab] (3))\`, \`(inverser [texte])\`. \`import [hasard]\` donne \`(pile ou face)\` (0 ou 1) et \`(chance (30))\` (1 dans 30 % des cas).
- Moments de vie, les mêmes dans tous les langages : \`when physics step\` (60 fois par seconde de jeu, sur tous les ordinateurs), \`when this object collides with [anything]\` (une fois par contact ; \`(object hit)\` donne le nom de l'autre), \`when this object is deleted\` (projets 3D). En JavaScript : fixedUpdate, onCollision, onDestroy ; en Python et Rattle : fixed_update, on_collision, on_destroy.
- Boucle sans fin : dans l'éditeur, un script qui bloque le jeu plus de 5 secondes est arrêté, avec sa ligne dans la console. Les autres continuent.
- Commentaires : \`// comme ceci\`
${type === '3d' ? BLOCKS_3D : type === 'app' ? BLOCKS_UI : BLOCKS_2D}${BLOCKS_4}
## JavaScript (le langage rapide)
Comme Blueprint et C++ dans Unreal : MaxyCode pour aller vite, JavaScript pour la puissance. À la création d'un script, choisis « JavaScript » : le fichier \`scripts/Nom.js\` s'exécute tel quel dans le moteur, sans traduction. Fichier > Ouvrir dans VS Code (ou VS Code Insiders, Visual Studio 2022) ouvre le projet avec l'autocomplétion (\`types/maxy.d.ts\`) ; ce que tu enregistres là-bas revient tout seul dans MaxyEngine.
\`\`\`js
export default class Joueur extends Maxy.Script {
  start() { this.speed = 240; }            // une fois, au lancement
  update(dt) {                             // à chaque image (dt en secondes)
    this.x += Maxy.axis('horizontal') * this.speed * dt;
    if (Maxy.keyPressed('Space')) Maxy.send('saut');
    Maxy.ui('Score').text = 'Score : ' + Maxy.vars.score;
  }
  onClick() { this.say('Bonjour !', 1.5); }
  onMessage(message, data) { }             // messages de Maxy.send() et de MaxyCode (broadcast)
  fixedUpdate(dt) { }                      // 60 fois par seconde de jeu, sur tous les ordinateurs : idéal pour la physique
  onCollision(other) { this.log('touche', other.name); }   // au moment où l'objet en touche un autre
  onDestroy() { }                          // l'objet est supprimé, ou le jeu s'arrête
}
\`\`\`
- Objet : \`this.x\`, \`this.y\`, \`this.direction\`, \`this.size\`, \`this.costume\`, \`this.move()\`, \`this.say()\`, \`this.touching('Mur')\` ; en 3D \`this.position\`, \`this.rotation\`, \`this.moveForward()\`, \`this.rotate(x, y, z)\`, \`this.jump()\`, \`this.velocity\`, \`this.onGround\`, \`this.playAnimation()\`.
- Monde : \`Maxy.vars\` (variables de la Scène, partagées avec MaxyCode), \`Maxy.key('ArrowUp')\`, \`Maxy.axis('vertical')\`, \`Maxy.mouse\`, \`Maxy.find('Ennemi')\`, \`Maxy.send('message', données)\`, \`Maxy.ui('Vie').value = 50\`, \`Maxy.goToScene('Niveau 2')\`, \`Maxy.random(1, 6)\`, \`await Maxy.wait(1)\`, \`Maxy.log()\`, \`Maxy.THREE\` (3D).
- Pour lire en MaxyCode une variable créée par JavaScript, crée-la d'abord dans MaxyCode avec \`set [nom v] to (0)\`.

## Rattle (types et contrats vérifiés, conseillé pour créer avec une IA)
Le langage d'Anthropic, proche de Rust (https://github.com/anthropics/rattle). Fichier \`scripts/Nom.rt\`. Le moteur lit un sous-ensemble du « dialecte Rust » et le traduit lui-même, donc le script marche sur toutes les plateformes.
Ce que le moteur vérifie : les types, les noms, les cas oubliés d'un match, avant le lancement ; les contrats, les indices, les divisions par zéro et les débordements, pendant le jeu. Ce ne sont pas des preuves mathématiques : elles demandent le vrai compilateur Rattle (Linux). Le moteur ne contrôle pas non plus les emprunts : deux \`&mut\` sur la même valeur ne sont pas signalés.
\`\`\`rust
#![dialect(Rust)]
use maxy::*;

#[derive(Clone, Copy, PartialEq)]
enum Etat { Repos, Course(f32) }

pub struct Joueur { etat: Etat, vie: i32 }

impl Joueur {
    fn blesse(&mut self, degats: i32)
        requires { 0 ≤ degats }
        ensures { self.new.vie ≤ self.old.vie }
    { self.vie = (self.vie - degats).max(0); }
}

impl Script for Joueur {
    fn new() -> Self { Joueur { etat: Etat::Repos, vie: 100 } }          // obligatoire
    fn start(&mut self, me: &mut Object) { ui_text("Vie", "100"); }       // une fois
    fn update(&mut self, me: &mut Object, dt: f32) {                      // à chaque image
        let v = axis("vertical");
        self.etat = if v == 0.0 { Etat::Repos } else { Etat::Course(v * 5.0) };
        match self.etat {
            Etat::Repos => {}
            Etat::Course(vitesse) => ${type === '3d' ? 'me.move_forward(vitesse * dt)' : 'me.y += vitesse * 40.0 * dt'},
        }
        if me.touching("Ennemi") { self.blesse(1); ui_bar("Vie", self.vie as f32); }
    }
    fn on_click(&mut self, me: &mut Object) { println!("clic sur {}", me.name()); }
    fn on_message(&mut self, me: &mut Object, message: &str) { if message == "soin" { self.vie = 100; } }
}
\`\`\`
- Un fichier contient une seule struct reliée au jeu par \`impl Script for …\`. \`me\` est l'objet qui porte le script. Nombres à virgule : \`5.0\`, jamais \`5\`. Conversions : \`x as f32\`, \`x as usize\`.
- Disponible : struct, enum, impl, trait, générique, match, if let, let else, \`?\`, boucles étiquetées, fermetures, Option, Result, Vec, HashMap, HashSet, String, itérateurs, \`format!\`, \`println!\`, \`assert!\`, \`matches!\`. Absent : unsafe, async, modules, threads, Rc, RefCell, fichiers.
- Contrats : \`requires { … }\` (avant), \`ensures { … }\` (après, avec \`result\`, \`self.old\`, \`self.new\`), \`ghost nom: { … }\` dans une struct (toujours vrai). Symboles : \`≡ ≢ ≤ ≥ × ⊎\` (égal, différent, et, ou) ; dans l'éditeur, tape \`\\le\`, \`\\ge\`, \`\\eq\`.
- Méthode conseillée à une IA : écris le script avec \`create_script\` (language: rattle), corrige les erreurs renvoyées jusqu'à zéro avec \`check_script\`, puis \`run_game\` et \`screenshot\`.
- Fonctions de \`maxy\` : ${api.functions.map(f => '\`' + f.sig + '\`').join(', ')}.
- Champs de \`me\` : ${api.fields.map(f => '\`' + f.name + ': ' + f.type + '\`').join(', ')} (\`z\` en 3D ; \`direction\` et \`size\` en 2D).
- Méthodes de \`me\` et des objets trouvés par \`find("Nom")\` : ${api.methods.map(f => '\`' + f.sig.replace('&mut self, ', '').replace('&mut self', '') + '\`').join(', ')}.

## C++ (compilé, pour les calculs lourds à virgule)
Fichier \`scripts/Nom.cpp\`, C++20. Compilé en WebAssembly par Clang (27 Mo, installé à la demande), donc le même script marche dans tous les exports. Un jeu exporté ne contient que le résultat compilé.
\`\`\`cpp
#include <maxy.hpp>
using namespace maxy;

class Joueur : public Script {
  float vitesse = 5;
  List<Text> sac;
  void start() override { log("Bonjour ", me.name()); vars["score"] = 0; }
  void update(float dt) override {
    ${type === '3d' ? 'me.move(axis("horizontal") * vitesse * dt, 0, -axis("vertical") * vitesse * dt);' : 'me.x += axis("horizontal") * vitesse * 40 * dt;'}
    if (me.touching("Ennemi")) ui("Vie").set_value(50);
  }
  void on_collision(Object autre) override { sac.add(autre.name()); vars["score"] += 1; }
  void on_message(Text message) override { if (message == "soin") send("soigne"); }
};
MAXY_SCRIPT(Joueur)
\`\`\`
- \`MAXY_SCRIPT(NomDeLaClasse)\` à la fin du fichier est obligatoire. Méthodes possibles : \`start()\`, \`update(float dt)\`, \`fixed_update(float dt)\`, \`on_collision(Object autre)\`, \`on_message(Text message)\`, \`on_click()\`, \`on_destroy()\`, toujours avec \`override\`.
- \`Text\` et \`List<T>\` (\`add\`, \`remove_at\`, \`clear\`, \`size\`, \`[i]\` vérifié) sont fournis. \`#include <vector>\` et le reste de la bibliothèque standard marchent, mais la compilation est bien plus longue. Absent : exceptions (\`try\`, \`throw\`), threads, fichiers, réseau.
- Autres fichiers : \`#include "outils.hpp"\`, à côté du script. Un objet introuvable se teste avec \`if (Object o = find("Porte"))\`.
- Fonctions : ${cpp.functions.map(f => '\`' + f.sig + '\`').join(', ')}. Variables de la Scène : \`vars["score"] += 1\`, texte avec \`vars["nom"].str()\`. Interface : \`ui("Nom").set_text(…)\`, \`.set_value(50)\`, \`.show()\`, \`.hide()\`.
- \`me\` et les objets trouvés : \`x\`, \`y\`, \`z\`, ${cpp.methods.map(f => '\`' + f.sig + '\`').join(', ')}.
- Marcher, voir, attacher (3D) : \`me.walk_to("Joueur", 5)\`, \`me.walking()\`, \`me.can_see("Joueur", 20)\`, \`me.attach("Crochet", Joint::Rope)\` (\`Joint::Fixed\`, \`Ball\`, \`Rope\`, \`Spring\`, \`HingeX\`, \`HingeY\`, \`HingeZ\` ; physique Rapier).
- Quand s'en servir : de longs calculs sur des nombres à virgule rangés dans des tableaux (foules, particules, simulation), mesurés ici 2,6 fois plus rapides qu'en JavaScript. Sur des entiers, c'est pareil. Un script qui fait surtout bouger des objets va plus vite en JavaScript : chaque appel au moteur coûte environ 1,4 fois plus cher en C++.
- Une faute, un accès mémoire interdit ou une boucle sans fin arrête seulement ce script, avec la ligne dans la console.

## C# (.NET, la même forme que dans Unity)
Fichier \`scripts/Nom.cs\`. .NET et le compilateur de Microsoft (47 Mo) sont installés à la demande. Un jeu exporté contient la bibliothèque compilée et les parties utiles de .NET (environ 9 Mo), jamais les sources.
\`\`\`csharp
using Maxy;

public class Joueur : Script
{
    float vitesse = 5;
    readonly List<string> sac = new();

    public override void Start() { Log("Bonjour ", Me.Name); Vars["score"] = 0; }
    public override void Update(float dt)
    {
        ${type === '3d' ? 'Me.Move(Axis("horizontal") * vitesse * dt, 0, -Axis("vertical") * vitesse * dt);' : 'Me.X += Axis("horizontal") * vitesse * 40 * dt;'}
        if (Me.Touching("Ennemi")) Ui("Vie").SetValue(50);
    }
    public override void OnCollision(GameObject autre) { sac.Add(autre.Name); Vars["score"] += 1; }
    public override void OnMessage(string message) { if (message == "soin") Send("soigne"); }
}
\`\`\`
- Méthodes possibles, toujours avec \`public override void\` : \`Start()\`, \`Update(float dt)\`, \`FixedUpdate(float dt)\`, \`OnCollision(GameObject autre)\`, \`OnMessage(string message)\`, \`OnClick()\`, \`OnDestroy()\`. La classe attachée à l'objet est celle qui porte le nom du fichier, sinon la première qui hérite de \`Script\`.
- Tous les \`.cs\` de \`scripts/\` forment une seule bibliothèque : une classe d'un fichier sert dans les autres, sans rien importer. Une faute dans un fichier n'arrête que lui et ceux qui en ont besoin.
- \`Find("Porte")\` renvoie \`null\` si l'objet n'existe pas : \`if (Find("Porte") is GameObject porte)\`. Pour arrêter le script : \`throw new Exception("message")\`. Pour attendre : \`await Task.Delay(500)\` dans une méthode \`async void\` (avec \`using System.Threading.Tasks;\`).
- Fonctions : ${cs.functions.map(f => '\`' + f.sig + '\`').join(', ')}. Interface : \`Ui("Nom").SetText(…)\`, \`.SetValue(50)\`, \`.Show()\`, \`.Hide()\`.
- \`Me\` et les objets trouvés : ${cs.methods.map(f => '\`' + f.sig + '\`').join(', ')}.
- Marcher, voir, attacher (3D) : \`Me.WalkTo("Joueur", 5)\`, \`Me.Walking\`, \`Me.CanSee("Joueur", 20)\`, \`Me.Attach("Crochet", Joint.Rope)\` (\`Joint.Fixed\`, \`Ball\`, \`Rope\`, \`Spring\`, \`HingeX\`, \`HingeY\`, \`HingeZ\` ; physique Rapier).
- Absent : threads, fichiers, code \`unsafe\`, et les API de Unity (\`MonoBehaviour\`, \`transform\`, \`Input\`). Un script Unity doit être adapté.
- Vitesse : le C# est interprété. Mesuré ici, un long calcul prend 2 à 5 fois le temps de JavaScript, et chaque appel au moteur environ 12 fois. Pour quelques dizaines d'objets, ça ne se voit pas ; pour des milliers, prends JavaScript, ou C++ pour les calculs.
- Sur iPhone, un jeu avec du C# demande iOS 16.4 au minimum.

## Exemple
\`\`\`
when app run
forever
    if <key (right arrow v) pressed?> then
        change x by (5)
    end
end
\`\`\`
`;
}

module.exports = { build, legacyScene, guide, assistant, SVG };
