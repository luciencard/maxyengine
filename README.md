# MaxyEngine

Un moteur de jeu 2D et 3D gratuit, en français, pour Windows, macOS et Linux. Site : [maxyengine.web.app](https://maxyengine.web.app).

## Ce qu'il y a dedans

- **Trois types de projets** : 2D (la scène Scratch et ses lutins), 3D (objets, lumières, caméra, physique, modèles importés) et Application (boutons, textes, champs de saisie).
- **Un éditeur organisé comme les grands moteurs** : Hiérarchie, vue Scène avec outils Déplacer, Pivoter et Redimensionner, vue Jeu, Inspecteur avec composants (Rendu, Lumière, Caméra, Collision, Physique, Script), panneau Projet, Console, boutons Lecture, Pause et Image suivante, Annuler et Rétablir.
- **Six langages**, mélangeables dans un même jeu : MaxyCode (`.mc`, blocs Scratch en texte), JavaScript (`.js`), Python 3 (`.py`), Rattle (`.rt`), C++ (`.cpp`) et C# (`.cs`).
- **C++** : compilé en WebAssembly, sans rien installer dans Windows. Le compilateur Clang (27 Mo) est téléchargé la première fois, avec ton accord.
- **C#** : .NET et le compilateur de Microsoft (47 Mo) sont téléchargés de la même façon. Pratique pour qui vient de Unity, mais plus lent que JavaScript : voir `docs/mesures`.
- **Rattle** : un sous-ensemble du langage d'[Anthropic](https://github.com/anthropics/rattle), traduit par le moteur. Types vérifiés avant le lancement, contrats contrôlés pendant le jeu (ce ne sont pas des preuves). Pratique pour créer avec une IA : les erreurs lui reviennent avec leur ligne.
- **Exporter** vers Windows, Microsoft Store, Linux, Steam, Android (`.apk`, `.aab`), iPhone (projet Xcode) et macOS.
- **MaxyCode** : `when app run` remplace le drapeau vert. Les projets 3D ont plus de 50 nouveaux blocs (`move forward (0.1)`, `jump with force (6)`, `camera follow [myself] distance (7) height (3)`...).
- **Les assets** : modèles `.glb` `.gltf` `.obj` `.fbx` `.stl` `.ply` `.dae` (avec leurs animations), images et sons, à glisser dans le panneau Projet.
- **Le format `.maxycode`** : un projet est un dossier (`project.maxycode`, `scenes/`, `scripts/`, `assets/`), et Exporter le transforme en un seul fichier `.maxycode` à partager. Les anciens projets `.scratchcode` s'ouvrent toujours et sont convertis automatiquement.
- **Une mer réglable d'un geste** : miroir, calme, petites vagues, agitée ou tempête. Les objets avec la physique flottent dessus et suivent les vagues.
- **Peindre le terrain** : relief, sable, herbe, terre, désert, canyon, neige, arbres, rochers et fleurs se posent à la souris, avec la palette de la vue Scène.
- **Kroma2D Studio intégré** : dessin, animation, effets, musique et vidéo. Il s'ouvre depuis le panneau des assets (bouton Kroma2D, menu **Assets**, ou double-clic sur une image d'un projet 3D) ; ce que tu enregistres arrive dans les assets du projet.
- **L'écran d'accueil** (nouveau en 4.1) : tes projets avec leur image, la recherche, les favoris, les installations, le Magasin, et 20 modèles de jeu pour commencer.
- **Cinématiques** (nouveau en 4.0) : une ligne de temps pour la caméra, les objets, les sons, les textes, les fondus et les messages au jeu, avec l'aperçu en direct dans la vue Scène.
- **Dialogues et quêtes** (nouveau en 4.0) : un éditeur en graphe avec choix, conditions et étapes de quête, à essayer sans lancer le jeu.
- **Voitures et personnages** (nouveau en 4.0) : quatre roues avec suspension, personnages qui tombent et se relèvent, passages doux d'une animation à l'autre, sauvegardes à emplacements, dans les six langages.
- **Un ciel et une eau vivants** (nouveau en 4.0) : six sortes de nuages, aurores, arcs-en-ciel, éclairs ramifiés, plancton lumineux, marées et sons de la nature.
- **MCP** : Claude, ChatGPT (Codex) et Gemini peuvent construire le jeu avec toi. L'onglet MCP cherche aussi des modèles 3D (Poly Haven, Sketchfab, Poly Pizza) et en crée par IA avec ta propre clé (Meshy, Tripo, Hyper3D Rodin, Tencent Hunyuan 3D, World Labs Atlas). Les clés sont chiffrées sur ton ordinateur.
- **Les plugins** (nouveau en 2.0) : menu **Plugins → Ajouter un plugin**. Un plugin ajoute des boutons et des outils au studio (générateurs de niveaux, vérification des builds, assistants...). Deux exemples sont fournis : le Vérificateur de build et le Bâtisseur d'arène. Pour créer le tien, lis [PLUGINS.md](PLUGINS.md).

MaxyEngine s'appelait MaxyStudio jusqu'à la version 2.35, et ScratchCode Studio avant la 2.1. Les projets existants s'ouvrent sans changement.

## Apprendre

Trois [tutoriels](docs/tutoriels/README.md) pour commencer, et la page [Contribuer](CONTRIBUTING.md) pour aider le projet. Le futur moteur en Rust et Vulkan se construit dans [natif/](natif/README.md) ; sous Windows, le menu Fenêtre > Aperçu natif en montre l'état actuel.

## Télécharger

Les installateurs pour Windows, macOS et Linux sont sur la [page de téléchargement](https://maxyengine.web.app/telecharger) et dans les [Releases](https://github.com/luciencard/maxyengine/releases).

## Raccourcis

| Action | Raccourci |
| --- | --- |
| Lancer ou arrêter | `Ctrl` + `P` |
| Pause / image suivante | `Ctrl` + `Maj` + `P` / `Ctrl` + `Alt` + `P` |
| Tout enregistrer | `Ctrl` + `S` |
| Annuler / rétablir | `Ctrl` + `Z` / `Ctrl` + `Y` |
| Dupliquer, supprimer, renommer | `Ctrl` + `D`, `Suppr`, `F2` |
| Outils Main, Déplacer, Pivoter, Redimensionner | `Q`, `W`, `E`, `R` |
| Cadrer la sélection | `F` |
| Se déplacer dans la scène | clic droit + `ZQSD` / `WASD` |

## Développer

```bash
npm ci
npm start
```

Pour publier une version, pousse un tag `vX.Y.Z` : GitHub Actions construit Kroma2D et le moteur natif depuis leur source, compile les installateurs des trois systèmes et les joint à la Release. Voir aussi [Code signing policy](SIGNATURE.md).

## Licences

Le code de MaxyEngine est sous **licence MIT** (`LICENSE.txt`) : tu peux l'utiliser, le modifier et le redistribuer, même dans un produit payant, en gardant la mention d'auteur. Le nom et le logo MaxyEngine ne sont pas compris : une version modifiée doit porter un autre nom. Tes jeux t'appartiennent. Les logiciels des autres gardent leur licence : la liste complète est dans [LICENCES-TIERS.md](LICENCES-TIERS.md). Les versions déjà publiées gardent la licence avec laquelle elles sont sorties.

Kroma2D Studio (dossier `kroma2d/`) est aussi sous licence MIT ; sa source est dans [son dépôt](https://github.com/luciencard/kroma2d-studio). Le moteur Scratch (scratch-vm, scratch-render, scratch-storage, scratch-audio) vient de la Scratch Foundation, dans les versions de TurboWarp (MPL-2.0 et BSD). Le moteur 3D utilise [three.js](https://threejs.org) (licence MIT). Le C++ est compilé par [@yowasp/clang](https://github.com/YoWASP/clang) (licence ISC ; LLVM et Clang : Apache 2.0 avec exception LLVM), téléchargé depuis npm et jamais livré avec le moteur. Le C# utilise [.NET](https://github.com/dotnet/runtime) et [Roslyn](https://github.com/dotnet/roslyn) de Microsoft (licence MIT), téléchargés depuis nuget.org ; un jeu exporté avec du C# contient une partie de .NET. La police JetBrains Mono est distribuée sous licence SIL Open Font 1.1 (`renderer/fonts/JetBrainsMono-OFL.txt`). Les modèles allégés au loin sont calculés par [meshoptimizer](https://github.com/zeux/meshoptimizer) (licence MIT, © Arseny Kapoulkine). Les textures KTX2 sont encodées et décodées par [Basis Universal](https://github.com/BinomialLLC/basis_universal) (licence Apache 2.0, © Binomial LLC), à partir des versions fournies par [ktx2-encoder](https://github.com/gz65555/ktx2-encoder) (licence MIT) et three.js ; mentions complètes dans `renderer/ktx2/LICENCES.md`. Les scripts JavaScript sont analysés par [acorn](https://github.com/acornjs/acorn) (licence MIT) ; licence dans `vendor/acorn/LICENSE.txt`. La physique Rapier vient de [rapier.js](https://github.com/dimforge/rapier.js) (licence Apache 2.0, © Dimforge) ; licence dans `renderer/rapier/LICENSE.txt`.

ScratchCode est un projet indépendant, ni affilié à la Scratch Foundation ni au MIT, ni approuvé par eux.
