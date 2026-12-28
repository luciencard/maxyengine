// Studio son de MaxyEngine : composer des musiques (pistes, piano roll, instruments du monde entier) et fabriquer
// des effets sonores (pièce, saut, laser, explosion…). Tout est synthétisé (aucun échantillon enregistré) :
// cordes pincées par Karplus-Strong, cloches et lames par FM, vents et cordes frottées par synthèse soustractive,
// percussions par modes de vibration. Les sons sont enregistrés en WAV dans assets/sons du projet.
import { SR, SONS, FAMILLES_SONS, REGLAGES, LIEUX_NOMS, fabrique, wav } from './sound-fx.js';
import { SCALES, STYLES, LIEUX_MUSIQUE, ORCHESTRE, compose, table, maitrise, piano, percussion } from './sound-music.js';
export { SCALES, STYLES, compose };

// ---------------------------------------------------------------- instruments
// model : pluck (corde pincée), fm (cloche, lame, piano électrique), sub (soustractif : vents, cordes frottées, cuivres, orgue),
// drum (percussion), voice (chœur, formants)
const I = (id, name, family, region, model, p = {}) => ({ id, name, family, region, model, p });
export const INSTRUMENTS = [
  // claviers
  I('piano', 'Piano', 'Claviers', 'Monde', 'piano', {}),
  I('epiano', 'Piano électrique', 'Claviers', 'Monde', 'fm', { ratio: 1, index: 2.2, decay: 1.4, bright: 0.4, tine: 14 }),
  I('clavecin', 'Clavecin', 'Claviers', 'Europe', 'pluck', { damp: 0.995, bright: 0.9, decay: 1.2 }),
  I('orgue', 'Orgue', 'Claviers', 'Europe', 'sub', { wave: 'organ', attack: 0.01, release: 0.08, cutoff: 5000 }),
  I('orgue-eglise', "Orgue d'église", 'Claviers', 'Europe', 'sub', { wave: 'organ2', attack: 0.06, release: 0.4, cutoff: 6000, reverb: 0.5 }),
  I('accordeon', 'Accordéon', 'Claviers', 'Europe', 'sub', { wave: 'saw', detune: 9, attack: 0.04, release: 0.1, cutoff: 2600, vib: 0.002 }),
  I('celesta', 'Célesta', 'Claviers', 'Europe', 'fm', { ratio: 4, index: 0.6, decay: 1.4, bright: 0.8 }),
  I('boite', 'Boîte à musique', 'Claviers', 'Europe', 'fm', { ratio: 5.1, index: 0.5, decay: 1.8, bright: 0.7, octave: 1 }),
  I('synthe-lead', 'Synthé lead', 'Synthés', 'Électronique', 'sub', { wave: 'square', attack: 0.005, release: 0.12, cutoff: 3200, q: 4, vib: 0.004 }),
  I('synthe-basse', 'Synthé basse', 'Synthés', 'Électronique', 'sub', { wave: 'saw', attack: 0.004, release: 0.08, cutoff: 900, q: 8, fenv: 2500 }),
  I('synthe-nappe', 'Nappe (pad)', 'Synthés', 'Électronique', 'sub', { wave: 'saw', detune: 12, attack: 0.6, release: 1.2, cutoff: 1800, reverb: 0.5 }),
  I('chiptune', 'Chiptune 8-bit', 'Synthés', 'Électronique', 'sub', { wave: 'square', attack: 0.001, release: 0.03, cutoff: 12000 }),
  I('synthe-pluck', 'Synthé pluck', 'Synthés', 'Électronique', 'sub', { wave: 'saw', attack: 0.002, release: 0.2, cutoff: 600, q: 6, fenv: 5000, decay: 0.25 }),
  // cordes pincées
  I('guitare', 'Guitare classique', 'Cordes pincées', 'Europe', 'pluck', { damp: 0.996, bright: 0.5, decay: 2.2 }),
  I('guitare-folk', 'Guitare folk', 'Cordes pincées', 'Amériques', 'pluck', { damp: 0.997, bright: 0.8, decay: 2.5 }),
  I('guitare-elec', 'Guitare électrique', 'Cordes pincées', 'Amériques', 'pluck', { damp: 0.998, bright: 0.7, decay: 3, drive: 0.6 }),
  I('guitare-sat', 'Guitare saturée', 'Cordes pincées', 'Amériques', 'pluck', { damp: 0.999, bright: 0.8, decay: 3, drive: 3 }),
  I('basse', 'Basse électrique', 'Cordes pincées', 'Amériques', 'pluck', { damp: 0.997, bright: 0.25, decay: 2, octave: -1 }),
  I('contrebasse', 'Contrebasse (pizz.)', 'Cordes pincées', 'Europe', 'pluck', { damp: 0.993, bright: 0.2, decay: 1.4, octave: -1 }),
  I('luth', 'Luth', 'Cordes pincées', 'Europe', 'pluck', { damp: 0.9945, bright: 0.5, decay: 1.6, double: 4 }),
  I('harpe', 'Harpe', 'Cordes pincées', 'Europe', 'pluck', { damp: 0.998, bright: 0.45, decay: 3.5, reverb: 0.3 }),
  I('banjo', 'Banjo', 'Cordes pincées', 'Amériques', 'pluck', { damp: 0.99, bright: 1, decay: 1, twang: 0.4 }),
  I('mandoline', 'Mandoline', 'Cordes pincées', 'Europe', 'pluck', { damp: 0.993, bright: 0.85, decay: 1.2, double: 6 }),
  I('ukulele', 'Ukulélé', 'Cordes pincées', 'Océanie', 'pluck', { damp: 0.992, bright: 0.65, decay: 1.2 }),
  I('oud', 'Oud', 'Cordes pincées', 'Moyen-Orient', 'pluck', { damp: 0.994, bright: 0.45, decay: 1.6, double: 3 }),
  I('bouzouki', 'Bouzouki', 'Cordes pincées', 'Europe', 'pluck', { damp: 0.995, bright: 0.9, decay: 1.8, double: 5 }),
  I('saz', 'Saz (bağlama)', 'Cordes pincées', 'Moyen-Orient', 'pluck', { damp: 0.995, bright: 0.85, decay: 1.6, buzz: 0.2 }),
  I('sitar', 'Sitar', 'Cordes pincées', 'Asie du Sud', 'pluck', { damp: 0.998, bright: 0.9, decay: 3.5, buzz: 0.6 }),
  I('veena', 'Veena', 'Cordes pincées', 'Asie du Sud', 'pluck', { damp: 0.998, bright: 0.6, decay: 3, buzz: 0.35 }),
  I('koto', 'Koto', 'Cordes pincées', 'Asie de l\'Est', 'pluck', { damp: 0.997, bright: 0.7, decay: 2.6 }),
  I('shamisen', 'Shamisen', 'Cordes pincées', 'Asie de l\'Est', 'pluck', { damp: 0.99, bright: 1, decay: 0.9, buzz: 0.3, twang: 0.3 }),
  I('guzheng', 'Guzheng', 'Cordes pincées', 'Asie de l\'Est', 'pluck', { damp: 0.998, bright: 0.65, decay: 3.2, bend: 0.3 }),
  I('pipa', 'Pipa', 'Cordes pincées', 'Asie de l\'Est', 'pluck', { damp: 0.993, bright: 0.85, decay: 1.4 }),
  I('kora', 'Kora', 'Cordes pincées', 'Afrique', 'pluck', { damp: 0.997, bright: 0.55, decay: 2.6, reverb: 0.2 }),
  I('ngoni', 'Ngoni', 'Cordes pincées', 'Afrique', 'pluck', { damp: 0.993, bright: 0.75, decay: 1.4, buzz: 0.25 }),
  I('charango', 'Charango', 'Cordes pincées', 'Amériques', 'pluck', { damp: 0.991, bright: 0.9, decay: 1.1, double: 4 }),
  I('balalaika', 'Balalaïka', 'Cordes pincées', 'Europe', 'pluck', { damp: 0.99, bright: 0.85, decay: 1 }),
  I('kalimba', 'Kalimba (mbira)', 'Lames et cloches', 'Afrique', 'fm', { ratio: 5.4, index: 0.7, decay: 1.2, bright: 0.5 }),
  // cordes frottées
  I('violon', 'Violon', 'Cordes frottées', 'Europe', 'sub', { wave: 'saw', attack: 0.08, release: 0.25, cutoff: 3800, vib: 0.006, bow: 1 }),
  I('alto', 'Alto', 'Cordes frottées', 'Europe', 'sub', { wave: 'saw', attack: 0.09, release: 0.3, cutoff: 2800, vib: 0.005, bow: 1 }),
  I('violoncelle', 'Violoncelle', 'Cordes frottées', 'Europe', 'sub', { wave: 'saw', attack: 0.1, release: 0.35, cutoff: 2000, vib: 0.005, bow: 1, octave: -1 }),
  I('cordes', 'Ensemble de cordes', 'Cordes frottées', 'Europe', 'sub', { wave: 'saw', detune: 10, attack: 0.25, release: 0.6, cutoff: 3000, vib: 0.004, reverb: 0.4 }),
  I('erhu', 'Erhu', 'Cordes frottées', 'Asie de l\'Est', 'sub', { wave: 'saw', attack: 0.07, release: 0.25, cutoff: 3200, q: 3, vib: 0.012, bow: 1 }),
  I('sarangi', 'Sarangi', 'Cordes frottées', 'Asie du Sud', 'sub', { wave: 'saw', attack: 0.08, release: 0.3, cutoff: 2600, q: 4, vib: 0.01, bow: 1 }),
  I('kamancheh', 'Kamânche', 'Cordes frottées', 'Moyen-Orient', 'sub', { wave: 'saw', attack: 0.07, release: 0.3, cutoff: 3000, q: 3, vib: 0.009, bow: 1 }),
  I('morin-khuur', 'Morin khuur', 'Cordes frottées', 'Asie centrale', 'sub', { wave: 'saw', attack: 0.12, release: 0.4, cutoff: 1800, vib: 0.006, bow: 1, octave: -1 }),
  I('vielle', 'Vielle à roue', 'Cordes frottées', 'Europe', 'sub', { wave: 'saw', attack: 0.05, release: 0.2, cutoff: 2400, q: 5, drone: true }),
  // vents
  I('flute', 'Flûte traversière', 'Vents', 'Europe', 'sub', { wave: 'sine', attack: 0.06, release: 0.15, cutoff: 6000, vib: 0.004, breath: 0.25 }),
  I('piccolo', 'Piccolo', 'Vents', 'Europe', 'sub', { wave: 'sine', attack: 0.04, release: 0.1, cutoff: 8000, vib: 0.004, breath: 0.2, octave: 1 }),
  I('flute-pan', 'Flûte de Pan', 'Vents', 'Amériques', 'sub', { wave: 'sine', attack: 0.05, release: 0.2, cutoff: 5000, breath: 0.45 }),
  I('ney', 'Ney', 'Vents', 'Moyen-Orient', 'sub', { wave: 'sine', attack: 0.09, release: 0.25, cutoff: 4000, vib: 0.006, breath: 0.6 }),
  I('shakuhachi', 'Shakuhachi', 'Vents', 'Asie de l\'Est', 'sub', { wave: 'sine', attack: 0.1, release: 0.3, cutoff: 4500, vib: 0.008, breath: 0.7 }),
  I('dizi', 'Dizi', 'Vents', 'Asie de l\'Est', 'sub', { wave: 'triangle', attack: 0.04, release: 0.15, cutoff: 7000, vib: 0.007, breath: 0.3, buzz: 0.15 }),
  I('bansuri', 'Bansuri', 'Vents', 'Asie du Sud', 'sub', { wave: 'sine', attack: 0.07, release: 0.25, cutoff: 5000, vib: 0.008, breath: 0.4 }),
  I('ocarina', 'Ocarina', 'Vents', 'Amériques', 'sub', { wave: 'sine', attack: 0.03, release: 0.12, cutoff: 3000, breath: 0.15 }),
  I('flute-bec', 'Flûte à bec', 'Vents', 'Europe', 'sub', { wave: 'triangle', attack: 0.03, release: 0.1, cutoff: 4000, breath: 0.15 }),
  I('clarinette', 'Clarinette', 'Vents', 'Europe', 'sub', { wave: 'square', attack: 0.04, release: 0.12, cutoff: 2400, q: 2, vib: 0.003 }),
  I('hautbois', 'Hautbois', 'Vents', 'Europe', 'sub', { wave: 'saw', attack: 0.04, release: 0.12, cutoff: 2600, q: 6, vib: 0.004 }),
  I('basson', 'Basson', 'Vents', 'Europe', 'sub', { wave: 'saw', attack: 0.05, release: 0.15, cutoff: 1200, q: 5, octave: -1 }),
  I('saxophone', 'Saxophone', 'Vents', 'Europe', 'sub', { wave: 'saw', attack: 0.04, release: 0.15, cutoff: 2200, q: 3, vib: 0.006, breath: 0.15 }),
  I('duduk', 'Duduk', 'Vents', 'Moyen-Orient', 'sub', { wave: 'saw', attack: 0.1, release: 0.3, cutoff: 1500, q: 4, vib: 0.007, breath: 0.2 }),
  I('zurna', 'Zurna', 'Vents', 'Moyen-Orient', 'sub', { wave: 'saw', attack: 0.02, release: 0.1, cutoff: 3500, q: 7, vib: 0.006 }),
  I('cornemuse', 'Cornemuse', 'Vents', 'Europe', 'sub', { wave: 'saw', attack: 0.03, release: 0.1, cutoff: 3000, q: 6, drone: true }),
  I('harmonica', 'Harmonica', 'Vents', 'Amériques', 'sub', { wave: 'square', detune: 6, attack: 0.03, release: 0.1, cutoff: 2800, q: 3, vib: 0.005 }),
  I('didgeridoo', 'Didgeridoo', 'Vents', 'Océanie', 'sub', { wave: 'saw', attack: 0.08, release: 0.3, cutoff: 500, q: 12, octave: -2, wah: 1 }),
  I('trompette', 'Trompette', 'Cuivres', 'Europe', 'sub', { wave: 'saw', attack: 0.03, release: 0.12, cutoff: 1500, q: 2, fenv: 3000, vib: 0.004 }),
  I('trombone', 'Trombone', 'Cuivres', 'Europe', 'sub', { wave: 'saw', attack: 0.05, release: 0.15, cutoff: 1100, q: 2, fenv: 2000, octave: -1 }),
  I('cor', 'Cor', 'Cuivres', 'Europe', 'sub', { wave: 'saw', attack: 0.07, release: 0.2, cutoff: 900, fenv: 1200, reverb: 0.3 }),
  I('tuba', 'Tuba', 'Cuivres', 'Europe', 'sub', { wave: 'saw', attack: 0.06, release: 0.2, cutoff: 600, fenv: 800, octave: -2 }),
  I('cuivres', 'Section de cuivres', 'Cuivres', 'Europe', 'sub', { wave: 'saw', detune: 8, attack: 0.04, release: 0.15, cutoff: 1600, fenv: 3000 }),
  // lames, cloches
  I('marimba', 'Marimba', 'Lames et cloches', 'Amériques', 'fm', { ratio: 4, index: 0.9, decay: 0.7, bright: 0.4 }),
  I('xylophone', 'Xylophone', 'Lames et cloches', 'Europe', 'fm', { ratio: 3, index: 1.2, decay: 0.4, bright: 0.8 }),
  I('vibraphone', 'Vibraphone', 'Lames et cloches', 'Amériques', 'fm', { ratio: 4, index: 0.5, decay: 2.5, trem: 5.5 }),
  I('glockenspiel', 'Glockenspiel', 'Lames et cloches', 'Europe', 'fm', { ratio: 3.5, index: 0.8, decay: 1.6, bright: 1, octave: 1 }),
  I('balafon', 'Balafon', 'Lames et cloches', 'Afrique', 'fm', { ratio: 3.9, index: 1.6, decay: 0.5, buzz: 0.3 }),
  I('gamelan', 'Gamelan (saron)', 'Lames et cloches', 'Asie du Sud-Est', 'fm', { ratio: 2.76, index: 2.2, decay: 2.2, bright: 0.7 }),
  I('gender', 'Gendèr', 'Lames et cloches', 'Asie du Sud-Est', 'fm', { ratio: 2.4, index: 1.1, decay: 3, trem: 6 }),
  I('steel-drum', 'Steel drum', 'Lames et cloches', 'Amériques', 'fm', { ratio: 2.01, index: 2.5, decay: 1.2, bright: 0.7 }),
  I('cloches', 'Cloches tubulaires', 'Lames et cloches', 'Europe', 'fm', { ratio: 3.5, index: 3, decay: 4, bright: 0.6, reverb: 0.4 }),
  I('carillon', 'Carillon', 'Lames et cloches', 'Europe', 'fm', { ratio: 2.4, index: 4, decay: 5, reverb: 0.5 }),
  I('bol-chantant', 'Bol chantant', 'Lames et cloches', 'Asie', 'fm', { ratio: 2.71, index: 0.8, decay: 7, trem: 3, attack: 0.2 }),
  I('angklung', 'Angklung', 'Lames et cloches', 'Asie du Sud-Est', 'fm', { ratio: 2, index: 1.5, decay: 0.6, trem: 14 }),
  I('hang', 'Handpan', 'Lames et cloches', 'Europe', 'fm', { ratio: 2, index: 1, decay: 2.8, bright: 0.3, reverb: 0.3 }),
  // voix
  I('choeur', 'Chœur (aah)', 'Voix', 'Monde', 'voice', { vowel: 'a', attack: 0.25, release: 0.5, detune: 10, reverb: 0.5 }),
  I('choeur-ooh', 'Chœur (ooh)', 'Voix', 'Monde', 'voice', { vowel: 'o', attack: 0.3, release: 0.6, detune: 10, reverb: 0.5 }),
  I('voix-solo', 'Voix soliste', 'Voix', 'Monde', 'voice', { vowel: 'a', attack: 0.08, release: 0.3, vib: 0.01 }),
  I('chant-diphonique', 'Chant diphonique', 'Voix', 'Asie centrale', 'voice', { vowel: 'u', attack: 0.1, release: 0.4, throat: 1, octave: -1 }),
  // percussions (une note = un son ; dans la batterie, chaque ligne est un élément)
  I('batterie', 'Batterie', 'Percussions', 'Monde', 'drum', { kit: 'rock' }),
  I('orchestre', "Percussions d'orchestre", 'Percussions', 'Europe', 'drum', { kit: 'orchestre' }),
  I('batterie-elec', 'Boîte à rythmes 808', 'Percussions', 'Électronique', 'drum', { kit: '808' }),
  I('djembe', 'Djembé', 'Percussions', 'Afrique', 'drum', { kit: 'djembe' }),
  I('dunun', 'Dunun', 'Percussions', 'Afrique', 'drum', { kit: 'dunun' }),
  I('talking-drum', 'Tambour parlant', 'Percussions', 'Afrique', 'drum', { kit: 'talking' }),
  I('tabla', 'Tabla', 'Percussions', 'Asie du Sud', 'drum', { kit: 'tabla' }),
  I('darbouka', 'Darbouka', 'Percussions', 'Moyen-Orient', 'drum', { kit: 'darbouka' }),
  I('daf', 'Daf (bendir)', 'Percussions', 'Moyen-Orient', 'drum', { kit: 'daf' }),
  I('taiko', 'Taiko', 'Percussions', 'Asie de l\'Est', 'drum', { kit: 'taiko' }),
  I('congas', 'Congas et bongos', 'Percussions', 'Amériques', 'drum', { kit: 'congas' }),
  I('cajon', 'Cajón', 'Percussions', 'Amériques', 'drum', { kit: 'cajon' }),
  I('samba', 'Samba (surdo, caixa, cuíca)', 'Percussions', 'Amériques', 'drum', { kit: 'samba' }),
  I('bodhran', 'Bodhrán', 'Percussions', 'Europe', 'drum', { kit: 'bodhran' }),
  I('timbales', 'Timbales d\'orchestre', 'Percussions', 'Europe', 'drum', { kit: 'timpani' }),
  I('petites-perc', 'Petites percussions', 'Percussions', 'Monde', 'drum', { kit: 'small' })
];
export const FAMILIES = [...new Set(INSTRUMENTS.map(i => i.family))];

// Éléments des kits de percussion (une ligne du piano roll chacun)
export const KITS = {
  rock: ['Grosse caisse', 'Caisse claire', 'Charleston fermé', 'Charleston ouvert', 'Tom aigu', 'Tom grave', 'Crash', 'Ride', 'Clap'],
  orchestre: ORCHESTRE,
  '808': ['Kick 808', 'Snare 808', 'Hat fermé', 'Hat ouvert', 'Clap', 'Tom', 'Cowbell', 'Rimshot'],
  djembe: ['Basse', 'Tonique', 'Claqué'], dunun: ['Dundunba', 'Sangban', 'Kenkeni', 'Cloche'], talking: ['Grave', 'Montée', 'Descente', 'Aigu'],
  tabla: ['Na', 'Tin', 'Ge', 'Ke', 'Dha'], darbouka: ['Doum', 'Tek', 'Ka', 'Roulement'], daf: ['Doum', 'Tak', 'Grelots'],
  taiko: ['Don', 'Ka', 'Odaiko'], congas: ['Conga ouverte', 'Conga claquée', 'Tumba', 'Bongo aigu', 'Bongo grave'], cajon: ['Basse', 'Claqué', 'Frotté'],
  samba: ['Surdo', 'Caixa', 'Tamborim', 'Cuíca', 'Agogô', 'Ganzá'], bodhran: ['Grave', 'Aigu'], timpani: ['Timbale grave', 'Timbale aiguë', 'Roulement'],
  small: ['Shaker', 'Tambourin', 'Triangle', 'Cloche à vache', 'Claves', 'Woodblock', 'Guiro', 'Maracas', 'Carillon (mark tree)']
};

const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const NOTE_NAMES = ['Do', 'Do#', 'Ré', 'Ré#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
export const noteName = m => `${NOTE_NAMES[m % 12]}${Math.floor(m / 12) - 1}`;

// ---------------------------------------------------------------- synthèse
let noiseBuf = null;
function noise(ctx) {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (noiseBuf = b);
}
const waveCache = new Map();
function periodic(ctx, kind) {
  const key = kind + ctx.sampleRate;
  if (waveCache.has(key)) return waveCache.get(key);
  const N = 32, re = new Float32Array(N), im = new Float32Array(N);
  if (kind === 'organ') [1, 0.8, 0.5, 0, 0.35, 0, 0.2, 0.25].forEach((a, i) => { im[i + 1] = a; });
  else if (kind === 'organ2') [1, 0.7, 0.6, 0.5, 0.4, 0.3, 0.25, 0.3, 0.2, 0.15, 0.1].forEach((a, i) => { im[i + 1] = a; });
  const w = ctx.createPeriodicWave(re, im);
  waveCache.set(key, w);
  return w;
}
// Corde pincée (Karplus-Strong) calculée d'avance dans un tampon
const cordes = new Map();
function pluckBuffer(ctx, freq, dur, p) {
  dur = Math.ceil(dur * 2) / 2; const cle = JSON.stringify([Math.round(freq * 10), dur, p, Math.random() * 3 | 0, ctx.sampleRate]); if (cordes.has(cle)) return cordes.get(cle);
  if (cordes.size > 500) cordes.delete(cordes.keys().next().value); const b = corde(ctx, freq, dur, p); cordes.set(cle, b); return b;
}
/** Vitesse de lecture qui remet la corde exactement à la bonne hauteur : son tampon fait un nombre entier d'échantillons. */
const juste = (ctx, f) => f / (ctx.sampleRate / (Math.max(2, Math.round(ctx.sampleRate / f)) + 0.5));
function corde(ctx, freq, dur, p) {
  const sr = ctx.sampleRate, len = Math.ceil(sr * Math.min(6, dur + (p.decay || 2))), out = ctx.createBuffer(1, len, sr), d = out.getChannelData(0);
  const period = Math.max(2, Math.round(sr / freq)), ring = new Float32Array(period);
  for (let i = 0; i < period; i++) ring[i] = (Math.random() * 2 - 1) * (0.5 + 0.5 * (p.bright ?? 0.6)) + (i < period / 2 ? 0.3 : -0.3) * (1 - (p.bright ?? 0.6));
  const damp = p.damp ?? 0.996, buzz = p.buzz || 0, twang = p.twang || 0;
  let idx = 0, prev = 0;
  for (let i = 0; i < len; i++) {
    const a = ring[idx], b = ring[(idx + 1) % period];
    let v = (a + b) * 0.5 * damp;
    if (buzz && Math.abs(v) > 0.18) v = v * (1 - buzz * 0.5) + Math.sign(v) * 0.18 * buzz * 0.5;   // chevalet qui « grésille » (sitar)
    ring[idx] = v;
    d[i] = a * (1 + twang * Math.exp(-i / (sr * 0.03))) - prev * 0.2;
    prev = a;
    idx = (idx + 1) % period;
  }
  return out;
}
function envGain(ctx, t, dur, a, rel, peak, sustain = 1) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + Math.max(0.001, a));
  if (sustain < 1) g.gain.setTargetAtTime(peak * sustain, t + a, 0.1);
  g.gain.setTargetAtTime(0, t + Math.max(a, dur), Math.max(0.01, rel) / 3);
  return g;
}
const FORMANTS = { a: [800, 1150, 2900], o: [450, 800, 2830], u: [325, 700, 2530], e: [400, 1600, 2700], i: [300, 2200, 3000] };

/** Joue une note : inst (objet de INSTRUMENTS), midi (hauteur), t (début), dur (s), vel (0..1). Les percussions : midi = numéro de l'élément. */
export function playNote(ctx, dest, inst, midi, t, dur, vel = 0.8, prise = 0) {
  const p = inst.p || {}, f = mtof(midi + 12 * (p.octave || 0));
  const out = ctx.createGain(); out.gain.value = vel * 0.5; out.connect(dest);
  if (inst.model === 'drum') return drumHit(ctx, out, p.kit, midi, t, vel, prise);
  if (inst.model === 'piano') {
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = piano(ctx, Math.max(21, Math.min(108, midi)), vel); g.gain.setValueAtTime(1, t); g.gain.setTargetAtTime(0, t + dur + 0.06, 0.09); s.connect(g); g.connect(out); s.start(t); s.stop(t + dur + 1); return;
  }
  if (inst.model === 'pluck') {
    const src = ctx.createBufferSource(); src.buffer = pluckBuffer(ctx, f, dur, p);
    const jt = juste(ctx, f); src.playbackRate.value = jt; if (p.bend) src.playbackRate.setValueAtTime(jt * (1 - p.bend * 0.06), t), src.playbackRate.linearRampToValueAtTime(jt, t + Math.min(0.12, dur * 0.4));
    let node = src;
    if (p.drive) { const ws = ctx.createWaveShaper(); const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * (1 + p.drive * 3)); } ws.curve = c; node.connect(ws); node = ws; }
    const g = envGain(ctx, t, dur + (p.decay || 2) * 0.4, 0.001, 0.15, 1);
    node.connect(g); g.connect(out);
    src.start(t); src.stop(t + dur + (p.decay || 2));
    if (p.double) { const s2 = ctx.createBufferSource(); s2.buffer = pluckBuffer(ctx, f, dur, p); s2.playbackRate.value = juste(ctx, f) * Math.pow(2, p.double / 1200); const g2 = ctx.createGain(); g2.gain.value = 0.6; s2.connect(g2); g2.connect(g); s2.start(t + 0.008); s2.stop(t + dur + (p.decay || 2)); }
    return;
  }
  if (inst.model === 'fm') {
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain();
    car.frequency.value = f; mod.frequency.value = f * (p.ratio || 1);
    const idx = (p.index || 1) * f * (0.5 + 0.5 * vel);
    mg.gain.setValueAtTime(idx, t); mg.gain.setTargetAtTime(idx * 0.1, t, (p.decay || 1) * 0.3 * (p.bright || 0.5));
    mod.connect(mg); mg.connect(car.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + (p.attack || 0.002));
    g.gain.setTargetAtTime(0, t + (p.attack || 0.002), (p.decay || 1) / 3);
    if (p.trem) { const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = p.trem; lg.gain.value = 0.25; lfo.connect(lg); lg.connect(g.gain); lfo.start(t); lfo.stop(t + dur + (p.decay || 1) * 2); }
    car.connect(g); g.connect(out);
    if (p.tine) { const tn = ctx.createOscillator(), tg = ctx.createGain(); tn.frequency.value = f * p.tine; tg.gain.setValueAtTime(0.2, t); tg.gain.setTargetAtTime(0, t, 0.03); tn.connect(tg); tg.connect(out); tn.start(t); tn.stop(t + 0.3); }
    const end = t + Math.max(dur, (p.decay || 1) * 2.5);
    car.start(t); mod.start(t); car.stop(end); mod.stop(end);
    return;
  }
  // sub et voice : oscillateurs, filtre, enveloppes, vibrato, souffle
  const a = p.attack || 0.02, rel = p.release || 0.15, end = t + dur + rel * 3;
  const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = p.q || 1;
  const cut = p.cutoff || 3000;
  if (p.fenv) { filt.frequency.setValueAtTime(cut, t); filt.frequency.linearRampToValueAtTime(cut + p.fenv * vel, t + 0.03); filt.frequency.setTargetAtTime(cut, t + 0.03, p.decay || 0.2); }
  else filt.frequency.value = cut;
  if (p.wah) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 1.5; lg.gain.value = cut * 0.8; l.connect(lg); lg.connect(filt.frequency); l.start(t); l.stop(end); }
  const g = envGain(ctx, t, dur, a, rel, 1, p.decay && !p.fenv ? 0.6 : 1);
  let head = filt;
  if (inst.model === 'voice') {
    const vf = FORMANTS[p.vowel || 'a'], mix = ctx.createGain(); mix.gain.value = 1;
    vf.forEach((fr, k) => { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fr; bp.Q.value = 8 + k * 2; const gg = ctx.createGain(); gg.gain.value = [1, 0.5, 0.25][k] * 3; filt.connect(bp); bp.connect(gg); gg.connect(mix); });
    if (p.throat) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 8; bp.Q.value = 40; filt.connect(bp); bp.connect(mix); }
    head = mix; filt.frequency.value = 6000;
  }
  head.connect(g); g.connect(out);
  if (p.bow) for (const [fr, gn, q] of [[290, 4, 1.4], [1100, -3, 1], [2700, 5, 1.2]]) { const e = ctx.createBiquadFilter(); e.type = 'peaking'; e.frequency.value = fr / (p.octave ? 1.8 : 1); e.gain.value = gn; e.Q.value = q; head.disconnect(g); head.connect(e); e.connect(g); head = e; }      // caisse de l'instrument
  const ensemble = p.detune && a >= 0.2, voices = ensemble ? [-1.3, -0.8, -0.3, 0.25, 0.75, 1.25].map(x => x * p.detune) : p.detune ? [-p.detune, 0, p.detune] : [0];
  for (const dt of voices) {
    const o = ctx.createOscillator();
    const w = inst.model === 'voice' ? 'saw' : (p.wave || 'saw');
    if (w === 'organ' || w === 'organ2') o.setPeriodicWave(periodic(ctx, w));
    else o.type = w === 'saw' ? 'sawtooth' : w;
    o.frequency.value = f; o.detune.value = dt;
    if (p.vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.1 + Math.random() * 0.9; lg.gain.setValueAtTime(0, t + 0.08); lg.gain.linearRampToValueAtTime(f * p.vib * (0.75 + Math.random() * 0.4), t + 0.45); l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(end); }
    const vg = ctx.createGain(); vg.gain.value = ensemble ? 0.3 : 1 / voices.length;
    o.connect(vg); vg.connect(filt);
    o.start(t + (ensemble ? Math.random() * 0.03 : 0)); o.stop(end);
  }
  if (p.bow || ensemble) { const n = ctx.createBufferSource(); n.buffer = noise(ctx); n.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3400; bp.Q.value = 0.8; const ng = ctx.createGain(); ng.gain.setValueAtTime(0.05, t); ng.gain.setTargetAtTime(0.014, t + 0.03, 0.09); n.connect(bp); bp.connect(ng); ng.connect(g); n.start(t, Math.random()); n.stop(end); }      // crin sur la corde
  if (p.breath) { const n = ctx.createBufferSource(); n.buffer = noise(ctx); n.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 1.5; const ng = ctx.createGain(); ng.gain.value = p.breath * 0.5; n.connect(bp); bp.connect(ng); ng.connect(g); n.start(t); n.stop(end); }
  if (p.drone) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(48 + 12 * (p.octave || 0)); const dg = ctx.createGain(); dg.gain.value = 0.25; o.connect(dg); dg.connect(filt); o.start(t); o.stop(end); }
}

// Percussions : chaque élément est une recette (oscillateur à hauteur qui tombe, bruit filtré, ou les deux)
function hit(ctx, out, t, { tone = 0, toneEnd = 0, toneDecay = 0.2, toneGain = 1, noiseF = 0, noiseQ = 1, noiseType = 'bandpass', noiseDecay = 0.1, noiseGain = 0, wave = 'sine', bend = 0 }) {
  if (tone) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = wave;
    o.frequency.setValueAtTime(tone, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, toneEnd || tone * 0.5), t + toneDecay * 0.8);
    if (bend) o.frequency.linearRampToValueAtTime(tone * (1 + bend), t + toneDecay);
    g.gain.setValueAtTime(toneGain, t); g.gain.exponentialRampToValueAtTime(0.001, t + toneDecay);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + toneDecay + 0.05);
  }
  if (noiseGain) {
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noise(ctx); f.type = noiseType; f.frequency.value = noiseF || 3000; f.Q.value = noiseQ;
    g.gain.setValueAtTime(noiseGain, t); g.gain.exponentialRampToValueAtTime(0.001, t + noiseDecay);
    n.connect(f); f.connect(g); g.connect(out); n.start(t); n.stop(t + noiseDecay + 0.05);
  }
}
const DRUMS = {
  rock: [{ tone: 150, toneEnd: 45, toneDecay: 0.35, toneGain: 1.6 }, { tone: 220, toneDecay: 0.12, noiseF: 2500, noiseDecay: 0.2, noiseGain: 0.9 },
    { noiseF: 9000, noiseType: 'highpass', noiseDecay: 0.05, noiseGain: 0.5 }, { noiseF: 8000, noiseType: 'highpass', noiseDecay: 0.35, noiseGain: 0.45 },
    { tone: 260, toneEnd: 160, toneDecay: 0.3 }, { tone: 140, toneEnd: 80, toneDecay: 0.45 }, { noiseF: 6000, noiseType: 'highpass', noiseDecay: 1.6, noiseGain: 0.5 },
    { tone: 520, toneEnd: 500, toneDecay: 0.9, toneGain: 0.15, wave: 'triangle', noiseF: 9000, noiseType: 'highpass', noiseDecay: 0.8, noiseGain: 0.25 }, { noiseF: 1500, noiseQ: 2, noiseDecay: 0.15, noiseGain: 1 }],
  '808': [{ tone: 90, toneEnd: 38, toneDecay: 0.9, toneGain: 1.8 }, { tone: 190, toneDecay: 0.1, noiseF: 3500, noiseDecay: 0.18, noiseGain: 0.8 },
    { noiseF: 10000, noiseType: 'highpass', noiseDecay: 0.04, noiseGain: 0.45 }, { noiseF: 9000, noiseType: 'highpass', noiseDecay: 0.3, noiseGain: 0.4 },
    { noiseF: 1200, noiseQ: 3, noiseDecay: 0.2, noiseGain: 1 }, { tone: 180, toneEnd: 110, toneDecay: 0.35 }, { tone: 800, toneEnd: 790, toneDecay: 0.25, toneGain: 0.5, wave: 'square' }, { tone: 1700, toneDecay: 0.03, noiseF: 3000, noiseDecay: 0.03, noiseGain: 0.4 }],
  djembe: [{ tone: 80, toneEnd: 60, toneDecay: 0.4, toneGain: 1.5 }, { tone: 330, toneEnd: 300, toneDecay: 0.18, noiseF: 1500, noiseDecay: 0.05, noiseGain: 0.3 }, { tone: 600, toneDecay: 0.06, noiseF: 4000, noiseDecay: 0.08, noiseGain: 0.9 }],
  dunun: [{ tone: 70, toneEnd: 55, toneDecay: 0.5, toneGain: 1.6 }, { tone: 110, toneEnd: 90, toneDecay: 0.35, toneGain: 1.3 }, { tone: 170, toneEnd: 150, toneDecay: 0.25 }, { tone: 1400, toneEnd: 1390, toneDecay: 0.3, toneGain: 0.4, wave: 'square' }],
  talking: [{ tone: 120, toneDecay: 0.4 }, { tone: 110, toneDecay: 0.4, bend: 0.6 }, { tone: 200, toneDecay: 0.4, bend: -0.4 }, { tone: 240, toneDecay: 0.3 }],
  tabla: [{ tone: 520, toneEnd: 500, toneDecay: 0.35, noiseF: 3000, noiseDecay: 0.03, noiseGain: 0.3 }, { tone: 700, toneEnd: 690, toneDecay: 0.2 }, { tone: 95, toneDecay: 0.5, bend: 0.4, toneGain: 1.4 }, { noiseF: 2000, noiseDecay: 0.05, noiseGain: 0.8 }, { tone: 520, toneDecay: 0.35 }],
  darbouka: [{ tone: 90, toneEnd: 70, toneDecay: 0.4, toneGain: 1.5 }, { tone: 600, toneDecay: 0.05, noiseF: 5000, noiseDecay: 0.06, noiseGain: 0.9 }, { tone: 450, toneDecay: 0.04, noiseF: 3000, noiseDecay: 0.05, noiseGain: 0.6 }, { noiseF: 4500, noiseDecay: 0.35, noiseGain: 0.5 }],
  daf: [{ tone: 75, toneEnd: 60, toneDecay: 0.45, toneGain: 1.3, noiseF: 400, noiseDecay: 0.1, noiseGain: 0.3 }, { noiseF: 3500, noiseDecay: 0.07, noiseGain: 0.8 }, { noiseF: 8000, noiseType: 'highpass', noiseDecay: 0.4, noiseGain: 0.4 }],
  taiko: [{ tone: 65, toneEnd: 45, toneDecay: 0.9, toneGain: 2, noiseF: 300, noiseDecay: 0.15, noiseGain: 0.4 }, { tone: 900, toneDecay: 0.04, noiseF: 2500, noiseDecay: 0.04, noiseGain: 0.6 }, { tone: 45, toneEnd: 32, toneDecay: 1.6, toneGain: 2.2 }],
  congas: [{ tone: 330, toneEnd: 300, toneDecay: 0.25 }, { tone: 400, toneDecay: 0.05, noiseF: 3500, noiseDecay: 0.05, noiseGain: 0.8 }, { tone: 200, toneEnd: 180, toneDecay: 0.35 }, { tone: 520, toneEnd: 500, toneDecay: 0.15 }, { tone: 380, toneEnd: 360, toneDecay: 0.18 }],
  cajon: [{ tone: 85, toneEnd: 60, toneDecay: 0.3, toneGain: 1.5 }, { tone: 300, toneDecay: 0.04, noiseF: 4500, noiseDecay: 0.12, noiseGain: 0.9 }, { noiseF: 2500, noiseDecay: 0.3, noiseGain: 0.3 }],
  samba: [{ tone: 70, toneEnd: 55, toneDecay: 0.6, toneGain: 1.7 }, { noiseF: 3000, noiseDecay: 0.12, noiseGain: 0.8, tone: 260, toneDecay: 0.05 }, { tone: 900, toneDecay: 0.08, noiseF: 5000, noiseDecay: 0.05, noiseGain: 0.5 },
    { tone: 450, toneDecay: 0.25, bend: 0.8, wave: 'triangle' }, { tone: 1000, toneEnd: 995, toneDecay: 0.25, toneGain: 0.5, wave: 'triangle' }, { noiseF: 7000, noiseType: 'highpass', noiseDecay: 0.12, noiseGain: 0.5 }],
  bodhran: [{ tone: 85, toneEnd: 65, toneDecay: 0.4, toneGain: 1.4, noiseF: 500, noiseDecay: 0.1, noiseGain: 0.3 }, { tone: 180, toneDecay: 0.15, noiseF: 1500, noiseDecay: 0.08, noiseGain: 0.4 }],
  timpani: [{ tone: 98, toneEnd: 96, toneDecay: 1.8, toneGain: 1.5 }, { tone: 147, toneEnd: 145, toneDecay: 1.6, toneGain: 1.4 }, { noiseF: 200, noiseDecay: 1.4, noiseGain: 0.9, tone: 100, toneEnd: 99, toneDecay: 1.5 }],
  small: [{ noiseF: 7000, noiseType: 'highpass', noiseDecay: 0.12, noiseGain: 0.5 }, { noiseF: 7500, noiseType: 'highpass', noiseDecay: 0.25, noiseGain: 0.5, tone: 2400, toneDecay: 0.08, toneGain: 0.1 },
    { tone: 4200, toneEnd: 4190, toneDecay: 1.5, toneGain: 0.25 }, { tone: 800, toneEnd: 795, toneDecay: 0.3, toneGain: 0.5, wave: 'square' }, { tone: 2500, toneDecay: 0.04, toneGain: 0.8 },
    { tone: 1200, toneDecay: 0.06, toneGain: 0.9, wave: 'triangle' }, { noiseF: 3000, noiseQ: 5, noiseDecay: 0.25, noiseGain: 0.6 }, { noiseF: 6000, noiseType: 'highpass', noiseDecay: 0.08, noiseGain: 0.6 }, { noiseF: 9000, noiseType: 'highpass', noiseDecay: 1.4, noiseGain: 0.3 }]
};
function drumHit(ctx, out, kit, k, t, vel, prise = 0) {
  const b = percussion(ctx, kit, k, prise); if (b) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(); s.buffer = b; f.type = 'lowpass'; f.frequency.value = 2200 + 16000 * vel * vel; s.connect(f); f.connect(out); s.start(t); out.gain.value = vel * 0.95; return; }      // un coup doux est aussi plus sourd
  const list = DRUMS[kit] || DRUMS.rock, r = list[((k % list.length) + list.length) % list.length];
  hit(ctx, out, t, r);
}

// ---------------------------------------------------------------- effets sonores (générateur façon sfxr)
export const SFX_KINDS = { piece: 'Pièce, bonus', saut: 'Saut', laser: 'Tir, laser', explosion: 'Explosion', powerup: 'Power-up', coup: 'Coup, dégât', clic: 'Clic, menu', pas: 'Pas', magie: 'Magie', vent: 'Souffle, vent', mort: 'Défaite', victoire: 'Victoire' };
const R = (a, b) => a + Math.random() * (b - a);
export function sfxPreset(kind) {
  const base = { kind, wave: 'square', freq: 440, freqEnd: 440, slideCurve: 1, attack: 0.005, sustain: 0.08, decay: 0.15, vibRate: 0, vibDepth: 0, arpAt: 0, arpRatio: 1, noise: 0, lowpass: 8000, highpass: 40, repeat: 0, duty: 0.5, volume: 0.7 };
  switch (kind) {
    case 'piece': return { ...base, wave: 'square', freq: R(700, 1200), freqEnd: 0, arpAt: R(0.04, 0.08), arpRatio: R(1.3, 1.6), sustain: R(0.03, 0.08), decay: R(0.15, 0.35) };
    case 'saut': return { ...base, wave: 'square', freq: R(250, 400), freqEnd: R(600, 900), sustain: R(0.05, 0.12), decay: R(0.1, 0.2), lowpass: 5000 };
    case 'laser': return { ...base, wave: Math.random() < 0.5 ? 'sawtooth' : 'square', freq: R(900, 1800), freqEnd: R(100, 300), slideCurve: 2, sustain: R(0.03, 0.1), decay: R(0.08, 0.2) };
    case 'explosion': return { ...base, wave: 'noise', noise: 1, freq: R(60, 140), freqEnd: R(30, 60), sustain: R(0.1, 0.3), decay: R(0.4, 1), lowpass: R(800, 2500), volume: 0.9 };
    case 'powerup': return { ...base, wave: 'triangle', freq: R(300, 500), freqEnd: R(900, 1500), vibRate: R(10, 20), vibDepth: R(0.05, 0.12), sustain: R(0.15, 0.3), decay: R(0.1, 0.3), repeat: Math.random() < 0.5 ? R(0.08, 0.15) : 0 };
    case 'coup': return { ...base, wave: Math.random() < 0.5 ? 'noise' : 'sawtooth', noise: 0.6, freq: R(200, 500), freqEnd: R(60, 120), sustain: R(0.02, 0.06), decay: R(0.08, 0.2), lowpass: 3500 };
    case 'clic': return { ...base, wave: 'square', freq: R(1200, 2000), freqEnd: R(1000, 1800), sustain: 0.01, decay: R(0.02, 0.05), duty: 0.25 };
    case 'pas': return { ...base, wave: 'noise', noise: 1, freq: 300, freqEnd: 120, sustain: 0.01, decay: R(0.05, 0.1), lowpass: R(700, 1500), highpass: 120, volume: 0.5 };
    case 'magie': return { ...base, wave: 'sine', freq: R(500, 900), freqEnd: R(1500, 2500), vibRate: R(6, 12), vibDepth: R(0.1, 0.25), attack: 0.05, sustain: R(0.3, 0.6), decay: R(0.4, 0.8), repeat: R(0.05, 0.1) };
    case 'vent': return { ...base, wave: 'noise', noise: 1, freq: 500, freqEnd: 800, attack: R(0.2, 0.5), sustain: R(0.5, 1), decay: R(0.5, 1), lowpass: R(600, 1500), vibRate: R(0.5, 2), vibDepth: 0.5, volume: 0.5 };
    case 'mort': return { ...base, wave: 'square', freq: R(500, 700), freqEnd: R(80, 150), slideCurve: 0.6, vibRate: 8, vibDepth: 0.08, sustain: R(0.3, 0.5), decay: R(0.3, 0.5) };
    case 'victoire': return { ...base, wave: 'square', freq: R(500, 650), freqEnd: 0, arpAt: 0.12, arpRatio: 1.26, repeat: 0.12, sustain: 0.4, decay: 0.4 };
    default: return base;
  }
}
export function sfxMutate(p) {
  const q = { ...p };
  for (const k of ['freq', 'freqEnd', 'sustain', 'decay', 'lowpass', 'vibDepth', 'arpRatio']) if (q[k]) q[k] *= R(0.85, 1.15);
  return q;
}
/** Joue un effet sonore (paramètres de sfxPreset) à l'instant t. Renvoie sa durée. */
export function playSfx(ctx, dest, p, t = ctx.currentTime) {
  const dur = p.attack + p.sustain + p.decay, end = t + dur;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(p.volume, t + p.attack);
  g.gain.setValueAtTime(p.volume, t + p.attack + p.sustain); g.gain.exponentialRampToValueAtTime(0.0008, end);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = p.lowpass;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = p.highpass;
  lp.connect(hp); hp.connect(g); g.connect(dest);
  const freqAt = (o, at) => {
    o.setValueAtTime(p.freq, at);
    if (p.freqEnd) { if (p.slideCurve > 1.2 || p.slideCurve < 0.8) o.exponentialRampToValueAtTime(Math.max(20, p.freqEnd), at + p.attack + p.sustain + p.decay * 0.8); else o.linearRampToValueAtTime(p.freqEnd, at + dur); }
    if (p.arpAt) o.setValueAtTime(p.freq * p.arpRatio, at + p.arpAt);
  };
  const starts = [t];
  if (p.repeat) for (let r = t + p.repeat; r < end - 0.02; r += p.repeat) starts.push(r);
  if (p.wave === 'noise' || p.noise >= 1) {
    const n = ctx.createBufferSource(); n.buffer = noise(ctx); n.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'lowpass'; bp.Q.value = 1;
    freqAt(bp.frequency, t); bp.frequency.setValueAtTime(Math.max(p.freq * 6, 200), t);
    if (p.freqEnd) bp.frequency.exponentialRampToValueAtTime(Math.max(60, p.freqEnd * 6), end);
    if (p.vibRate) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = p.vibRate; lg.gain.value = p.freq * 4 * p.vibDepth; l.connect(lg); lg.connect(bp.frequency); l.start(t); l.stop(end); }
    n.connect(bp); bp.connect(lp); n.start(t); n.stop(end);
  } else {
    for (const st of starts) {
      const o = ctx.createOscillator(); o.type = p.wave;
      freqAt(o.frequency, st);
      if (p.vibRate) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = p.vibRate; lg.gain.value = p.freq * p.vibDepth; l.connect(lg); lg.connect(o.frequency); l.start(st); l.stop(end); }
      o.connect(lp); o.start(st); o.stop(Math.min(end, st + (p.repeat || dur)));
    }
    if (p.noise > 0) { const n = ctx.createBufferSource(); n.buffer = noise(ctx); const ng = ctx.createGain(); ng.gain.value = p.noise * 0.6; n.connect(ng); ng.connect(lp); n.start(t); n.stop(end); }
  }
  return dur;
}

// ---------------------------------------------------------------- morceau (pistes, notes) et rendu
export function newSong() {
  return { format: 'maxysong', version: 2, name: 'Musique', tempo: 110, bars: 8, steps: 16, key: 0, scale: 'mineure', style: 'aventure', swing: 0, pompe: 0, lieu: 'salle',
    tracks: [{ name: 'Mélodie', inst: 'piano', volume: 0.8, pan: 0, rev: 0.3, echo: 0, mute: false, notes: [] }, { name: 'Basse', inst: 'basse', volume: 0.7, pan: 0, rev: 0, echo: 0, mute: false, notes: [] }, { name: 'Batterie', inst: 'batterie', volume: 0.8, pan: 0, rev: 0.1, echo: 0, mute: false, notes: [] }] };
}
const instById = id => INSTRUMENTS.find(i => i.id === id) || INSTRUMENTS[0];
/** Ouvre un morceau, même enregistré par une ancienne version. */
export function normaliseSong(s) {
  if (!s || s.format !== 'maxysong' || !Array.isArray(s.tracks) || !s.tracks.length) throw new Error('Ce fichier de musique est illisible.');
  const n = newSong(), q = { ...n, ...s, version: 2 }; q.steps = [12, 16].includes(+q.steps) ? +q.steps : 16; q.bars = Math.max(1, Math.min(96, +q.bars || 4)); q.tempo = Math.max(40, Math.min(240, +q.tempo || 110)); if (!SCALES[q.scale]) q.scale = 'mineure';
  q.tracks = s.tracks.map(t => ({ pan: 0, rev: instById(t.inst).p.reverb || (s.version >= 2 ? 0 : 0.12), echo: 0, volume: 0.8, mute: false, ...t, notes: (t.notes || []).filter(x => Number.isFinite(x.p) && Number.isFinite(x.s)) })); return q;
}
const pasDe = song => 60 / song.tempo / 4;
/** Instant d'une note, en secondes : le swing retarde un pas sur deux, le jeu humain décale à peine. */
const quand = (song, n) => { const d = pasDe(song); return (n.s + (n.s % 2 && song.swing ? song.swing * 0.66 : 0) + (n.d || 0)) * d; };
function noteDe(ctx, mix, song, i, n, t0, k = 0) { const tr = song.tracks[i], inst = instById(tr.inst); playNote(ctx, mix.pistes[i].e, inst, n.p, Math.max(ctx.currentTime, t0 + quand(song, n)), Math.max(1, n.l || 1) * pasDe(song) * (inst.model === 'sub' && !inst.p.bow ? 0.94 : 1), n.v ?? 0.8, k); }
/** Effet de pompe : les pistes tenues baissent à chaque coup de grosse caisse. */
function pompe(ctx, mix, song, t0, de = 0, a = Infinity) {
  if (!song.pompe) return; const kick = song.tracks.find(t => t.role === 'batterie' || instById(t.inst).p.kit === '808'); if (!kick) return; const d = Math.min(0.32, pasDe(song) * 3);
  song.tracks.forEach((t, i) => { if (t === kick || !['nappe', 'arpege', 'basse', 'contre'].includes(t.role)) return; const g = mix.pistes[i].e.gain; for (const n of kick.notes) if (n.p === 0 && n.s >= de && n.s < a) { const x = t0 + quand(song, n); if (x < ctx.currentTime) continue; g.setValueAtTime(1 - song.pompe, x); g.linearRampToValueAtTime(1, x + d); } });
}
export const dureeSong = song => song.bars * song.steps * pasDe(song);
/** Rend le morceau. o.boucle : la traîne de la fin revient sur le début, la musique tourne sans couture. o.piste : une seule piste (stem). */
export async function renderSong(song, o = {}) {
  const L = dureeSong(song), fin = o.boucle ? Math.min(L, 5) : 4, sr = SR, ctx = new OfflineAudioContext(2, Math.ceil((L + fin) * sr), sr), s = o.piste == null ? song : { ...song, tracks: song.tracks.map((t, i) => ({ ...t, solo: false, mute: i !== o.piste })) };
  const mix = table(ctx, ctx.destination, s, { maitre: o.piste == null }); s.tracks.forEach((t, i) => { if (!t.mute && !(s.tracks.some(q => q.solo) && !t.solo)) t.notes.forEach((n, k) => noteDe(ctx, mix, s, i, n, 0.03, k)); }); pompe(ctx, mix, s, 0.03);
  const b = await ctx.startRendering(); let c = [b.getChannelData(0), b.getChannelData(1)]; const n = Math.round(L * sr);
  if (o.boucle) c = c.map(d => { const x = d.slice(0, n); for (let i = 0; i + n < d.length && i < n; i++) x[i] += d[n + i]; return x; }); else { let f = b.length; while (f > n && Math.abs(c[0][f - 1]) < 4e-4 && Math.abs(c[1][f - 1]) < 4e-4) f--; c = c.map(d => { const x = d.slice(0, f), q = Math.min(f, sr * 0.05 | 0); for (let i = 0; i < q; i++) x[f - 1 - i] *= i / q; return x; }); }
  if (o.piste == null) c = maitrise(c, o.cible ?? -15); return { canaux: c, sr, duree: c[0].length / sr };
}
export async function renderSfxBuffer(p) {
  const sr = SR, dur = p.attack + p.sustain + p.decay + 0.1;
  const ctx = new OfflineAudioContext(1, Math.ceil(dur * sr), sr);
  playSfx(ctx, ctx.destination, p, 0.01);
  return ctx.startRendering();
}
export const enBase64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
/** Partition MIDI du morceau, à ouvrir dans n'importe quel logiciel de musique. */
export function midi(song) {
  const o = [], tx = s => [...s].map(c => c.charCodeAt(0) & 127), u32 = n => [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255], vlq = n => { const l = [n & 127]; while (n >>= 7) l.unshift(n & 127 | 128); return l; }, piste = ev => { ev.push(0, 255, 47, 0); o.push(...tx('MTrk'), ...u32(ev.length)); for (const x of ev) o.push(x); }, us = Math.round(6e7 / song.tempo);
  o.push(...tx('MThd'), 0, 0, 0, 6, 0, 1, 0, song.tracks.length + 1, 1, 224); piste([0, 255, 81, 3, us >>> 16 & 255, us >>> 8 & 255, us & 255, 0, 255, 88, 4, song.steps === 12 ? 3 : 4, 2, 24, 8]);
  const GM = { Claviers: 0, Synthés: 81, 'Cordes pincées': 24, 'Cordes frottées': 48, Vents: 73, Cuivres: 61, 'Lames et cloches': 11, Voix: 52 }, DR = [36, 38, 42, 46, 50, 45, 49, 51, 39];
  song.tracks.forEach((t, i) => { const inst = instById(t.inst), dr = inst.model === 'drum', ch = dr ? 9 : (i % 15 < 9 ? i % 15 : i % 15 + 1), nom = tx(t.name.normalize('NFD').replace(/[^\x20-\x7e]/g, '')), ev = [0, 255, 3, ...vlq(nom.length), ...nom]; if (!dr) ev.push(0, 192 | ch, GM[inst.family] ?? 0);
    const l = []; for (const n of t.notes) { const p = dr ? DR[n.p % DR.length] : Math.max(0, Math.min(127, n.p + 12 * (inst.p.octave || 0))), a = Math.max(0, Math.round((n.s + (n.d || 0)) * 120)); l.push([a, 1, p, Math.max(1, Math.round((n.v ?? 0.8) * 127))], [a + Math.max(10, (n.l || 1) * 120 - 6), 0, p, 0]); } l.sort((a, b) => a[0] - b[0] || a[1] - b[1]); let t0 = 0; for (const [a, on, p, v] of l) { ev.push(...vlq(a - t0), (on ? 144 : 128) | ch, p, v); t0 = a; } piste(ev); });
  return new Uint8Array(o);
}

// ---------------------------------------------------------------- interface
const CSS = `
.ss-wrap { --b: var(--bg, #191a1c); --p: var(--panel, #26272a); --p2: var(--panel-2, #2d2e32); --h: var(--head, #1f2023); --l: var(--line, #111214); --l2: var(--line-2, #3a3b40);
  --t: var(--text, #d6d7da); --t2: var(--text-2, #b1b3b8); --m: var(--muted, #808389); --a: var(--accent, #3a79d8); --hv: var(--hover, #34363b); --sl: var(--sel, #2c4f7c);
  position: fixed; inset: 0; z-index: 900; display: flex; flex-direction: column; background: var(--l); color: var(--t); font: 12px/1.35 "Segoe UI", system-ui, sans-serif; user-select: none; }
.ss-top { flex: none; display: flex; align-items: flex-end; gap: 1px; height: 30px; padding: 0 4px; background: var(--h); border-bottom: 1px solid var(--l); }
.ss-top h2 { align-self: center; margin: 0 10px 0 6px; font-size: 12px; font-weight: 600; color: var(--t2); }
.ss-tab { position: relative; height: 26px; padding: 0 12px; border: 0; border-radius: 4px 4px 0 0; background: none; color: var(--m); cursor: pointer; font: inherit; }
.ss-tab:hover { color: var(--t); background: rgba(255,255,255,.03); }
.ss-tab.on { background: var(--p); color: var(--t); }
.ss-tab.on::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 2px; background: var(--a); }
.ss-top .ss-msg, .ss-top .ss-btn { align-self: center; } .ss-top .ss-msg { margin-right: 8px; }
.ss-grow { flex: 1; }
.ss-btn { height: 22px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 0 8px; background: var(--p2); border: 1px solid var(--l2); color: var(--t); border-radius: 3px; cursor: pointer; font: inherit; white-space: nowrap; }
.ss-btn:hover { background: var(--hv); } .ss-btn.pri { background: var(--a); border-color: var(--a); color: #fff; }
.ss-btn:disabled { opacity: .45; cursor: default; } .ss-btn:focus-visible, .ss-tab:focus-visible { outline: 1px solid #8fb4ff; outline-offset: -1px; }
.ss-body { flex: 1; display: flex; min-height: 0; gap: 1px; background: var(--l); }
.ss-side { width: 292px; flex: none; background: var(--p); overflow: auto; display: flex; flex-direction: column; }
.ss-bloc { padding: 7px 8px 9px; border-bottom: 1px solid var(--l); display: grid; gap: 5px; }
.ss-bloc h3 { margin: 0; font-size: 11px; font-weight: 600; color: var(--m); display: flex; align-items: center; justify-content: space-between; }
.ss-bloc > label { display: grid; grid-template-columns: 88px 1fr 34px; align-items: center; gap: 6px; color: var(--t2); } .ss-bloc > label > :first-child:last-child, .ss-bloc > label > span:first-child + input { grid-column: 2 / -1; } .ss-bloc output { color: var(--m); text-align: right; font-size: 11px; font-variant-numeric: tabular-nums; }
.ss-bloc input, .ss-bloc select { width: 100%; min-width: 0; box-sizing: border-box; } .ss-duo { display: flex; gap: 5px; } .ss-duo > * { flex: 1; }
.ss-main { flex: 1; display: flex; flex-direction: column; min-width: 0; background: var(--p); }
.ss-bar { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-height: 30px; padding: 3px 6px; background: var(--h); border-bottom: 1px solid var(--l); }
.ss-bar label { display: flex; align-items: center; gap: 5px; color: var(--m); }
.ss-wrap select, .ss-wrap input[type=number], .ss-wrap input[type=text] { height: 22px; box-sizing: border-box; background: var(--b); color: var(--t); border: 1px solid var(--l2); border-radius: 3px; padding: 0 5px; font: inherit; }
.ss-wrap select:focus, .ss-wrap input:focus { outline: 1px solid var(--a); outline-offset: -1px; }
.ss-wrap input[type=range] { accent-color: var(--a); height: 14px; padding: 0; margin: 0; } .ss-wrap input[type=checkbox] { accent-color: var(--a); margin: 0; width: auto; }
.ss-piste { display: grid; grid-template-columns: 6px 1fr 22px 22px; align-items: center; gap: 2px 6px; padding: 4px 6px 5px 0; cursor: pointer; border-bottom: 1px solid var(--l); }
.ss-piste:hover { background: var(--hv); } .ss-piste.on { background: var(--sl); } .ss-piste i { align-self: stretch; grid-row: 1 / 4; border-radius: 0 2px 2px 0; }
.ss-piste b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .ss-piste small { color: var(--m); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; grid-column: 2 / -1; }
.ss-piste button { width: 22px; height: 18px; padding: 0; border-radius: 3px; border: 1px solid var(--l2); background: var(--b); color: var(--m); font: 600 10px "Segoe UI", sans-serif; cursor: pointer; } .ss-piste button.act { background: #c98a1b; color: #111; border-color: #c98a1b; } .ss-piste button.act.solo { background: #55a868; border-color: #55a868; }
.ss-piste > div { grid-column: 2 / -1; display: grid; grid-template-columns: 1fr 64px; gap: 8px; }
.ss-toile { flex: 1; position: relative; min-height: 0; background: var(--b); } .ss-toile canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.ss-inst { flex: 1; display: grid; grid-template-columns: repeat(auto-fill, minmax(178px, 1fr)); gap: 1px; padding: 6px; overflow: auto; align-content: start; background: var(--p); }
.ss-inst button { display: flex; justify-content: space-between; gap: 6px; text-align: left; background: none; border: 0; border-radius: 3px; padding: 4px 7px; color: var(--t); cursor: pointer; font: inherit; }
.ss-inst button b { font-weight: 500; } .ss-inst button:hover { background: var(--hv); } .ss-inst button.on { background: var(--sl); } .ss-inst button small { color: var(--m); font-size: 11px; }
.ss-fam { grid-column: 1 / -1; margin: 8px 0 2px; padding: 0 6px 3px; color: var(--m); font-size: 11px; font-weight: 600; border-bottom: 1px solid var(--l); }
.ss-prises { flex: none; display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; padding: 8px; background: var(--h); border-bottom: 1px solid var(--l); }
.ss-prise { position: relative; height: 74px; background: var(--b); border: 1px solid var(--l2); border-radius: 3px; cursor: pointer; overflow: hidden; padding: 0; color: var(--m); font: inherit; } .ss-prise:hover { border-color: var(--m); } .ss-prise.on { border-color: var(--a); box-shadow: inset 0 0 0 1px var(--a); color: var(--t); } .ss-prise canvas { width: 100%; height: 100%; display: block; } .ss-prise span { position: absolute; left: 6px; top: 3px; font-size: 11px; } .ss-prise em { position: absolute; right: 6px; top: 3px; font-size: 11px; font-style: normal; }
.ss-msg { color: var(--m); font-size: 11px; } .ss-aide { margin: 0; padding: 8px; color: var(--m); font-size: 11px; }
`;
const COUL = ['#5b9bff', '#57c08a', '#e0a13a', '#c779e0', '#e0675f', '#48bcc4', '#a7b34a', '#d984a8', '#8f97ff'];

/**
 * Ouvre le Studio son. env : { writeBinary(rel, base64), writeText(rel, text), readText(rel), files(), refresh(), toast(msg, err) }
 */
export function openSoundStudio(env) {
  if (document.querySelector('.ss-wrap')) return;
  if (!document.getElementById('ssCss')) { const st = document.createElement('style'); st.id = 'ssCss'; st.textContent = CSS; document.head.appendChild(st); }
  const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: SR });
  const master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
  const wrap = document.createElement('div'); wrap.className = 'ss-wrap';
  wrap.innerHTML = `<div class="ss-top"><h2>Studio son</h2>
    <button class="ss-tab on" data-tab="music">Musique</button><button class="ss-tab" data-tab="fx">Bruitages (${Object.keys(SONS).length})</button><button class="ss-tab" data-tab="sfx">Effets rétro</button><button class="ss-tab" data-tab="inst">Instruments (${INSTRUMENTS.length})</button>
    <span class="ss-grow"></span><span class="ss-msg" id="ssMsg"></span><button class="ss-btn" id="ssClose">Fermer</button></div><div class="ss-body" id="ssBody"></div>`;
  document.body.appendChild(wrap);
  const $ = s => wrap.querySelector(s), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const msg = t => { $('#ssMsg').textContent = t; };
  let tab = 'music', song = compose({ style: 'aventure', mesures: 16, graine: 7, tonalite: 0 }), cur = 0, jeu = null, sfx = sfxPreset('piece'), passe = [], futur = [];
  const reg = { style: 'aventure', mesures: 16, intensite: 0.7, tonalite: '', gamme: '' }, fx = { id: 'explosion', o: { ...REGLAGES }, prises: [], choix: 0 }, vue = { x: 0, y: null, cw: 18 };
  const touche = e => {
    if (e.key === 'Escape') { e.stopPropagation(); return close(); } if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
    if (e.code === 'Space') { e.preventDefault(); e.stopPropagation(); if (tab === 'music') (jeu ? stop() : play()); else if (tab === 'fx') ecoute(fx.choix); } else if ((e.ctrlKey || e.metaKey) && tab === 'music' && /^[zy]$/i.test(e.key)) { e.preventDefault(); e.stopPropagation(); annule(e.key.toLowerCase() === 'y' || e.shiftKey); }
  };
  const taille = () => { if (tab === 'music') dessine(); };
  document.addEventListener('keydown', touche, true); window.addEventListener('resize', taille);
  const close = () => { stop(); document.removeEventListener('keydown', touche, true); window.removeEventListener('resize', taille); ctx.close().catch(() => {}); wrap.remove(); };
  $('#ssClose').onclick = close;
  wrap.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; wrap.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); stop(); render(); });
  const instOptions = id => FAMILIES.map(f => `<optgroup label="${esc(f)}">${INSTRUMENTS.filter(i => i.family === f).map(i => `<option value="${i.id}"${i.id === id ? ' selected' : ''}>${esc(i.name)}</option>`).join('')}</optgroup>`).join('');
  const safe = s => String(s || 'son').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().slice(0, 60) || 'son';
  const garde = () => { passe.push(JSON.stringify(song)); if (passe.length > 60) passe.shift(); futur = []; };
  function annule(avant) { const a = avant ? futur : passe, b = avant ? passe : futur; if (!a.length) return; b.push(JSON.stringify(song)); song = JSON.parse(a.pop()); cur = Math.min(cur, song.tracks.length - 1); if (jeu) stop(); renderMusic(); }

  // ------------------------------------------------------------ lecture : les notes sont préparées une seconde à l'avance, la boucle ne s'arrête jamais
  function stop() { if (jeu) { clearInterval(jeu.h); jeu.sortie.gain.setTargetAtTime(0, ctx.currentTime, 0.02); const j = jeu; setTimeout(() => { j.mix.coupe(); j.sortie.disconnect(); }, 150); jeu = null; } const b = $('#ssPlay'); if (b) b.textContent = 'Lecture'; if (tab === 'music') dessine(); }
  function play(depuis = 0) {
    stop(); ctx.resume(); const sortie = ctx.createGain(); sortie.connect(master); const mix = table(ctx, sortie, song), j = { sortie, mix, t0: ctx.currentTime + 0.12 - depuis * pasDe(song), pos: depuis, tour: 0 }; jeu = j; if ($('#ssPlay')) $('#ssPlay').textContent = 'Stop';
    const total = song.bars * song.steps;
    const avance = () => {
      if (jeu !== j) return; const d = pasDe(song), but = (ctx.currentTime + 1 - j.t0) / d;
      while (j.pos < but) { const fin = Math.min(total, Math.ceil(but)), solo = song.tracks.some(t => t.solo); song.tracks.forEach((t, i) => { if (t.mute || (solo && !t.solo)) return; t.notes.forEach((n, k) => { if (n.s >= j.pos && n.s < fin) noteDe(ctx, mix, song, i, n, j.t0, k + j.tour); }); }); pompe(ctx, mix, song, j.t0, j.pos, fin); j.pos = fin; if (fin >= total) { if (!$('#ssLoop') || !$('#ssLoop').checked) { if ((ctx.currentTime - j.t0) / d > total + 6) stop(); return; } j.t0 += total * d; j.pos = 0; j.tour++; return avance(); } }
    };
    avance(); j.h = setInterval(avance, 200); const image = () => { if (jeu !== j || !wrap.isConnected) return; dessine(); requestAnimationFrame(image); }; requestAnimationFrame(image);
  }
  const essaie = (inst, p, v = 0.7) => { ctx.resume(); playNote(ctx, master, inst, p, ctx.currentTime + 0.01, Math.max(0.25, pasDe(song) * 2), v); };

  function render() { if (tab === 'inst') return renderInst(); if (tab === 'sfx') return renderSfx(); if (tab === 'fx') return renderFx(); renderMusic(); }
  function renderInst() {
    $('#ssBody').innerHTML = `<div class="ss-inst">${FAMILIES.map(f => `<div class="ss-fam">${esc(f)}</div>${INSTRUMENTS.filter(i => i.family === f).map(i => `<button data-try="${i.id}"><b>${esc(i.name)}</b><small>${esc(i.region)}</small></button>`).join('')}`).join('')}</div>`;
    $('#ssBody').querySelectorAll('[data-try]').forEach(b => b.onclick = () => { ctx.resume(); const inst = instById(b.dataset.try), t = ctx.currentTime + 0.05; if (inst.model === 'drum') (KITS[inst.p.kit] || KITS.rock).forEach((_, k) => playNote(ctx, master, inst, k, t + k * 0.26, 0.2)); else [60, 64, 67, 72].forEach((m, k) => playNote(ctx, master, inst, m, t + k * 0.28, 0.45)); });
  }

  // ------------------------------------------------------------ musique
  const lignes = tr => { const inst = instById(tr.inst); if (inst.model === 'drum') return (KITS[inst.p.kit] || KITS.rock).map((n, k) => ({ p: k, label: n, sc: true })); const sc = SCALES[song.scale] || SCALES.majeure; return Array.from({ length: 73 }, (_, i) => 96 - i).map(m => ({ p: m, label: noteName(m), sc: sc.includes(((m - song.key) % 12 + 12) % 12), c: m % 12 === 0, noir: [1, 3, 6, 8, 10].includes(m % 12) })); };
  const KW = 74, TH = 20, VH = 54; let geo = null;
  function dessine() {
    const c = $('#ssRoll'); if (!c || !song.tracks[cur]) return; const r = c.getBoundingClientRect(), dpr = devicePixelRatio || 1, w = Math.max(50, r.width), h = Math.max(50, r.height); if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); const tr = song.tracks[cur], L = lignes(tr), drum = instById(tr.inst).model === 'drum', rh = drum ? Math.min(34, (h - TH - VH) / L.length) : 15, total = song.bars * song.steps, cw = vue.cw, zoneH = h - TH - VH;
    if (vue.y == null) { const m = tr.notes.length ? tr.notes.reduce((a, n) => a + n.p, 0) / tr.notes.length : 66; vue.y = drum ? 0 : (96 - m) * rh - zoneH / 2; } vue.y = Math.max(0, Math.min(Math.max(0, L.length * rh - zoneH), vue.y)); vue.x = Math.max(0, Math.min(Math.max(0, total * cw - (w - KW) + 40), vue.x));
    if (jeu) { const x = ((ctx.currentTime - jeu.t0) / pasDe(song)); const X = ((x % total) + total) % total * cw; if (X < vue.x || X > vue.x + w - KW - 60) vue.x = Math.max(0, X - 40); }
    geo = { L, rh, cw, total, w, h, drum, zoneH }; const X = s => KW + s * cw - vue.x, Y = i => TH + i * rh - vue.y;
    g.fillStyle = '#17181a'; g.fillRect(0, 0, w, h); g.save(); g.beginPath(); g.rect(KW, TH, w - KW, zoneH); g.clip();
    L.forEach((l, i) => { const y = Y(i); if (y > h || y + rh < TH) return; g.fillStyle = drum ? (i & 1 ? '#1b1c1f' : '#1e1f22') : l.sc ? '#202226' : '#18191b'; g.fillRect(KW, y, w, rh - 1); if (l.c) { g.fillStyle = '#34373d'; g.fillRect(KW, y + rh - 1, w, 1); } });
    for (let s = Math.floor(vue.x / cw); s <= total && X(s) < w; s++) { const bar = s % song.steps === 0, bt = s % 4 === 0; if (!bar && !bt && cw < 10) continue; g.fillStyle = bar ? '#4a4d55' : bt ? '#303238' : '#24262a'; g.fillRect(X(s), TH, 1, zoneH); }
    if (total * cw - vue.x < w) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(X(total), TH, w, zoneH); }
    const idx = new Map(L.map((l, i) => [l.p, i])), barre = (n, col, al) => { const i = idx.get(n.p); if (i == null) return; const x = X(n.s), y = Y(i), lw = Math.max(3, (n.l || 1) * cw - 2); if (x > w || x + lw < KW || y > TH + zoneH || y + rh < TH) return; g.globalAlpha = al; g.fillStyle = col; g.beginPath(); g.roundRect(x + 1, y + 1, lw, rh - 3, 2); g.fill(); g.globalAlpha = 1; };
    if (!drum) song.tracks.forEach((t, k) => { if (k !== cur && !t.mute && instById(t.inst).model !== 'drum') t.notes.forEach(n => barre(n, COUL[k % COUL.length], 0.16)); }); const col = COUL[cur % COUL.length]; tr.notes.forEach(n => barre(n, col, 0.42 + 0.58 * (n.v ?? 0.8)));
    if (jeu) { const x = X((((ctx.currentTime - jeu.t0) / pasDe(song)) % total + total) % total); g.fillStyle = '#ffd24a'; g.fillRect(x, TH, 1.5, zoneH); } g.restore();
    // clavier, mesures, force des notes
    L.forEach((l, i) => { const y = Y(i); if (y + rh < TH || y > TH + zoneH) return; g.save(); g.beginPath(); g.rect(0, TH, KW, zoneH); g.clip(); g.fillStyle = drum ? '#232428' : l.noir ? '#1c1d20' : '#2c2e33'; g.fillRect(0, y, KW - 1, rh - 1); g.fillStyle = l.c ? '#8fb4ff' : l.sc ? '#b9bbc0' : '#6b6e75'; g.font = (l.c ? '600 ' : '') + '10px "Segoe UI", sans-serif'; g.textBaseline = 'middle'; g.fillText(l.label, 6, y + rh / 2, KW - 10); g.restore(); });
    g.fillStyle = '#1f2023'; g.fillRect(0, 0, w, TH); g.fillStyle = '#808389'; g.font = '10px "Segoe UI", sans-serif'; g.textBaseline = 'middle'; for (let b = 0; b < song.bars; b++) { const x = X(b * song.steps); if (x > KW - 5 && x < w) { g.fillStyle = '#4a4d55'; g.fillRect(x, 0, 1, TH); g.fillStyle = '#9b9ea5'; if (cw * song.steps > 26 || b % 4 === 0) g.fillText(b + 1, x + 4, TH / 2); } }
    g.fillStyle = '#1b1c1f'; g.fillRect(0, h - VH, w, VH); g.fillStyle = '#111214'; g.fillRect(0, h - VH, w, 1); g.save(); g.beginPath(); g.rect(KW, h - VH, w, VH); g.clip(); tr.notes.forEach(n => { const x = X(n.s), v = (n.v ?? 0.8) * (VH - 8); if (x < KW - 5 || x > w) return; g.fillStyle = col; g.globalAlpha = 0.75; g.fillRect(x + 1, h - v - 1, Math.max(2, Math.min(6, cw - 3)), v); g.globalAlpha = 1; }); g.restore(); g.fillStyle = '#1f2023'; g.fillRect(0, h - VH + 1, KW - 1, VH); g.fillStyle = '#808389'; g.fillText('Force', 6, h - VH / 2);
  }
  function branche(c) {
    const pos = e => { const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return { x, y, s: Math.floor((x - KW + vue.x) / geo.cw), i: Math.floor((y - TH + vue.y) / geo.rh), fs: (x - KW + vue.x) / geo.cw }; };
    const sous = q => { const l = geo.L[q.i]; return l && song.tracks[cur].notes.find(n => n.p === l.p && q.fs >= n.s && q.fs < n.s + (n.l || 1)); };
    let act = null;
    c.onpointerdown = e => {
      if (!geo) return; const q = pos(e), tr = song.tracks[cur], inst = instById(tr.inst); c.setPointerCapture(e.pointerId);
      if (q.y < TH) { if (q.x > KW) play(Math.max(0, Math.min(geo.total - 1, q.s))); return; }
      if (q.y > geo.h - VH) { garde(); act = { t: 'force' }; return force(q); }
      if (q.x < KW) { const l = geo.L[q.i]; if (l) essaie(inst, l.p); return; }
      const n = sous(q); if (e.button === 2 || e.altKey) { if (n) { garde(); tr.notes.splice(tr.notes.indexOf(n), 1); majPistes(); } act = { t: 'gomme' }; return dessine(); }
      if (n) { garde(); const bord = !geo.drum && q.fs > n.s + (n.l || 1) - Math.min(0.45, 7 / geo.cw); act = { t: bord ? 'long' : 'bouge', n, ds: q.s - n.s, s0: n.s, p0: n.p, l0: n.l, bouge: false }; if (!bord) essaie(inst, n.p, n.v); return; }
      const l = geo.L[q.i]; if (!l || q.s < 0 || q.s >= geo.total) return; garde(); const m = { p: l.p, s: q.s, l: 1, v: 0.8 }; tr.notes.push(m); act = { t: geo.drum ? 'ok' : 'long', n: m, neuf: true }; essaie(inst, m.p, 0.8); majPistes(); dessine();
    };
    const force = q => { const tr = song.tracks[cur], v = Math.max(0.05, Math.min(1, (geo.h - q.y) / (VH - 8))); let t = false; tr.notes.forEach(n => { if (Math.abs(n.s - q.fs + 0.3) < 0.7) { n.v = +v.toFixed(2); t = true; } }); if (t) dessine(); };
    c.onpointermove = e => {
      if (!geo) return; const q = pos(e); if (!act) { const n = q.x > KW && q.y > TH && q.y < geo.h - VH && sous(q); c.style.cursor = n ? (!geo.drum && q.fs > n.s + (n.l || 1) - Math.min(0.45, 7 / geo.cw) ? 'ew-resize' : 'grab') : q.y > geo.h - VH ? 'ns-resize' : 'crosshair'; return; }
      if (act.t === 'force') return force(q); if (act.t === 'gomme') { const n = sous(q); if (n) { const l = song.tracks[cur].notes; l.splice(l.indexOf(n), 1); dessine(); } return; }
      if (act.t === 'long') act.n.l = Math.max(1, Math.min(geo.total - act.n.s, q.s - act.n.s + 1)); if (act.t === 'bouge') { const l = geo.L[q.i], s = Math.max(0, Math.min(geo.total - (act.n.l || 1), q.s - act.ds)); if (l && (l.p !== act.n.p || s !== act.n.s)) { act.bouge = true; if (l.p !== act.n.p) essaie(instById(song.tracks[cur].inst), l.p, act.n.v); act.n.p = l.p; act.n.s = s; } } dessine();
    };
    c.onpointerup = () => { if (act && act.t === 'bouge' && !act.bouge) { const l = song.tracks[cur].notes; l.splice(l.indexOf(act.n), 1); majPistes(); } act = null; dessine(); };
    c.oncontextmenu = e => e.preventDefault();
    c.onwheel = e => { e.preventDefault(); if (e.ctrlKey) { const r = c.getBoundingClientRect(), x = e.clientX - r.left - KW, a = (x + vue.x) / vue.cw; vue.cw = Math.max(4, Math.min(48, vue.cw * (e.deltaY < 0 ? 1.15 : 0.87))); vue.x = a * vue.cw - x; } else if (e.shiftKey || (geo && geo.drum)) vue.x += e.deltaY || e.deltaX; else { vue.y += e.deltaY * 0.6; vue.x += e.deltaX; } dessine(); };
  }
  const cherche = k => song.tracks[k];
  function majPistes() {
    const box = $('#ssPistes'); if (!box) return;
    box.innerHTML = song.tracks.map((t, k) => `<div class="ss-piste${k === cur ? ' on' : ''}" data-tr="${k}"><i style="background:${COUL[k % COUL.length]}"></i><b>${esc(t.name)}</b><button data-mute="${k}" class="${t.mute ? 'act' : ''}" title="Couper cette piste">M</button><button data-solo="${k}" class="${t.solo ? 'act solo' : ''}" title="N'entendre que cette piste">S</button><small>${esc(instById(t.inst).name)}</small><div><input type="range" data-vol="${k}" min="0" max="1" step="0.01" value="${t.volume ?? 0.8}" title="Volume"><input type="range" data-pan="${k}" min="-1" max="1" step="0.05" value="${t.pan || 0}" title="Gauche, droite"></div></div>`).join('');
    const regle = () => { if (jeu) jeu.mix.regle(); };
    box.querySelectorAll('[data-tr]').forEach(el => el.onclick = e => { if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return; if (cur !== +el.dataset.tr) { cur = +el.dataset.tr; vue.y = null; } renderMusic(); });
    box.querySelectorAll('[data-mute]').forEach(b => b.onclick = () => { const t = cherche(+b.dataset.mute); t.mute = !t.mute; regle(); majPistes(); dessine(); }); box.querySelectorAll('[data-solo]').forEach(b => b.onclick = () => { const t = cherche(+b.dataset.solo); t.solo = !t.solo; regle(); majPistes(); });
    box.querySelectorAll('[data-vol]').forEach(r => { r.oninput = () => { cherche(+r.dataset.vol).volume = +r.value; regle(); }; r.ondblclick = () => { r.value = 0.8; r.oninput(); }; }); box.querySelectorAll('[data-pan]').forEach(r => { r.oninput = () => { cherche(+r.dataset.pan).pan = +r.value; regle(); }; r.ondblclick = () => { r.value = 0; r.oninput(); }; });
  }
  const glisse = (k, nom, a, b, st, v, u = '') => `<label>${nom}<input type="range" data-reg="${k}" min="${a}" max="${b}" step="${st}" value="${v}"><output>${u ? (v > 0 ? '+' : '') + v + u : Math.round(v * 100)}</output></label>`;
  function renderMusic() {
    const tr = song.tracks[cur], sel = (l, v) => l.map(([k, n]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${esc(n)}</option>`).join('');
    $('#ssBody').innerHTML = `<div class="ss-side">
        <div class="ss-bloc"><h3>Composer pour moi</h3>
          <label>Style<select id="cStyle">${sel(Object.entries(STYLES).map(([k, s]) => [k, s.nom]), reg.style)}</select></label>
          <label>Intensité<input type="range" id="cForce" min="0" max="1" step="0.05" value="${reg.intensite}"><output>${Math.round(reg.intensite * 100)}</output></label>
          <label>Longueur<select id="cBars">${sel([[4, '4 mesures'], [8, '8 mesures'], [16, '16 mesures'], [32, '32 mesures'], [48, '48 mesures']], reg.mesures)}</select></label>
          <div class="ss-duo"><button class="ss-btn pri" id="cGo" title="Accords, thème, contre-chant, basse et batterie">Composer</button><button class="ss-btn" id="cPiste" title="Recompose seulement la piste choisie">Refaire la piste</button></div></div>
        <div class="ss-bloc" style="padding:7px 0 0;gap:4px"><h3 style="padding:0 8px"><span>Pistes</span><span class="ss-duo"><button class="ss-btn" id="ssNewTrack">Ajouter</button><button class="ss-btn" id="ssDelTrack"${song.tracks.length < 2 ? ' disabled' : ''}>Supprimer</button></span></h3><div id="ssPistes"></div></div>
        <div class="ss-bloc"><h3>Piste choisie</h3>
          <label><span>Nom</span><input type="text" id="ssTrName" value="${esc(tr.name)}"></label><label>Instrument<select id="ssInst">${instOptions(tr.inst)}</select></label>
          ${glisse('rev', 'Réverbération', 0, 1, 0.01, tr.rev || 0)}${glisse('echo', 'Écho', 0, 1, 0.01, tr.echo || 0)}${glisse('grave', 'Graves', -12, 12, 1, tr.grave || 0, ' dB')}${glisse('aigu', 'Aigus', -12, 12, 1, tr.aigu || 0, ' dB')}</div>
        <div class="ss-bloc"><h3>Morceau</h3>
          <label>Lieu<select id="ssLieu">${sel(Object.entries(LIEUX_MUSIQUE).map(([k, l]) => [k, l[0]]), song.lieu)}</select></label>
          <label>Tonalité<select id="ssKey">${sel(NOTE_NAMES.map((n, k) => [k, n]), song.key)}</select></label><label>Gamme<select id="ssScale">${sel(Object.keys(SCALES).map(s => [s, s]), song.scale)}</select></label>
          <label>Mesure<select id="ssSteps">${sel([[16, '4 temps'], [12, '3 temps']], song.steps)}</select></label>
          <label>Swing<input type="range" id="ssSwing" min="0" max="0.8" step="0.02" value="${song.swing || 0}"><output>${Math.round((song.swing || 0) * 100)}</output></label></div>
        <p class="ss-aide">Clic : ajouter une note, glisser pour l'allonger ou la déplacer. Clic droit : effacer. Ctrl + molette : zoom. Espace : lecture. Ctrl + Z : annuler.</p>
      </div>
      <div class="ss-main"><div class="ss-bar">
          <button class="ss-btn pri" id="ssPlay" style="width:70px">${jeu ? 'Stop' : 'Lecture'}</button><label><input type="checkbox" id="ssLoop" checked> en boucle</label>
          <label>Tempo <input type="number" id="ssTempo" min="40" max="240" value="${song.tempo}" style="width:58px"></label><label>Mesures <input type="number" id="ssBars" min="1" max="96" value="${song.bars}" style="width:52px"></label>
          <span class="ss-grow"></span><label><span>Nom</span> <input type="text" id="ssName" value="${esc(song.name)}" style="width:130px"></label><button class="ss-btn" id="ssOpen">Ouvrir</button>
          <select id="ssFmt" title="Format du fichier">${sel([['boucle', 'WAV, boucle parfaite'], ['wav', 'WAV avec fin naturelle'], ['wav24', 'WAV 24 bits'], ['stems', 'Une piste par fichier'], ['midi', 'Partition MIDI']], reg.fmt || 'boucle')}</select><button class="ss-btn pri" id="ssSave">Enregistrer</button></div>
        <div class="ss-toile"><canvas id="ssRoll"></canvas></div></div>`;
    majPistes(); branche($('#ssRoll')); dessine(); const rep = () => { if (jeu) play(); };
    $('#cStyle').onchange = e => { reg.style = e.target.value; }; $('#cBars').onchange = e => { reg.mesures = +e.target.value; }; $('#cForce').oninput = e => { reg.intensite = +e.target.value; e.target.nextElementSibling.textContent = Math.round(reg.intensite * 100); }; $('#ssFmt').onchange = e => { reg.fmt = e.target.value; };
    $('#cGo').onclick = () => { garde(); const nom = song.name; song = compose(reg); if (nom && !Object.values(STYLES).some(s => s.nom === nom) && nom !== 'Musique') song.name = nom; cur = 0; vue.x = 0; vue.y = null; stop(); renderMusic(); play(); };
    $('#cPiste').onclick = () => { const s = compose({ style: song.style, mesures: song.bars, tonalite: song.key, gamme: song.scale, tempo: song.tempo, intensite: reg.intensite }), t = s.tracks.find(x => x.role === tr.role); if (!t || s.steps !== song.steps) return env.toast('Cette piste a été ajoutée à la main : choisis une piste créée par « Composer ».', true); garde(); tr.notes = t.notes; majPistes(); dessine(); rep(); };
    $('#ssNewTrack').onclick = () => { garde(); song.tracks.push({ name: `Piste ${song.tracks.length + 1}`, inst: 'cordes', volume: 0.7, pan: 0, rev: 0.3, echo: 0, mute: false, notes: [] }); cur = song.tracks.length - 1; rep(); renderMusic(); };
    $('#ssDelTrack').onclick = () => { if (song.tracks.length < 2) return; garde(); song.tracks.splice(cur, 1); cur = Math.max(0, cur - 1); vue.y = null; rep(); renderMusic(); };
    $('#ssTrName').onchange = e => { tr.name = e.target.value.slice(0, 40) || tr.name; majPistes(); };
    $('#ssInst').onchange = e => { garde(); const was = instById(tr.inst).model === 'drum'; tr.inst = e.target.value; if (was !== (instById(tr.inst).model === 'drum')) { tr.notes = []; vue.y = null; } renderMusic(); };
    $('#ssBody').querySelectorAll('[data-reg]').forEach(r => { r.oninput = () => { const k = r.dataset.reg; tr[k] = +r.value; r.nextElementSibling.textContent = k === 'grave' || k === 'aigu' ? (tr[k] > 0 ? '+' : '') + tr[k] + ' dB' : Math.round(tr[k] * 100); if (jeu) jeu.mix.regle(); }; });
    $('#ssPlay').onclick = () => (jeu ? stop() : play()); $('#ssLieu').onchange = e => { song.lieu = e.target.value; rep(); }; $('#ssSwing').oninput = e => { song.swing = +e.target.value; e.target.nextElementSibling.textContent = Math.round(song.swing * 100); };
    $('#ssTempo').onchange = e => { garde(); song.tempo = Math.max(40, Math.min(240, +e.target.value || 110)); rep(); };
    $('#ssBars').onchange = e => { garde(); song.bars = Math.max(1, Math.min(96, +e.target.value || 4)); song.tracks.forEach(t => { t.notes = t.notes.filter(n => n.s < song.bars * song.steps); }); rep(); renderMusic(); };
    $('#ssSteps').onchange = e => { garde(); song.steps = +e.target.value; song.tracks.forEach(t => { t.notes = t.notes.filter(n => n.s < song.bars * song.steps); }); rep(); renderMusic(); };
    $('#ssKey').onchange = e => { garde(); const d = +e.target.value - song.key; song.key = +e.target.value; song.tracks.forEach(t => { if (instById(t.inst).model !== 'drum') t.notes.forEach(n => { n.p += d; }); }); rep(); dessine(); }; $('#ssScale').onchange = e => { garde(); song.scale = e.target.value; dessine(); };
    $('#ssName').onchange = e => { song.name = safe(e.target.value); }; $('#ssSave').onclick = saveSong; $('#ssOpen').onclick = openSong;
  }

  async function saveSong() {
    const name = safe($('#ssName').value), f = $('#ssFmt').value, b = $('#ssSave'); song.name = name; b.disabled = true; msg('Rendu de la musique…');
    try {
      await new Promise(r => setTimeout(r, 30)); let dit;
      if (f === 'midi') { await env.writeBinary(`assets/sons/${name}.mid`, enBase64(midi(song))); dit = `Partition enregistrée : assets/sons/${name}.mid`; }
      else if (f === 'stems') { let k = 0; for (let i = 0; i < song.tracks.length; i++) { if (song.tracks[i].mute || !song.tracks[i].notes.length) continue; msg(`Piste ${i + 1} sur ${song.tracks.length}…`); const r = await renderSong(song, { piste: i, boucle: true }); await env.writeBinary(`assets/sons/${name}/${i + 1} ${safe(song.tracks[i].name)}.wav`, enBase64(wav(r.canaux, r.sr, 16, true))); k++; } dit = `${k} pistes enregistrées dans assets/sons/${name}. Même durée : le jeu peut les ajouter ou les couper selon l'action.`; }
      else { const r = await renderSong(song, { boucle: f === 'boucle' }); await env.writeBinary(`assets/sons/${name}.wav`, enBase64(wav(r.canaux, r.sr, f === 'wav24' ? 24 : 16, f === 'boucle'))); dit = `Musique enregistrée : assets/sons/${name}.wav (${r.duree.toFixed(1)} s)`; }
      await env.writeText(`assets/sons/${name}.maxysong`, JSON.stringify(song)); await env.refresh(); env.toast(dit);
    } catch (e) { env.toast('La musique n\'a pas pu être enregistrée : ' + (e.message || e), true); } finally { msg(''); if (b.isConnected) b.disabled = false; }
  }
  async function openSong() {
    const list = (await env.files()).filter(f => f.endsWith('.maxysong')); if (!list.length) return env.toast('Aucune musique enregistrée dans ce projet.');
    const b = $('#ssOpen'), s = document.createElement('select'); s.innerHTML = '<option value="">Choisis une musique</option>' + list.map(f => `<option value="${esc(f)}">${esc(f.split('/').pop().replace(/\.maxysong$/, ''))}</option>`).join(''); b.replaceWith(s); s.focus();
    s.onchange = async () => { if (!s.value) return; try { const n = normaliseSong(JSON.parse(await env.readText(s.value))); garde(); song = n; cur = 0; vue.x = 0; vue.y = null; stop(); renderMusic(); } catch { env.toast('Ce fichier de musique est illisible.', true); renderMusic(); } };
  }

  // ------------------------------------------------------------ bruitages réalistes
  const RFX = [['taille', 'Taille', 0.3, 3, 0.05, 'Petit objet ou gros objet'], ['durete', 'Dureté', 0, 1, 0.02, 'Choc mou ou sec'], ['brillance', 'Brillance', 0, 1, 0.02, 'Son sourd ou clair'], ['force', 'Puissance', 0, 1, 0.02, 'Régime d\'un moteur'], ['distance', 'Distance', 0, 1, 0.02, 'Tout près ou au loin'], ['hauteur', 'Hauteur', -12, 12, 1, 'Plus grave ou plus aigu'], ['duree', 'Durée', 0.4, 3, 0.05, 'Plus court ou plus long'], ['espace', 'Écho du lieu', 0, 2, 0.05, '']];
  const lire = p => { ctx.resume(); if (fx.src) { try { fx.src.stop(); } catch { /* fini */ } fx.src = null; } const b = ctx.createBuffer(2, p.g.length, p.sr); b.copyToChannel(p.g, 0); b.copyToChannel(p.d, 1); const s = ctx.createBufferSource(); s.buffer = b; s.loop = p.boucle; s.connect(master); s.start(); if (p.boucle) s.stop(ctx.currentTime + Math.max(6, p.duree * 2)); fx.src = s; };
  const ecoute = i => { fx.choix = i; $('#ssBody').querySelectorAll('.ss-prise').forEach((x, k) => x.classList.toggle('on', k === i)); if (fx.prises[i]) lire(fx.prises[i]); };
  function prises(joue = true) { fx.prises = Array.from({ length: 5 }, (_, i) => fabrique(fx.id, { ...fx.o, graine: fx.o.graine + i })); const T = $('#ssBody').querySelectorAll('.ss-prise'); fx.prises.forEach((p, i) => { onde(T[i].querySelector('canvas'), p); T[i].querySelector('em').textContent = p.duree.toFixed(1) + ' s'; }); if (joue) ecoute(fx.choix); }
  function onde(c, p) { const w = c.width = Math.max(100, c.clientWidth * (devicePixelRatio || 1)), h = c.height = Math.max(40, c.clientHeight * (devicePixelRatio || 1)), g = c.getContext('2d'); g.fillStyle = '#5b9bff'; const n = p.g.length; for (let x = 0; x < w; x++) { let m = 0; for (let i = x / w * n | 0, f = (x + 1) / w * n | 0; i < f; i += 3) m = Math.max(m, Math.abs(p.g[i]), Math.abs(p.d[i])); const v = Math.max(1, m * h * 0.46); g.fillRect(x, h / 2 - v, 1, v * 2); } }
  function renderFx() {
    const S = SONS[fx.id];
    $('#ssBody').innerHTML = `<div class="ss-side"><div class="ss-bloc"><h3>${esc(S.nom)}</h3>${RFX.map(([k, n, a, b, st, t]) => `<label title="${esc(t)}">${n}<input type="range" data-fx="${k}" min="${a}" max="${b}" step="${st}" value="${fx.o[k]}"><output>${fmt(k, fx.o[k])}</output></label>`).join('')}
        <label>Lieu<select id="fxLieu"><option value="">Naturel pour ce son</option>${Object.entries(LIEUX_NOMS).map(([k, n]) => `<option value="${k}"${fx.o.lieu === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <div class="ss-duo"><button class="ss-btn" id="fxNeuf">Cinq autres prises</button><button class="ss-btn" id="fxZero">Réglages naturels</button></div></div>
        <div class="ss-bloc"><h3>Enregistrer dans le projet</h3><label><span>Nom</span><input type="text" id="fxNom" value="${esc(S.nom.replace(/ \(.*\)/, ''))}"></label><div class="ss-duo"><button class="ss-btn pri" id="fxSave">Cette prise</button><button class="ss-btn" id="fxTout" title="Le jeu en choisit une au hasard : le son ne se répète pas">Les cinq</button></div></div>
        <p class="ss-aide">Chaque son existe en cinq prises différentes, comme dans un vrai studio. Ces sons sont calculés sur ton ordinateur : ils sont à toi.</p></div>
      <div class="ss-main"><div class="ss-prises">${[1, 2, 3, 4, 5].map((n, i) => `<button class="ss-prise${i === fx.choix ? ' on' : ''}" data-prise="${i}"><canvas></canvas><span>Prise ${n}</span><em></em></button>`).join('')}</div><div class="ss-inst">${FAMILLES_SONS.map(f => `<div class="ss-fam">${esc(f)}</div>${Object.entries(SONS).filter(([, s]) => s.famille === f).map(([k, s]) => `<button data-son="${k}" class="${k === fx.id ? 'on' : ''}"><b>${esc(s.nom)}</b></button>`).join('')}`).join('')}</div></div>`;
    const B = $('#ssBody'); B.querySelectorAll('[data-prise]').forEach(b => b.onclick = () => ecoute(+b.dataset.prise)); B.querySelectorAll('[data-son]').forEach(b => b.onclick = () => { fx.id = b.dataset.son; fx.choix = 0; const y = B.querySelector('.ss-inst').scrollTop; renderFx(); B.querySelector('.ss-inst').scrollTop = y; prises(); });
    B.querySelectorAll('[data-fx]').forEach(r => { r.oninput = () => { fx.o[r.dataset.fx] = +r.value; r.nextElementSibling.textContent = fmt(r.dataset.fx, +r.value); }; r.onchange = () => prises(); r.ondblclick = () => { r.value = REGLAGES[r.dataset.fx]; r.oninput(); prises(); }; });
    $('#fxLieu').onchange = e => { fx.o.lieu = e.target.value || null; prises(); }; $('#fxNeuf').onclick = () => { fx.o.graine += 5; prises(); }; $('#fxZero').onclick = () => { fx.o = { ...REGLAGES }; renderFx(); prises(); };
    const ecrit = async (n, p) => env.writeBinary(`assets/sons/${n}.wav`, enBase64(wav([p.g, p.d], p.sr, 16, p.boucle)));
    $('#fxSave').onclick = async () => { const n = safe($('#fxNom').value); try { await ecrit(n, fx.prises[fx.choix]); await env.refresh(); env.toast(`Son enregistré : assets/sons/${n}.wav`); } catch (e) { env.toast('Le son n\'a pas pu être enregistré : ' + (e.message || e), true); } };
    $('#fxTout').onclick = async () => { const n = safe($('#fxNom').value); try { for (let i = 0; i < 5; i++) await ecrit(`${n} ${i + 1}`, fx.prises[i]); await env.refresh(); env.toast(`Cinq prises enregistrées dans assets/sons : ${n} 1 à ${n} 5`); } catch (e) { env.toast('Le son n\'a pas pu être enregistré : ' + (e.message || e), true); } };
    prises(false);
  }
  const fmt = (k, v) => (k === 'hauteur' ? (v > 0 ? '+' : '') + v : k === 'taille' || k === 'duree' ? 'x' + (+v).toFixed(1) : Math.round(v * 100));

  // ------------------------------------------------------------ effets rétro (générateur 8 bits)
  const SFX_PARAMS = [
    ['freq', 'Hauteur de départ (Hz)', 40, 3000, 1], ['freqEnd', 'Hauteur de fin (Hz, 0 : fixe)', 0, 3000, 1], ['attack', 'Attaque (s)', 0, 1, 0.005], ['sustain', 'Tenue (s)', 0, 1.5, 0.005],
    ['decay', 'Chute (s)', 0.01, 2, 0.005], ['vibRate', 'Vibrato : vitesse (Hz)', 0, 30, 0.1], ['vibDepth', 'Vibrato : profondeur', 0, 0.6, 0.01], ['arpAt', 'Saut de note à (s)', 0, 0.5, 0.005],
    ['arpRatio', 'Saut de note : rapport', 0.5, 2.5, 0.01], ['repeat', 'Répétition (s, 0 : non)', 0, 0.5, 0.005], ['noise', 'Bruit', 0, 1, 0.01], ['lowpass', 'Filtre passe-bas (Hz)', 200, 12000, 10],
    ['highpass', 'Filtre passe-haut (Hz)', 20, 4000, 5], ['volume', 'Volume', 0.05, 1, 0.01]
  ];
  function renderSfx() {
    $('#ssBody').innerHTML = `<div class="ss-side"><div class="ss-inst" style="grid-template-columns:1fr;flex:none">${Object.entries(SFX_KINDS).map(([k, n]) => `<button class="${sfx.kind === k ? 'on' : ''}" data-kind="${k}"><b>${n}</b></button>`).join('')}</div><div class="ss-bloc"><div class="ss-duo"><button class="ss-btn" id="sfxMut">Varier un peu</button><button class="ss-btn" id="sfxRnd">Au hasard</button></div></div></div>
      <div class="ss-main"><div class="ss-bar"><button class="ss-btn pri" id="sfxPlay">Écouter</button>
        <label>Forme <select id="sfxWave">${[['square', 'Carrée'], ['sawtooth', 'Dents de scie'], ['triangle', 'Triangle'], ['sine', 'Ronde'], ['noise', 'Bruit']].map(([w, n]) => `<option value="${w}"${sfx.wave === w ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <span class="ss-grow"></span><label><span>Nom</span> <input type="text" id="sfxName" value="${sfx.kind}" style="width:140px"></label><button class="ss-btn pri" id="sfxSave">Enregistrer</button></div>
        <div class="ss-bloc" style="overflow:auto"><canvas id="sfxWaveC" width="900" height="90" style="width:100%;height:80px;background:var(--b);border-radius:2px"></canvas>${SFX_PARAMS.map(([k, l, a, b, st]) => `<label style="grid-template-columns:170px 1fr 48px">${l}<input type="range" data-sp="${k}" min="${a}" max="${b}" step="${st}" value="${sfx[k] ?? 0}"><output data-sv="${k}">${(+sfx[k] || 0).toFixed(st < 1 ? 2 : 0)}</output></label>`).join('')}</div></div>`;
    const go = () => { ctx.resume(); playSfx(ctx, master, sfx, ctx.currentTime + 0.02); drawWave(); };
    $('#ssBody').querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { sfx = sfxPreset(b.dataset.kind); renderSfx(); go(); });
    $('#sfxMut').onclick = () => { sfx = sfxMutate(sfx); renderSfx(); go(); };
    $('#sfxRnd').onclick = () => { const ks = Object.keys(SFX_KINDS); sfx = sfxMutate(sfxPreset(ks[Math.floor(Math.random() * ks.length)])); renderSfx(); go(); };
    $('#sfxPlay').onclick = go;
    $('#sfxWave').onchange = e => { sfx.wave = e.target.value; sfx.noise = sfx.wave === 'noise' ? 1 : Math.min(sfx.noise, 0.9); go(); };
    $('#ssBody').querySelectorAll('[data-sp]').forEach(r => { r.oninput = () => { sfx[r.dataset.sp] = +r.value; $(`[data-sv="${r.dataset.sp}"]`).textContent = (+r.value).toFixed(+r.step < 1 ? 2 : 0); }; r.onchange = go; });
    $('#sfxSave').onclick = async () => { const name = safe($('#sfxName').value); try { const buf = await renderSfxBuffer(sfx); await env.writeBinary(`assets/sons/${name}.wav`, enBase64(wav([buf.getChannelData(0)], buf.sampleRate))); await env.refresh(); env.toast(`Effet enregistré : assets/sons/${name}.wav`); } catch (e) { env.toast('L\'effet n\'a pas pu être enregistré : ' + (e.message || e), true); } };
    drawWave();
  }
  async function drawWave() {
    const c = $('#sfxWaveC'); if (!c) return;
    const buf = await renderSfxBuffer(sfx), d = buf.getChannelData(0), g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height); g.strokeStyle = '#8fb4ff'; g.beginPath();
    for (let x = 0; x < c.width; x++) { const i0 = Math.floor(x / c.width * d.length), i1 = Math.floor((x + 1) / c.width * d.length); let mn = 1, mx = -1; for (let i = i0; i < i1; i++) { mn = Math.min(mn, d[i]); mx = Math.max(mx, d[i]); } g.moveTo(x, 45 - mx * 42); g.lineTo(x, 45 - mn * 42); }
    g.stroke();
  }
  render();
  return { close };
}
