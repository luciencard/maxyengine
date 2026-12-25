#!/usr/bin/env node
// Serveur MCP de MaxyEngine : connecte Claude Code (application ou CLI), Antigravity ou Gemini CLI à tes projets.
// Lancé par l'assistant avec MaxyEngine.exe en mode Node (ELECTRON_RUN_AS_NODE=1), sur l'entrée/sortie standard.
// - Les fichiers du projet sont lus et écrits directement (MaxyEngine recharge tout seul ce qui change sur le disque).
// - Lancer le jeu, lire la console et faire une capture passent par MaxyEngine ouvert (pont local 127.0.0.1, jeton).
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const readline = require('readline');
const { TOOLS, callTool, CFG } = require('./maxy-tools.js');

const BRIDGE = process.env.MAXY_BRIDGE || '';
const VERSION = (() => { try { return require('./package.json').version; } catch { return '2'; } })();
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
// Nom affiché de chaque outil dans Claude, ChatGPT, Gemini (l'identifiant, lui, ne change pas).
const TITLES = {
  maxyengine_status: 'Projets ouverts', get_guide: 'Guide MaxyEngine', get_project: 'Résumé du projet', list_files: 'Fichiers du projet',
  read_file: 'Lire un fichier', write_file: 'Écrire un fichier', create_script: 'Créer un script', check_script: 'Vérifier un script', add_object: 'Ajouter un objet',
  update_object: 'Modifier un objet', remove_object: 'Supprimer un objet', create_scene: 'Créer une scène', search_library: 'Chercher dans la bibliothèque',
  import_library_asset: 'Importer un asset', search_models: 'Chercher un modèle 3D', import_model: 'Importer un modèle 3D', generate_3d: 'Créer un modèle 3D par IA',
  task_status: 'Suivre une création', paint_terrain: 'Peindre le terrain', kroma2d: 'Kroma2D Studio', run_game: 'Lancer le jeu', stop_game: 'Arrêter le jeu', get_console: 'Lire la console', screenshot: 'Capture du jeu'
};
const READ_ONLY = new Set(['check_script', 'maxyengine_status', 'get_guide', 'get_project', 'list_files', 'read_file', 'search_library', 'search_models', 'task_status', 'get_console', 'screenshot']);
const ICONS = [{ src: 'https://maxyengine.web.app/logo.svg', mimeType: 'image/svg+xml' }];

// ---------- Pont vers MaxyEngine ouvert ----------
function bridgeInfo() { try { return JSON.parse(fs.readFileSync(BRIDGE, 'utf8')); } catch { return null; } }
function bridge(method, params = {}, timeout = 30000) {
  const b = bridgeInfo();
  const closed = "MaxyEngine n'est pas ouvert. Ouvre MaxyEngine et un projet, puis réessaie.";
  if (!b) return Promise.reject(new Error(closed));
  const body = JSON.stringify({ token: b.token, method, params });
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: b.port, path: '/mcp', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }, timeout }, res => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => {
        try { const r = JSON.parse(data); r.error ? reject(new Error(r.error)) : resolve(r.result); }
        catch { reject(new Error('Réponse illisible de MaxyEngine.')); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('MaxyEngine ne répond pas.')));
    req.on('error', () => reject(new Error(closed)));
    req.end(body);
  });
}
function recentProjects() {
  const b = bridgeInfo();
  try { return JSON.parse(fs.readFileSync(b && b.recent, 'utf8')); } catch { return []; }
}
function packsDir() {
  const b = bridgeInfo(); if (b && b.recent) return path.join(path.dirname(b.recent), 'packs');
  const base = process.platform === 'win32' ? process.env.APPDATA || '' : process.platform === 'darwin' ? path.join(require('os').homedir(), 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME || path.join(require('os').homedir(), '.config');
  return ['MaxyStudio', 'MaxyEngine'].map(n => path.join(base, n, 'packs')).find(p => fs.existsSync(p)) || path.join(base, 'MaxyEngine', 'packs');
}
const PACKS = require('./maxy-packs.js')({ dir: packsDir, bundled: path.join(__dirname, 'packs.json') });
const ctx = {
  rootDir: __dirname,
  libDir: path.join(__dirname, 'library'),
  get dataDir() { return process.env.MAXY_DATA || path.dirname(packsDir()); },      // données de MaxyEngine : outils installés (C++)
  bridge,
  enregistre: () => bridge('enregistre', {}, 4000).catch(() => {}),      // l'éditeur ouvert écrit d'abord ce qu'il avait en attente
  packs: {   // packs installés depuis le magasin (relus à chaque fois : un pack a pu être ajouté entre-temps)
    items: () => { PACKS.reset(); return PACKS.items(); }, resolve: rel => PACKS.resolve(rel)
  },
  async status() {
    let open;
    try { open = await bridge('status', {}, 4000); } catch (e) { open = { error: e.message }; }
    return { maxyengine: open, recent: recentProjects().slice(0, 15) };
  },
  async project(given) {
    let dir = given;
    if (!dir) { try { const st = await bridge('status', {}, 4000); dir = st.active || (st.open && st.open[0]); } catch { /* MaxyEngine fermé */ } }
    if (!dir) throw new Error("Aucun projet indiqué et aucun projet ouvert dans MaxyEngine. Donne le chemin du projet (paramètre project) ou ouvre-le dans MaxyEngine.");
    dir = path.resolve(dir);
    if (!fs.existsSync(path.join(dir, CFG))) throw new Error(`Ce dossier n'est pas un projet MaxyEngine (pas de ${CFG}) : ${dir}`);
    return dir;
  }
};

// ---------- Protocole MCP (JSON-RPC 2.0, une ligne par message) ----------
const send = m => process.stdout.write(JSON.stringify(m) + '\n');
const ok = (id, result) => send({ jsonrpc: '2.0', id, result });
async function handle(msg) {
  const { id, method, params } = msg || {};
  if (id === undefined || id === null) return; // notification (initialized, cancelled…)
  try {
    switch (method) {
      case 'initialize': {
        const asked = params && params.protocolVersion;
        return ok(id, {
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'maxyengine', title: 'MaxyEngine', version: VERSION, websiteUrl: 'https://maxyengine.web.app', icons: ICONS },
          instructions: "MaxyEngine est un moteur de jeu 2D/3D (Windows, macOS, Linux). Commence par maxyengine_status puis get_guide. Pour un décor : paint_terrain peint le terrain (relief, sols, arbres), search_models et import_model apportent de vrais modèles 3D gratuits. generate_3d crée un modèle par IA mais utilise les crédits de la personne : seulement à sa demande. kroma2d dessine et anime en 2D. Les scripts sont en MaxyCode (.mc, blocs Scratch en texte), en JavaScript (.js, classe Maxy.Script) ou en C++ (.cpp, compilé, pour les calculs lourds à virgule), en C# (.cs, classe qui hérite de Script), ou en Python 3 (.py, paquet maxycode déjà installé : from maxycode import Script, maxy) ou en Rattle (.rt, proche de Rust : conseillé, car create_script et check_script renvoient les erreurs avec leur ligne avant le lancement). Utilise create_script, add_object et update_object plutôt que d'éditer les scènes à la main. Après une modification, lance run_game pour lire la console, puis screenshot pour voir le jeu."
        });
      }
      case 'ping': return ok(id, {});
      case 'tools/list':
        return ok(id, { tools: TOOLS.map(t => ({ name: t.name, title: TITLES[t.name] || t.name, description: t.description, inputSchema: t.schema, annotations: { title: TITLES[t.name] || t.name, readOnlyHint: READ_ONLY.has(t.name), destructiveHint: t.name === 'remove_object', openWorldHint: false } })) });
      case 'tools/call': {
        try {
          const r = await callTool(ctx, params.name, params.arguments || {});
          const content = [];
          if (r.image) content.push({ type: 'image', data: r.image.data, mimeType: r.image.mimeType });
          if (r.text) content.push({ type: 'text', text: r.text });
          return ok(id, { content });
        } catch (e) {
          return ok(id, { isError: true, content: [{ type: 'text', text: e.message || String(e) }] });
        }
      }
      case 'resources/list': return ok(id, { resources: [] });
      case 'resources/templates/list': return ok(id, { resourceTemplates: [] });
      case 'prompts/list': return ok(id, { prompts: [] });
      default: return send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Méthode inconnue : ${method}` } });
    }
  } catch (e) {
    send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message || String(e) } });
  }
}
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON invalide' } }); }
  if (Array.isArray(msg)) msg.forEach(handle); else handle(msg);
});
rl.on('close', () => process.exit(0));
