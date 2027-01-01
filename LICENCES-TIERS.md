# Logiciels et contenus d'autres auteurs

Le code propre à MaxyEngine est sous licence MIT (`LICENSE.txt`), à partir de la version 4.2.0. La licence ne couvre pas le nom « MaxyEngine » ni son logo : une version modifiée doit porter un autre nom. Les jeux créés avec MaxyEngine appartiennent à leurs créateurs.

Voici les éléments d'autres auteurs, vérifiés le 30 décembre 2026. Ce fichier est un inventaire technique, pas un avis juridique.

| Élément | Où | Licence | Compatible avec un code MIT ? |
|---|---|---|---|
| scratch-vm (TurboWarp) | `engine/lib/scratch-vm.js` | MPL-2.0 | Oui : ses fichiers restent MPL, leur source doit rester accessible |
| scratch-render (TurboWarp, bulles modifiées) | `engine/lib/scratch-render.min.js` | MPL-2.0 | Oui, idem ; modification dans `tools/scratch-libre/construire.mjs` |
| scratch-svg-renderer (TurboWarp) | dans scratch-render | MPL-2.0 | Oui, idem |
| scratch-storage, scratch-audio (TurboWarp) | `engine/lib/` | BSD-3-Clause | Oui |
| Polices de Scratch | dans scratch-render | OFL 1.1 et Apache-2.0 | Oui |
| Son « Meow » de Scratch | `engine/assets/meow-*.wav` | CC BY-SA 2.0, Scratch Foundation | Oui, avec mention ; ne pas le présenter comme MIT |
| three.js et ses modules | `node_modules/three`, `vendor/three-addons` | MIT | Oui |
| Rapier | `renderer/rapier/` | Apache-2.0 | Oui |
| stb_image 2.34 | `natif/rendu/tiers/` | Domaine public ou MIT | Oui |
| Basis Universal, Zstandard | `renderer/ktx2/` | Apache-2.0, BSD-3-Clause | Oui |
| meshoptimizer | `renderer/meshopt-simplifier.js` | MIT | Oui |
| Monaco, resedit, pe-library, acorn, CodeMirror, scratchblocks | éditeur | MIT | Oui |
| Pyodide (Python) | `node_modules/pyodide` | MPL-2.0 | Oui : fichiers non modifiés |
| Electron, Chromium | application | MIT, BSD ; FFmpeg en LGPL | Oui : FFmpeg reste un fichier séparé et remplaçable |
| Icônes Lucide | `renderer/icons.js` | ISC | Oui |
| JetBrains Mono | `renderer/fonts/` | OFL 1.1 | Oui |
| Modèles et sons Kenney | `library/` | CC0 | Oui |
| Humains et leurs animations, Quaternius (habillés et allégés par `tools/build-humains.py`) | `library/modeles/humains/` | CC0 | Oui |
| Matières, ciels et modèles Poly Haven | packs à télécharger | CC0 | Oui |
| Clang (YoWASP), .NET | téléchargés à la demande | ISC et Apache-2.0 avec exception LLVM, MIT | Oui : pas livrés avec le moteur |
| Kroma2D Studio 9.0.2 | `kroma2d/` | MIT, même auteur | Oui ; ses bibliothèques sont dans `kroma2d/LICENCES-TIERS.txt` |

## Points d'attention

**AGPL, corrigé.** Jusqu'à la 4.1.0, l'application contenait scratch-render 2.2.8x et scratch-storage 6.2.x (identifiés par empreinte) et un scratch-audio de version inconnue. La Scratch Foundation a passé ces paquets en AGPL-3.0 en novembre 2024. L'AGPL demande de publier tout l'ensemble sous AGPL, ce qui ne va pas avec « tous droits réservés » et empêche de promettre du MIT aux créateurs de jeux 2D. Ils sont remplacés par les versions de TurboWarp. Les anciennes versions publiées contiennent toujours les anciens fichiers.

**Kroma2D.** Sa [source](https://github.com/luciencard/kroma2d-studio) est publique sous licence MIT depuis la 9.0.2. `node tools/kroma.mjs` refait le dossier `kroma2d/` à partir d'elle. Les versions de MaxyEngine jusqu'à la 4.2.0 contiennent Kroma2D 9.0.1, qui était sous « tous droits réservés ». FFmpeg et eSpeak NG (GPL 3.0) font partie de l'application Kroma2D séparée, pas de MaxyEngine.

**Moteur natif.** `natif/` n'a aucune dépendance Rust externe. Le rendu utilise les en-têtes Vulkan (Apache-2.0 ou MIT) à la compilation et la bibliothèque C++ de LLVM (Apache-2.0 avec exception).

**Nature.** `LICENCE-NATURE-MIT.txt` reste valable : ces fichiers étaient déjà MIT.
