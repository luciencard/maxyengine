# 2. Des pièces en JavaScript

Modèle : **Troisième personne** · Langage : JavaScript · 15 minutes · Vérifié avec MaxyEngine 4.1

Dans ce modèle, les pièces sont écrites en MaxyCode. On va les refaire en JavaScript, avec un petit mouvement en plus, sans toucher au reste du jeu.

## 1. Créer le script

Crée un projet **Troisième personne**. Dans le panneau Projet, ouvre le dossier `scripts`, puis **Créer** et choisis un script JavaScript nommé `Piece`. Remplace son contenu par :

```js scripts/Piece.js
export default class Piece extends Maxy.Script {
  start() {
    this.depart = this.y;      // la hauteur de départ
    this.prise = false;
  }

  update(dt) {
    if (this.prise) return;
    // Monte et descend doucement
    this.y = this.depart + Math.sin(Maxy.time * 3) * 0.15;

    if (this.distanceTo('Joueur') < 2.1) {
      this.prise = true;
      this.visible = false;
      Maxy.vars['pièces'] = Number(Maxy.vars['pièces']) + 1;
      this.log(Maxy.vars['pièces'] + ' / 5');
      if (Maxy.vars['pièces'] === 5) Maxy.send('gagné');
    }
  }
}
```

## 2. Le donner aux pièces

Dans la Hiérarchie, clique sur `Pièce 1`. Dans l'Inspecteur, remplace `Pièce.mc` par `Piece.js`. Fais pareil pour les quatre autres.

## 3. Comprendre

- `start` est appelé une fois, `update` à chaque image.
- `Maxy.vars` contient les variables du jeu, **les mêmes que celles de MaxyCode**.
- `Maxy.send('gagné')` envoie un message. Le script `Monde.mc`, en MaxyCode, l'attend avec `when I receive [gagné v]` et affiche « Bravo ». Deux langages, un seul jeu.

## Pour aller plus loin

- Remplace `Maxy.time * 3` par `Maxy.time * 3 + this.x` : les pièces ne bougent plus toutes ensemble.
- Change `2.1` : c'est la distance, en mètres, à laquelle la pièce est ramassée.
