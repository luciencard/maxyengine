# Mesures de performance

## Chiffres de départ (19 décembre 2026, commit 1d4ff34)

i7-14650HX, RTX 5070 Laptop, 1920 x 1080, synchro verticale coupée, 600 images, trajet de caméra fixe, médiane de 5 essais. Données complètes : [phase-1.json](phase-1.json).

| Scène | FPS | 1 % low | Processeur | Coût corrigé | Carte graphique | Draw calls | Triangles | VRAM estimée | Chargement |
|---|---|---|---|---|---|---|---|---|---|
| Salon | 100 | 27 | 6,9 ms | **67,1** | 2,8 ms | 313 | 1 117 652 | 746 Mo | 9,1 s |
| Ruelle | 132 | 48 | 3,9 ms | **46,1** | 1,9 ms | 145 | 764 783 | 1 076 Mo | 11,6 s |
| Canyon | 120 | 50 | 5,7 ms | **67,6** | 3,5 ms | 339 | 6 979 232 | 588 Mo | 8,4 s |
| 1500 cubes | 77 | 28 | 13,2 ms | **244,9** | 0,4 ms | 1 988 | 24 804 | 111 Mo | 4,3 s |
| 400 cubes + 60 qui tombent | 91 | 45 | 9,1 ms | **215,8** | 0,3 ms | 890 | 11 628 | 111 Mo | 3,9 s |

## Phase 2a : souris, ombres, mémoire (19 décembre 2026, 9d35c88 contre 74be8b8)

Les deux versions en alternance, 5 essais. Données complètes : [phase-2a.json](phase-2a.json).

| Scène | Coût corrigé | Draw calls | Triangles | Carte graphique |
|---|---|---|---|---|
| Salon | 69,5 → **38,1** (−45 %) | 313 → 47 | 1 117 652 → 257 532 | 1,86 → 1,53 ms |
| Ruelle | 47,1 → **40,5** (−14 %) | 145 → 70 | 764 783 → 361 924 | 1,72 → 1,05 ms |
| Canyon | 67,2 → **56,4** (−16 %) | 339 → 177 | 6 979 232 → 3 361 207 | 3,29 → 2,35 ms |
| 1500 cubes | 245,3 → **207,5** (−15 %) | 1 988 → 1 038 | 24 804 → 13 404 | 0,43 → 0,28 ms |
| 400 cubes + 60 | 220,3 → **200,0** (−9 %) | 890 → 429 | 11 628 → 6 096 | trop variable |

Le temps de la carte graphique varie beaucoup d'un essai à l'autre (jusqu'à 109 %) : il donne une tendance, pas une preuve.

Souris et mémoire (`npm run banc -- --verifier … --contre=9d35c88`) :

| Scène | Un mouvement de souris, quand un script lit l'objet visé | Mémoire graphique après 1 puis 10 relances |
|---|---|---|
| Salon | 0,7 → 0,3 ms (maximum 47 → 8,6) | avant 740 → 1 215 Mo, maintenant 735 → 735 |
| Ruelle | 0,5 → 0,2 ms (maximum 23 → 6,1) | avant 1 103 → 1 391 Mo, maintenant 1 071 → 1 071 |
| Canyon | 19 → 0,3 ms (maximum 170 → 6,3) | avant 620 → 908 Mo, maintenant 588 → 588 |
| Plage | 11,6 → 0,1 ms (maximum 33 → 1,4) | avant 628 → 2 942 Mo, maintenant 371 → 371 |

Si aucun script ne demande l'objet sous la souris, un mouvement ne coûte plus rien. Les captures des cinq scènes sont identiques (0 % de pixels changés).

## Phase 2b : moins de dessins, modèles et ombres au loin, textures KTX2

Avant = commit `a60c73c`, 5 essais, caméra en mouvement (`phase-2b.json`).

| Scène | Draw calls | Coût corrigé |
|---|---|---|
| Salon | 47 → 41 | 37,5 → 39,0 |
| Ruelle | 70 → 70 | 38,5 → 41,7 |
| Canyon | 177 → 118 | 56,4 → 53,6 |
| 1500 cubes (1 essai) | 1 988 → 2 | 245 → 81 |

Salon et Ruelle coûtaient un peu plus cher, car chercher des objets à regrouper ne rapportait rien. Le regroupement se met maintenant en pause quand il économise moins de 16 dessins. Mesure refaite ensuite sur Ruelle (tableau de la phase 3) : plus de hausse. Salon n'a pas été remesuré avec 5 essais.

Images : 0 % de pixels changés sur les cinq scènes.

Trois réglages au choix, coupés par défaut :

| Réglage | Gain | Prix |
|---|---|---|
| Modèles au loin allégés | Canyon : 3,65 → 1,28 million de triangles pour la même vue | Calcul à l'ouverture, dans un worker |
| Ombres lointaines | Ombres visibles à 120 m au lieu de 30 | Canyon : coût corrigé 54 → 74 (1 essai) |
| Textures KTX2 | Mémoire de la carte divisée par 4 (21,3 → 5,3 Mo pour une image de 2048) | Conversion de 3 à 13 s, fichier parfois plus lourd qu'un JPG |

## Phase 3 : physique

Avant = commit `a60c73c`, 2 essais courts (`phase-3.json`). La mesure de référence de Ruelle varie de 31 % : ne pas y voir un gain, seulement l'absence de hausse.

| Scène | Coût corrigé | Physique par image |
|---|---|---|
| Ruelle | 46,5 → 42,7 | 0,81 → 0,71 ms |
| 400 cubes fixes, 60 qui tombent | 211 → 53 | 10,71 → 3,09 ms |

- **Classique** : mêmes positions qu'avant, au bit près, dans 6 mondes tirés au hasard (`tools/test-physique.mjs`). Hors du jeu, le calcul seul passe de 4,9 à 0,8 ms par image.
- **Rapier** (au choix) : 30 corps pendant 4 s donnent la même trajectoire, au bit près, à 30, 60, 144, 240 images par seconde et avec des images irrégulières (`tools/test-rapier.mjs`, 34 essais). 60 corps et 460 obstacles : environ 1,5 ms par pas.
- Rapier ajoute 4,4 Mo à un jeu exporté, seulement si une scène l'utilise.

## Phase 2c : WebGPU, essayé et laissé désactivé

Même scène avec WebGL2 puis WebGPU (three.js 0.169, Electron 33), 1280 × 720, matériaux standard et une ombre. Médiane de 3 essais, dans `phase-2c-webgpu.json`.

| Scène | Processeur, WebGL2 → WebGPU | Image finie, WebGL2 → WebGPU |
|---|---|---|
| 500 objets séparés | 3,1 → 9,6 ms | 9,0 → 24,2 ms |
| 2000 objets séparés | 8,7 → 23,7 ms | 18,6 → 54,3 ms |
| 20 000 cubes en un seul dessin | 0,8 → 1,8 ms | 13,9 → 15,3 ms |

- WebGPU est plus lent dans les trois cas. Le moteur ne le propose donc pas, et aucune étiquette ne l'annonce.
- Ses images ont en plus un grain sur les objets qui reçoivent une ombre, et un fond plus clair.
- « Image finie » attend la carte graphique à chaque image : ce temps sert à comparer les deux, il ne donne pas les FPS d'un jeu.
- Ces chiffres valent pour ce PC et cette version de three.js. À refaire après une mise à jour : `node_modules/electron/dist/electron.exe tools/webgpu`.

## Phases 4b et 4c : C++ et C# contre JavaScript

Le même calcul dans chaque langage (`tools/mesure-langages.mjs`), comparé par paires, 60 fois. 1,00 = le temps de JavaScript dans un jeu exporté.

| Calcul | C++ sans SIMD | C++ avec SIMD et calculs regroupés |
|---|---|---|
| Attraction de 600 corps (nombres à virgule) | 0,72 | 0,38 |
| Nombres premiers jusqu'à 400 000 (entiers) | 1,14 | 1,11 |
| 2000 fois `me.x += 1` (appels au moteur) | 1,44 | 1,42 |

C#, au même endroit, avec deux façons de surveiller les boucles sans fin :

| Calcul | C#, un appel par tour de boucle | C#, compteur écrit dans le script (version gardée) |
|---|---|---|
| Attraction de 600 corps | 22,2 | 5,1 (entre 4,3 et 5,8) |
| Nombres premiers jusqu'à 400 000 | 18,6 | 2,1 (entre 1,8 et 2,5) |
| 2000 fois `Me.X += 1` | 11,2 | 12,1 (entre 9,1 et 15,9) |

- Le C# est plus lent que JavaScript partout : .NET interprète le code dans le navigateur. Il est là pour le confort, pas pour la vitesse.
- .NET démarre en 0,5 s environ dans la page du jeu, et un jeu avec du C# pèse environ 9 Mo de plus.
- Le C++ vaut la peine pour de longs calculs à virgule : 2,6 fois plus rapide avec SIMD. Il n'accélère pas un script qui fait surtout bouger des objets.
- SIMD est activé dans l'éditeur et sur ordinateur. Les exports Android et iPhone s'en passent : iOS 15 ne le connaît pas.
- La vitesse du PC change beaucoup pendant la mesure : un essai sur deux est entre 0,29 et 0,46 pour le premier calcul, et entre 0,88 et 1,26 pour le deuxième. Sur les entiers, il n'y a donc pas de différence prouvée.
- La garde des boucles de l'éditeur ne ralentit pas JavaScript de façon mesurable (1,00 à 1,04).

## Phase 5 : bilan, de la 2.36 à la 2.37

Avant = commit `1d4ff34`, c'est-à-dire la 2.36 avec le profileur en plus. Les deux versions en alternance, 3 essais, 20 décembre 2026 ([phase-5.json](phase-5.json)).

| Scène | Coût corrigé | Draw calls | Triangles | Carte graphique |
|---|---|---|---|---|
| Salon | 69,0 → **38,2** (−45 %) | 313 → 47 | 1 117 652 → 257 532 | 1,84 → 1,85 ms |
| Ruelle | 46,0 → **38,7** (−16 %) | 145 → 70 | 764 783 → 361 924 | 2,08 → 1,82 ms |
| Canyon | 67,3 → **54,4** (−19 %) | 339 → 118 | 6 979 232 → 3 382 812 | 3,45 → 2,72 ms |

- D'autres programmes utilisaient le processeur pendant la mesure. Les FPS (69 → 112, 106 → 126, 85 → 121) varient donc de 7 à 34 % d'un essai à l'autre, et le 1 % low n'est pas exploitable. Le coût corrigé, lui, varie de 2 à 12 %.
- La mémoire graphique au premier lancement et le temps de chargement ne baissent pas. Ruelle a chargé en 20,5 s au lieu de 16,3 s : mesure unique et PC occupé, donc ni gain ni perte prouvés.
- Salon fait 47 dessins par image ici, contre 41 dans l'essai de la phase 2b.

| Demande de départ | Résultat |
|---|---|
| Moteur plus rapide | Oui : 16 à 45 % de calcul en moins selon la scène |
| WebGPU | Essayé, plus lent que WebGL2 : laissé désactivé |
| Physique | Classique plus rapide à résultat égal, Rapier au choix |
| C++ | Oui, 2,6 fois plus rapide que JavaScript sur des nombres à virgule seulement |
| C# | Oui, mais plus lent que JavaScript |
| Un script fautif n'arrête pas l'éditeur | Oui, dans les six langages |

## Quel chiffre comparer

Le **coût corrigé** : temps processeur du jeu divisé par celui d'un calcul étalon fait au même moment (100 = autant que l'étalon). Sur un portable, la vitesse du processeur change sans arrêt, donc les FPS et les millisecondes ne se comparent pas d'un jour à l'autre.

Contrôle : le même code mesuré contre lui-même, en alternance.

| Scène | Écart sur le coût corrigé | Écart sur le temps processeur brut |
|---|---|---|
| Salon | 1,0 % | 15 % |
| Ruelle | 1,1 % | 0 % |
| Canyon | 1,2 % | 1,7 % |
| 1500 cubes | 1,1 % | 2,3 % |
| 400 cubes + 60 | 0,2 % | 2,2 % |

Un essai seul peut s'écarter de 11 % : garde 5 essais, et ne compte pas comme un gain une différence de moins de 3 %.

## Refaire la mesure

Ferme les jeux et les grosses applications, puis :

    npm run banc
    npm run banc -- Salon Canyon --contre=1d4ff34 --essais=5

Les scènes Salon, Ruelle et Canyon viennent du plugin « Projets réalistes » ; `--projets=<dossier>` indique où elles sont. Dans l'éditeur, le bouton Mesurer fait le même test sur le jeu ouvert.

## Limites

- La VRAM est une estimation : le moteur additionne ce qu'il demande à la carte, le pilote peut en utiliser plus.
- Les draw calls et les triangles diffèrent de ceux du plan de la Phase 0, car la caméra bouge maintenant pendant le test.
- Le 1 % low reste instable d'un essai à l'autre.
- Le coût de la souris n'est pas dans ce test (clavier et souris sont ignorés) : il est mesuré par `--verifier`.
