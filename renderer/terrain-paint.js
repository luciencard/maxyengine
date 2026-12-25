// Palette « Peindre » de la vue Scène : relief, sols et plantes se peignent à la souris sur le terrain sélectionné.
const RELIEF = [['raise', 'Lever'], ['lower', 'Abaisser'], ['smooth', 'Lisser'], ['flatten', 'Aplatir'], ['montagne', 'Montagne'], ['canyon', 'Canyon'], ['dune', 'Dunes']];
const SOLS = [['herbe', 'Herbe'], ['sable', 'Sable'], ['terre', 'Terre'], ['desert', 'Désert'], ['canyon', 'Roche de canyon'], ['roche', 'Roche'], ['gravier', 'Gravier'], ['neige', 'Neige'], ['auto', 'Gomme']];
const PLANTES = [['chene', 'Chêne'], ['bouleau', 'Bouleau'], ['pin', 'Pin'], ['sapin', 'Sapin'], ['palmier', 'Palmier'], ['buisson', 'Buisson'], ['cactus', 'Cactus'], ['rocher', 'Rocher'], ['hautes', 'Herbes'], ['fleurs', 'Fleurs'], ['gomme', 'Gomme']];
const ONGLETS = [['relief', 'Relief', RELIEF], ['sol', 'Sols', SOLS], ['plante', 'Plantes', PLANTES]];
const ESPACE = { chene: 7, bouleau: 5, pin: 5, sapin: 4, palmier: 6, buisson: 2.5, cactus: 6, rocher: 4 };

export function terrainPalette({ hote, icon, etat, quand }) {
  const el = document.createElement('div'); el.className = 'tp'; el.hidden = true; hote.appendChild(el);
  for (const e of ['pointerdown', 'wheel', 'keydown', 'dblclick']) el.addEventListener(e, x => x.stopPropagation());
  Object.assign(etat, { mode: 'relief', spacing: 6, size: 1, ferme: false }, { ...etat });
  const curseur = (k, nom, min, max, pas, u = '') => `<label><span>${nom}</span><b data-v="${k}">${(+etat[k]).toLocaleString()}${u}</b><input type="range" data-k="${k}" data-u="${u}" min="${min}" max="${max}" step="${pas}" value="${etat[k]}"></label>`;
  function dessine() {
    const [, , outils] = ONGLETS.find(o => o[0] === etat.mode), herbe = ['hautes', 'fleurs'].includes(etat.tool);
    el.innerHTML = `<div class="tp-h"><span>${icon('palette', 14)}</span><b>Peindre le terrain</b><button data-plier title="${etat.ferme ? 'Ouvrir' : 'Réduire'}">${icon(etat.ferme ? 'chevronRight' : 'chevronDown', 14)}</button></div>${etat.ferme ? '' : `
      <div class="tp-o">${ONGLETS.map(([k, n]) => `<button data-mode="${k}" class="${k === etat.mode ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="tp-g">${outils.map(([k, n]) => `<button data-tool="${k}" class="${k === etat.tool ? 'on' : ''}" title="${n}">${k === 'auto' || k === 'gomme' ? `<i>${icon('trash', 18)}</i>` : `<img src="pinceaux/${etat.mode}-${k}.webp" alt="" draggable="false">`}<span>${n}</span></button>`).join('')}</div>
      <div class="tp-c">${curseur('radius', 'Rayon', 1, 60, 0.5, ' m')}${etat.mode === 'plante' && !herbe ? curseur('spacing', 'Espace', 1, 25, 0.5, ' m') + curseur('size', 'Taille', 0.3, 3, 0.05, ' x') : curseur('strength', 'Force', 0.1, 3, 0.1)}</div>
      ${etat.mode === 'sol' && etat.tool && etat.tool !== 'auto' ? `<button class="un-btn sm" data-plein>Tout remplir</button>` : ''}
      <p>${etat.tool ? 'Clique et glisse sur le terrain. Échap pour arrêter.' : 'Choisis un pinceau, puis peins dans la vue.'}</p>`}`;
    el.querySelector('[data-plier]').onclick = () => { etat.ferme = !etat.ferme; dessine(); };
    el.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { etat.mode = b.dataset.mode; etat.tool = null; quand.outil(); });
    el.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { const t = b.dataset.tool; etat.tool = etat.tool === t ? null : t; if (etat.tool && ESPACE[t]) etat.spacing = ESPACE[t]; quand.outil(); });
    el.querySelectorAll('[data-k]').forEach(i => i.oninput = () => { etat[i.dataset.k] = +i.value; el.querySelector(`[data-v="${i.dataset.k}"]`).textContent = (+i.value).toLocaleString() + i.dataset.u; quand.reglage(); });
    const p = el.querySelector('[data-plein]'); if (p) p.onclick = () => quand.remplir(etat.tool);
  }
  return {
    montre(oui) { if (el.hidden === !oui && !oui) return; el.hidden = !oui; if (oui) dessine(); },
    dessine, rayon(k) { etat.radius = Math.max(1, Math.min(60, Math.round(etat.radius * k * 2) / 2)); if (!el.hidden) dessine(); quand.reglage(); }
  };
}
