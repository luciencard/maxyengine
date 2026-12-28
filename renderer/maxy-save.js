// Cinématiques et dialogues : chargés avec les scripts, dans l'éditeur comme dans un jeu exporté
import './maxy-cine.js';
import './maxy-dialogue.js';

// Deux copies indépendantes par emplacement. Une écriture interrompue laisse la dernière copie lisible.
// Le préfixe vient du dossier du projet dans l'éditeur et de l'adresse du jeu dans le lecteur.
function checksum(text) {
  let n = 2166136261;
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 16777619);
  return n >>> 0;
}
export function slots(project, storage) {
  const prefix = 'maxy:slots:1:' + JSON.stringify(String(project)) + ':';
  const key = (slot, i) => prefix + JSON.stringify(String(slot)) + ':' + i;
  function read(slot, i) {
    try {
      const name = key(slot, i), record = JSON.parse(storage.getItem(name));
      if (typeof record?.body !== 'string' || checksum(name + record.body) !== record.sum) return null;
      const data = JSON.parse(record.body);
      if (!Number.isSafeInteger(data.seq) || data.seq < 1 || !Number.isSafeInteger(data.version) || data.version < 1 || typeof data.text !== 'string') return null;
      return { ...data, i };
    } catch { return null; }
  }
  function latest(slot) {
    const a = read(slot, 0), b = read(slot, 1);
    return a && (!b || a.seq >= b.seq) ? a : b;
  }
  function write(slot, i, body) {
    const name = key(slot, i);
    const value = JSON.stringify({ body, sum: checksum(name + body) });
    storage.setItem(name, value);
    return storage.getItem(name) === value;
  }
  return {
    saveSlot(slot, text, version = 1) {
      try {
        if (!Number.isSafeInteger(+version) || +version < 1 || !String(slot).trim()) return false;
        const old = latest(slot), seq = (old?.seq || 0) + 1;
        const body = JSON.stringify({ seq, version: +version, text: String(text) });
        if (!write(slot, old ? 1 - old.i : 0, body)) return false;
        if (!old) { try { write(slot, 1, body); } catch { /* une copie a déjà été vérifiée */ } }
        return true;
      } catch { return false; }
    },
    loadSlot(slot, version = 0) { const d = latest(slot); return d && (+version === 0 || +version === d.version) ? d.text : ''; },
    slotVersion(slot) { return latest(slot)?.version || 0; },
    deleteSlot(slot) {
      try { storage.removeItem(key(slot, 0)); storage.removeItem(key(slot, 1)); return true; }
      catch { return false; }
    }
  };
}
let current, base;
export function gameSlots() {
  const project = window.__scProject?.base || window.location?.pathname || 'jeu';
  if (!current || project !== base) {
    let storage;
    try { storage = window.localStorage; } catch { /* stockage privé indisponible */ }
    current = slots(project, storage); base = project;
  }
  return current;
}

// Les extensions sont facultatives et peuvent être chargées après les scripts.
export const services = {
  saveSlot: (...a) => gameSlots().saveSlot(...a), loadSlot: (...a) => gameSlots().loadSlot(...a),
  slotVersion: name => gameSlots().slotVersion(name), deleteSlot: name => gameSlots().deleteSlot(name),
  playCine: name => window.__maxyCine?.play?.(name), stopCine: () => window.__maxyCine?.stop?.(),
  cinePlaying: () => !!window.__maxyCine?.playing,
  startDialogue: name => window.__maxyDialogue?.start?.(name), nextDialogue: () => window.__maxyDialogue?.next?.(),
  chooseDialogue: i => window.__maxyDialogue?.choose?.(i), stopDialogue: () => window.__maxyDialogue?.stop?.(),
  dialogueActive: () => !!window.__maxyDialogue?.active,
  quest: name => window.__maxyDialogue?.quest?.(name) ?? '', setQuest: (name, state) => window.__maxyDialogue?.quest?.(name, state)
};
