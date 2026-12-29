# ADR 0002 : un cœur en Rust et un rendu Vulkan en C++

29 décembre 2026. État : **étapes 1, 2a et 2b faites**, à côté du moteur actuel. La 4.2.0 en livre un aperçu dans l'éditeur Windows ; les jeux exportés ne l'utilisent pas encore.

## 1. Audit : MaxyEngine 4.1 et Godot 4.8

| Critère | MaxyEngine 4.1 | Godot 4.8 | Qui est devant |
|---|---|---|---|
| 20 000 cubes immobiles | 62 images/s | 1 009 images/s | Godot, 16 fois |
| Carte graphique | WebGL 2 (Direct3D 11 sous Windows) | Vulkan, Direct3D 12, Metal | Godot |
| Lumière indirecte (moteur livré) | aucune | SDFGI, VoxelGI, cartes précalculées | Godot |
| Fils d'exécution du jeu | un seul | plusieurs | Godot |
| Ordre de grandeur du code | environ 35 000 lignes de JavaScript, plus scratch-vm et three.js | bien plus grand, communauté mondiale | Godot |
| Mer, nuages, météo, relief, plantes inclus | oui | non, ou par extensions | MaxyEngine |
| Langages de script inclus | 6 | 2, et le C++ par extension | MaxyEngine |
| Construire avec une IA | serveur MCP intégré | par extension | MaxyEngine |
| Licence | MIT depuis cette étape, sauf Kroma2D | MIT | Égalité, Kroma2D à part |

Chiffres et limites : [natif.md](../mesures/natif.md). Conclusion : le frein est le processeur, à cause de JavaScript et de WebGL. Optimiser encore le moteur actuel ne suffira pas à rattraper cet écart.

## 2. Architecture

```
 Éditeur (Electron, inchangé)          Jeu exporté
        │  projet .maxycode                 │
        ▼                                   ▼
 ┌──────────────── cœur (Rust) ────────────────┐
 │ projet · scène · parents · tri · fils        │   possède la scène
 │ plus tard : physique, sons, scripts          │
 └───────────────┬──────────────────────────────┘
                 │ include/maxy_rendu.h : du C, 11 fonctions
 ┌───────────────▼──── rendu (C++) ────────────┐
 │ Vulkan 1.3 · mémoire · ombres · image        │   possède la carte graphique
 └──────────────────────────────────────────────┘
```

**Comment ils communiquent.** À chaque image, le C++ prête au Rust deux tableaux placés dans la mémoire de la carte graphique. Le Rust y écrit directement les objets modifiés et la liste de ceux qui se voient, puis donne la caméra et les lots à dessiner. Le détail est dans [natif/README.md](../../natif/README.md).

**Pourquoi deux langages ?** Rust évite les erreurs de mémoire là où la logique est complexe et partagée entre plusieurs fils. C++ est le langage des outils Vulkan. Le prix est une frontière à tenir : elle est petite, versionnée et testée des deux côtés.

**Ce qu'on ne fait pas** : réécrire l'éditeur, ni jeter le moteur web. Il reste nécessaire pour les jeux dans un navigateur et sert de secours.

## 3. Migration

- Le format `.maxycode` ne change pas. Le cœur ouvre les projets existants en lecture seule.
- Tout ce qui n'est pas encore pris en charge est **compté et affiché**, jamais ignoré en silence.
- Le choix du moteur sera un réglage du projet : « Web » par défaut, « Natif (essai) » quand le projet n'utilise que des fonctions prêtes.
- Le natif ne devient le choix par défaut que quand Salon, Ruelle et Canyon ont la même image et passent les mêmes tests.

## 4. Étapes

| Étape | Contenu | Finie quand | État |
|---|---|---|---|
| 1 | Cœur, rendu, ombre du soleil, ouverture des projets, comparaison avec Godot | 30 tests, 0 message de la couche de contrôle Vulkan, mesures publiées | **fait** |
| 2a | Lumière indirecte et ombres par lancer de rayons, image de référence dans Blender | écart mesuré et comparé à Godot | **fait** : 3,2 % contre 38,6 % pour SDFGI sur une pièce |
| 2b | Lampes locales, solution correcte pour les cartes sans rayons, mesure en mouvement | même mesure sur trois scènes | à faire |
| 3 | Modèles glTF, textures KTX2, matières à textures, transparence, anticrénelage | Salon, Ruelle et Canyon reconnaissables côte à côte | à faire |
| 4 | Tri par la carte graphique, niveaux de détail, ombres en cascade | les trois scènes au moins aussi rapides que dans Godot | à faire |
| 5 | Physique Rapier native, sons, scripts : JavaScript puis C++, Python, Rattle, C#, MaxyCode | les modèles de l'éditeur jouables en natif | à faire |
| 6 | Nature : mer, nuages, plantes, météo | mêmes réglages, même aspect | à faire |
| 7 | Aperçu natif dans l'éditeur, export Windows puis Linux, macOS (MoltenVK) et Android | essai complet des exports | à faire |

Les étapes 3, 5 et 6 sont les plus longues : elles refont ce que three.js, scratch-vm et 5 000 lignes de shaders font aujourd'hui.

## 5. Risques

- **Vulkan 1.3 n'est pas partout** : vieux PC et téléphones resteront sur le moteur web.
- **Deux moteurs à entretenir** pendant la migration : chaque nouvelle fonction coûte deux fois.
- **iPhone et navigateurs** : pas de Vulkan natif. MoltenVK pour l'un, moteur web pour l'autre.
- **Taille** : le moteur natif pèse 1,2 Mo aujourd'hui, mais les langages de script en ajouteront.

## 6. Répartition entre agents

Codex a écrit et testé la lecture des projets (`json.rs`, `projet.rs`). Claude Code a écrit le reste et vérifié l'ensemble. Les missions d'Antigravity (comparer les images) et de Cursor (tutoriels dans l'éditeur) sont prêtes dans `equipe/missions/`, mais ces deux outils n'ont pas de commande utilisable depuis la session : il faut leur donner la mission à la main.
