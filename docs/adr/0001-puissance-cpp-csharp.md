# ADR 0001 : puissance du moteur, C++ et C#

Date : 19 décembre 2026. État : **réalisé le 20 décembre 2026**, résultats dans `docs/mesures`. Version auditée : 2.36.0 (commit 408527e). Aucun fichier du moteur n'a été modifié.

## 1. Ce qu'est vraiment le moteur

| Partie | Réalité dans le code |
|---|---|
| Application | Electron 33.2.1. L'éditeur et le jeu ont la même origine `app://studio` (`main.js:110`), donc le même processus |
| Rendu | three.js 0.169, `WebGLRenderer` (WebGL2) : jeu `renderer/sc3d-ext.js:248`, vue Scène `scene-view3d.js:40`, aperçu `studio.js:835` |
| Shaders maison | 9 `ShaderMaterial` et 5 `onBeforeCompile` (mer, nuages, ciel, sable, arbres, rochers, particules) |
| Boucle | Trois horloges séparées : 3D `frame` (`sc3d-ext.js:587`), scripts JS/Python/Rattle `tick` (`maxyjs.js:287`), machine Scratch pour MaxyCode |
| Physique | Faite maison, en JavaScript : boîtes alignées sur les axes (`sc3d-ext.js:343-548`). Pas de rotation physique, pas de pas fixe |
| MaxyCode | Traduit en blocs Scratch, exécuté par scratch-vm |
| JavaScript | Module importé tel quel. Erreur : fichier et ligne lus dans la pile |
| Python | Pyodide (WebAssembly) |
| Rattle | Compilateur maison vers JavaScript, erreurs avant le lancement, garde contre les boucles sans fin |
| Cycle de vie | `start`, `update`, `onMessage`, `onClick`. **`fixed_update`, `on_collision` et `on_destroy` n'existent dans aucun langage** |
| MCP | `mcp-server.js` (JSON-RPC sur stdio) et pont HTTP local avec jeton. 18 outils. `check_script` ne connaît que Rattle |
| Exports | Les mêmes fichiers web partout (`export/stores/www.js`) : Electron sur PC, vue web du système sur Android et iOS |
| Tests | Rattle 69/69, plugins 20/20. Aucun test du rendu, de la physique ou des performances |

Outils sur ce PC : Node, Python et Java. **Absents : `clang`, `emcc`, `cl`, `g++`, `cmake`, `dotnet`, `rustc`.** Les Build Tools Visual Studio 2026 sont là, mais sans compilateur C++.

## 2. Mesures de départ

i7-14650HX, RTX 5070 Laptop, Windows en mode « équilibré », 1920 x 1080, synchro verticale coupée, caméra de départ, sans entrée. Médiane de 3 essais de 10 s (Canyon : moyenne de 2, le troisième est écarté car la caméra avait bougé).

| Scène | FPS (étendue) | 1 % low | CPU/image | GPU/image | Draw calls | Triangles | Textures estimées |
|---|---|---|---|---|---|---|---|
| Salon | 99 (83 à 130) | 39 | 7,9 ms | 2,7 ms | 313 | 1,12 M | 494 Mo |
| Ruelle | 79 (65 à 169) | 37 | 10,0 ms | 1,5 ms | 156 | 0,81 M | 861 Mo |
| Canyon | 100 (76 et 123) | 50 | 8,6 ms | 3,9 ms | 351 | 7,26 M | 324 Mo |
| Plage (mer) | 65 (64 à 71) | peu fiable | 13,2 ms | 17,9 ms | 55 | 1,76 M | non comptées |
| 1500 cubes fixes (1 essai) | 58 | 18 | 15,7 ms | 0,7 ms | 2200 | 0,03 M | 0 |
| 400 cubes + 60 qui tombent (1 essai) | 70 | 21 | 12,5 ms | 0,6 ms | 923 | 0,01 M | 0 |

**Limite :** le temps CPU varie jusqu'à 2,6 fois entre deux essais identiques, sans doute parce que Windows change la vitesse ou le type de cœur. Les FPS ci-dessus donnent un ordre de grandeur, pas une référence. Les draw calls, triangles et textures sont stables. La Phase 1 doit donc comparer avant et après en alternance dans la même session.

Conclusion : sur Salon, Ruelle et Canyon **c'est le processeur qui limite, pas la carte graphique**. Seule la mer est limitée par le GPU.

## 3. Les 5 plus gros goulots

1. **Chaque mouvement de souris teste tous les triangles de la scène.** `onPointerMove` puis `pick` (`sc3d-ext.js:279` et `257`) lancent un rayon sur tous les modèles, sans structure spatiale, même si aucun script ne s'en sert. Mesuré : **48 ms par mouvement dans le Canyon** (307 ms au pire), 3,4 ms dans le Salon, 1,9 ms dans la Ruelle. Regarder autour de soi dans le Canyon plafonne donc vers 20 images par seconde.
2. **Toutes les ombres sont redessinées à chaque image**, même si rien ne bouge (`sc3d-ext.js:249`, `sc3d-core.js:304`). Essai en alternance avec ombres figées : Salon 313 puis 47 draw calls, Canyon 7,26 M puis 3,65 M triangles et CPU de 4,7 à 3,8 ms. C'est le gain maximal : un objet qui bouge devra toujours mettre son ombre à jour. De plus, l'ombre du soleil ne couvre que 60 m autour du centre du monde (`sc3d-core.js:305`).
3. **Un draw call et une matière par objet.** `makeMaterial` (`sc3d-core.js:201`) crée une matière neuve à chaque fois, et rien n'est regroupé. 1500 cubes identiques : 1502 matières, 2200 draw calls, 15 ms de CPU pour 0,7 ms de GPU.
4. **La physique compare chaque corps à tous les objets.** `collidersExcept` et `moveWithCollision` (`sc3d-ext.js:345` et `360`). 60 corps et 461 obstacles : 6,6 ms par image. En plus, `waters()` (`sc3d-nature.js:479`) parcourt toute la scène pour chaque corps, même sans eau.
5. **La mémoire graphique n'est jamais rendue.** `stopWorld` (`sc3d-ext.js:325`) vide ses listes sans `dispose()`, et les caches de textures, modèles et ciels (`sc3d-core.js:77, 121, 172`) n'ont pas de limite. À chaque relance : Salon +12 géométries et +2 textures, Plage jusqu'à +27 géométries et +21 textures. Les images sont aussi stockées non compressées.

Défauts trouvés en chemin : sous 20 FPS les scripts avancent plus vite que la physique (limites de 0,1 s dans `maxyjs.js:290` et 0,05 s dans `sc3d-ext.js:591`). Et d'après le code, une boucle sans fin en JavaScript ou en Python bloque l'éditeur, car seul Rattle a une garde (non essayé).

## 4. Décisions

### 4.1 Rendu : optimiser WebGL2 d'abord, WebGPU ensuite en option

- Une interface `RenderBackend`, avec WebGL2 par défaut et en secours.
- **WebGPU arrive après les optimisations.** Le GPU n'est pas la limite des trois scènes, et [three.js ne prend pas en charge `ShaderMaterial` ni `onBeforeCompile` avec WebGPU](https://threejs.org/manual/en/webgpurenderer.html) : les 14 shaders maison seraient à réécrire, et ceux des joueurs ne marcheraient plus.
- Il sera marqué « expérimental », et proposé seulement pour les scènes dont tous les matériaux sont portés. Il ne devient le choix par défaut que s'il est mesuré plus rapide. Un adaptateur WebGPU répond déjà dans notre Electron sur ce PC.
- L'étiquette sera « WebGPU ». Jamais « Vulkan » : sous Windows, Chromium passe par Direct3D 12.
- WebGL2 reste obligatoire sur téléphone : WebGPU demande [iOS 26](https://web.dev/blog/webgpu-supported-major-browsers) et une [vue web Android récente](https://groups.google.com/a/chromium.org/g/blink-dev/c/N3RlLGCOTJ4).
- three.js fait déjà le frustum culling. Le BVH servira donc surtout à la souris et aux rayons, pas au tri des objets.

### 4.2 Physique : Rapier, et l'ancienne gardée

- **Rapier 3D** (Apache-2.0) plutôt que Jolt : paquet npm de 15 Mo contre 47, et version [déterministe entre plateformes](https://rapier.rs/docs/user_guides/javascript/determinism) déjà prête.
- Réglage par projet : « Classique » pour les projets existants, « Rapier » pour les nouveaux. Rapier ne peut pas reproduire au millimètre les boîtes actuelles. Le remplacer d'office casserait des jeux.
- « Classique » est aussi accélérée par une grille spatiale, avec les mêmes résultats.
- Pas fixe de 1/60 s, accumulateur et interpolation pour Rapier.
- **Écart avec ta demande : la physique reste sur le thread principal.** `move()` et `touching()` répondent tout de suite aux scripts. Avec un worker, la réponse arriverait une image plus tard et les jeux actuels changeraient. `SharedArrayBuffer` est aussi indisponible aujourd'hui (`crossOriginIsolated` vaut `false`). Les workers serviront aux textures, au terrain et à la compilation. On y reviendra si Rapier dépasse 4 ms par image.

### 4.3 C++ et C# : une seule ABI, en WebAssembly

Pas de `.dll` native : un crash natif fermerait l'éditeur, et iOS l'interdit. Un seul binaire WebAssembly marche dans tous les exports.

```
Maxy.cpp ─ clang (en WebAssembly) ─> .wasm ─┐
                                            ├─ maxy_abi v1 ─> objet Maxy (celui de JS, Python, Rattle)
Maxy.cs ── Roslyn (en WebAssembly) ─> .dll ─ .NET WASM ┘
```

- **ABI C** (`maxy_abi.h`) : numéro de version, objets désignés par un numéro (jamais un pointeur), nombres simples, textes en UTF-8 avec longueur.
- **Cycle de vie commun aux 6 langages** : `start`, `update`, `fixed_update`, `on_collision`, `on_message`, `on_click`, `on_destroy`. Les trois nouveaux sont ajoutés aussi aux 4 langages actuels.
- **C++** : `maxy.hpp`, compilé en un seul `.wasm` sans code JavaScript autour. Décision du 20 décembre 2026 : Clang lui-même tourne en WebAssembly (`@yowasp/clang`, 27 Mo), à la place de wasi-sdk (674 Mo). `maxy.hpp` évite `<string>` et `<vector>`, qui prennent 4 à 12 s à analyser contre environ 0,5 s sans eux.
- **C#** : décision du 20 décembre 2026, sans SDK .NET (plusieurs centaines de Mo). Le compilateur Roslyn tourne lui-même dans .NET en WebAssembly : 47 Mo téléchargés, 35 Mo sur le disque. Tous les `.cs` de `scripts/` donnent une seule `.dll`, exécutée par .NET livré avec le jeu seulement s'il a du C# (environ 9 Mo). Les gardes sont ajoutées au texte du script avant la compilation, sans changer les lignes. `compilers/csharp/bin` est refait par `tools/build-csharp.mjs`.
- **Limites connues du C#** : code interprété, donc plus lent que JavaScript (voir `docs/mesures`) ; une lambda écrite en une expression qui s'appelle elle-même sans fin arrête .NET, donc tous les scripts C#, jusqu'au prochain lancement du jeu, mais ni le jeu ni l'éditeur ; pas de `[DllImport]`, de threads ni de fichiers.
- **Crash** : une erreur mémoire en WebAssembly devient une exception, donc le script s'arrête et l'éditeur continue. Une boucle sans fin ne s'arrête pas toute seule : il faut une garde ajoutée à la compilation (instrumentation de clang pour C++, réécriture des boucles pour C#). Fait pour C++ autrement que prévu : un compteur est ajouté à chaque boucle du `.wasm` après la compilation (`compilers/wasm-guard.js`), donc il marchera aussi pour un autre langage compilé.
- **Rechargement à chaud** : la scène vit hors du script, donc elle reste. Garder aussi les variables du script est prévu, mais **pas fait** : elles repartent de zéro à chaque lancement.
- **Outil manquant** : message clair et commande d'installation. Les 4 autres langages ne sont pas touchés, et un jeu déjà compilé se lance sans outil.

## 5. Ordre proposé

| Lot | Contenu | Validé quand |
|---|---|---|
| 1 | Profiler F3, banc de mesure, tests d'images des scènes | Deux mesures sans changement donnent moins de 5 % d'écart |
| 2a | Souris avec BVH, ombres figées si rien ne bouge, mémoire rendue | Canyon : moins de 1 ms par mouvement. 10 relances sans hausse mémoire |
| 2b | Matières partagées, instancing, LOD, ombres en cascade, KTX2 | 1500 cubes : moins de 50 draw calls. Images identiques aux tests |
| 3 | Grille pour « Classique », Rapier, pas fixe | Même trajectoire à 30 et 144 FPS. Anciens jeux inchangés |
| 4a | ABI, cycle de vie commun, prototype de la garde | Les 4 langages passent les mêmes tests |
| 4b | C++ | Erreur, crash et boucle sans fin n'arrêtent pas l'éditeur |
| 4c | C# | Mêmes critères |
| 4d | MCP, exports, modèles, coloration | Les essais automatiques d'export passent |
| 2c | WebGPU expérimental | Mesuré le 20 décembre 2026 : plus lent que WebGL2 dans les 3 scènes, il reste désactivé |
| 5 | Scène à 6 langages, tableau avant/après, documentation | Tous les tests passent |

La seule différence avec ta liste : WebGPU passe après C++ et C#. Chaque lot est un commit séparé. Rien n'est publié avant la fin d'un lot testé.

## 6. Risques

| Risque | Réponse |
|---|---|
| Mettre three.js à jour (0.169 à 0.187) change l'aspect des scènes | Seulement au lot 2c, avec comparaison d'images |
| Objets regroupés alors qu'un script les modifie un par un | Un objet sort du groupe dès qu'un script le touche |
| Compression KTX2 visible sur les reliefs | Réglage par texture, original gardé dans le projet |
| Le runtime .NET alourdit les jeux C# | Mesuré : environ 9 Mo, seulement pour les jeux avec du C# |
| Première compilation C++ lente (environ 12 s ici, puis 1 à 3 s) | Clang démarre dès l'ouverture d'un projet C++, et un script déjà compilé n'est pas recompilé |
| macOS et iOS ne se testent pas sur ce PC | Essais automatiques GitHub existants. Pas d'essai sur un vrai iPhone |
