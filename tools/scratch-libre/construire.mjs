// Fabrique engine/lib/scratch-render.min.js, scratch-storage.min.js et scratch-audio.min.js à partir des versions TurboWarp (MPL-2.0 et BSD-3-Clause).
// Elles remplacent les paquets scratch-render 2.x, scratch-storage 6.x et scratch-audio, passés en AGPL-3.0 fin 2024 : voir LICENCES-TIERS.md.
//
//   git clone https://github.com/TurboWarp/scratch-render    (commit a5d8059)   puis  npm ci --ignore-scripts
//   git clone https://github.com/TurboWarp/scratch-storage   (commit ce82eda)   puis  npm install --omit=dev --ignore-scripts
//   git clone https://github.com/TurboWarp/scratch-audio     (commit d6cfda6)   puis  npm install --omit=dev --ignore-scripts
//   node tools/scratch-libre/construire.mjs <dossier qui contient les trois>
//
// La seule modification est le style des bulles (BULLES ci-dessous) : c'est la « source modifiée » que demande la MPL.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
const SRC = path.resolve(process.argv[2] || ''), LIB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'engine', 'lib'), R = path.join(SRC, 'scratch-render'), S = path.join(SRC, 'scratch-storage'), A = path.join(SRC, 'scratch-audio');
const require = createRequire(path.join(R, 'package.json')), webpack = require('webpack');
const BULLES = [
  ['strokeWidth: 4,', 'strokeWidth: 3,'], ['cornerRadius: 16,', 'cornerRadius: 6,'], ["font: 'Helvetica',", `font: '"Segoe UI", "Atkinson Hyperlegible", Arial',`],
  ["bubbleFill: 'white'", "bubbleFill: '#ffffff'"], ["bubbleStroke: 'rgba(0, 0, 0, 0.15)'", "bubbleStroke: '#16182a'"], ["textFill: '#575E75'", "textFill: '#16182a'"],
  ['font = `${this._style.fontSize}px', 'font = `700 ${this._style.fontSize}px'],
  [/ctx\.bezierCurveTo\(0, 4, 4, 8, 4, 10\);\s*ctx\.arcTo\(4, 12, 2, 12, 2\);\s*ctx\.bezierCurveTo\(-1, 12, -11, 8, -16, 0\);/, 'ctx.lineTo(4, 12);\n            ctx.lineTo(-12, 0);'],
  [/ctx\.stroke\(\);\s*ctx\.fill\(\);/, "ctx.lineJoin = 'round';\n        ctx.fill();\n        ctx.stroke();"],
];
const f = path.join(R, 'src', 'TextBubbleSkin.js'); execFileSync('git', ['checkout', '--', 'src/TextBubbleSkin.js'], { cwd: R });
let t = fs.readFileSync(f, 'utf8'); for (const [a, b] of BULLES) { const n = typeof a === 'string' ? t.split(a).length - 1 : (t.match(a) || []).length; if (n !== 1) throw new Error(`Bulles : « ${a} » trouvé ${n} fois`); t = t.replace(a, () => b); } fs.writeFileSync(f, t);

const version = d => execFileSync('git', ['log', '-1', '--format=%h'], { cwd: d, encoding: 'utf8' }).trim(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scratch-libre-'));
const conf = (nom, dir, licence, bibliotheque) => ({
  mode: 'production', target: 'web', context: dir, devtool: false, performance: { hints: false }, entry: path.join(dir, 'src', 'index.js'), resolve: { alias: { '@turbowarp/scratch-render-fonts$': path.join(path.dirname(fileURLToPath(import.meta.url)), 'polices.js') }, modules: [path.join(dir, 'node_modules'), path.join(R, 'node_modules')] }, resolveLoader: { modules: [path.join(S, 'node_modules'), path.join(R, 'node_modules')] },
  output: { path: tmp, filename: nom, library: { name: bibliotheque, type: 'window' }, publicPath: '/lib/' },
  module: { rules: [{ test: /\.woff2$/, type: 'asset/inline' }, { resourceQuery: /raw/, type: 'asset/source' }, { test: /\.mp3$/, type: 'asset/inline' }] },
  optimization: { minimize: false },      // compressé plus bas : le compresseur de webpack 5.114 abîme hull.js (« d=.filter »)
  plugins: [new webpack.BannerPlugin(`${path.basename(dir)}, version TurboWarp, commit ${version(dir)}. Licence ${licence}. Source : https://github.com/TurboWarp/${path.basename(dir)} ; construit par tools/scratch-libre/construire.mjs de MaxyEngine.`), new webpack.optimize.LimitChunkCountPlugin({ maxChunks: 1 })],
});
webpack([conf('scratch-render.min.js', R, 'MPL-2.0 (style des bulles modifié)', 'ScratchRender'), conf('scratch-storage.min.js', S, 'BSD-3-Clause', 'ScratchStorage'), conf('scratch-audio.min.js', A, 'BSD-3-Clause', 'ScratchAudio')], async (e, stats) => {
  if (e || stats.hasErrors()) { console.error(e || stats.toString({ all: false, errors: true })); process.exit(1); }
  for (const n of fs.readdirSync(tmp)) {
    const { code } = await require('terser').minify(fs.readFileSync(path.join(tmp, n), 'utf8'), { compress: false, mangle: true, format: { comments: /^!|licen[sc]e|@preserve/i } });
    fs.writeFileSync(path.join(LIB, n), code); execFileSync(process.execPath, ['--check', path.join(LIB, n)]);
    console.log(n, (fs.statSync(path.join(LIB, n)).size / 1024).toFixed(0) + ' Ko'); }
  fs.copyFileSync(path.join(R, 'LICENSE'), path.join(LIB, 'scratch-render.LICENSE.txt')); fs.copyFileSync(path.join(R, 'node_modules', '@turbowarp', 'scratch-render-fonts', 'OFL.txt'), path.join(LIB, 'scratch-polices.OFL.txt')); fs.copyFileSync(path.join(S, 'LICENSE'), path.join(LIB, 'scratch-storage.LICENSE.txt')); fs.copyFileSync(path.join(A, 'LICENSE'), path.join(LIB, 'scratch-audio.LICENSE.txt')); fs.rmSync(tmp, { recursive: true, force: true });
});
