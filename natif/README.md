# Moteur natif de MaxyEngine (expérimental)

Un cœur en **Rust** et un rendu en **C++ avec Vulkan 1.3**, à côté du moteur actuel. L'application pour Windows contient un aperçu depuis la 4.2.0 (menu Fenêtre, « Aperçu natif ») : il affiche la scène, sans scripts, physique ni animations. Les jeux exportés n'utilisent pas encore ce moteur.

| Partie | Rôle | Fichiers |
|---|---|---|
| Cœur (Rust) | possède la scène : positions, parents, matières, tri de ce qui se voit | `coeur/src/` |
| Rendu (C++) | possède la carte graphique : fenêtre, mémoire, ombres, image | `rendu/rendu.cpp`, `rendu/shaders/` |
| Contrat | la seule chose que les deux connaissent | `include/maxy_rendu.h` |

## Comment les deux parties se parlent

Par une petite interface en C, dans `maxy_rendu.dll`. À chaque image :

1. Rust appelle `mxr_commencer`. C++ attend qu'une image soit libre et **prête deux tableaux** : les objets et les numéros des objets visibles (un troisième pour les rayons). Cette mémoire est celle de la carte graphique, rendue visible au processeur.
2. Rust y écrit directement, sur plusieurs fils, et **seulement ce qui a changé**. Rien n'est copié une deuxième fois.
3. Rust appelle `mxr_finir` avec la caméra et la liste des lots (« dessine N fois ce maillage »). C++ enregistre les commandes et les envoie.

Aucun objet C++, aucune exception et aucun type Rust ne passe la frontière. La taille et la place de chaque champ sont vérifiées des deux côtés : par `static_assert` à la compilation du C++, par un test côté Rust.

## Construire et essayer

    node natif/construire.mjs --tests
    node natif/construire.mjs --livrer        copie les deux fichiers embarqués par l'application dans natif/livre
    natif/sortie/maxy-natif.exe foule-20000 --regarder

Il faut Rust (`stable-x86_64-pc-windows-gnullvm`), le SDK Vulkan et [LLVM-MinGW](https://github.com/mstorsjo/llvm-mingw) dans `../outils-natif/llvm-mingw` (ou `MAXY_LLVM`). `--validation` active le contrôle de Vulkan.

Avec `--rayons`, la lumière indirecte est calculée par lancer de rayons (carte compatible nécessaire) :

    natif/sortie/maxy-natif.exe natif/banc/lumiere/projet --rayons --fixe --regarder

La même scène dans Godot et dans Blender, pour comparer :

    maxy-natif <projet> --rayons --details        écrit la ligne SOLEIL, à enregistrer (sans le mot SOLEIL) dans soleil.json
    blender -b --factory-startup --python natif/banc/lumiere/reference.py -- <projet> soleil.json reference.exr
    godot --path natif/banc/godot res://projet.tscn -- <projet> soleil.json --ciel=ciel16.hdr --capture=godot.png

`MAXY_ETAPES=1` écrit le temps de chaque étape du mode rayons.

Comparer avec le moteur actuel et Godot : `node natif/banc/comparer.mjs`. Résultats : `docs/mesures/natif.md`.

Licence : MIT.

Le rendu contient `rendu/tiers/stb_image.h` (stb_image 2.34, Sean Barrett et contributeurs, domaine public ou MIT au choix), qui lit les images.
