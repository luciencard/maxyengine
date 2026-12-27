// Création de scripts par MCP, dans un projet jetable, sans ouvrir l'éditeur.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callTool, TOOLS } from '../maxy-tools.js';

const rootDir = fileURLToPath(new URL('../', import.meta.url));
function projet(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maxy-mcp-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const scene = path.join(dir, 'scenes/Main.scene'), script = path.join(dir, 'scripts/Joueur.mc');
  fs.mkdirSync(path.dirname(scene)); fs.mkdirSync(path.dirname(script));
  fs.writeFileSync(path.join(dir, 'project.maxycode'), '{"type":"3d"}');
  fs.writeFileSync(scene, '{"objects":[{"name":"Cube"}]}');
  const lire = f => fs.readFileSync(f, 'utf8');
  const creer = args => callTool({ project: () => dir, rootDir }, 'create_script', { name: 'Joueur', language: 'maxycode', code: 'nouveau', ...args });
  return { scene, script, lire, creer };
}

test('un script existant exige un remplacement explicite', async t => {
  const { scene, script, lire, creer } = projet(t), avant = lire(scene);
  fs.writeFileSync(script, 'ancien');
  for (const replace of [undefined, false, 'true']) {
    await assert.rejects(creer({ replace, attach_to: 'Cube' }), /existe déjà/);
    assert.equal(lire(script), 'ancien'); assert.equal(lire(scene), avant);
  }
  assert.equal(TOOLS.find(o => o.name === 'create_script').schema.properties.replace.type, 'boolean');
  await creer({ replace: true, attach_to: 'Cube' });
  assert.equal(lire(script), 'nouveau'); assert.equal(JSON.parse(lire(scene)).objects[0].script, 'scripts/Joueur.mc');
});

test('cible absente, aucun script créé ou remplacé', async t => {
  const { scene, script, lire, creer } = projet(t), avant = lire(scene);
  await assert.rejects(creer({ attach_to: 'Absent' }), /introuvable/);
  assert.equal(fs.existsSync(script), false);
  fs.writeFileSync(script, 'ancien');
  await assert.rejects(creer({ attach_to: 'Absent', replace: true }), /introuvable/);
  assert.equal(lire(script), 'ancien'); assert.equal(lire(scene), avant);
});

test('nom invalide refusé, création et liaison à la scène possibles', async t => {
  const { scene, script, lire, creer } = projet(t);
  for (const name of ['', '   ', '../Joueur', '.mc', 'Jou?eur']) await assert.rejects(creer({ name }), /nom/i);
  await creer({ name: 'Joueur.mc', attach_to: 'stage' });
  assert.equal(lire(script), 'nouveau'); assert.equal(JSON.parse(lire(scene)).worldScript, 'scripts/Joueur.mc');
});

test('échec de sauvegarde de la scène, retour au contenu précédent', async t => {
  const { scene, script, lire, creer } = projet(t), avant = lire(scene);
  const rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (a, b) => { if (b === scene) throw new Error('scène verrouillée'); return rename(a, b); });
  for (const existe of [false, true]) {
    if (existe) fs.writeFileSync(script, 'ancien');
    await assert.rejects(creer({ replace: true, attach_to: 'Cube' }), /verrouillée/);
    assert.equal(lire(scene), avant); assert.equal(fs.existsSync(script), existe);
    if (existe) assert.equal(lire(script), 'ancien');
    assert.deepEqual(fs.readdirSync(path.dirname(scene)), ['Main.scene']);
  }
});
