// Moteur de dialogues et de quêtes de MaxyEngine 4.
// Fonctionne sans DOM (tests Node) et en jeu 2D/3D (dépose window.__maxyDialogue).

export const DIALOGUE_FORMAT = 'maxy-dialogue';
export const DIALOGUE_VERSION = 1;
export const DEFAULT_SPEED = 45;
export const MAX_AUTO_HOPS = 64;

const OPS_COND = new Set(['==', '!=', '>', '>=', '<', '<=', 'contient', 'contains', 'existe', 'truthy', 'vide', 'falsy', 'quest', 'quest!=']);
const OPS_ACT = new Set(['set', 'add', 'sub', 'mul', 'toggle', 'append']);
const NODE_TYPES = new Set(['line', 'condition', 'action']);

const str = v => (v == null ? '' : String(v));
const finite = (v, fb = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fb; };

/** Convertit une valeur saisie en nombre si elle représente proprement un nombre fini, sinon garde le texte. */
export function coerceValue(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const s = str(v);
  if (s !== '' && /^-?\d+(\.\d+)?$/.test(s.trim())) {
    const n = Number(s);
    if (Number.isFinite(n)) return n;
  }
  return s;
}

// Textes montrés au joueur, dans la langue de son appareil (anglais sinon). Ordre : continuer, quêtes, journal, mise à jour, terminée, échouée, nouvelle, aucune.
const TEXTES = {
  en: ['Continue', 'Quests', 'Quest log', 'Quest updated', 'Quest complete', 'Quest failed', 'New quest', 'No active quest.'],
  fr: ['Continuer', 'Quêtes', 'Journal de quêtes', 'Quête mise à jour', 'Quête terminée', 'Quête échouée', 'Nouvelle quête', 'Aucune quête active.'],
  es: ['Continuar', 'Misiones', 'Registro de misiones', 'Misión actualizada', 'Misión completada', 'Misión fallida', 'Nueva misión', 'Ninguna misión activa.'],
  pt: ['Continuar', 'Missões', 'Registro de missões', 'Missão atualizada', 'Missão concluída', 'Missão falhou', 'Nova missão', 'Nenhuma missão ativa.'],
  de: ['Weiter', 'Quests', 'Questlog', 'Quest aktualisiert', 'Quest abgeschlossen', 'Quest fehlgeschlagen', 'Neue Quest', 'Keine aktive Quest.'],
  it: ['Continua', 'Missioni', 'Diario delle missioni', 'Missione aggiornata', 'Missione completata', 'Missione fallita', 'Nuova missione', 'Nessuna missione attiva.'],
  ar: ['متابعة', 'المهام', 'سجل المهام', 'تم تحديث المهمة', 'اكتملت المهمة', 'فشلت المهمة', 'مهمة جديدة', 'لا توجد مهمة نشطة.']
};
const dit = i => (TEXTES[String((typeof navigator !== 'undefined' && navigator.language) || 'en').slice(0, 2).toLowerCase()] || TEXTES.en)[i];

/** Classe visuelle d'un état de quête : 'done', 'failed', 'active' ou 'none'. */
export function questStatusKind(state) {
  const s = str(state).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!s) return 'none';
  if (/^(terminee?|finie?|done|complete[de]?|reussie?|succes|validee?)$/.test(s)) return 'done';
  if (/^(echouee?|ratee?|failed|annulee?|perdue?)$/.test(s)) return 'failed';
  return 'active';
}

function cleanCondition(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  const kind = c.kind === 'quest' || c.op === 'quest' || c.op === 'quest!=' || str(c.var).startsWith('quete:') || str(c.var).startsWith('quest:') ? 'quest' : 'var';
  let name = str(c.var ?? c.quest ?? c.id).trim();
  if (name.startsWith('quete:')) name = name.slice(6).trim();
  else if (name.startsWith('quest:')) name = name.slice(6).trim();
  if (!name) return null;
  let op = str(c.op || '==').trim();
  if (op === 'quest') op = '==';
  else if (op === 'quest!=') op = '!=';
  if (!OPS_COND.has(op)) op = '==';
  return { kind, var: name, op, value: c.value ?? '' };
}

function cleanAction(a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  const name = str(a.var ?? a.name).trim();
  if (!name) return null;
  const op = OPS_ACT.has(a.op) ? a.op : 'set';
  return { op, var: name, value: a.value ?? '' };
}

function cleanQuestUpdate(q) {
  if (!q || typeof q !== 'object' || Array.isArray(q)) return null;
  const id = str(q.id ?? q.name ?? q.nom).trim();
  if (!id) return null;
  const out = { id };
  if (q.state !== undefined) out.state = str(q.state).trim();
  if (q.title !== undefined && str(q.title).trim()) out.title = str(q.title).trim();
  if (q.step !== undefined) out.step = str(q.step).trim();
  if (q.description !== undefined && str(q.description).trim()) out.description = str(q.description).trim();
  return out;
}

function cleanChoice(ch) {
  if (!ch || typeof ch !== 'object' || Array.isArray(ch)) return null;
  const text = str(ch.text ?? ch.label).trim();
  if (!text) return null;
  const out = { text, next: str(ch.next).trim() };
  const cond = cleanCondition(ch.condition);
  if (cond) out.condition = cond;
  if (Array.isArray(ch.actions)) {
    const acts = ch.actions.map(cleanAction).filter(Boolean);
    if (acts.length) out.actions = acts;
  }
  const q = cleanQuestUpdate(ch.quest);
  if (q) out.quest = q;
  return out;
}

function cleanNode(n, idx, warnings) {
  if (!n || typeof n !== 'object' || Array.isArray(n)) {
    warnings.push(`Nœud #${idx + 1} ignoré (format invalide).`);
    return null;
  }
  const id = str(n.id).trim();
  if (!id) {
    warnings.push(`Nœud #${idx + 1} ignoré (identifiant absent).`);
    return null;
  }
  const type = NODE_TYPES.has(n.type) ? n.type : 'line';
  const base = { id, type, x: Math.round(finite(n.x, 80 + (idx % 4) * 290)), y: Math.round(finite(n.y, 90 + Math.floor(idx / 4) * 200)) };
  if (type === 'condition') {
    const cond = cleanCondition(n.condition);
    const conds = Array.isArray(n.conditions) ? n.conditions.map(cleanCondition).filter(Boolean) : [];
    return { ...base, condition: cond || conds[0] || { kind: 'var', var: '', op: '==', value: '' }, ...(conds.length > 1 ? { conditions: conds } : {}), then: str(n.then).trim(), else: str(n.else).trim() };
  }
  if (type === 'action') {
    const actions = Array.isArray(n.actions) ? n.actions.map(cleanAction).filter(Boolean) : [];
    const quest = cleanQuestUpdate(n.quest);
    return { ...base, actions, ...(quest ? { quest } : {}), next: str(n.next).trim() };
  }
  const choices = Array.isArray(n.choices) ? n.choices.map(cleanChoice).filter(Boolean) : [];
  const actions = Array.isArray(n.actions) ? n.actions.map(cleanAction).filter(Boolean) : [];
  const quest = cleanQuestUpdate(n.quest);
  const speed = n.speed === undefined || n.speed === '' ? DEFAULT_SPEED : Math.max(0, Math.min(400, finite(n.speed, DEFAULT_SPEED)));
  return {
    ...base,
    speaker: str(n.speaker).trim(),
    text: str(n.text),
    portrait: str(n.portrait).trim(),
    sound: str(n.sound).trim(),
    speed,
    choices,
    ...(actions.length ? { actions } : {}),
    ...(quest ? { quest } : {}),
    next: str(n.next).trim()
  };
}

/** Analyse et assainit un fichier .dialogue (texte JSON ou objet) sans jamais lever d'exception. */
export function parseDialogue(raw) {
  const warnings = [];
  let obj = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: false, error: 'Fichier de dialogue vide.', warnings, data: null };
    try { obj = JSON.parse(trimmed); }
    catch { return { ok: false, error: 'Fichier de dialogue illisible (JSON invalide).', warnings, data: null }; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, error: 'Structure de dialogue invalide.', warnings, data: null };
  }
  if (!Array.isArray(obj.nodes)) {
    return { ok: false, error: 'Liste de nœuds absente ou invalide.', warnings, data: null };
  }
  const seen = new Set();
  const nodes = [];
  for (let i = 0; i < obj.nodes.length; i++) {
    const cn = cleanNode(obj.nodes[i], i, warnings);
    if (!cn) continue;
    if (seen.has(cn.id)) { warnings.push(`Identifiant en double ignoré : ${cn.id}`); continue; }
    seen.add(cn.id);
    nodes.push(cn);
  }
  if (!nodes.length) {
    return { ok: false, error: 'Aucun nœud valide dans le dialogue.', warnings, data: null };
  }
  let start = str(obj.start).trim();
  if (!start || !seen.has(start)) {
    if (start) warnings.push(`Nœud de départ introuvable : ${start}`);
    start = nodes[0].id;
  }
  const quests = [];
  const qSeen = new Set();
  if (Array.isArray(obj.quests)) {
    for (const q of obj.quests) {
      if (!q || typeof q !== 'object') continue;
      const id = str(q.id ?? q.nom).trim();
      if (!id || qSeen.has(id)) continue;
      qSeen.add(id);
      quests.push({ id, title: str(q.title || id).trim(), description: str(q.description).trim() });
    }
  }
  return { ok: true, error: '', warnings, data: { format: DIALOGUE_FORMAT, version: DIALOGUE_VERSION, start, quests, nodes } };
}

/** Contrôle la cohérence d'un graphe de dialogue (liens cassés, nœuds inatteignables, conditions vides). */
export function validateDialogue(data) {
  const issues = [];
  if (!data || !Array.isArray(data.nodes) || !data.nodes.length) {
    return [{ level: 'error', nodeId: '', message: 'Le dialogue ne contient aucun nœud.' }];
  }
  const map = new Map(data.nodes.map(n => [n.id, n]));
  if (!data.start || !map.has(data.start)) {
    issues.push({ level: 'error', nodeId: '', message: 'Le nœud de départ est manquant.' });
  }
  const reach = new Set();
  const q = data.start && map.has(data.start) ? [data.start] : [];
  const checkTarget = (fromId, target, label) => {
    if (target && !map.has(target)) issues.push({ level: 'warn', nodeId: fromId, message: `${label} pointe vers un nœud introuvable (${target}).` });
  };
  while (q.length) {
    const id = q.shift();
    if (reach.has(id)) continue;
    reach.add(id);
    const n = map.get(id);
    if (!n) continue;
    const outs = [];
    if (n.type === 'condition') { outs.push(n.then, n.else); }
    else {
      if (n.next) outs.push(n.next);
      if (Array.isArray(n.choices)) for (const c of n.choices) if (c.next) outs.push(c.next);
    }
    for (const t of outs) if (t && map.has(t) && !reach.has(t)) q.push(t);
  }
  for (const n of data.nodes) {
    if (n.type === 'condition') {
      if (!n.condition || !n.condition.var) issues.push({ level: 'warn', nodeId: n.id, message: 'Condition sans variable ni quête.' });
      checkTarget(n.id, n.then, 'Branche « Alors »');
      checkTarget(n.id, n.else, 'Branche « Sinon »');
    } else if (n.type === 'action') {
      checkTarget(n.id, n.next, 'Suite');
    } else {
      checkTarget(n.id, n.next, 'Suite');
      if (Array.isArray(n.choices)) n.choices.forEach((c, i) => checkTarget(n.id, c.next, `Choix ${i + 1}`));
    }
    if (reach.size && !reach.has(n.id)) {
      issues.push({ level: 'info', nodeId: n.id, message: 'Nœud non relié depuis le départ.' });
    }
  }
  return issues;
}

/** Dialogue d'exemple prêt à l'emploi pour un fichier nouvellement créé. `tr` le donne dans la langue de l'éditeur. */
export function createDefaultDialogue(tr = s => s) {
  return {
    format: DIALOGUE_FORMAT,
    version: DIALOGUE_VERSION,
    start: 'debut',
    quests: [
      { id: 'forgeron', title: tr('Le minerai du forgeron'), description: tr('Trouver du minerai de fer dans la grotte.') }
    ],
    nodes: [
      {
        id: 'debut',
        type: 'line',
        x: 70,
        y: 120,
        speaker: tr('Forgeron'),
        text: tr('Bonjour voyageur. Il te reste {pieces} pièces et j\'ai besoin d\'un coup de main.'),
        portrait: '',
        sound: '',
        speed: DEFAULT_SPEED,
        choices: [
          { text: tr('Je veux bien t\'aider.'), next: 'accepter', quest: { id: 'forgeron', state: tr('en cours'), title: tr('Le minerai du forgeron'), step: tr('Chercher du fer dans la grotte') } },
          { text: tr('Acheter une lame (10 pièces)'), next: 'verif_or' },
          { text: tr('Plus tard.'), next: 'depart' }
        ],
        next: ''
      },
      {
        id: 'accepter',
        type: 'line',
        x: 410,
        y: 40,
        speaker: tr('Forgeron'),
        text: tr('Parfait ! Reviens me voir dès que tu auras trouvé le minerai.'),
        portrait: '',
        sound: '',
        speed: DEFAULT_SPEED,
        choices: [],
        next: ''
      },
      {
        id: 'verif_or',
        type: 'condition',
        x: 410,
        y: 220,
        condition: { kind: 'var', var: 'pieces', op: '>=', value: 10 },
        then: 'achat_ok',
        else: 'pas_assez'
      },
      {
        id: 'achat_ok',
        type: 'line',
        x: 740,
        y: 150,
        speaker: tr('Forgeron'),
        text: tr('Voici ta nouvelle lame. Prends-en soin !'),
        portrait: '',
        sound: '',
        speed: DEFAULT_SPEED,
        actions: [{ op: 'sub', var: 'pieces', value: 10 }, { op: 'set', var: 'epee', value: 1 }],
        choices: [],
        next: ''
      },
      {
        id: 'pas_assez',
        type: 'line',
        x: 740,
        y: 330,
        speaker: tr('Forgeron'),
        text: tr('Il te faut 10 pièces d\'or pour cette lame.'),
        portrait: '',
        sound: '',
        speed: DEFAULT_SPEED,
        choices: [],
        next: 'debut'
      },
      {
        id: 'depart',
        type: 'line',
        x: 410,
        y: 410,
        speaker: tr('Forgeron'),
        text: tr('À bientôt devant la forge.'),
        portrait: '',
        sound: '',
        speed: DEFAULT_SPEED,
        choices: [],
        next: ''
      }
    ]
  };
}

/** Collecte les noms de variables référencés dans un dialogue (conditions, actions et {var}). */
export function collectVariables(data) {
  const set = new Set();
  if (!data || !Array.isArray(data.nodes)) return [];
  const scanText = s => {
    if (!s) return;
    const re = /\{([a-zA-ZÀ-ÿ_][\wÀ-ÿ.-]*)\}/g;
    let m; while ((m = re.exec(s))) if (!m[1].startsWith('quete:') && !m[1].startsWith('quest:')) set.add(m[1]);
  };
  const scanCond = c => { if (c && c.kind !== 'quest' && c.var) set.add(c.var); };
  const scanActs = list => { if (Array.isArray(list)) for (const a of list) if (a && a.var) set.add(a.var); };
  for (const n of data.nodes) {
    scanText(n.speaker); scanText(n.text);
    scanCond(n.condition);
    if (Array.isArray(n.conditions)) n.conditions.forEach(scanCond);
    scanActs(n.actions);
    if (Array.isArray(n.choices)) {
      for (const c of n.choices) { scanText(c.text); scanCond(c.condition); scanActs(c.actions); }
    }
  }
  return [...set];
}

/** Collecte les identifiants de quêtes utilisés dans un dialogue. */
export function collectQuests(data) {
  const map = new Map();
  if (!data) return [];
  if (Array.isArray(data.quests)) for (const q of data.quests) if (q && q.id) map.set(q.id, { id: q.id, title: q.title || q.id, description: q.description || '' });
  const addQ = q => { if (q && q.id && !map.has(q.id)) map.set(q.id, { id: q.id, title: q.title || q.id, description: q.description || '' }); };
  const addC = c => { if (c && c.kind === 'quest' && c.var && !map.has(c.var)) map.set(c.var, { id: c.var, title: c.var, description: '' }); };
  if (Array.isArray(data.nodes)) {
    for (const n of data.nodes) {
      addQ(n.quest); addC(n.condition);
      if (Array.isArray(n.conditions)) n.conditions.forEach(addC);
      if (Array.isArray(n.choices)) for (const c of n.choices) { addQ(c.quest); addC(c.condition); }
    }
  }
  return [...map.values()];
}

// ---------- Évaluation des conditions, variables et textes ----------

function isTruthy(v) {
  if (v === undefined || v === null || v === false || v === 0) return false;
  const s = String(v).trim().toLowerCase();
  return s !== '' && s !== '0' && s !== 'false' && s !== 'non';
}

function asNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const s = str(v).trim();
  if (!s) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function equalsSmart(a, b) {
  const na = asNum(a), nb = asNum(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na === nb;
  return str(a).trim() === str(b).trim();
}

export function evalCondition(cond, getVar, getQuest) {
  if (!cond || !cond.var) return true;
  const cur = cond.kind === 'quest' ? (getQuest ? getQuest(cond.var) : '') : (getVar ? getVar(cond.var) : undefined);
  const val = cond.value;
  switch (cond.op || '==') {
    case '==': return equalsSmart(cur ?? '', val ?? '');
    case '!=': return !equalsSmart(cur ?? '', val ?? '');
    case '>': return (asNum(cur) || 0) > (asNum(val) || 0);
    case '>=': return (asNum(cur) || 0) >= (asNum(val) || 0);
    case '<': return (asNum(cur) || 0) < (asNum(val) || 0);
    case '<=': return (asNum(cur) || 0) <= (asNum(val) || 0);
    case 'contient':
    case 'contains': return str(cur).toLowerCase().includes(str(val).toLowerCase());
    case 'existe':
    case 'truthy': return isTruthy(cur);
    case 'vide':
    case 'falsy': return !isTruthy(cur);
    default: return false;
  }
}

export function applyAction(act, getVar, setVar) {
  if (!act || !act.var || !setVar) return;
  const cur = getVar ? getVar(act.var) : undefined;
  const numCur = asNum(cur);
  const numVal = asNum(act.value);
  let next;
  switch (act.op || 'set') {
    case 'set': next = coerceValue(act.value); break;
    case 'add': next = (Number.isNaN(numCur) ? 0 : numCur) + (Number.isNaN(numVal) ? 0 : numVal); break;
    case 'sub': next = (Number.isNaN(numCur) ? 0 : numCur) - (Number.isNaN(numVal) ? 0 : numVal); break;
    case 'mul': next = (Number.isNaN(numCur) ? 0 : numCur) * (Number.isNaN(numVal) ? 0 : numVal); break;
    case 'toggle': next = isTruthy(cur) ? 0 : 1; break;
    case 'append': next = str(cur) + str(act.value); break;
    default: return;
  }
  setVar(act.var, next);
}

export function applyActions(list, getVar, setVar) {
  if (!Array.isArray(list)) return;
  for (const a of list) applyAction(a, getVar, setVar);
}

/** Remplace {variable} et {quete:id} dans un texte. */
export function interpolateText(text, getVar, getQuest) {
  const s = str(text);
  if (!s.includes('{')) return s;
  return s.replace(/\\?\{([a-zA-ZÀ-ÿ_][\wÀ-ÿ:.-]*)\}/g, (m, key) => {
    if (m.startsWith('\\')) return m.slice(1);
    if (key.startsWith('quete:')) return str(getQuest ? getQuest(key.slice(6)) : '');
    if (key.startsWith('quest:')) return str(getQuest ? getQuest(key.slice(6)) : '');
    const v = getVar ? getVar(key) : undefined;
    return v === undefined || v === null ? '' : String(v);
  });
}

// ---------- Moteur d'exécution pur (utilisable dans Node et dans le jeu) ----------

export class DialogueRunner {
  constructor(opts = {}) {
    this._localVars = new Map();
    if (opts.vars && typeof opts.vars === 'object') {
      for (const [k, v] of Object.entries(opts.vars)) this._localVars.set(k, v);
    }
    this._getVar = opts.getVar || (k => this._localVars.get(k));
    this._setVar = opts.setVar || ((k, v) => { this._localVars.set(k, v); });
    this._onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : null;
    this._quests = new Map();
    this._questOrder = 0;
    this.data = null;
    this._nodeMap = new Map();
    this._active = false;
    this._currentNode = null;
    this._visibleChoices = [];
    this.lastError = '';
  }

  get active() { return this._active; }

  setVarBridge(getVar, setVar) {
    if (typeof getVar === 'function') this._getVar = getVar;
    if (typeof setVar === 'function') this._setVar = setVar;
  }

  _emit(type, detail = {}) {
    if (this._onEvent) { try { this._onEvent(type, detail); } catch { /* ignoré */ } }
  }

  load(raw) {
    const res = parseDialogue(raw);
    if (!res.ok) {
      this.lastError = res.error;
      this._emit('error', { message: res.error });
      return res;
    }
    this.data = res.data;
    this._nodeMap = new Map(this.data.nodes.map(n => [n.id, n]));
    for (const q of this.data.quests) {
      const ex = this._quests.get(q.id);
      if (ex) {
        if (!ex.title || ex.title === ex.id) ex.title = q.title || q.id;
        if (!ex.description && q.description) ex.description = q.description;
      } else {
        this._quests.set(q.id, { id: q.id, state: '', title: q.title || q.id, step: '', description: q.description || '', order: 0 });
      }
    }
    this.lastError = '';
    return res;
  }

  start(nodeId) {
    this.stop(true);
    if (!this.data) {
      this.lastError = 'Aucun dialogue chargé.';
      return false;
    }
    const target = str(nodeId || this.data.start).trim();
    if (!target || !this._nodeMap.has(target)) {
      this.lastError = `Nœud de départ introuvable : ${target || '(vide)'}`;
      this._emit('error', { message: this.lastError });
      return false;
    }
    this.lastError = '';
    return this._enter(target);
  }

  _applyQuestObj(q) {
    if (!q || !q.id) return;
    const upd = {};
    if (q.state !== undefined) upd.state = interpolateText(q.state, this._getVar, id => this.quest(id));
    if (q.title !== undefined) upd.title = interpolateText(q.title, this._getVar, id => this.quest(id));
    if (q.step !== undefined) upd.step = interpolateText(q.step, this._getVar, id => this.quest(id));
    if (q.description !== undefined) upd.description = interpolateText(q.description, this._getVar, id => this.quest(id));
    if (upd.state === undefined && !this.quest(q.id)) upd.state = 'en cours';
    this.quest(q.id, upd);
  }

  _enter(startId) {
    let id = str(startId).trim();
    let hops = 0;
    const getV = k => this._getVar(k);
    const setV = (k, v) => this._setVar(k, v);
    const getQ = k => this.quest(k);

    while (id) {
      const node = this._nodeMap.get(id);
      if (!node) {
        this._finish();
        return true;
      }
      if (++hops > MAX_AUTO_HOPS) {
        this.lastError = 'Boucle infinie détectée dans le dialogue.';
        this._emit('error', { message: this.lastError, nodeId: id });
        this._finish();
        return false;
      }
      if (node.type === 'condition') {
        const list = Array.isArray(node.conditions) && node.conditions.length ? node.conditions : [node.condition];
        const ok = list.every(c => evalCondition(c, getV, getQ));
        this._emit('branch', { nodeId: node.id, result: ok, next: ok ? node.then : node.else });
        id = ok ? node.then : node.else;
        continue;
      }
      if (node.type === 'action') {
        applyActions(node.actions, getV, setV);
        if (node.quest) this._applyQuestObj(node.quest);
        this._emit('action', { nodeId: node.id, next: node.next });
        id = node.next;
        continue;
      }
      // Nœud réplique : exécute les effets d'entrée puis affiche au joueur.
      applyActions(node.actions, getV, setV);
      if (node.quest) this._applyQuestObj(node.quest);
      const visible = Array.isArray(node.choices)
        ? node.choices.filter(c => !c.condition || evalCondition(c.condition, getV, getQ))
        : [];
      this._currentNode = node;
      this._visibleChoices = visible;
      this._active = true;
      this._emit('line', { line: this.current() });
      return true;
    }
    this._finish();
    return true;
  }

  current() {
    if (!this._active || !this._currentNode) return null;
    const n = this._currentNode;
    const getV = k => this._getVar(k);
    const getQ = k => this.quest(k);
    return {
      id: n.id,
      speaker: interpolateText(n.speaker, getV, getQ),
      text: interpolateText(n.text, getV, getQ),
      portrait: n.portrait || '',
      sound: n.sound || '',
      speed: n.speed ?? DEFAULT_SPEED,
      choices: this._visibleChoices.map((c, index) => ({
        index,
        text: interpolateText(c.text, getV, getQ),
        next: c.next || ''
      })),
      hasNext: !!n.next
    };
  }

  next() {
    if (!this._active || !this._currentNode) return false;
    if (this._visibleChoices.length > 0) return false;
    return this._enter(this._currentNode.next);
  }

  choose(index) {
    if (!this._active || !this._currentNode) return false;
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= this._visibleChoices.length) return false;
    const ch = this._visibleChoices[i];
    applyActions(ch.actions, k => this._getVar(k), (k, v) => this._setVar(k, v));
    if (ch.quest) this._applyQuestObj(ch.quest);
    this._emit('choice', { nodeId: this._currentNode.id, index: i, text: ch.text, next: ch.next });
    return this._enter(ch.next);
  }

  _finish() {
    const was = this._active;
    this._active = false;
    this._currentNode = null;
    this._visibleChoices = [];
    if (was) this._emit('end', {});
  }

  stop(silent = false) {
    const was = this._active;
    this._active = false;
    this._currentNode = null;
    this._visibleChoices = [];
    if (was && !silent) this._emit('stop', {});
  }

  quest(nom, etat) {
    const id = str(nom).trim();
    if (!id) return '';
    let entry = this._quests.get(id);
    if (etat === undefined) return entry ? entry.state : '';
    const prevState = entry ? entry.state : '';
    const prevStep = entry ? entry.step : '';
    if (!entry) {
      entry = { id, state: '', title: id, step: '', description: '', order: 0 };
      this._quests.set(id, entry);
    }
    if (etat === null || etat === '') {
      entry.state = '';
      entry.step = '';
    } else if (typeof etat === 'object') {
      if (etat.state !== undefined) entry.state = str(etat.state).trim();
      if (etat.title !== undefined && str(etat.title).trim()) entry.title = str(etat.title).trim();
      if (etat.step !== undefined) entry.step = str(etat.step).trim();
      if (etat.description !== undefined) entry.description = str(etat.description).trim();
      if (!entry.order && entry.state) entry.order = ++this._questOrder;
    } else {
      entry.state = str(etat).trim();
      if (!entry.order && entry.state) entry.order = ++this._questOrder;
    }
    if (entry.state !== prevState || entry.step !== prevStep) {
      this._emit('quest', { quest: { ...entry }, previousState: prevState, previousStep: prevStep });
    }
    return entry.state;
  }

  quests() {
    const rank = s => { const k = questStatusKind(s); return k === 'active' ? 0 : k === 'done' ? 1 : 2; };
    return [...this._quests.values()]
      .filter(q => q.state !== '')
      .sort((a, b) => rank(a.state) - rank(b.state) || b.order - a.order)
      .map(q => ({ ...q, kind: questStatusKind(q.state) }));
  }

  resetQuests() {
    this._quests.clear();
    this._questOrder = 0;
    this._emit('quest', { quest: null });
  }
}

// ---------- Interface en jeu (2D, 3D et aperçu dans l'éditeur) ----------

const INGAME_CSS = `
.mdlg-root{position:absolute;inset:0;z-index:12;pointer-events:none;overflow:hidden;font-family:"Segoe UI","Inter",system-ui,sans-serif;color:#eceef2;user-select:none;--u:1px}
.mdlg-root *{box-sizing:border-box}
.mdlg-box-wrap{position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:center;padding:calc(var(--u) * 10) calc(var(--u) * 14) calc(var(--u) * 12);pointer-events:none}
.mdlg-box{position:relative;width:min(100%,calc(var(--u) * 560));max-height:calc(100% - var(--u) * 20);background:rgba(15,17,22,.94);border:1px solid rgba(212,175,104,.42);border-radius:calc(var(--u) * 4);box-shadow:0 calc(var(--u) * 8) calc(var(--u) * 26) rgba(0,0,0,.62),inset 0 1px 0 rgba(255,255,255,.07);padding:calc(var(--u) * 12) calc(var(--u) * 15);pointer-events:auto;touch-action:manipulation;cursor:pointer;animation:mdlg-rise .16s ease-out}
.mdlg-box[hidden]{display:none}
@keyframes mdlg-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
.mdlg-speaker{position:absolute;left:calc(var(--u) * 12);top:calc(var(--u) * -12);background:#1b1f27;border:1px solid rgba(212,175,104,.55);border-left:calc(var(--u) * 3) solid #d4a84f;border-radius:calc(var(--u) * 3);padding:calc(var(--u) * 2) calc(var(--u) * 10);font-size:calc(var(--u) * 11.5);font-weight:700;letter-spacing:.04em;color:#f3e7ce;box-shadow:0 2px 8px rgba(0,0,0,.45);max-width:75%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mdlg-speaker:empty{display:none}
.mdlg-row{display:flex;gap:calc(var(--u) * 12);align-items:flex-start}
.mdlg-portrait{flex:none;width:calc(var(--u) * 64);height:calc(var(--u) * 64);border-radius:calc(var(--u) * 3);border:1px solid rgba(255,255,255,.14);background:#101217;overflow:hidden;display:flex;align-items:center;justify-content:center}
.mdlg-portrait[hidden]{display:none}
.mdlg-portrait img{width:100%;height:100%;object-fit:cover;display:block}
.mdlg-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:calc(var(--u) * 8)}
.mdlg-text{min-height:calc(var(--u) * 38);max-height:calc(var(--u) * 110);overflow-y:auto;font-size:calc(var(--u) * 13);line-height:1.45;color:#eef0f4;white-space:pre-wrap;word-break:break-word;padding-top:calc(var(--u) * 2)}
.mdlg-foot{display:flex;align-items:center;justify-content:flex-end;gap:calc(var(--u) * 6);font-size:calc(var(--u) * 10);color:#9aa1ae;min-height:calc(var(--u) * 14)}
.mdlg-foot[hidden]{display:none}
.mdlg-next-ind{display:inline-flex;align-items:center;gap:calc(var(--u) * 4);color:#d9b56a;font-weight:600;animation:mdlg-pulse 1.1s ease-in-out infinite}
@keyframes mdlg-pulse{0%,100%{opacity:.55;transform:translateX(0)}50%{opacity:1;transform:translateX(2px)}}
.mdlg-choices{display:flex;flex-direction:column;gap:calc(var(--u) * 4);max-height:calc(var(--u) * 155);overflow-y:auto;padding-top:calc(var(--u) * 4);border-top:1px solid rgba(255,255,255,.08)}
.mdlg-choices[hidden]{display:none}
.mdlg-choice{display:flex;align-items:center;gap:calc(var(--u) * 8);width:100%;text-align:left;padding:calc(var(--u) * 6) calc(var(--u) * 9);min-height:calc(var(--u) * 28);background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);border-left:calc(var(--u) * 2.5) solid transparent;border-radius:calc(var(--u) * 3);color:#dfe3ea;font:500 calc(var(--u) * 12)/1.3 "Segoe UI","Inter",system-ui,sans-serif;cursor:pointer;touch-action:manipulation;transition:background .1s,border-color .1s,color .1s}
.mdlg-choice:hover,.mdlg-choice.sel{background:rgba(212,168,79,.16);border-color:rgba(212,168,79,.45);border-left-color:#d4a84f;color:#fff}
.mdlg-choice .mdlg-num{flex:none;width:calc(var(--u) * 17);height:calc(var(--u) * 17);display:inline-flex;align-items:center;justify-content:center;border-radius:calc(var(--u) * 2.5);background:rgba(255,255,255,.08);color:#b9c0cc;font-size:calc(var(--u) * 10);font-weight:700}
.mdlg-choice.sel .mdlg-num{background:#d4a84f;color:#14161a}
.mdlg-choice .mdlg-clbl{flex:1;min-width:0}
.mdlg-choice .mdlg-arr{flex:none;opacity:0;color:#d4a84f;font-weight:700;font-size:calc(var(--u) * 13)}
.mdlg-choice.sel .mdlg-arr,.mdlg-choice:hover .mdlg-arr{opacity:1}

/* Journal de quêtes discret */
.mdlg-qwrap{position:absolute;top:calc(var(--u) * 9);right:calc(var(--u) * 9);display:flex;flex-direction:column;align-items:flex-end;gap:calc(var(--u) * 5);max-width:min(46%,calc(var(--u) * 255));pointer-events:none}
.mdlg-qwrap[hidden]{display:none}
.mdlg-qbtn{pointer-events:auto;display:inline-flex;align-items:center;gap:calc(var(--u) * 6);padding:calc(var(--u) * 4) calc(var(--u) * 9);background:rgba(15,17,22,.88);border:1px solid rgba(212,175,104,.4);border-radius:calc(var(--u) * 3);color:#eceef2;font:600 calc(var(--u) * 10.5)/1.2 "Segoe UI","Inter",system-ui,sans-serif;cursor:pointer;touch-action:manipulation;box-shadow:0 2px 10px rgba(0,0,0,.4)}
.mdlg-qbtn:hover{border-color:#d4a84f;background:rgba(24,27,34,.95)}
.mdlg-qdot{width:calc(var(--u) * 6);height:calc(var(--u) * 6);border-radius:1px;transform:rotate(45deg);background:#d4a84f;flex:none}
.mdlg-qpanel{pointer-events:auto;width:calc(var(--u) * 230);max-width:100%;max-height:calc(var(--u) * 185);overflow-y:auto;background:rgba(15,17,22,.93);border:1px solid rgba(255,255,255,.14);border-top:calc(var(--u) * 2) solid #d4a84f;border-radius:calc(var(--u) * 3);padding:calc(var(--u) * 7) calc(var(--u) * 9);box-shadow:0 6px 20px rgba(0,0,0,.55)}
.mdlg-qpanel[hidden]{display:none}
.mdlg-qhead{display:flex;align-items:center;justify-content:space-between;padding-bottom:calc(var(--u) * 5);margin-bottom:calc(var(--u) * 5);border-bottom:1px solid rgba(255,255,255,.09);font-size:calc(var(--u) * 10.5);font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#d9b56a}
.mdlg-qitem{padding:calc(var(--u) * 4) 0;border-bottom:1px solid rgba(255,255,255,.06);display:flex;flex-direction:column;gap:calc(var(--u) * 2)}
.mdlg-qitem:last-child{border-bottom:0;padding-bottom:0}
.mdlg-qrow{display:flex;align-items:center;gap:calc(var(--u) * 6);font-size:calc(var(--u) * 11);font-weight:600;color:#eef0f4}
.mdlg-qtag{flex:none;width:calc(var(--u) * 13);text-align:center;font-size:calc(var(--u) * 10);font-weight:700}
.mdlg-qitem.k-active .mdlg-qtag{color:#d4a84f}
.mdlg-qitem.k-done .mdlg-qtag{color:#5fb865}
.mdlg-qitem.k-done .mdlg-qtitle{color:#9ca3af;text-decoration:line-through}
.mdlg-qitem.k-failed .mdlg-qtag{color:#e0605c}
.mdlg-qitem.k-failed .mdlg-qtitle{color:#a88f8e}
.mdlg-qtitle{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mdlg-qstate{flex:none;font-size:calc(var(--u) * 9.5);font-weight:500;color:#9aa1ae}
.mdlg-qstep{padding-left:calc(var(--u) * 19);font-size:calc(var(--u) * 10);color:#b7becb;line-height:1.3}
.mdlg-qempty{font-size:calc(var(--u) * 10.5);color:#8d95a3;text-align:center;padding:calc(var(--u) * 6) 0}

/* Notification discrète de quête */
.mdlg-toast{position:absolute;top:calc(var(--u) * 9);left:calc(var(--u) * 9);background:rgba(15,17,22,.94);border:1px solid rgba(212,175,104,.55);border-left:calc(var(--u) * 3) solid #d4a84f;border-radius:calc(var(--u) * 3);padding:calc(var(--u) * 5) calc(var(--u) * 11);font-size:calc(var(--u) * 10.5);color:#f2ead9;box-shadow:0 4px 16px rgba(0,0,0,.5);white-space:nowrap;max-width:calc(100% - var(--u) * 140);overflow:hidden;text-overflow:ellipsis;opacity:0;transition:opacity .2s,transform .2s;pointer-events:none}
.mdlg-toast.on{opacity:1}
.mdlg-toast.k-done{border-left-color:#5fb865}
.mdlg-toast.k-failed{border-left-color:#e0605c}

/* Arabe, hébreu… : chaque texte suit le sens de sa langue */
.mdlg-text,.mdlg-clbl,.mdlg-speaker,.mdlg-qstep,.mdlg-qtitle{unicode-bidi:plaintext}
.mdlg-text,.mdlg-choice .mdlg-clbl{text-align:start}

.mdlg-root.mdlg-compact .mdlg-portrait{width:calc(var(--u) * 48);height:calc(var(--u) * 48)}
.mdlg-root.mdlg-compact .mdlg-box{padding:calc(var(--u) * 9) calc(var(--u) * 11)}
`;

function defaultResolveUrl(rel) {
  const s = str(rel).trim();
  if (!s) return '';
  if (/^(https?|app|data|blob):/i.test(s)) return s;
  const base = (typeof window !== 'undefined' && window.__scProject && window.__scProject.base) || '';
  return base + s.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
}

function defaultGameContainer() {
  if (typeof document === 'undefined') return null;
  const sc2d = window.scratchcode?.vm?.runtime?.renderer?.canvas?.parentElement;
  if (sc2d && sc2d.isConnected) return sc2d;
  const sc3d = window.__sc3d?.canvas?.parentElement;
  if (sc3d && sc3d.isConnected) return sc3d;
  return document.body;
}

/**
 * Crée un lecteur complet (moteur + boîte de dialogue + journal de quêtes + clavier/souris/tactile/manette).
 * Utilisé en jeu par window.__maxyDialogue et dans l'éditeur pour le mode « Essayer ».
 */
export function createDialoguePlayer(opts = {}) {
  const resolveUrl = opts.resolveUrl || defaultResolveUrl;
  const getContainer = typeof opts.container === 'function' ? opts.container : () => opts.container || defaultGameContainer();
  const keyboardTarget = opts.keyboardTarget || (typeof window !== 'undefined' ? window : null);
  const captureKeys = opts.captureKeys !== false;

  let rootEl = null, boxEl = null, speakerEl = null, portraitWrap = null, portraitImg = null;
  let textEl = null, footEl = null, choicesEl = null, qWrapEl = null, qBtnEl = null, qPanelEl = null, toastEl = null;
  let ro = null, rafId = 0, audioEl = null, toastTimer = 0;
  let journalOpen = !!opts.journalOpen;
  let fullText = '', shownChars = 0, typingDone = true, lastTick = 0, typeSpeed = DEFAULT_SPEED;
  let selectedChoice = 0, currentLine = null;
  let disposed = false, loadSeq = 0;
  // État manette (anti-rebond sur axes et boutons)
  const padState = { up: false, down: false, a: false, b: false, nextMove: 0 };

  const runner = new DialogueRunner({
    vars: opts.vars,
    getVar: opts.getVar,
    setVar: opts.setVar,
    onEvent(type, detail) {
      if (type === 'line') showLine(detail.line);
      else if (type === 'end' || type === 'stop') hideBox();
      else if (type === 'quest') {
        renderQuests();
        if (detail.quest && detail.quest.state) showQuestToast(detail.quest, detail.previousState);
      }
      if (typeof opts.onEvent === 'function') opts.onEvent(type, detail);
    }
  });

  function ensureStyle() {
    if (typeof document === 'undefined' || document.getElementById('maxyDialogueCss')) return;
    const st = document.createElement('style');
    st.id = 'maxyDialogueCss';
    st.textContent = INGAME_CSS;
    document.head.appendChild(st);
  }

  function fitScale() {
    if (!rootEl || !rootEl.parentElement) return;
    const w = rootEl.parentElement.clientWidth || 640;
    const h = rootEl.parentElement.clientHeight || 360;
    const u = Math.max(0.72, Math.min(1.65, Math.min(w / 620, h / 360)));
    rootEl.style.setProperty('--u', u.toFixed(3) + 'px');
    rootEl.classList.toggle('mdlg-compact', w < 520 || h < 320);
  }

  function ensureMount() {
    if (disposed || typeof document === 'undefined') return null;
    if (rootEl && rootEl.isConnected) { fitScale(); return rootEl; }
    const box = getContainer();
    if (!box) return null;
    ensureStyle();
    if (getComputedStyle(box).position === 'static') box.style.position = 'relative';

    rootEl = document.createElement('div');
    rootEl.className = 'mdlg-root';
    rootEl.innerHTML = `
      <div class="mdlg-toast" aria-live="polite"></div>
      <div class="mdlg-qwrap" hidden>
        <button type="button" class="mdlg-qbtn" title="${dit(2)} (J)"><span class="mdlg-qdot"></span><span class="mdlg-qbtn-txt">${dit(1)}</span></button>
        <div class="mdlg-qpanel" hidden></div>
      </div>
      <div class="mdlg-box-wrap">
        <div class="mdlg-box" role="dialog" aria-live="polite" hidden>
          <div class="mdlg-speaker" data-brut></div>
          <div class="mdlg-row">
            <div class="mdlg-portrait" hidden><img alt="" /></div>
            <div class="mdlg-main">
              <div class="mdlg-text" data-brut></div>
              <div class="mdlg-choices" hidden></div>
              <div class="mdlg-foot" hidden><span class="mdlg-next-ind">${dit(0)} ▸</span></div>
            </div>
          </div>
        </div>
      </div>`;

    toastEl = rootEl.querySelector('.mdlg-toast');
    qWrapEl = rootEl.querySelector('.mdlg-qwrap');
    qBtnEl = rootEl.querySelector('.mdlg-qbtn');
    qPanelEl = rootEl.querySelector('.mdlg-qpanel');
    boxEl = rootEl.querySelector('.mdlg-box');
    speakerEl = rootEl.querySelector('.mdlg-speaker');
    portraitWrap = rootEl.querySelector('.mdlg-portrait');
    portraitImg = portraitWrap.querySelector('img');
    textEl = rootEl.querySelector('.mdlg-text');
    choicesEl = rootEl.querySelector('.mdlg-choices');
    footEl = rootEl.querySelector('.mdlg-foot');

    portraitImg.onerror = () => { portraitWrap.hidden = true; };
    qBtnEl.onclick = e => { e.stopPropagation(); showJournal(!journalOpen); };
    qBtnEl.onmousedown = e => e.stopPropagation();
    boxEl.onmousedown = e => e.stopPropagation();
    boxEl.onclick = e => {
      if (e.target.closest('.mdlg-choice')) return;
      e.stopPropagation();
      if (!typingDone) revealAll();
      else if (!currentLine || !currentLine.choices.length) runner.next();
    };

    box.appendChild(rootEl);
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(fitScale);
      ro.observe(box);
    }
    fitScale();
    renderQuests();
    return rootEl;
  }

  function stopAudio() {
    if (!audioEl) return;
    try { audioEl.pause(); audioEl.currentTime = 0; } catch { /* ignoré */ }
    audioEl = null;
  }

  function playVoice(path) {
    stopAudio();
    if (!path || typeof Audio === 'undefined') return;
    try {
      const a = new Audio(resolveUrl(path));
      a.volume = 0.85;
      audioEl = a;
      const p = a.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* audio indisponible */ }
  }

  function showQuestToast(q, prevState) {
    if (!ensureMount() || !toastEl) return;
    const kind = questStatusKind(q.state);
    let prefix = dit(3);
    if (kind === 'done' && questStatusKind(prevState) !== 'done') prefix = dit(4);
    else if (kind === 'failed' && questStatusKind(prevState) !== 'failed') prefix = dit(5);
    else if (!prevState) prefix = dit(6);
    toastEl.innerHTML = '';
    const pSpan = document.createElement('span');
    pSpan.textContent = prefix;
    const sep = document.createTextNode(' : ');
    const tSpan = document.createElement('span');
    tSpan.setAttribute('data-brut', '');
    tSpan.textContent = `${q.title || q.id}${q.step ? ' — ' + q.step : ''}`;
    toastEl.append(pSpan, sep, tSpan);
    toastEl.className = `mdlg-toast on k-${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { if (toastEl) toastEl.classList.remove('on'); }, 3200);
  }

  function renderQuests() {
    const list = runner.quests();
    if (!list.length && !journalOpen) {
      if (qWrapEl) qWrapEl.hidden = true;
      return;
    }
    if (!ensureMount() || !qWrapEl) return;
    qWrapEl.hidden = !list.length && !opts.alwaysShowJournal;
    const activeCount = list.filter(q => q.kind === 'active').length;
    const lbl = qBtnEl.querySelector('.mdlg-qbtn-txt');
    if (lbl) lbl.textContent = activeCount ? `${dit(1)} (${activeCount})` : `${dit(1)} (${list.length})`;
    qPanelEl.hidden = !journalOpen;
    if (!journalOpen) return;
    if (!list.length) {
      qPanelEl.innerHTML = `<div class="mdlg-qhead"><span>${dit(2)}</span></div><div class="mdlg-qempty">${dit(7)}</div>`;
      return;
    }
    const esc = s => str(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const sym = k => k === 'done' ? '✓' : k === 'failed' ? '✕' : '◆';
    qPanelEl.innerHTML = `<div class="mdlg-qhead"><span>${dit(2)}</span><span>${activeCount}/${list.length}</span></div>` +
      list.map(q => `<div class="mdlg-qitem k-${q.kind}">
        <div class="mdlg-qrow"><span class="mdlg-qtag">${sym(q.kind)}</span><span class="mdlg-qtitle" data-brut>${esc(q.title || q.id)}</span><span class="mdlg-qstate" data-brut>${esc(q.state)}</span></div>
        ${q.step ? `<div class="mdlg-qstep" data-brut>${esc(q.step)}</div>` : ''}
      </div>`).join('');
  }

  function renderChoices() {
    if (!choicesEl || !currentLine) return;
    const list = currentLine.choices;
    if (!list.length || !typingDone) {
      choicesEl.hidden = true;
      choicesEl.innerHTML = '';
      if (footEl) footEl.hidden = !typingDone || list.length > 0;
      return;
    }
    if (footEl) footEl.hidden = true;
    choicesEl.hidden = false;
    choicesEl.innerHTML = '';
    selectedChoice = Math.max(0, Math.min(list.length - 1, selectedChoice));
    list.forEach((c, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mdlg-choice' + (idx === selectedChoice ? ' sel' : '');
      btn.dataset.idx = String(idx);
      const num = document.createElement('span');
      num.className = 'mdlg-num';
      num.textContent = String(idx + 1);
      const lbl = document.createElement('span');
      lbl.className = 'mdlg-clbl';
      lbl.setAttribute('data-brut', '');
      lbl.textContent = c.text;
      const arr = document.createElement('span');
      arr.className = 'mdlg-arr';
      arr.textContent = '›';
      btn.append(num, lbl, arr);
      btn.onmouseenter = () => selectChoice(idx);
      btn.onclick = e => { e.stopPropagation(); choose(idx); };
      choicesEl.appendChild(btn);
    });
  }

  function selectChoice(idx) {
    if (!currentLine || !currentLine.choices.length) return;
    const n = currentLine.choices.length;
    selectedChoice = ((idx % n) + n) % n;
    if (!choicesEl) return;
    const btns = choicesEl.querySelectorAll('.mdlg-choice');
    btns.forEach((b, i) => {
      const on = i === selectedChoice;
      b.classList.toggle('sel', on);
      if (on && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' });
    });
  }

  function revealAll() {
    if (typingDone) return false;
    shownChars = fullText.length;
    typingDone = true;
    if (textEl) textEl.textContent = fullText;
    renderChoices();
    return true;
  }

  function showLine(line) {
    if (!line) return hideBox();
    // Libère la capture souris en jeu 3D FPS pour permettre le clic sur les choix.
    if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch { /* ignoré */ }
    }
    if (!ensureMount()) return;
    currentLine = line;
    selectedChoice = 0;
    fullText = line.text || '';
    typeSpeed = Number(line.speed ?? DEFAULT_SPEED);
    speakerEl.textContent = line.speaker || '';
    if (line.portrait) {
      portraitImg.src = resolveUrl(line.portrait);
      portraitWrap.hidden = false;
    } else {
      portraitWrap.hidden = true;
      portraitImg.removeAttribute('src');
    }
    playVoice(line.sound);
    boxEl.hidden = false;
    if (typeSpeed <= 0 || !fullText.length) {
      shownChars = fullText.length;
      typingDone = true;
      textEl.textContent = fullText;
    } else {
      shownChars = 0;
      typingDone = false;
      textEl.textContent = '';
    }
    renderChoices();
    lastTick = performance.now();
    startLoop();
  }

  function hideBox() {
    currentLine = null;
    stopAudio();
    stopLoop();
    if (boxEl) boxEl.hidden = true;
  }

  function advanceOrReveal() {
    if (!runner.active) return false;
    if (!typingDone) return revealAll();
    if (currentLine && currentLine.choices.length > 0) return choose(selectedChoice);
    return runner.next();
  }

  function choose(i) {
    if (!runner.active) return false;
    if (!typingDone) revealAll();
    return runner.choose(i);
  }

  function pollGamepad(now) {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    let pads;
    try { pads = navigator.getGamepads(); } catch { return; }
    if (!pads) return;
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const bA = !!(gp.buttons[0] && gp.buttons[0].pressed);
      const bB = !!(gp.buttons[1] && gp.buttons[1].pressed);
      const dUp = !!(gp.buttons[12] && gp.buttons[12].pressed) || (gp.axes[1] !== undefined && gp.axes[1] < -0.55);
      const dDown = !!(gp.buttons[13] && gp.buttons[13].pressed) || (gp.axes[1] !== undefined && gp.axes[1] > 0.55);

      if (bA && !padState.a) advanceOrReveal();
      if (bB && !padState.b && !typingDone) revealAll();
      if (currentLine && currentLine.choices.length > 1 && typingDone) {
        if (dUp && (!padState.up || now >= padState.nextMove)) {
          selectChoice(selectedChoice - 1);
          padState.nextMove = now + (padState.up ? 150 : 320);
        } else if (dDown && (!padState.down || now >= padState.nextMove)) {
          selectChoice(selectedChoice + 1);
          padState.nextMove = now + (padState.down ? 150 : 320);
        }
      }
      padState.a = bA; padState.b = bB; padState.up = dUp; padState.down = dDown;
      break;
    }
  }

  function tick(now) {
    if (disposed || !runner.active) { rafId = 0; return; }
    const dt = Math.min(0.1, Math.max(0, (now - lastTick) / 1000));
    lastTick = now;
    if (!typingDone) {
      shownChars = Math.min(fullText.length, shownChars + typeSpeed * dt);
      const n = Math.floor(shownChars);
      if (textEl && textEl.textContent.length !== n) textEl.textContent = fullText.slice(0, n);
      if (n >= fullText.length) {
        typingDone = true;
        if (textEl) textEl.textContent = fullText;
        renderChoices();
      }
    }
    pollGamepad(now);
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (!rafId && typeof requestAnimationFrame !== 'undefined') {
      lastTick = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function stopLoop() {
    if (rafId && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(rafId);
    rafId = 0;
  }

  function onKeyDown(e) {
    if (disposed || !captureKeys) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if ((e.key === 'j' || e.key === 'J') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (runner.quests().length || journalOpen) {
        e.preventDefault();
        showJournal(!journalOpen);
      }
      return;
    }
    if (!runner.active) return;
    if (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') {
      e.preventDefault(); e.stopPropagation();
      advanceOrReveal();
      return;
    }
    if (!typingDone) return;
    const count = currentLine ? currentLine.choices.length : 0;
    if (!count) return;
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === 'z' || e.key === 'Z') {
      e.preventDefault(); e.stopPropagation();
      selectChoice(selectedChoice - 1);
    } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
      e.preventDefault(); e.stopPropagation();
      selectChoice(selectedChoice + 1);
    } else if (/^[1-9]$/.test(e.key)) {
      const idx = Number(e.key) - 1;
      if (idx < count) { e.preventDefault(); e.stopPropagation(); choose(idx); }
    }
  }

  if (keyboardTarget && keyboardTarget.addEventListener) {
    keyboardTarget.addEventListener('keydown', onKeyDown, true);
  }

  function showJournal(on) {
    journalOpen = on === undefined ? !journalOpen : !!on;
    renderQuests();
    return journalOpen;
  }

  async function start(nom, startNodeId) {
    if (disposed) return false;
    const seq = ++loadSeq;
    let raw = nom;
    if (typeof nom === 'string') {
      let rel = nom.trim().replace(/^\.?\//, '');
      if (!rel) return false;
      if (!rel.endsWith('.dialogue')) rel += '.dialogue';
      if (!rel.includes('/')) rel = 'assets/dialogues/' + rel;
      try {
        const res = await fetch(resolveUrl(rel));
        if (!res.ok) return false;
        raw = await res.text();
      } catch {
        return false;
      }
      if (disposed || seq !== loadSeq) return false;
    }
    const parsed = runner.load(raw);
    if (!parsed.ok) return false;
    return runner.start(startNodeId);
  }

  function stop() {
    loadSeq++;
    runner.stop();
    hideBox();
  }

  function dispose() {
    disposed = true;
    stop();
    clearTimeout(toastTimer);
    if (keyboardTarget && keyboardTarget.removeEventListener) {
      keyboardTarget.removeEventListener('keydown', onKeyDown, true);
    }
    if (ro) { ro.disconnect(); ro = null; }
    if (rootEl) { rootEl.remove(); rootEl = null; }
  }

  return {
    runner,
    start,
    next: () => advanceOrReveal(),
    choose,
    stop,
    get active() { return runner.active; },
    quest: (nom, etat) => runner.quest(nom, etat),
    quests: () => runner.quests(),
    showJournal,
    resetQuests: () => {
      clearTimeout(toastTimer);
      if (toastEl) toastEl.classList.remove('on');
      runner.resetQuests();
    },
    mount: ensureMount,
    dispose
  };
}

// ---------- Enregistrement automatique en jeu (window.__maxyDialogue) ----------

function createStageVarBridge() {
  const fallback = new Map();
  const getStage = () => window.scratchcode?.vm?.runtime?.getTargetForStage?.() || null;
  return {
    getVar(name) {
      const st = getStage();
      if (st && st.variables) {
        const v = Object.values(st.variables).find(x => x.name === name && x.type === '');
        if (v) return v.value;
      }
      if (window.Maxy && window.Maxy.vars && name in window.Maxy.vars) return window.Maxy.vars[name];
      return fallback.get(name);
    },
    setVar(name, value) {
      const st = getStage();
      if (st && st.variables) {
        let v = Object.values(st.variables).find(x => x.name === name && x.type === '');
        if (!v && typeof st.createVariable === 'function') {
          st.createVariable(`maxydlg_v_${name}`, name, '');
          v = Object.values(st.variables).find(x => x.name === name && x.type === '');
        }
        if (v) { v.value = value; return; }
      }
      if (window.Maxy && window.Maxy.vars) {
        try { window.Maxy.vars[name] = value; return; } catch { /* ignoré */ }
      }
      fallback.set(name, value);
    }
  };
}

const isStudioHost = () => typeof document !== 'undefined' && !!document.body && document.body.classList.contains('un');
if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__maxyDialogue && !isStudioHost()) {
  const bridge = createStageVarBridge();
  const player = createDialoguePlayer({ getVar: bridge.getVar, setVar: bridge.setVar });

  // Nettoyage automatique quand le jeu s'arrête ou redémarre
  const bindRuntime = () => {
    const rt = window.scratchcode?.vm?.runtime;
    if (!rt || rt.__maxyDialogueBound) return;
    rt.__maxyDialogueBound = true;
    rt.on('PROJECT_STOP_ALL', () => { player.stop(); });
    rt.on('PROJECT_START', () => { player.stop(); player.resetQuests(); });
  };
  bindRuntime();
  window.addEventListener('load', bindRuntime, { once: true });

  window.__maxyDialogue = {
    start: (nom, nodeId) => { bindRuntime(); return player.start(nom, nodeId); },
    next: () => player.next(),
    choose: i => player.choose(i),
    stop: () => player.stop(),
    get active() { return player.active; },
    quest: (nom, etat) => player.quest(nom, etat),
    quests: () => player.quests(),
    showJournal: on => player.showJournal(on),
    dispose: () => player.dispose()
  };
}
