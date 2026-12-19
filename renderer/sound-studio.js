// Studio son de MaxyEngine : composer des musiques (pistes, piano roll, instruments du monde entier) et fabriquer
// des effets sonores (pièce, saut, laser, explosion…). Tout est synthétisé (aucun échantillon enregistré) :
// cordes pincées par Karplus-Strong, cloches et lames par FM, vents et cordes frottées par synthèse soustractive,
// percussions par bruit et oscillateurs. Les sons sont enregistrés en WAV dans assets/sons du projet.

// ---------------------------------------------------------------- instruments
// model : pluck (corde pincée), fm (cloche, lame, piano électrique), sub (soustractif : vents, cordes frottées, cuivres, orgue),
// drum (percussion), voice (chœur, formants)
const I = (id, name, family, region, model, p = {}) => ({ id, name, family, region, model, p });
export const INSTRUMENTS = [
  // claviers
  I('piano', 'Piano', 'Claviers', 'Monde', 'fm', { ratio: 1, index: 1.4, decay: 1.6, bright: 0.6, attack: 0.002 }),
  I('epiano', 'Piano électrique', 'Claviers', 'Monde', 'fm', { ratio: 1, index: 2.2, decay: 1.4, bright: 0.4, tine: 14 }),
  I('clavecin', 'Clavecin', 'Claviers', 'Europe', 'pluck', { damp: 0.995, bright: 0.9, decay: 1.2 }),
  I('orgue', 'Orgue', 'Claviers', 'Europe', 'sub', { wave: 'organ', attack: 0.01, release: 0.08, cutoff: 5000 }),
  I('orgue-eglise', "Orgue d'église", 'Claviers', 'Europe', 'sub', { wave: 'organ2', attack: 0.06, release: 0.4, cutoff: 6000, reverb: 0.5 }),
  I('accordeon', 'Accordéon', 'Claviers', 'Europe', 'sub', { wave: 'saw', detune: 9, attack: 0.04, release: 0.1, cutoff: 2600, vib: 0.002 }),
  I('celesta', 'Célesta', 'Claviers', 'Europe', 'fm', { ratio: 4, index: 0.6, decay: 1.4, bright: 0.8 }),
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
export const SCALES = {
  majeure: [0, 2, 4, 5, 7, 9, 11], mineure: [0, 2, 3, 5, 7, 8, 10], pentatonique: [0, 2, 4, 7, 9], 'pentatonique mineure': [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10], dorien: [0, 2, 3, 5, 7, 9, 10], 'hijaz (oriental)': [0, 1, 4, 5, 7, 8, 10], 'raga bhairav': [0, 1, 4, 5, 7, 8, 11],
  'japonaise (in)': [0, 1, 5, 7, 8], 'pélog (gamelan)': [0, 1, 3, 7, 8], chromatique: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
};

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
function pluckBuffer(ctx, freq, dur, p) {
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
  g.gain.setValueAtTime(g.gain.value || peak * sustain, t + Math.max(a, dur));
  g.gain.setTargetAtTime(0, t + Math.max(a, dur), Math.max(0.01, rel) / 3);
  return g;
}
const FORMANTS = { a: [800, 1150, 2900], o: [450, 800, 2830], u: [325, 700, 2530], e: [400, 1600, 2700], i: [300, 2200, 3000] };

/** Joue une note : inst (objet de INSTRUMENTS), midi (hauteur), t (début), dur (s), vel (0..1). Les percussions : midi = numéro de l'élément. */
export function playNote(ctx, dest, inst, midi, t, dur, vel = 0.8) {
  const p = inst.p || {}, f = mtof(midi + 12 * (p.octave || 0));
  const out = ctx.createGain(); out.gain.value = vel * 0.5; out.connect(dest);
  if (inst.model === 'drum') return drumHit(ctx, out, p.kit, midi, t, vel);
  if (inst.model === 'pluck') {
    const src = ctx.createBufferSource(); src.buffer = pluckBuffer(ctx, f, dur, p);
    if (p.bend) src.playbackRate.setValueAtTime(1, t), src.playbackRate.linearRampToValueAtTime(1 + p.bend * 0.06, t + dur * 0.6);
    let node = src;
    if (p.drive) { const ws = ctx.createWaveShaper(); const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * (1 + p.drive * 3)); } ws.curve = c; node.connect(ws); node = ws; }
    const g = envGain(ctx, t, dur + (p.decay || 2) * 0.4, 0.001, 0.15, 1);
    node.connect(g); g.connect(out);
    src.start(t); src.stop(t + dur + (p.decay || 2));
    if (p.double) { const s2 = ctx.createBufferSource(); s2.buffer = pluckBuffer(ctx, f * Math.pow(2, p.double / 1200), dur, p); const g2 = ctx.createGain(); g2.gain.value = 0.6; s2.connect(g2); g2.connect(g); s2.start(t + 0.008); s2.stop(t + dur + (p.decay || 2)); }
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
  const voices = p.detune ? [-p.detune, 0, p.detune] : [0];
  for (const dt of voices) {
    const o = ctx.createOscillator();
    const w = inst.model === 'voice' ? 'saw' : (p.wave || 'saw');
    if (w === 'organ' || w === 'organ2') o.setPeriodicWave(periodic(ctx, w));
    else o.type = w === 'saw' ? 'sawtooth' : w;
    o.frequency.value = f; o.detune.value = dt;
    if (p.vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.5; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * p.vib, t + 0.35); l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(end); }
    const vg = ctx.createGain(); vg.gain.value = 1 / voices.length;
    o.connect(vg); vg.connect(filt);
    o.start(t); o.stop(end);
  }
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
function drumHit(ctx, out, kit, k, t, vel) {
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

// ---------------------------------------------------------------- export WAV
export function wavBase64(buf) {
  const ch = buf.numberOfChannels, len = buf.length, sr = buf.sampleRate, bytes = 44 + len * ch * 2, dv = new DataView(new ArrayBuffer(bytes));
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); dv.setUint32(4, bytes - 8, true); ws(8, 'WAVE'); ws(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true); ws(36, 'data'); dv.setUint32(40, len * ch * 2, true);
  let peak = 0.0001;
  for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i])); }
  const norm = peak > 0.98 ? 0.98 / peak : 1;
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) { dv.setInt16(o, Math.max(-1, Math.min(1, buf.getChannelData(c)[i] * norm)) * 32767, true); o += 2; }
  const u8 = new Uint8Array(dv.buffer);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function reverbInto(ctx, dest, amount) {
  if (!amount) return dest;
  const conv = ctx.createConvolver(), len = ctx.sampleRate * 2.2, b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
  conv.buffer = b;
  const wet = ctx.createGain(); wet.gain.value = amount;
  const inp = ctx.createGain(); inp.connect(dest); inp.connect(conv); conv.connect(wet); wet.connect(dest);
  return inp;
}

// ---------------------------------------------------------------- morceau (pistes, notes) et rendu
export function newSong() {
  return { format: 'maxysong', version: 1, name: 'Musique', tempo: 110, bars: 4, steps: 16, key: 0, scale: 'mineure',
    tracks: [{ name: 'Mélodie', inst: 'piano', volume: 0.8, mute: false, notes: [] }, { name: 'Basse', inst: 'synthe-basse', volume: 0.7, mute: false, notes: [] }, { name: 'Batterie', inst: 'batterie', volume: 0.8, mute: false, notes: [] }] };
}
const instById = id => INSTRUMENTS.find(i => i.id === id) || INSTRUMENTS[0];
function scheduleSong(ctx, dest, song, t0, fromStep = 0) {
  const stepDur = 60 / song.tempo / 4;
  for (const tr of song.tracks) {
    if (tr.mute) continue;
    const inst = instById(tr.inst), g = ctx.createGain(); g.gain.value = tr.volume ?? 0.8;
    g.connect(reverbInto(ctx, dest, inst.p.reverb || 0));
    for (const n of tr.notes) if (n.s >= fromStep) playNote(ctx, g, inst, n.p, t0 + (n.s - fromStep) * stepDur, Math.max(1, n.l || 1) * stepDur, n.v ?? 0.8);
  }
  return song.bars * song.steps * stepDur;
}
export async function renderSong(song) {
  const dur = song.bars * song.steps * 60 / song.tempo / 4 + 2.5, sr = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
  scheduleSong(ctx, ctx.destination, song, 0.05);
  return ctx.startRendering();
}
export async function renderSfxBuffer(p) {
  const sr = 44100, dur = p.attack + p.sustain + p.decay + 0.1;
  const ctx = new OfflineAudioContext(1, Math.ceil(dur * sr), sr);
  playSfx(ctx, ctx.destination, p, 0.01);
  return ctx.startRendering();
}

// Composition automatique : accords, basse, mélodie et rythme dans la gamme choisie (un point de départ à modifier)
export function autoCompose(song, style = 'aventure') {
  const sc = SCALES[song.scale] || SCALES.mineure, root = 48 + (song.key || 0), steps = song.steps, total = song.bars * steps;
  const deg = (d, oct = 0) => root + oct * 12 + sc[((d % sc.length) + sc.length) % sc.length] + Math.floor(d / sc.length) * 12;
  const prog = [0, 5, 3, 4].map(d => d % sc.length);
  const [mel, bass, drums] = song.tracks;
  mel.notes = []; bass.notes = []; if (drums) drums.notes = [];
  let d = 4;
  for (let b = 0; b < song.bars; b++) {
    const c = prog[b % prog.length];
    for (let s = 0; s < steps; s += 4) bass.notes.push({ p: deg(c, -1), s: b * steps + s, l: 3, v: 0.8 });
    for (let s = 0; s < steps;) {
      const len = [2, 2, 4, 1, 1, 3][Math.floor(Math.random() * 6)];
      d += [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)];
      d = Math.max(0, Math.min(sc.length * 2, d));
      if (Math.random() > 0.15) mel.notes.push({ p: deg(d + (s === 0 ? c - (d % sc.length) : 0), 1), s: b * steps + s, l: len, v: 0.75 });
      s += len;
    }
    if (drums) for (let s = 0; s < steps; s++) {
      if (s % 8 === 0 || (style === 'action' && s % 8 === 6)) drums.notes.push({ p: 0, s: b * steps + s, l: 1, v: 0.9 });
      if (s % 8 === 4) drums.notes.push({ p: 1, s: b * steps + s, l: 1, v: 0.8 });
      if (s % 2 === 0) drums.notes.push({ p: 2, s: b * steps + s, l: 1, v: 0.5 });
    }
  }
  return song;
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
.ss-top .ss-msg, .ss-top .ss-btn { align-self: center; }
.ss-grow { flex: 1; }
.ss-btn { height: 22px; display: inline-flex; align-items: center; gap: 5px; padding: 0 8px; background: var(--p2); border: 1px solid var(--l2); color: var(--t); border-radius: 3px; cursor: pointer; font: inherit; white-space: nowrap; }
.ss-btn:hover { background: var(--hv); } .ss-btn.pri { background: var(--a); border-color: var(--a); color: #fff; }
.ss-btn:disabled { opacity: .45; cursor: default; }
.ss-body { flex: 1; display: flex; min-height: 0; gap: 1px; background: var(--l); }
.ss-side { width: 236px; flex: none; background: var(--p); overflow: auto; padding: 6px; display: flex; flex-direction: column; gap: 4px; }
.ss-side > label { display: grid; grid-template-columns: 84px 1fr; align-items: center; gap: 6px; color: var(--t2); }
.ss-side > label input, .ss-side > label select { width: 100%; min-width: 0; box-sizing: border-box; }
.ss-side hr { border: 0; border-top: 1px solid var(--l); margin: 4px -6px; }
.ss-main { flex: 1; display: flex; flex-direction: column; min-width: 0; background: var(--p); }
.ss-bar { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-height: 30px; padding: 3px 6px; background: var(--h); border-bottom: 1px solid var(--l); }
.ss-bar label { display: flex; align-items: center; gap: 5px; color: var(--m); }
.ss-wrap select, .ss-wrap input[type=number], .ss-wrap input[type=text] { height: 22px; box-sizing: border-box; background: var(--b); color: var(--t); border: 1px solid var(--l2); border-radius: 3px; padding: 0 5px; font: inherit; }
.ss-wrap select:focus, .ss-wrap input:focus { outline: 1px solid var(--a); outline-offset: -1px; }
.ss-wrap input[type=range] { accent-color: var(--a); height: 14px; }
.ss-wrap input[type=checkbox] { accent-color: var(--a); margin: 0; }
.ss-track { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 0 6px; padding: 3px 6px; border-radius: 3px; cursor: pointer; }
.ss-track:hover { background: var(--hv); }
.ss-track.on { background: var(--sl); }
.ss-track b { font-weight: 500; } .ss-track small { color: var(--m); grid-column: 1 / -1; font-size: 11px; }
.ss-track label { display: flex; align-items: center; gap: 4px; color: var(--m); font-size: 11px; }
.ss-roll { flex: 1; overflow: auto; position: relative; background: var(--b); }
.ss-grid { display: grid; position: relative; }
.ss-key { position: sticky; left: 0; z-index: 2; background: var(--h); color: var(--m); font-size: 10px; padding: 0 5px; display: flex; align-items: center; border-bottom: 1px solid var(--l); border-right: 1px solid var(--l); white-space: nowrap; }
.ss-key.sc { color: var(--t2); } .ss-key.c { color: #8fb4ff; font-weight: 600; }
.ss-cell { border-right: 1px solid #202125; border-bottom: 1px solid #202125; cursor: crosshair; }
.ss-cell.beat { border-right-color: #2c2e33; } .ss-cell.bar { border-right-color: #44474e; } .ss-cell.sc { background: #1c1d20; }
.ss-note { position: absolute; background: var(--a); border: 1px solid #7fa8ef; border-radius: 2px; z-index: 1; pointer-events: none; }
.ss-head { position: absolute; top: 0; bottom: 0; width: 1px; background: #ffcc33; z-index: 3; pointer-events: none; display: none; }
.ss-inst { flex: 1; display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); gap: 1px; padding: 6px; overflow: auto; align-content: start; background: var(--p); }
.ss-inst button { display: flex; justify-content: space-between; gap: 6px; text-align: left; background: none; border: 0; border-radius: 3px; padding: 3px 6px; color: var(--t); cursor: pointer; font: inherit; }
.ss-inst button:hover { background: var(--hv); } .ss-inst button small { color: var(--m); font-size: 11px; }
.ss-fam { grid-column: 1 / -1; margin: 6px 0 2px; padding: 0 6px 3px; color: var(--m); font-size: 11px; font-weight: 600; border-bottom: 1px solid var(--l); }
.ss-sfx { display: grid; grid-template-columns: 200px 1fr; flex: 1; min-height: 0; gap: 1px; background: var(--l); }
.ss-sfx > * { min-height: 0; background: var(--p); }
.ss-kinds { display: flex; flex-direction: column; gap: 1px; padding: 6px; background: var(--p); overflow: auto; }
.ss-kinds .ss-btn { justify-content: flex-start; background: none; border-color: transparent; }
.ss-kinds .ss-btn:hover { background: var(--hv); } .ss-kinds .ss-btn.pri { background: var(--sl); border-color: transparent; }
.ss-params { padding: 8px 10px; overflow: auto; display: grid; grid-template-columns: 150px 1fr 48px; gap: 4px 10px; align-items: center; align-content: start; background: var(--p); color: var(--t2); }
.ss-params input[type=range] { width: 100%; }
.ss-wave { width: 100%; height: 80px; background: var(--b); border: 1px solid var(--l); border-radius: 2px; grid-column: 1 / -1; }
.ss-msg { color: var(--m); font-size: 11px; }
.ss-side .ss-msg { margin-top: auto; padding-top: 6px; border-top: 1px solid var(--l); }
`;

/**
 * Ouvre le Studio son. env : { writeBinary(rel, base64), writeText(rel, text), readText(rel), files(), refresh(), toast(msg, err) }
 */
export function openSoundStudio(env) {
  if (document.querySelector('.ss-wrap')) return;
  if (!document.getElementById('ssCss')) { const st = document.createElement('style'); st.id = 'ssCss'; st.textContent = CSS; document.head.appendChild(st); }
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
  const wrap = document.createElement('div'); wrap.className = 'ss-wrap';
  wrap.innerHTML = `<div class="ss-top"><h2>Studio son</h2>
    <button class="ss-tab on" data-tab="music">Musique</button><button class="ss-tab" data-tab="sfx">Effets sonores</button><button class="ss-tab" data-tab="inst">Instruments (${INSTRUMENTS.length})</button>
    <span class="ss-grow"></span><span class="ss-msg" id="ssMsg"></span><button class="ss-btn" id="ssClose">Fermer</button></div><div class="ss-body" id="ssBody"></div>`;
  document.body.appendChild(wrap);
  const $ = s => wrap.querySelector(s);
  const msg = t => { $('#ssMsg').textContent = t; };
  let tab = 'music', song = newSong(), cur = 0, playing = null, sfx = sfxPreset('piece');
  const close = () => { stop(); ctx.close().catch(() => {}); wrap.remove(); };
  $('#ssClose').onclick = close;
  wrap.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; wrap.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); stop(); render(); });
  const instOptions = id => FAMILIES.map(f => `<optgroup label="${f}">${INSTRUMENTS.filter(i => i.family === f).map(i => `<option value="${i.id}"${i.id === id ? ' selected' : ''}>${i.name}${i.region && i.region !== 'Monde' ? ' (' + i.region + ')' : ''}</option>`).join('')}</optgroup>`).join('');
  const safe = s => String(s || 'son').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim().slice(0, 60) || 'son';

  function stop() { if (playing) { playing.forEach(n => { try { n.disconnect(); } catch { /* déjà fini */ } }); playing = null; } const h = $('#ssHead'); if (h) h.style.display = 'none'; }
  function play() {
    stop(); ctx.resume();
    const bus = ctx.createGain(); bus.connect(master); playing = [bus];
    const t0 = ctx.currentTime + 0.08, len = scheduleSong(ctx, bus, song, t0);
    const h = $('#ssHead'), cw = 26, kw = 64;
    const tick = () => { if (!playing || playing[0] !== bus) return; const e = ctx.currentTime - t0; if (e > len) { if ($('#ssLoop') && $('#ssLoop').checked) { play(); return; } stop(); return; } if (h) { h.style.display = 'block'; h.style.left = (kw + e / (60 / song.tempo / 4) * cw) + 'px'; } requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  function render() {
    const body = $('#ssBody');
    if (tab === 'inst') {
      body.innerHTML = `<div class="ss-inst">${FAMILIES.map(f => `<div class="ss-fam">${f}</div>${INSTRUMENTS.filter(i => i.family === f).map(i => `<button data-try="${i.id}"><b>${i.name}</b><small>${i.region}</small></button>`).join('')}`).join('')}</div>`;
      body.querySelectorAll('[data-try]').forEach(b => b.onclick = () => {
        ctx.resume(); const inst = instById(b.dataset.try), t = ctx.currentTime + 0.05;
        if (inst.model === 'drum') (KITS[inst.p.kit] || KITS.rock).forEach((_, k) => playNote(ctx, master, inst, k, t + k * 0.22, 0.2));
        else [60, 64, 67, 72].forEach((m, k) => playNote(ctx, master, inst, m, t + k * 0.28, 0.45));
      });
      return;
    }
    if (tab === 'sfx') return renderSfx();
    renderMusic();
  }

  function renderMusic() {
    const tr = song.tracks[cur], inst = instById(tr.inst), drum = inst.model === 'drum';
    const sc = SCALES[song.scale] || SCALES.majeure, total = song.bars * song.steps;
    const rows = drum ? (KITS[inst.p.kit] || KITS.rock).map((n, k) => ({ p: k, label: n, sc: true })) : Array.from({ length: 49 }, (_, i) => 84 - i).map(m => ({ p: m, label: noteName(m), sc: sc.includes(((m - song.key) % 12 + 12) % 12), c: m % 12 === 0 }));
    const cw = 26, rh = drum ? 26 : 18, kw = 64;
    $('#ssBody').innerHTML = `<div class="ss-side">
        <div style="display:flex;gap:6px"><button class="ss-btn" id="ssNewTrack">+ Piste</button><button class="ss-btn" id="ssDelTrack"${song.tracks.length < 2 ? ' disabled' : ''}>Supprimer la piste</button></div>
        ${song.tracks.map((t, k) => `<div class="ss-track${k === cur ? ' on' : ''}" data-tr="${k}"><b>${t.name}</b><label title="Muet"><input type="checkbox" data-mute="${k}"${t.mute ? ' checked' : ''}> muet</label><small>${instById(t.inst).name} · ${t.notes.length} notes</small></div>`).join('')}
        <hr style="border:0;border-top:1px solid #333539;width:100%">
        <label>Nom de la piste <input type="text" id="ssTrName" value="${tr.name}"></label>
        <label>Instrument <select id="ssInst">${instOptions(tr.inst)}</select></label>
        <label>Volume <input type="range" id="ssVol" min="0" max="1" step="0.05" value="${tr.volume ?? 0.8}"></label>
        <p class="ss-msg">Clic : ajouter ou enlever une note. Maj + clic : allonger la note. Les notes de la gamme sont en clair.</p>
      </div>
      <div class="ss-main">
        <div class="ss-bar">
          <button class="ss-btn pri" id="ssPlay">Lecture</button><button class="ss-btn" id="ssStop">Stop</button><label><input type="checkbox" id="ssLoop"> en boucle</label>
          <label>Tempo <input type="number" id="ssTempo" min="40" max="240" value="${song.tempo}" style="width:64px"></label>
          <label>Mesures <input type="number" id="ssBars" min="1" max="64" value="${song.bars}" style="width:56px"></label>
          <label>Tonalité <select id="ssKey">${NOTE_NAMES.map((n, k) => `<option value="${k}"${k === song.key ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
          <label>Gamme <select id="ssScale">${Object.keys(SCALES).map(s => `<option${s === song.scale ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
          <button class="ss-btn" id="ssAuto" title="Accords, basse, mélodie et rythme dans la gamme">Composer pour moi</button>
          <span class="ss-grow"></span>
          <label>Nom <input type="text" id="ssName" value="${song.name}" style="width:140px"></label>
          <button class="ss-btn" id="ssOpen">Ouvrir…</button><button class="ss-btn pri" id="ssSave">Enregistrer (WAV + projet)</button>
        </div>
        <div class="ss-roll" id="ssRoll"><div class="ss-grid" id="ssGrid" style="grid-template-columns:${kw}px repeat(${total},${cw}px);grid-auto-rows:${rh}px">
          ${rows.map(r => `<div class="ss-key${r.sc ? ' sc' : ''}${r.c ? ' c' : ''}">${r.label}</div>${Array.from({ length: total }, (_, s) => `<div class="ss-cell${s % song.steps === song.steps - 1 ? ' bar' : s % 4 === 3 ? ' beat' : ''}${r.sc && !drum ? ' sc' : ''}" data-p="${r.p}" data-s="${s}"></div>`).join('')}`).join('')}
          ${tr.notes.map(n => { const ri = rows.findIndex(r => r.p === n.p); return ri < 0 ? '' : `<div class="ss-note" style="left:${kw + n.s * cw + 1}px;top:${ri * rh + 1}px;width:${(n.l || 1) * cw - 3}px;height:${rh - 3}px;opacity:${0.5 + 0.5 * (n.v ?? 0.8)}"></div>`; }).join('')}
          <div class="ss-head" id="ssHead"></div></div></div>
      </div>`;
    const W = $('#ssBody');
    W.querySelectorAll('[data-tr]').forEach(el => el.onclick = e => { if (e.target.dataset.mute != null) return; cur = +el.dataset.tr; renderMusic(); });
    W.querySelectorAll('[data-mute]').forEach(c => c.onchange = () => { song.tracks[+c.dataset.mute].mute = c.checked; });
    $('#ssNewTrack').onclick = () => { song.tracks.push({ name: `Piste ${song.tracks.length + 1}`, inst: 'cordes', volume: 0.7, mute: false, notes: [] }); cur = song.tracks.length - 1; renderMusic(); };
    $('#ssDelTrack').onclick = () => { if (song.tracks.length > 1 && confirm(`Supprimer la piste « ${tr.name} » ?`)) { song.tracks.splice(cur, 1); cur = 0; renderMusic(); } };
    $('#ssTrName').onchange = e => { tr.name = e.target.value.slice(0, 40) || tr.name; renderMusic(); };
    $('#ssInst').onchange = e => { const was = instById(tr.inst).model === 'drum'; tr.inst = e.target.value; if (was !== (instById(tr.inst).model === 'drum')) tr.notes = []; renderMusic(); };
    $('#ssVol').oninput = e => { tr.volume = +e.target.value; };
    $('#ssPlay').onclick = play; $('#ssStop').onclick = stop;
    $('#ssTempo').onchange = e => { song.tempo = Math.max(40, Math.min(240, +e.target.value || 110)); };
    $('#ssBars').onchange = e => { song.bars = Math.max(1, Math.min(64, +e.target.value || 4)); song.tracks.forEach(t => { t.notes = t.notes.filter(n => n.s < song.bars * song.steps); }); renderMusic(); };
    $('#ssKey').onchange = e => { song.key = +e.target.value; renderMusic(); };
    $('#ssScale').onchange = e => { song.scale = e.target.value; renderMusic(); };
    $('#ssAuto').onclick = () => { if (song.tracks.some(t => t.notes.length) && !confirm('Remplacer les notes des trois premières pistes par une composition ?')) return; while (song.tracks.length < 3) song.tracks.push({ name: 'Batterie', inst: 'batterie', volume: 0.8, mute: false, notes: [] }); autoCompose(song); renderMusic(); play(); };
    $('#ssName').onchange = e => { song.name = safe(e.target.value); };
    $('#ssSave').onclick = saveSong; $('#ssOpen').onclick = openSong;
    $('#ssGrid').addEventListener('mousedown', e => {
      const c = e.target.closest('.ss-cell'); if (!c) return;
      const p = +c.dataset.p, s = +c.dataset.s;
      const at = tr.notes.findIndex(n => n.p === p && s >= n.s && s < n.s + (n.l || 1));
      if (e.shiftKey) { const prev = tr.notes.filter(n => n.p === p && n.s <= s).sort((a, b) => b.s - a.s)[0]; if (prev) prev.l = s - prev.s + 1; }
      else if (at >= 0) tr.notes.splice(at, 1);
      else { tr.notes.push({ p, s, l: 1, v: 0.8 }); ctx.resume(); playNote(ctx, master, instById(tr.inst), p, ctx.currentTime + 0.01, 60 / song.tempo / 4); }
      renderMusic();
    });
  }

  async function saveSong() {
    const name = safe($('#ssName') ? $('#ssName').value : song.name); song.name = name;
    msg('Rendu de la musique…');
    try {
      const buf = await renderSong(song);
      await env.writeBinary(`assets/sons/${name}.wav`, wavBase64(buf));
      await env.writeText(`assets/sons/${name}.maxysong`, JSON.stringify(song));
      await env.refresh();
      msg(''); env.toast(`Musique enregistrée : assets/sons/${name}.wav (${buf.duration.toFixed(1)} s). Le fichier .maxysong la rouvre dans le Studio son.`);
    } catch (e) { msg(''); env.toast('La musique n\'a pas pu être enregistrée : ' + (e.message || e), true); }
  }
  async function openSong() {
    const list = (await env.files()).filter(f => f.endsWith('.maxysong'));
    if (!list.length) return env.toast('Aucune musique enregistrée dans ce projet.');
    const pick = prompt(`Quelle musique ouvrir ?\n${list.map((f, i) => `${i + 1}. ${f}`).join('\n')}`, '1');
    const f = list[(+pick || 1) - 1]; if (!f) return;
    try { const s = JSON.parse(await env.readText(f)); if (s.format !== 'maxysong') throw new Error('format'); song = s; cur = 0; renderMusic(); } catch { env.toast('Ce fichier de musique est illisible.', true); }
  }

  const SFX_PARAMS = [
    ['freq', 'Hauteur de départ (Hz)', 40, 3000, 1], ['freqEnd', 'Hauteur de fin (Hz, 0 : fixe)', 0, 3000, 1], ['attack', 'Attaque (s)', 0, 1, 0.005], ['sustain', 'Tenue (s)', 0, 1.5, 0.005],
    ['decay', 'Chute (s)', 0.01, 2, 0.005], ['vibRate', 'Vibrato : vitesse (Hz)', 0, 30, 0.1], ['vibDepth', 'Vibrato : profondeur', 0, 0.6, 0.01], ['arpAt', 'Saut de note à (s)', 0, 0.5, 0.005],
    ['arpRatio', 'Saut de note : rapport', 0.5, 2.5, 0.01], ['repeat', 'Répétition (s, 0 : non)', 0, 0.5, 0.005], ['noise', 'Bruit', 0, 1, 0.01], ['lowpass', 'Filtre passe-bas (Hz)', 200, 12000, 10],
    ['highpass', 'Filtre passe-haut (Hz)', 20, 4000, 5], ['volume', 'Volume', 0.05, 1, 0.01]
  ];
  function renderSfx() {
    $('#ssBody').innerHTML = `<div class="ss-sfx"><div class="ss-kinds">${Object.entries(SFX_KINDS).map(([k, n]) => `<button class="ss-btn${sfx.kind === k ? ' pri' : ''}" data-kind="${k}">${n}</button>`).join('')}
        <hr style="border:0;border-top:1px solid #333539;width:100%"><button class="ss-btn" id="sfxMut">Varier un peu</button><button class="ss-btn" id="sfxRnd">Au hasard</button></div>
      <div><div class="ss-bar"><button class="ss-btn pri" id="sfxPlay">Écouter</button>
        <label>Forme <select id="sfxWave">${['square', 'sawtooth', 'triangle', 'sine', 'noise'].map(w => `<option${sfx.wave === w ? ' selected' : ''}>${w}</option>`).join('')}</select></label>
        <span class="ss-grow"></span><label>Nom <input type="text" id="sfxName" value="${sfx.kind}" style="width:140px"></label><button class="ss-btn pri" id="sfxSave">Enregistrer (WAV)</button></div>
        <div class="ss-params">${SFX_PARAMS.map(([k, l, a, b, st]) => `<span>${l}</span><input type="range" data-sp="${k}" min="${a}" max="${b}" step="${st}" value="${sfx[k] ?? 0}"><span data-sv="${k}">${(+sfx[k] || 0).toFixed(st < 1 ? 2 : 0)}</span>`).join('')}
          <canvas class="ss-wave" id="sfxWaveC" width="900" height="90"></canvas></div></div></div>`;
    const go = () => { ctx.resume(); playSfx(ctx, master, sfx, ctx.currentTime + 0.02); drawWave(); };
    $('#ssBody').querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { sfx = sfxPreset(b.dataset.kind); renderSfx(); go(); });
    $('#sfxMut').onclick = () => { sfx = sfxMutate(sfx); renderSfx(); go(); };
    $('#sfxRnd').onclick = () => { const ks = Object.keys(SFX_KINDS); sfx = sfxMutate(sfxPreset(ks[Math.floor(Math.random() * ks.length)])); renderSfx(); go(); };
    $('#sfxPlay').onclick = go;
    $('#sfxWave').onchange = e => { sfx.wave = e.target.value; sfx.noise = sfx.wave === 'noise' ? 1 : Math.min(sfx.noise, 0.9); go(); };
    $('#ssBody').querySelectorAll('[data-sp]').forEach(r => { r.oninput = () => { sfx[r.dataset.sp] = +r.value; $(`[data-sv="${r.dataset.sp}"]`).textContent = (+r.value).toFixed(+r.step < 1 ? 2 : 0); }; r.onchange = go; });
    $('#sfxSave').onclick = async () => {
      const name = safe($('#sfxName').value);
      try { const buf = await renderSfx_(); await env.writeBinary(`assets/sons/${name}.wav`, wavBase64(buf)); await env.refresh(); env.toast(`Effet enregistré : assets/sons/${name}.wav. Ajoute-le à un objet (son) ou joue-le avec « start sound [${name}] ».`); }
      catch (e) { env.toast('L\'effet n\'a pas pu être enregistré : ' + (e.message || e), true); }
    };
    drawWave();
  }
  const renderSfx_ = () => renderSfxBuffer(sfx);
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
