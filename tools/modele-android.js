// Construit le modèle Android livré avec MaxyStudio (export/android/modele.apk et modele.aab) à partir de export/android-src.
// À relancer seulement quand android-src change : node tools/modele-android.js   (SDK Android, JDK 17 et bundletool nécessaires)
// Les utilisateurs de MaxyStudio n'ont rien à installer : l'export complète ce modèle (export/stores/android.js).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const SDK = process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
const last = d => path.join(d, fs.readdirSync(d).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop());
const BT = last(path.join(SDK, 'build-tools')), JAR = path.join(last(path.join(SDK, 'platforms')), 'android.jar');
const JDK = process.env.JDK17 || (fs.existsSync('C:/Program Files/Java') ? path.join('C:/Program Files/Java', fs.readdirSync('C:/Program Files/Java').find(d => /^jdk-?17/.test(d))) : process.env.JAVA_HOME);
const java = n => path.join(JDK, 'bin', n + (process.platform === 'win32' ? '.exe' : ''));
const find = (d, re) => { if (!fs.existsSync(d)) return null; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { const r = find(f, re); if (r) return r; } else if (re.test(e.name)) return f; } return null; };
const BUNDLE = process.env.BUNDLETOOL || find(path.join(os.homedir(), '.gradle', 'caches', 'modules-2', 'files-2.1', 'com.android.tools.build', 'bundletool'), /^bundletool-[\d.]+\.jar$/);
// Le jar de Maven n'a pas ses dépendances : on prend celles du cache Gradle
const jars = []; { const R = path.join(os.homedir(), '.gradle', 'caches', 'modules-2', 'files-2.1'); for (const g of ['com.google.protobuf', 'com.google.guava', 'com.google.code.gson', 'com.google.dagger', 'javax.inject', 'jakarta.inject', 'org.bitbucket.b_c', 'org.slf4j', 'com.android.tools.build/aapt2-proto', 'com.google.auto.value', 'com.google.errorprone', 'com.android.tools'].flatMap(g => g.includes('/') ? [g] : fs.existsSync(path.join(R, g)) ? fs.readdirSync(path.join(R, g)).map(a => g + '/' + a) : [])) { if (/protobuf-javalite|kotlin/.test(g) || !fs.existsSync(path.join(R, g))) continue; const j = find(last(path.join(R, g)), /\.jar$/); if (j && !/-sources/.test(j)) jars.push(j); } }
const bundletool = (...a) => run(java('java'), ['-cp', [BUNDLE, ...jars].join(path.delimiter), 'com.android.tools.build.bundletool.BundleToolMain', ...a]);
const run = (c, a, o) => execFileSync(c, a, { stdio: ['ignore', 'inherit', 'inherit'], ...o });
if (process.argv[2] === 'bundletool') { bundletool(...process.argv.slice(3)); process.exit(); }
const SRC = path.join(__dirname, '..', 'export', 'android-src'), OUT = path.join(__dirname, '..', 'export', 'android');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'modele-android-')), t = (...p) => path.join(T, ...p);
const { writeZip, readZip } = require('../export/stores/zip');
const { pngRGBA } = require('../export/stores/png');

fs.cpSync(path.join(SRC, 'res'), t('res'), { recursive: true });
for (const n of ['ic_fond', 'ic_devant']) fs.writeFileSync(t('res', 'mipmap-xxxhdpi', n + '.png'), pngRGBA(432, 432, Buffer.alloc(432 * 432 * 4, n === 'ic_fond' ? 80 : 160)));
const aapt = path.join(BT, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
run(aapt, ['compile', '--dir', t('res'), '--no-crunch', '-o', t('res.zip')]);
run(aapt, ['link', '-I', JAR, '--manifest', path.join(SRC, 'AndroidManifest.xml'), '-o', t('base.apk'), t('res.zip')]);
run(aapt, ['link', '--proto-format', '-I', JAR, '--manifest', path.join(SRC, 'AndroidManifest.xml'), '-o', t('proto.apk'), t('res.zip')]);
fs.mkdirSync(t('cls')); fs.mkdirSync(t('dex'));
run(java('javac'), ['--release', '11', '-nowarn', '-cp', JAR, '-d', t('cls'), path.join(SRC, 'java/com/maxygame/player/MainActivity.java')]);
const cls = fs.readdirSync(t('cls/com/maxygame/player')).map(f => t('cls/com/maxygame/player', f));
run(java('java'), ['-cp', path.join(BT, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '26', '--lib', JAR, '--output', t('dex'), ...cls]);
const dex = fs.readFileSync(t('dex/classes.dex'));
fs.mkdirSync(OUT, { recursive: true });
const apk = readZip(fs.readFileSync(t('base.apk')));
fs.writeFileSync(path.join(OUT, 'modele.apk'), writeZip({ ...apk, 'classes.dex': dex }));
// Module de base du bundle, puis bundletool écrit BundleConfig.pb
const p = readZip(fs.readFileSync(t('proto.apk'))), mod = { 'manifest/AndroidManifest.xml': p['AndroidManifest.xml'], 'resources.pb': p['resources.pb'], 'dex/classes.dex': dex, 'assets/www/vide.txt': Buffer.from('x') };
for (const [k, v] of Object.entries(p)) if (k.startsWith('res/')) mod[k] = v;
fs.writeFileSync(t('base.zip'), writeZip(mod));
bundletool('build-bundle', `--modules=${t('base.zip')}`, `--output=${t('m.aab')}`);
const aab = readZip(fs.readFileSync(t('m.aab'))); delete aab['base/assets/www/vide.txt'];
fs.writeFileSync(path.join(OUT, 'modele.aab'), writeZip(aab));
fs.rmSync(T, { recursive: true, force: true });
for (const f of ['modele.apk', 'modele.aab']) console.log(f, fs.statSync(path.join(OUT, f)).size, Object.keys(readZip(fs.readFileSync(path.join(OUT, f)))).join(' '));
