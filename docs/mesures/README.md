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
- Le coût de la souris n'est pas dans ce test : clavier et souris sont ignorés.
