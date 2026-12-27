// Vérification du contenu d'un export en mémoire, sans télécharger de compilateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { CppCompiler } from '../compilers/cpp.js';
import { CsharpCompiler } from '../compilers/csharp.js';
import { buildWww } from '../export/stores/www.js';

const dossier = r => fileURLToPath(new URL('../' + r, import.meta.url));
const ctx = { root: dossier(''), ui: dossier('renderer'), three: dossier('node_modules/three') };
const empaqueter = files => buildWww(ctx, files, { name: 'Essai', type: '3d' });
const scene = data => ({ 'scenes/Main.scene': Buffer.from(JSON.stringify(data)) });
const cpp = (files, compile = () => assert.fail('compilation inattendue')) => CppCompiler.prototype.addCompiled.call({ compile }, ctx.root, files);
const cs = files => CsharpCompiler.prototype.addCompiled.call({ compile: () => assert.fail('compilation inattendue') }, ctx.root, files);

test('C++ lié sans MAXY_SCRIPT refusé avant compilation et à la préparation du paquet', async () => {
  const script = 'scripts/Joueur.cpp';
  for (const data of [{ objects: [{ name: 'Cube', script }] }, { worldScript: script }, { stage: { script } }]) {
    for (const source of ['class Joueur {};', '// MAXY_SCRIPT(Joueur)', '/* MAXY_SCRIPT(Joueur) */']) {
      const files = { ...scene(data), [script]: Buffer.from(source) };
      await assert.rejects(cpp(files), /Joueur\.cpp.*MAXY_SCRIPT/);
      assert.throws(() => empaqueter(files), /Joueur\.cpp.*MAXY_SCRIPT/);
    }
  }
});

test('un fichier auxiliaire C++ reste possible et seul le module compilé est livré', async () => {
  const script = 'scripts/Score.cpp';
  const files = { ...scene({ worldScript: script }), [script]: Buffer.from('MAXY_SCRIPT(Score)'), 'scripts/aide.cpp': Buffer.from('int aide();') };
  assert.throws(() => empaqueter(files), /Score\.cpp.*compilé/);
  await cpp(files, (_, rel) => { assert.equal(rel, script); return { ok: true, wasm: Buffer.from('module témoin') }; });
  const out = empaqueter(files);
  assert.ok(out['jeux-cache/jeu/' + script + '.wasm']);
  assert.ok(!out['jeux-cache/jeu/' + script]);
});

test('les dossiers C# ignorés par le compilateur ne bloquent pas le paquet', async () => {
  const files = scene({ objects: [] });
  for (const d of ['obj', 'bin', 'sous/OBJ', 'types', 'library', 'exports', 'node_modules', '.cache']) files['scripts/' + d + '/Genere.cs'] = Buffer.from('class Genere {}');
  await cs(files);
  const out = empaqueter(files);
  assert.ok(!Object.keys(out).some(f => f.endsWith('.cs') || f.startsWith('dotnet/')));
  files['scripts/sous/Joueur.cs'] = Buffer.from('class Joueur {}');
  assert.throws(() => empaqueter(files), /C#.*compilés/);
});
