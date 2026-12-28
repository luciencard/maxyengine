// Dialogues et quêtes (sans fenêtre) : node tools/test-dialogue.mjs
import * as d from '../renderer/maxy-dialogue.js';

let ok = 0, bad = 0;
const t = (name, cond, info = '') => { cond ? ok++ : bad++; console.log((cond ? 'ok  ' : 'RATÉ') + ' ' + name + (info ? ' : ' + info : '')); };

// ---------- 1. Lecture, dialogue par défaut et validation ----------
const def = d.createDefaultDialogue();
const parsedDef = d.parseDialogue(JSON.stringify(def));
t('dialogue par défaut valide et relu depuis JSON', parsedDef.ok && parsedDef.data.nodes.length === def.nodes.length && parsedDef.data.start === 'debut');
t('validation sans avertissement sur le dialogue par défaut', d.validateDialogue(parsedDef.data).length === 0);
t('variables et quêtes collectées', d.collectVariables(def).includes('pieces') && d.collectVariables(def).includes('epee') && d.collectQuests(def).some(q => q.id === 'forgeron'));

// ---------- 2. Fichiers abîmés ou incomplets ----------
t('JSON cassé rejeté sans planter', !d.parseDialogue('{ pas du json').ok);
t('chaîne vide rejetée', !d.parseDialogue('   ').ok);
t('null / tableau / nombre rejetés', !d.parseDialogue(null).ok && !d.parseDialogue([]).ok && !d.parseDialogue(42).ok);
t('objet sans tableau nodes rejeté', !d.parseDialogue({ start: 'a' }).ok && !d.parseDialogue({ nodes: 'non' }).ok);
t('tableau nodes vide ou corrompu rejeté', !d.parseDialogue({ nodes: [] }).ok && !d.parseDialogue({ nodes: [null, {}, { id: '' }] }).ok);

const partial = d.parseDialogue({
  start: 'inexistant',
  nodes: [
    null,
    { id: 'n1', type: 'line', speaker: 123, text: 'Salut', choices: [null, { text: '', next: 'x' }, { text: 'OK', next: 'absent' }] },
    { id: 'n1', type: 'line', text: 'Doublon ignoré' }
  ]
});
t('fichier partiellement abîmé assaini avec avertissements', partial.ok && partial.data.nodes.length === 1 && partial.data.start === 'n1' && partial.data.nodes[0].choices.length === 1 && partial.warnings.length >= 3);

const brokenRunner = new d.DialogueRunner();
t('charger un fichier cassé laisse active à false', !brokenRunner.load('{invalide').ok && !brokenRunner.start() && !brokenRunner.active);

// Cible inexistante (lien cassé) : termine proprement au lieu de planter
const rBrokenLink = new d.DialogueRunner();
rBrokenLink.load(partial.data);
rBrokenLink.start();
t('choix vers un nœud introuvable ferme proprement le dialogue', rBrokenLink.active && rBrokenLink.choose(0) && !rBrokenLink.active);

// ---------- 3. Parcours linéaire, interpolation et arrêt ----------
const varsLin = { nom: 'Lina', pieces: 0 };
const rLin = new d.DialogueRunner({ getVar: k => varsLin[k], setVar: (k, v) => { varsLin[k] = v; } });
rLin.load({
  start: 'a',
  nodes: [
    { id: 'a', type: 'line', speaker: 'Guide', text: 'Bienvenue {nom}, tu as {pieces} pièces.', next: 'b' },
    { id: 'b', type: 'line', speaker: 'Guide', text: 'Bonne route !', next: '' }
  ]
});
rLin.start();
const l1 = rLin.current();
t('interpolation {variable} avec valeur 0 conservée', rLin.active && l1.text === 'Bienvenue Lina, tu as 0 pièces.');
t('next avance vers la réplique suivante', rLin.next() && rLin.active && rLin.current().id === 'b');
t('next sur la dernière réplique termine le dialogue', rLin.next() && !rLin.active && rLin.current() === null);
rLin.start();
rLin.stop();
t('stop ferme immédiatement le dialogue actif', !rLin.active && rLin.current() === null);

// ---------- 4. Conditions, variables et choix conditionnels ----------
const vStore = { pieces: 5, nom: 'Héros', cle: 0, drapeau: 1 };
const rCond = new d.DialogueRunner({ getVar: k => vStore[k], setVar: (k, v) => { vStore[k] = v; } });
rCond.load({
  start: 'entree',
  nodes: [
    {
      id: 'entree', type: 'line', speaker: 'Marchand', text: 'Que veux-tu ?',
      choices: [
        { text: 'Ouvrir le coffre secret', next: 'coffre', condition: { var: 'cle', op: 'existe' } },
        { text: 'Acheter (10 pièces)', next: 'verif' },
        { text: 'Gagner 7 pièces', next: 'gain' }
      ]
    },
    { id: 'coffre', type: 'line', speaker: 'Marchand', text: 'Le coffre est ouvert !', next: '' },
    { id: 'gain', type: 'action', actions: [{ op: 'add', var: 'pieces', value: 7 }, { op: 'toggle', var: 'cle' }], next: 'entree' },
    { id: 'verif', type: 'condition', condition: { var: 'pieces', op: '>=', value: 10 }, then: 'achete', else: 'trop_cher' },
    { id: 'achete', type: 'line', speaker: 'Marchand', text: 'Vendu !', actions: [{ op: 'sub', var: 'pieces', value: 10 }], next: '' },
    { id: 'trop_cher', type: 'line', speaker: 'Marchand', text: 'Pas assez d\'or.', next: 'entree' }
  ]
});
rCond.start();
t('choix conditionnel masqué quand la condition est fausse', rCond.current().choices.length === 2 && rCond.current().choices[0].text === 'Acheter (10 pièces)');
t('next bloqué tant que des choix attendent le joueur', !rCond.next() && rCond.current().id === 'entree');
t('indice de choix invalide refusé sans planter', !rCond.choose(-1) && !rCond.choose(9) && rCond.current().id === 'entree');

// Branche fausse de la condition (5 < 10) puis retour boucle volontaire sur entree
rCond.choose(0);
t('condition >= fausse mène vers Sinon', rCond.current().id === 'trop_cher');
rCond.next();
t('boucle volontaire revient proprement au menu', rCond.active && rCond.current().id === 'entree');

// Action add + toggle puis vérification que le choix conditionnel apparaît
rCond.choose(1);
t('action add + toggle modifie les variables et débloque le choix caché', vStore.pieces === 12 && vStore.cle === 1 && rCond.current().id === 'entree' && rCond.current().choices.length === 3 && rCond.current().choices[0].text === 'Ouvrir le coffre secret');

// Branche vraie de la condition (12 >= 10) + action d'entrée sur réplique
rCond.choose(1);
t('condition >= vraie mène vers Alors et déduit le coût', rCond.current().id === 'achete' && vStore.pieces === 2);

// Opérateurs variés (==, !=, <, <=, >, contient, vide, mul, append)
t('opérateurs ==, !=, <, <=, >, contient, vide',
  d.evalCondition({ var: 'pieces', op: '==', value: '2' }, k => vStore[k]) &&
  d.evalCondition({ var: 'pieces', op: '!=', value: 5 }, k => vStore[k]) &&
  d.evalCondition({ var: 'pieces', op: '<', value: 3 }, k => vStore[k]) &&
  d.evalCondition({ var: 'pieces', op: '<=', value: 2 }, k => vStore[k]) &&
  d.evalCondition({ var: 'pieces', op: '>', value: 1 }, k => vStore[k]) &&
  d.evalCondition({ var: 'nom', op: 'contient', value: 'hér' }, k => vStore[k]) &&
  d.evalCondition({ var: 'inconnue', op: 'vide' }, k => vStore[k])
);
d.applyActions([{ op: 'mul', var: 'pieces', value: 3 }, { op: 'append', var: 'nom', value: ' II' }], k => vStore[k], (k, v) => { vStore[k] = v; });
t('actions mul et append fonctionnent', vStore.pieces === 6 && vStore.nom === 'Héros II');

// ---------- 5. Quêtes et conditions sur l'état de quête ----------
const events = [];
const rQuest = new d.DialogueRunner({ onEvent: (type, det) => events.push({ type, det }) });
rQuest.load({
  start: 'check',
  quests: [{ id: 'forgeron', title: 'L\'épée brisée', description: 'Apporter du fer.' }],
  nodes: [
    { id: 'check', type: 'condition', condition: { kind: 'quest', var: 'forgeron', op: '==', value: 'en cours' }, then: 'retour', else: 'debut' },
    {
      id: 'debut', type: 'line', speaker: 'Forgeron', text: 'Aide-moi !',
      choices: [{ text: 'J\'accepte', next: 'ok', quest: { id: 'forgeron', state: 'en cours', step: 'Trouver du fer' } }]
    },
    { id: 'ok', type: 'line', speaker: 'Forgeron', text: 'Merci.', next: '' },
    {
      id: 'retour', type: 'line', speaker: 'Forgeron', text: 'Quête : {quete:forgeron}.',
      quest: { id: 'forgeron', state: 'terminée', step: 'Fer livré' }, next: ''
    }
  ]
});
t('quête inconnue retourne chaîne vide', rQuest.quest('forgeron') === '' && rQuest.quests().length === 0);
rQuest.start();
t('condition quête vide mène vers debut', rQuest.current().id === 'debut');
rQuest.choose(0);
t('choix met la quête en cours avec son titre et son étape', rQuest.quest('forgeron') === 'en cours' && rQuest.quests().length === 1 && rQuest.quests()[0].title === 'L\'épée brisée' && rQuest.quests()[0].step === 'Trouver du fer' && rQuest.quests()[0].kind === 'active');
rQuest.next();
rQuest.start();
t('condition sur quête en cours mène vers retour puis termine la quête', rQuest.active && rQuest.current().id === 'retour' && rQuest.quest('forgeron') === 'terminée' && rQuest.quests()[0].kind === 'done');
rQuest.quest('secours', 'échouée');
t('API directe quest(nom, etat) gère les états personnalisés et échouée', rQuest.quest('secours') === 'échouée' && d.questStatusKind('échouée') === 'failed' && rQuest.quests().length === 2);

// ---------- 6. Boucles : boucle interactive OK, boucle infinie stoppée ----------
const rLoopOk = new d.DialogueRunner();
rLoopOk.load({
  start: 'hub',
  nodes: [
    { id: 'hub', type: 'line', speaker: 'PNJ', text: 'Encore une question ?', choices: [{ text: 'Oui', next: 'hub' }, { text: 'Non', next: '' }] }
  ]
});
rLoopOk.start();
let loopOk = true;
for (let i = 0; i < 80; i++) {
  if (!rLoopOk.choose(0) || !rLoopOk.active || rLoopOk.current().id !== 'hub') { loopOk = false; break; }
}
t('boucle de conversation volontaire (80 tours) fonctionne sans limite', loopOk && rLoopOk.choose(1) && !rLoopOk.active);

const rInf = new d.DialogueRunner();
rInf.load({
  start: 'a',
  nodes: [
    { id: 'a', type: 'condition', condition: { var: 'x', op: '==', value: '' }, then: 'b', else: 'c' },
    { id: 'b', type: 'action', actions: [{ op: 'add', var: 'compteur', value: 1 }], next: 'a' },
    { id: 'c', type: 'line', speaker: 'PNJ', text: 'Inatteignable', next: '' }
  ]
});
const infStarted = rInf.start();
t('boucle infinie sans réplique coupée par garde-fou sans geler', !infStarted && !rInf.active && /boucle infinie/i.test(rInf.lastError));

// Validation détecte lien cassé et nœud inatteignable
const issues = d.validateDialogue({
  start: 'a',
  nodes: [
    { id: 'a', type: 'line', text: 'Début', next: 'fantome', choices: [] },
    { id: 'isole', type: 'line', text: 'Perdu', next: '', choices: [] }
  ]
});
t('validateDialogue repère les liens cassés et les nœuds isolés', issues.some(i => i.level === 'warn' && i.nodeId === 'a') && issues.some(i => i.level === 'info' && i.nodeId === 'isole'));

console.log(`${ok} réussis, ${bad} ratés`);
process.exit(bad ? 1 : 0);
