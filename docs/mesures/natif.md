# Moteur natif, Godot et moteur actuel : mesures

29 décembre 2026. i7-14650HX, RTX 5070 Laptop, Windows 11, sur secteur, mode « équilibré ». 1920 × 1080, sans synchronisation verticale. Godot 4.8 stable en Forward+ avec Vulkan. Médiane des essais, moteurs lancés en alternance. Données : [natif-1.json](natif-1.json), [natif-2.json](natif-2.json). Refaire : `node natif/banc/comparer.mjs`.

## Mesuré

| Scène | Moteur | Images/s (étendue) | 1 % low | Processeur | Carte graphique | Essais |
|---|---|---|---|---|---|---|
| 2 000 cubes immobiles | natif | **2 285** (1 666 à 2 586) | 1 006 | 0,05 ms | 0,19 ms | 3 |
| | Godot 4.8 | 1 237 (1 236 à 1 243) | 900 | 0,30 ms | 0,41 ms | 3 |
| | MaxyEngine 4.1 | 428 (416 à 462) | 242 | 1,70 ms | 0,20 ms | 3 |
| 20 000 cubes immobiles | natif | **1 687** (1 648 à 2 029) | 988 | 0,17 ms | 0,30 ms | 3 |
| | Godot 4.8 | 1 009 (997 à 1 046) | 727 | 0,81 ms | 0,43 ms | 3 |
| | MaxyEngine 4.1 | 62 | 29 | 15,40 ms | 1,65 ms | 1 |
| 1 000 sphères, 38,9 millions de triangles dessinés | natif | **243** (242 à 244) | 199 | 0,19 ms | 4,07 ms | 3 |
| | Godot 4.8 | 175 (175 à 177) | 141 | 0,67 ms | 5,10 ms | 3 |
| 2 000 cubes qui tournent | natif | **1 732** | 751 | 0,12 ms | 0,18 ms | 1 |
| | Godot 4.8 | 929 | 695 | 0,90 ms | 0,32 ms | 1 |
| | MaxyEngine 4.1 | 226 | 166 | 2,90 ms | 0,29 ms | 1 |

Hors tableau, un seul essai : 200 000 cubes qui tournent tous à 387 images/s en natif avec 8 fils, 120 avec un seul.

## Éclairage indirect : écart avec une image de référence

La pièce témoin (`natif/banc/lumiere/piece.json`) a une fenêtre, du soleil, un mur rouge et un mur vert. La référence est calculée par Cycles, dans Blender : 256 rayons par pixel, 12 rebonds, débruitée. L'écart porte sur la lumière réelle, hors ciel et hors tache de soleil. 1280 × 720, caméra immobile, un essai.

| Éclairage | Écart moyen | Luminosité | Pixels à moins de 10 % | Carte graphique |
|---|---|---|---|---|
| **Natif, rayons** | **3,2 %** | −0,7 % | 99,3 % | 2,9 ms |
| Godot, SDFGI | 38,6 % | +22,5 % | 31,6 % | 2,0 ms |
| Godot, VoxelGI | 124,9 % | +103 % | 11,7 % | 0,9 ms |
| Godot, sans éclairage indirect | 307,9 % | +256 % | 1,1 % | 0,2 ms |
| Natif, simple | 328,4 % | +275 % | 1,3 % | 0,1 ms |

Le temps est celui de l'image entière. Le natif part de rien et se stabilise vite : 7,3 % d'écart après 8 images, 4,5 % après 30.

- **Une seule pièce, simple et mate.** Rien n'est prouvé pour un extérieur. Pour une scène avec des reflets, voir le Salon plus bas.
- **Le mode rayons demande une carte qui sait les lancer.** SDFGI marche sur bien plus d'ordinateurs. Sans cela, le natif retombe sur l'éclairage simple, qui est mauvais en intérieur.
- **En mouvement**, cette pièce n'est pas mesurée. Quand la caméra bouge vite, les zones qui apparaissent sont tachetées pendant quelques images.
- Les lightmaps de Godot, calculées à l'avance, seraient sans doute plus justes que SDFGI. Elles ne sont pas comparées ici.
- SDFGI est réglé en sa faveur : cellules de 10 cm, 128 rayons, occultation. Le soleil de Godot est réduit de 8 % pour avoir la même force que la référence.
- Sur 20 000 cubes en 1920 × 1080, le mode rayons descend de 1 687 à 178 images/s.

Refaire : `node natif/banc/lumiere/piece.mjs`, puis `natif/banc/lumiere/ecart.py` dans Blender (`piece.blend` contient la scène).

## Une vraie scène : le Salon

Le projet Salon du Magasin : 88 objets, 61 images, 23 matières, un ciel photo, 3 lampes. Les deux moteurs lisent le même projet, avec le même soleil et la même caméra (`natif/banc/godot/projet.gd`). La référence est calculée par Cycles à partir des mêmes fichiers (`natif/banc/lumiere/reference.py`).

| Moteur | Écart avec la référence | Luminosité | Pixels à moins de 10 % | Images/s |
|---|---|---|---|---|
| **Natif, rayons** | **4,9 %** | −2,1 % | 88,6 % | 178 (176 à 179) |
| Godot, SDFGI | 13,2 % | +4,4 % | 56,7 % | **202** (197 à 208) |
| Godot, sans éclairage indirect | 29,6 % | +21,5 % | 30,0 % | 500 |
| Natif, simple | non mesuré | | | 1 026 |

Écart : 1280 × 720, caméra immobile, 300 images, hors ciel et hors tache de soleil. Vitesse : 1920 × 1080, caméra en mouvement, trois essais alternés (un seul pour les deux dernières lignes).

- **Godot est 13 % plus rapide ici, le natif est plus juste.** Aucun des deux ne gagne partout.
- En mouvement, l'image native s'écarte de 2,1 % de la même vue au repos. Ce n'est pas mesuré pour Godot.
- **Godot fait des choses que le natif ne fait pas encore dans cette scène** : la vraie transparence (découpée chez nous) et les animations.
- Les rayons demandent une carte compatible. SDFGI marche sur bien plus d'ordinateurs.
- Une seule scène, une seule carte graphique, un intérieur.
- La pièce témoin refaite avec cette version : 3,1 % d'écart après 300 images, 6,1 % après 30, 8,4 % après 8. L'image commence un peu trop sombre.

## Ce que ces chiffres ne disent pas

- **Le moteur natif fait beaucoup moins de choses.** Il n'a ni vraie transparence, ni animations, ni effets, ni scripts. Le tableau des cubes date d'avant les textures et les lampes. Godot paie une partie de son temps pour des fonctions qui nous manquent. L'écart se réduira quand on les ajoutera.
- **« Qui tournent » n'est pas un combat égal** : la rotation est calculée en Rust d'un côté, en GDScript ou en JavaScript de l'autre. Cette ligne montre l'intérêt du cœur Rust, pas la qualité des rendus.
- Au-delà de 1 000 images/s, c'est surtout l'affichage de Windows qui est mesuré. Regarde plutôt les millisecondes.
- Pendant qu'un autre programme travaillait, la même scène natif donnait de 376 à 2 558 images/s. Ne garder que des essais faits au calme et alternés.
- Un seul ordinateur, une seule carte graphique. Rien n'est mesuré sur AMD, Intel, Linux ou sur un PC modeste.
- Les réglages sont proches, pas identiques : même caméra, même ombre de 2048 jusqu'à 100 m, sans anticrénelage. Le filtre d'ombre et le ciel diffèrent. Le moteur natif dessine plus de triangles dans l'ombre (281 568 contre 137 580 sur 20 000 cubes) : son tri des ombres est moins fin.
- Les sphères sont créées par code, donc sans les modèles allégés que Godot prépare à l'import. Sur un vrai jeu importé, Godot ferait mieux.

## Objectifs, pas encore mesurés

| Objectif | Critère |
|---|---|
| Lumière indirecte | Même mesure en extérieur ; une solution correcte sans rayons |
| Scènes réelles | Salon, Ruelle et Canyon complets, au moins aussi rapides que dans Godot avec les mêmes réglages |
| Fluidité | 1 % low au-dessus de celui de Godot sur toutes les scènes, 5 essais |
