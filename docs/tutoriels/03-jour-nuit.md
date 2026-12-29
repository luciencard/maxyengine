# 3. Le jour et la nuit

Modèle : **Troisième personne** · Langage : JavaScript · 10 minutes · Vérifié avec MaxyEngine 4.1

Le ciel du modèle est calculé, pas dessiné : on peut donc changer l'heure pendant le jeu.

## 1. Le script

Crée un projet **Troisième personne**, puis un script JavaScript nommé `Jour` :

```js scripts/Jour.js
export default class Jour extends Maxy.Script {
  start() {
    this.heure = 10;           // le jeu commence à 10 h
    this.duree = 120;          // une journée dure 120 secondes
  }

  update(dt) {
    this.heure = (this.heure + dt * 24 / this.duree) % 24;
    Maxy.nature.setTime(this.heure);

    if (Maxy.keyPressed('KeyP')) Maxy.nature.setWeather('pluie');
    if (Maxy.keyPressed('KeyO')) Maxy.nature.setWeather('clair');
  }
}
```

## 2. L'attacher

Donne ce script à un objet qui n'en a pas, par exemple `Drapeau`.

## 3. Essayer

Lance le jeu : le soleil descend, le ciel devient orange, puis les étoiles arrivent. `P` fait pleuvoir, `O` ramène le beau temps.

- `dt` est le temps écoulé depuis l'image précédente. Grâce à lui, une journée dure 120 secondes sur un ordinateur lent comme sur un rapide.
- `% 24` ramène l'heure à 0 après minuit.

Si rien ne change : clique sur la scène dans la Hiérarchie et vérifie que **Ciel réaliste** est coché dans l'Inspecteur, partie Nature.
