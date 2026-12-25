// Contrôle du calcul de l'air, sans carte graphique : couleurs du ciel et du soleil selon la hauteur du soleil. node tools/labo/air.mjs
import { Air } from '../../renderer/sc3d-air.js';
const f = a => a.map(v => v.toFixed(3)).join(' '), A = new Air();
for (const deg of [60, 30, 10, 4, 1, -2, -6]) {
  const t = performance.now(); A.regle(Math.sin(deg * Math.PI / 180), 1); const ms = performance.now() - t;
  console.log(`${String(deg).padStart(3)}°  soleil ${f(A.sun)} | zénith ${f(A.ciel(1.5, 0))} | horizon côté ${f(A.ciel(0.03, 1.57))} | face ${f(A.ciel(0.03, 3))} | vers soleil ${f(A.ciel(0.03, 0.3))} | reçu ${f(A.irr)} | ${ms.toFixed(0)} ms`);
}
