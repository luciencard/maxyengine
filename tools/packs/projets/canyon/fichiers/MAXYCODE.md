# Projet MaxyEngine 2.0 (3D)

Ce dossier est un projet **MaxyEngine** : des blocs Scratch écrits en texte, dans un moteur de jeu.

## Structure
- `project.maxycode` : configuration du projet (JSON)
- `scenes/Main.scene` : les objets de la scène (position, couleur, script...)
- `scripts/<Nom>.mc` : le code d'un objet. Plusieurs objets peuvent partager le même script.
- `assets/` : modèles 3D (.glb, .gltf, .obj, .fbx, .stl, .ply, .dae), images et sons importés

MaxyEngine surveille ce dossier : une modification faite par un autre outil (éditeur, assistant IA) est rechargée automatiquement.
Pour partager le projet, utilise Fichier > Exporter : tout le dossier devient un seul fichier `.maxycode`.

## Syntaxe
- Un bloc par ligne. Un script commence par un bloc chapeau, par exemple `when app run` (le drapeau vert de Scratch). Scripts séparés par une ligne vide.
- Entrées : `(10)` nombre, `[bonjour]` texte, `[score v]` menu, `<...>` condition, `(x position)` reporter.
- Blocs C (`forever`, `repeat`, `if`, `repeat until`, `if/else`) : indenter de 4 espaces et fermer avec `end`.
- Variables créées automatiquement par `set [nom v] to (..)`. Une variable créée dans le script du monde est partagée par tous les objets.
- Blocs personnalisés : `define sauter (hauteur)` puis `sauter (10)`. `define!` = sans rafraîchissement d'écran.
- Fonctions qui renvoient une valeur (MaxyCode) : dans un `define`, `return (valeur)` renvoie un résultat. On appelle la fonction dans une expression : `set [aire v] to (carre (5))`, `say (salut [Maxy])`, `if <(fib (6)) = (8)> then`. La récursion marche (une fonction peut s'appeler elle-même). Une fonction qui renvoie une valeur s'exécute d'un coup : pas de `wait` dedans, et pas d'appel dans `repeat until` ou `wait until` (range d'abord le résultat dans une variable). Une fonction n'existe que dans le script où elle est définie.
  Exemple : `define carre (n)` puis, à la ligne suivante, `return ((n) * (n))`. Une condition renvoie 1 (vrai) ou 0 (faux) : `if <(est pair (4)) = (1)> then`.
- Modules (MaxyCode) : `import [scripts/outils.mc]`, en haut d'un script, ajoute les fonctions (`define`) d'un autre script du projet ; ses `when` sont ignorés. Une fonction déjà définie dans le script est gardée. Un module peut en importer un autre.
- Jeu en ligne (discussion, multijoueur), avec le compte MaxyGame du joueur : `join room [general]` entre dans un salon (même nom = même salon pour tous les joueurs du jeu), `send [Salut !] to room [general]` envoie un message gardé (100 derniers), `send instant [x:10] to room [general]` envoie un message non gardé (positions), `when message received in room [general]` se lance à chaque message, avec `(last message)`, `(last message author)`, `(last message author id)` et `<last message instant?>`. Aussi `(my player name)`, `(my player id)`, `(players in room [general])`, `<connected to room [general]?>`, `(new private room code)` (salon privé à partager) et `leave room [general]`. En JavaScript : `const salon = await Maxy.net.join('general')`, `salon.on('message', m => ...)`, `salon.send(texte)`, `salon.live(données)`. Limites : 2 000 caractères par message, 8 messages gardés toutes les 10 secondes, 40 messages instantanés par seconde ; les gros mots sont masqués. Le jeu en ligne marche dans MaxyEngine (compte MaxyGame connecté) et sur MaxyGame, pas encore dans les applications exportées.
- Scènes (niveaux) : Fichier > Nouvelle scène crée un niveau (scenes/Niveau 2.scene). En jeu, `go to scene [Niveau 2]` charge cette scène ; `(scene name)` donne le nom de la scène en cours. Les variables de la Scène (score, vies…) gardent leur valeur d'un niveau à l'autre : ne les remets à zéro que dans la scène de départ (Fichier > Définir comme scène de départ).
- Prefabs : clic droit sur un objet > Créer un prefab (assets/prefabs/Nom.prefab, avec ses enfants et son script). Double-clique sur le prefab, ou glisse-le dans la scène, pour en placer une instance. Dans l'Inspecteur : Appliquer au prefab, puis Mettre à jour les instances.
- Interface (tous les projets) : onglet Interface. Ajoute textes, boutons, images, barres et panneaux par-dessus le jeu ; le nom de l'élément sert dans les blocs : `set text of [Score] to (join [Score : ] (score))`, `when button [Jouer] clicked`, `set bar [Vie] to (50) %`, `set image of [Icone] to [assets/coeur.png]`, `show element [Menu]`, `hide element [Menu]`.
- Animation : onglet Animation en bas. Sélectionne un objet, « Nouveau clip », place le curseur du temps, déplace l'objet puis « Image clé » (K). Le clip (assets/animations/Nom.anim) joue au démarrage si l'objet a le composant Animation. Blocs : `play clip [Porte]`, `play clip [Porte] once`, `stop clip`, `<clip playing?>`.
- Débogueur : clique dans la marge d'un script (à gauche des numéros de ligne) pour poser un point d'arrêt, puis lance avec Déboguer (F5). Le jeu s'arrête sur cette ligne : l'onglet Débogueur montre les variables (double-clic pour changer une valeur) et les lignes les plus exécutées. F10 passe à la ligne suivante, F8 continue.
- Bibliothèque standard : `import [maths]` donne `(max (a) (b))`, `(min (a) (b))`, `(borne (x) (bas) (haut))`, `(distance (x1) (y1) (x2) (y2))`, `(interpoler (a) (b) (t))`, `(signe (x))`, `(arrondir (x) (chiffres))`, `(pourcentage (part) (total))`. `import [texte]` donne `(repeter [ab] (3))`, `(inverser [texte])`. `import [hasard]` donne `(pile ou face)` (0 ou 1) et `(chance (30))` (1 dans 30 % des cas).
- Commentaires : `// comme ceci`

## Blocs 3D (projets 3D)
« myself » désigne l'objet qui exécute le script. Les noms d'objets s'écrivent entre crochets : `[Joueur]`.
- Transformation : `set position to x: (0) y: (1) z: (0)`, `change position by x: () y: () z: ()`, `move forward (0.1)`, `move sideways (0.1)`,
  `rotate by x: (0) y: (5) z: (0) degrees`, `set rotation to x: () y: () z: ()`, `look at object [Joueur]`, `look at x: () y: () z: ()`,
  `set scale to x: (1) y: (1) z: (1)`, `([x position v] of object [Joueur])`, `(distance to object [Joueur])`
- Apparence : `set color to [#ff6680]`, `set opacity to (50) %`, `set texture to [assets/bois.png]`, `show object [myself]`, `hide object [myself]`,
  `play animation [Walk]`, `play animation [Jump] once`, `stop animations`, `(animations of this object)`
- Objets : `create [cube v] named [Caisse] at x: (0) y: (3) z: (0)`, `create model [assets/arbre.glb] named [Arbre] at x: () y: () z: ()`,
  `clone object [myself] as [Copie]`, `delete object [Copie]`, `<object [Copie] exists?>`, `(name of this object)`
- Physique : `turn physics [on v]`, `set velocity to x: () y: () z: ()`, `change velocity by x: () y: () z: ()`, `jump with force (6)`,
  `set world gravity to (9.81)`, `<on ground?>`, `<touching object [anything]?>`, `when this object touches [Joueur]`, `([y v] velocity)`
- Caméra : `camera follow [myself] distance (7) height (3)`, `first person camera on [myself] eye height (1.6)`, `set camera position to x: () y: () z: ()`,
  `point camera at x: () y: () z: ()`, `set camera field of view to (60)`, `stop camera follow`
- Entrées : `(axis [horizontal v])` et `(axis [vertical v])` (ZQSD, WASD, flèches, manette), `(mouse movement [x v])`, `lock mouse pointer`,
  `unlock mouse pointer`, `when this object clicked`, `(object under mouse)`
- Monde : `set sky colors top [#5d9fe8] bottom [#dcecfb]`, `set fog from (20) to (90)`, `remove fog`, `set sun brightness to (1.6)`,
  `set ambient light to (0.5)`, `show message [Texte]`, `hide message`, `play sound file [assets/son.mp3]`, `stop sound files`, `(delta time)`, `print [Texte]`
- Nature réaliste : dans l'Inspecteur de la scène, Nature > Ciel réaliste (soleil, lune, étoiles, nuages réels), l'heure, le jour/nuit qui avance et la météo (clair, nuageux, pluie, orage avec éclairs, brouillard, neige). `set time of day to (19.5) h`, `(time of day)`, `set weather to [orage v]`.
- Eau : Objet > Monde > Océan (grosses vagues) ou Lac (eau calme). Dans l'Inspecteur : vagues (hauteur, longueur, vitesse, direction, crêtes), couleurs, écume, et la physique : flottaison des objets avec physique, éclaboussures, ronds dans l'eau. `(water height at x: (0) z: (0))` donne la surface, `splash at x: (0) y: (0) z: (0) strength (1)` fait une éclaboussure (un tir dans l'eau), `set wave height to (2)`, `turn waves [off v]`, `leave foam trail at x: (0) z: (0) width (0.8)` (sillage d'une planche ou d'un bateau, à répéter pendant qu'il avance). Les petites vagues sont du vrai relief 3D (grille fine autour de la caméra) et l'eau reflète le ciel, les nuages et les objets (option Reflets). En JavaScript : `Maxy.nature.waterHeight(x, z)` (avec `true` en 3e valeur : la houle seule, sans le petit clapot, utile pour la pente d'une vague), `Maxy.terrainHeight(x, z)` (hauteur du sol d'un terrain), `Maxy.nature.splash(x, y, z, force)`, `Maxy.nature.setWeather('pluie')`, `Maxy.nature.setTime(21)`, `Maxy.nature.trail(x, z, largeur)` (sillage), `Maxy.nature.spray(x, y, z, dx, dz, force)` (gerbe d'eau sur le côté dans un virage). Vent : `Maxy.nature.setWind(vitesse, direction)` (m/s, degrés) et `Maxy.nature.wind()` ({ x, z, speed, dir }, avec les rafales : à ajouter à la vitesse d'un avion). Nuages en volume : couche à partir de « Base des nuages » (380 m par défaut), on peut y entrer en avion. Arbres : Objet > Monde > Arbre (espèce, graine, hauteur), ils bougent avec le vent. Très grandes cartes : `Maxy.nature.setOrigin(x, z)` (la scène reste près de 0, l'eau et les nuages continuent sans saut). Forêts en JavaScript : `Maxy.nature.tree('sapin', graine, hauteur)` renvoie un arbre (tronc et feuillage) à placer ou à copier en InstancedMesh. Plugin « Nature » (gestionnaire de plugins) : terrain réaliste avec érosion, océan et forêt en un clic. Près d'un terrain, l'eau devient transparente et turquoise sur le sable et la vague monte sur la plage avec de l'écume.
- Terrain : Créer > Terrain, puis sculpte-le dans l'Inspecteur (Lever, Abaisser, Lisser, Aplatir). Les objets avec la physique marchent dessus. `(terrain height at x: (0) z: (0))` donne la hauteur du sol.
- Particules : Créer > Particules (feu, fumée, étincelles, pluie, neige, explosion, magie, poussière). `start particles [Feu]`, `stop particles [Feu]`, `burst (30) particles from [Feu]`,
  `set particle rate of [Feu] to (50)`, `create effect [explosion v] named [Boum] at x: (0) y: (1) z: (0)` (une explosion disparaît seule quand elle est finie)

## JavaScript (le langage rapide)
Comme Blueprint et C++ dans Unreal : MaxyCode pour aller vite, JavaScript pour la puissance. À la création d'un script, choisis « JavaScript » : le fichier `scripts/Nom.js` s'exécute tel quel dans le moteur, sans traduction. Fichier > Ouvrir dans VS Code (ou VS Code Insiders, Visual Studio 2022) ouvre le projet avec l'autocomplétion (`types/maxy.d.ts`) ; ce que tu enregistres là-bas revient tout seul dans MaxyEngine.
```js
export default class Joueur extends Maxy.Script {
  start() { this.speed = 240; }            // une fois, au lancement
  update(dt) {                             // à chaque image (dt en secondes)
    this.x += Maxy.axis('horizontal') * this.speed * dt;
    if (Maxy.keyPressed('Space')) Maxy.send('saut');
    Maxy.ui('Score').text = 'Score : ' + Maxy.vars.score;
  }
  onClick() { this.say('Bonjour !', 1.5); }
  onMessage(message, data) { }             // messages de Maxy.send() et de MaxyCode (broadcast)
}
```
- Objet : `this.x`, `this.y`, `this.direction`, `this.size`, `this.costume`, `this.move()`, `this.say()`, `this.touching('Mur')` ; en 3D `this.position`, `this.rotation`, `this.moveForward()`, `this.rotate(x, y, z)`, `this.jump()`, `this.velocity`, `this.onGround`, `this.playAnimation()`.
- Monde : `Maxy.vars` (variables de la Scène, partagées avec MaxyCode), `Maxy.key('ArrowUp')`, `Maxy.axis('vertical')`, `Maxy.mouse`, `Maxy.find('Ennemi')`, `Maxy.send('message', données)`, `Maxy.ui('Vie').value = 50`, `Maxy.goToScene('Niveau 2')`, `Maxy.random(1, 6)`, `await Maxy.wait(1)`, `Maxy.log()`, `Maxy.THREE` (3D).
- Pour lire en MaxyCode une variable créée par JavaScript, crée-la d'abord dans MaxyCode avec `set [nom v] to (0)`.

## Rattle (types et contrats vérifiés, conseillé pour créer avec une IA)
Le langage d'Anthropic, proche de Rust (https://github.com/anthropics/rattle). Fichier `scripts/Nom.rt`. Le moteur lit un sous-ensemble du « dialecte Rust » et le traduit lui-même, donc le script marche sur toutes les plateformes.
Ce que le moteur vérifie : les types, les noms, les cas oubliés d'un match, avant le lancement ; les contrats, les indices, les divisions par zéro et les débordements, pendant le jeu. Ce ne sont pas des preuves mathématiques : elles demandent le vrai compilateur Rattle (Linux). Le moteur ne contrôle pas non plus les emprunts : deux `&mut` sur la même valeur ne sont pas signalés.
```rust
#![dialect(Rust)]
use maxy::*;

#[derive(Clone, Copy, PartialEq)]
enum Etat { Repos, Course(f32) }

pub struct Joueur { etat: Etat, vie: i32 }

impl Joueur {
    fn blesse(&mut self, degats: i32)
        requires { 0 ≤ degats }
        ensures { self.new.vie ≤ self.old.vie }
    { self.vie = (self.vie - degats).max(0); }
}

impl Script for Joueur {
    fn new() -> Self { Joueur { etat: Etat::Repos, vie: 100 } }          // obligatoire
    fn start(&mut self, me: &mut Object) { ui_text("Vie", "100"); }       // une fois
    fn update(&mut self, me: &mut Object, dt: f32) {                      // à chaque image
        let v = axis("vertical");
        self.etat = if v == 0.0 { Etat::Repos } else { Etat::Course(v * 5.0) };
        match self.etat {
            Etat::Repos => {}
            Etat::Course(vitesse) => me.move_forward(vitesse * dt),
        }
        if me.touching("Ennemi") { self.blesse(1); ui_bar("Vie", self.vie as f32); }
    }
    fn on_click(&mut self, me: &mut Object) { println!("clic sur {}", me.name()); }
    fn on_message(&mut self, me: &mut Object, message: &str) { if message == "soin" { self.vie = 100; } }
}
```
- Un fichier contient une seule struct reliée au jeu par `impl Script for …`. `me` est l'objet qui porte le script. Nombres à virgule : `5.0`, jamais `5`. Conversions : `x as f32`, `x as usize`.
- Disponible : struct, enum, impl, trait, générique, match, if let, let else, `?`, boucles étiquetées, fermetures, Option, Result, Vec, HashMap, HashSet, String, itérateurs, `format!`, `println!`, `assert!`, `matches!`. Absent : unsafe, async, modules, threads, Rc, RefCell, fichiers.
- Contrats : `requires { … }` (avant), `ensures { … }` (après, avec `result`, `self.old`, `self.new`), `ghost nom: { … }` dans une struct (toujours vrai). Symboles : `≡ ≢ ≤ ≥ × ⊎` (égal, différent, et, ou) ; dans l'éditeur, tape `\le`, `\ge`, `\eq`.
- Méthode conseillée à une IA : écris le script avec `create_script` (language: rattle), corrige les erreurs renvoyées jusqu'à zéro avec `check_script`, puis `run_game` et `screenshot`.
- Fonctions de `maxy` : `axis(&str) -> f32`, `key(&str) -> bool`, `key_pressed(&str) -> bool`, `time() -> f32`, `mouse() -> Mouse`, `random(f32, f32) -> f32`, `random_int(i32, i32) -> i32`, `find(&str) -> Option<Object>`, `send(&str)`, `go_to_scene(&str)`, `scene_name() -> String`, `number_var(&str) -> f32`, `text_var(&str) -> String`, `set_number_var(&str, f32)`, `set_text_var(&str, &str)`, `ui_text(&str, &str)`, `ui_bar(&str, f32)`, `ui_show(&str)`, `ui_hide(&str)`, `terrain_height(f32, f32) -> Option<f32>`, `water_height(f32, f32) -> Option<f32>`, `splash(f32, f32, f32, f32)`, `dig(f32, f32, f32, f32)`, `set_weather(&str)`, `set_hour(f32)`, `set_wind(f32, f32)`, `vibrate(f32)`, `show_touch_controls()`, `save(&str, &str)`, `load(&str) -> Option<String>`.
- Champs de `me` : `x: f32`, `y: f32`, `z: f32`, `direction: f32`, `size: f32`, `visible: bool` (`z` en 3D ; `direction` et `size` en 2D).
- Méthodes de `me` et des objets trouvés par `find("Nom")` : `name() -> String`, `go_to(f32, f32)`, `advance(f32)`, `turn(f32)`, `point_towards(f32, f32)`, `say(&str)`, `say_for(&str, f32)`, `touching(&str) -> bool`, `distance_to(&str) -> f32`, `set_costume(&str)`, `costume() -> String`, `set_ghost(f32)`, `position() -> Vec3`, `set_position(f32, f32, f32)`, `rotation() -> Vec3`, `set_rotation(f32, f32, f32)`, `set_scale(f32, f32, f32)`, `translate(f32, f32, f32)`, `move_forward(f32)`, `rotate(f32, f32, f32)`, `look_at(f32, f32, f32)`, `look_at_object(&str)`, `physics(bool)`, `jump(f32)`, `on_ground() -> bool`, `velocity() -> Vec3`, `set_velocity(f32, f32, f32)`, `set_color(&str)`, `play_animation(&str)`, `play_animation_once(&str)`, `play_clip(&str)`, `destroy()`.

## Exemple
```
when app run
forever
    if <key (right arrow v) pressed?> then
        change x by (5)
    end
end
```
