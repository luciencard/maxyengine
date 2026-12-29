//! Ouverture en lecture seule de la scène de départ d'un projet 3D.
use crate::{formes::Genre, json::{self, Valeur}, maths::*, pont::{Images, Lampe, LUMIERES, SRGB}, ressources::Ressources, scene::{Matiere, Scene, RACINE}};
use std::{collections::{BTreeMap, HashMap}, fs, io, path::{Path, PathBuf}};

#[derive(Debug)]
pub struct Soleil { pub direction: V3, pub couleur: V3, pub intensite: f32, pub ombres: bool }
/// Ciel photographique. rotation en radians ; soleil : le placer comme sur la photo ; flou entre 0 et 1.
#[derive(Debug, Clone, Copy)]
pub struct Photo { pub force: f32, pub rotation: f32, pub flou: f32, pub soleil: bool }
pub struct Rapport {
    /// Objets géométriques ajoutés, même inactifs. Les supports invisibles de la hiérarchie sont comptés à part.
    pub objets: usize, pub supports: usize, pub camera: Camera, pub soleil: Soleil, pub ambiance: f32,
    pub ciel_haut: V3, pub ciel_bas: V3, pub photo: Option<Photo>, pub ressources: Ressources,
    pub non_pris_en_charge: BTreeMap<String, usize>, pub avertissements: Vec<String>,
}
impl Rapport {
    fn note(&mut self, sorte: &str) { *self.non_pris_en_charge.entry(sorte.to_owned()).or_default() += 1; }
    fn autres(&mut self, v: &Valeur, section: &str, lus: &[&str]) {
        if let Valeur::Objet(o) = v {
            for (k, valeur) in o {
                if !lus.contains(&k.as_str()) && present(valeur) { self.note(&format!("{section}.{k}")); }
            }
        }
    }
}
pub type Erreur = io::Error;
fn invalide(s: impl Into<String>) -> Erreur { io::Error::new(io::ErrorKind::InvalidData, s.into()) }

fn chemin(racine: &Path, nom: &str) -> Result<PathBuf, Erreur> {
    // Même sous Unix, refuser les chemins Windows absolus, UNC et les remontées avec une barre inversée.
    let relatif = nom.replace('\\', "/");
    if relatif.starts_with('/') || relatif.contains(':') || relatif.split('/').any(|s| s == "..") {
        return Err(invalide(format!("chemin hors du projet : {nom}")));
    }
    let chemin = racine.join(relatif).canonicalize().map_err(|e| io::Error::new(e.kind(), format!("{nom} : {e}")))?;
    if !chemin.starts_with(racine) { return Err(invalide(format!("lien hors du projet : {nom}"))); }
    Ok(chemin)
}
fn fichier(racine: &Path, nom: &str) -> Result<Valeur, Erreur> {
    let octets = fs::read(chemin(racine, nom)?).map_err(|e| io::Error::new(e.kind(), format!("{nom} : {e}")))?;
    json::lire_octets(&octets).map_err(|e| invalide(format!("{nom} : {e}")))
}

/// Ajoute les objets à une scène vide. Les fichiers et les transformations sont validés avant le premier ajout.
pub fn ouvrir(dossier: &Path, scene: &mut Scene) -> Result<Rapport, Erreur> {
    let racine = dossier.canonicalize()?;
    let cfg = fichier(&racine, "project.maxycode")?;
    if cfg.champ("type").texte() != Some("3d") { return Err(invalide("project.maxycode : projet 3D attendu")); }
    let nom = match cfg.champ("mainScene") {
        Valeur::Null => "scenes/Main.scene",
        Valeur::Texte(s) if s.is_empty() => "scenes/Main.scene",
        Valeur::Texte(s) => s,
        _ => return Err(invalide("project.maxycode : chemin de scène incorrect")),
    };
    let doc = fichier(&racine, nom)?;
    charger(&doc, &racine, scene).map_err(|e| invalide(format!("{nom} : {e}")))
}

fn present(v: &Valeur) -> bool {
    match v {
        Valeur::Null | Valeur::Booleen(false) => false, Valeur::Texte(s) => !s.is_empty(),
        Valeur::Tableau(t) => !t.is_empty(), Valeur::Objet(o) => !o.is_empty(), _ => true,
    }
}
fn nombre(v: &Valeur) -> Option<f32> {
    let n = match v { Valeur::Nombre(x) => *x as f32, Valeur::Texte(s) => s.trim().parse().ok()?, _ => return None };
    n.is_finite().then_some(n)
}
fn vecteur(v: &Valeur, cle: &str, defaut: V3) -> Result<V3, Erreur> {
    let mut xyz = defaut;
    match v.champ(cle) {
        Valeur::Null => (),
        Valeur::Tableau(t) if t.len() == 3 => for i in 0..3 {
            xyz[i] = nombre(&t[i]).ok_or_else(|| invalide(format!("{cle}[{i}] incorrect")))?;
        },
        _ => return Err(invalide(format!("{cle} : trois nombres attendus"))),
    }
    Ok(xyz)
}
fn couleur(v: &Valeur, defaut: u32, r: &mut Rapport) -> V3 {
    let hex = match v {
        Valeur::Null => Some(defaut),
        Valeur::Nombre(n) if (0.0..=16777215.0).contains(n) => Some(*n as u32),
        Valeur::Texte(s) => s.trim().strip_prefix('#').and_then(|s| {
            if !s.bytes().all(|c| c.is_ascii_hexdigit()) { return None; }
            let n = u32::from_str_radix(s, 16).ok()?;
            match s.len() {
                6 => Some(n),
                3 => Some(((n & 0xf00) << 8 | (n & 0xf0) << 4 | (n & 15)) * 17),
                _ => None,
            }
        }),
        _ => None,
    }.unwrap_or_else(|| { r.note("couleur inconnue"); defaut });
    [16, 8, 0].map(|d| {
        let c = (hex >> d & 255) as f32 / 255.0;
        if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) }
    })
}

fn environnement(doc: &Valeur) -> Result<Rapport, Erreur> {
    let env = doc.champ("environment"); let sun = env.champ("sun");
    let direction = normalise(vecteur(sun, "direction", [-0.6, -1.0, -0.4])?);
    // Comme sc3d-ext.js, la caméra de secours regarde l'origine.
    let camera = Camera { position: [0.0, 4.0, 9.0], rotation: quaternion([-4.0_f32.atan2(9.0).to_degrees(), 0.0, 0.0]),
        fov: 60.0, aspect: 4.0 / 3.0, pres: 0.05, loin: 2000.0 };
    let soleil = Soleil { direction, couleur: [0.0; 3], intensite: nombre(sun.champ("intensity")).unwrap_or(1.6), ombres: sun.champ("shadows") != &Valeur::Booleen(false) };
    let mut r = Rapport { objets: 0, supports: 0, camera, soleil, ambiance: nombre(env.champ("ambient")).unwrap_or(0.55),
        ciel_haut: [0.0; 3], ciel_bas: [0.0; 3], photo: None, ressources: Ressources::default(), non_pris_en_charge: BTreeMap::new(), avertissements: vec![] };
    r.ciel_haut = couleur(env.champ("skyTop"), 0x5d9fe8, &mut r);
    r.ciel_bas = couleur(env.champ("skyBottom"), 0xdcecfb, &mut r);
    r.soleil.couleur = couleur(sun.champ("color"), 0xfff6e5, &mut r);
    if present(doc.champ("worldScript")) { r.note("scripts"); }
    if present(env.champ("nature").champ("realistic")) { r.note("nature"); }
    if present(env.champ("fog").champ("enabled")) { r.note("brouillard"); }
    if present(env.champ("post").champ("enabled")) { r.note("post-traitement"); }
    if present(env.champ("physics")) || nombre(env.champ("gravity")).is_some_and(|g| g != 9.81) { r.note("réglages physiques"); }
    r.autres(doc, "scène", &["format","version","type","objects","environment","worldScript"]);
    r.autres(env, "environnement", &["sun","ambient","skyTop","skyBottom","fog","gravity","physics","nature","post","hdri","hdriIntensity","hdriRotation","hdriBlur","hdriSun"]);
    r.autres(sun, "soleil", &["color","intensity","direction","shadows"]);
    Ok(r)
}

/// Ciel photographique : mêmes réglages que applyHdri dans l'éditeur. La nature réaliste le remplace.
fn photo(env: &Valeur, racine: &Path, r: &mut Rapport) {
    let Some(nom) = env.champ("hdri").texte().filter(|s| !s.is_empty()) else { return }; if present(env.champ("nature").champ("realistic")) { return; }
    match chemin(racine, nom).and_then(fs::read) {
        Ok(o) => { r.ressources.ciel = Some(o); r.photo = Some(Photo { force: nombre(env.champ("hdriIntensity")).unwrap_or(1.0), rotation: nombre(env.champ("hdriRotation")).unwrap_or(0.0).to_radians(), flou: nombre(env.champ("hdriBlur")).unwrap_or(0.0), soleil: env.champ("hdriSun") != &Valeur::Booleen(false) }); }
        Err(e) => { r.note("ciels absents"); r.avertissements.push(format!("Ciel : {e}")); }
    }
}

fn matiere(m: &Valeur, racine: &Path, r: &mut Rapport) -> Matiere {
    if nombre(m.champ("opacity")).is_some_and(|x| x > 0.0 && x < 1.0) { r.note("transparence"); }
    if ["castShadow","receiveShadow"].iter().any(|k| m.champ(k) == &Valeur::Booleen(false)) { r.note("ombres par objet"); }
    r.autres(m, "matière", &["color","roughness","metalness","texture","normalMap","roughnessMap","metalnessMap","aoMap","tile","relief","opacity","emission","emissionColor","castShadow","receiveShadow","tint"]);
    let mut image = |cle: &str, options: u32| -> i32 { let Some(nom) = m.champ(cle).texte().filter(|s| !s.is_empty()) else { return -1 }; match chemin(racine, nom) { Ok(c) => r.ressources.image(&c, options, &mut r.non_pris_en_charge), Err(_) => { r.note("images absentes"); -1 } } };
    let mut i = Images { couleur: image("texture", SRGB), relief: image("normalMap", 0), rugosite: image("roughnessMap", 0), metal: image("metalnessMap", 0), occlusion: image("aoMap", 0), ..Images::default() };
    if i.relief >= 0 { i.force_relief = nombre(m.champ("relief")).unwrap_or(1.0); }
    let emission = nombre(m.champ("emission")).unwrap_or(0.0); if emission > 0.0 { let c = if present(m.champ("emissionColor")) { m.champ("emissionColor") } else { m.champ("color") }; i.lumiere_emise = mul(couleur(c, 0xffffff, r), emission); i.emission = i.couleur; }
    Matiere { couleur: couleur(m.champ("color"), 0xc9ccd4, r), alpha: 1.0, metal: nombre(m.champ("metalness")).unwrap_or(0.0),
        rugosite: nombre(m.champ("roughness")).unwrap_or(if present(m.champ("roughnessMap")) { 1.0 } else { 0.75 }), numero: r.ressources.matiere(i) }
}

struct Objet<'a> {
    def: &'a Valeur, genre: &'a str, parent: Option<usize>, actif: bool, forme: Option<Genre>, modele: Option<PathBuf>,
    position: V3, rotation: [f32; 4], echelle: V3, matiere: Matiere,
}
impl Objet<'_> { fn dessine(&self) -> bool { self.forme.is_some() || self.modele.is_some() } }
fn objet<'a>(d: &'a Valeur, racine: &Path, r: &mut Rapport) -> Result<Objet<'a>, Erreur> {
    let genre = d.champ("kind").texte().ok_or_else(|| invalide("type d'objet absent"))?; let forme = Genre::nomme(genre); let mut modele = None;
    match genre {
        _ if forme.is_some() => (),
        "empty" | "camera" | "light" => (),
        "model" => if let Some(nom) = d.champ("model").texte().filter(|s| !s.is_empty()) { match chemin(racine, nom) {
            Ok(c) if c.extension().is_some_and(|e| e.eq_ignore_ascii_case("glb") || e.eq_ignore_ascii_case("gltf")) => modele = Some(c), Ok(_) => r.note("modèles d'un autre format que glTF"), Err(_) => r.note("modèles absents") } }
        "terrain" | "tree" | "water" | "rock" => r.note(&format!("nature.{genre}")),
        _ => r.note(&format!("objet.{genre}")),
    }
    if present(d.champ("script")) { r.note("scripts"); }
    if present(d.champ("collider")) { r.note("collisions"); }
    if present(d.champ("rigidbody").champ("enabled")) { r.note("corps physiques"); }
    r.autres(d, "objet", &["id","name","kind","parent","active","position","rotation","scale","mesh","camera","script","collider","rigidbody","model","light","terrain","tree","water","rock","particles"]);
    r.autres(d.champ("camera"), "caméra", &["main","fov"]);
    Ok(Objet { def: d, genre, parent: None, actif: d.champ("active") != &Valeur::Booleen(false), forme, modele,
        position: vecteur(d, "position", [0.0; 3])?, rotation: quaternion(vecteur(d, "rotation", [0.0; 3])?),
        echelle: vecteur(d, "scale", if genre == "plane" { [10.0, 1.0, 10.0] } else { [1.0; 3] })?,
        matiere: matiere(d.champ("mesh"), racine, r) })
}

// Comme dans la Map JavaScript, l'identifiant 12 et le texte "12" sont distincts.
#[derive(PartialEq, Eq, Hash)]
enum Id<'a> { Texte(&'a str), Nombre(u64) }
fn identifiant(v: &Valeur) -> Option<Id<'_>> {
    match v {
        Valeur::Texte(s) if !s.is_empty() => Some(Id::Texte(s)),
        Valeur::Nombre(n) if *n != 0.0 => Some(Id::Nombre(n.to_bits())),
        _ => None,
    }
}
// Une chaîne de parents peut être bien plus profonde que le JSON. La remonter sans récursion.
fn hierarchie(objets: &mut [Objet], r: &mut Rapport) -> Vec<usize> {
    let mut ids = HashMap::new();
    for (i, o) in objets.iter().enumerate() {
        if let Some(id) = identifiant(o.def.champ("id")) {
            if ids.insert(id, i).is_some() { r.avertissements.push(format!("Objet {} : identifiant en double", i + 1)); }
        }
    }
    for (i, o) in objets.iter_mut().enumerate() {
        let p = o.def.champ("parent");
        if present(p) && p != &Valeur::Nombre(0.0) {
            o.parent = identifiant(p).and_then(|id| ids.get(&id).copied());
            if o.parent.is_none() { r.avertissements.push(format!("Objet {} à la racine : parent absent", i + 1)); }
        }
    }
    let mut etat = vec![0; objets.len()]; // 0 : à voir, 1 : dans la chaîne, 2 : déjà rangé
    let mut ordre = Vec::with_capacity(objets.len()); let mut chaine: Vec<usize> = Vec::new();
    for debut in 0..objets.len() {
        let mut suivant = Some(debut);
        while let Some(i) = suivant {
            if etat[i] == 2 { break; }
            if etat[i] == 1 {
                // Seuls les membres du cycle perdent leur parent, pas leurs descendants.
                for &j in chaine.iter().rev() {
                    objets[j].parent = None;
                    r.avertissements.push(format!("Objet {} à la racine : cycle de parents", j + 1));
                    if j == i { break; }
                }
                break;
            }
            etat[i] = 1; chaine.push(i); suivant = objets[i].parent;
        }
        while let Some(i) = chaine.pop() { etat[i] = 2; ordre.push(i); }
    }
    ordre
}

/// Position et rotation dans le monde, parents compris.
fn monde(objets: &[Objet], i: usize) -> (V3, [f32; 4]) {
    let o = &objets[i]; let mut position = o.position; let mut rotation = o.rotation; let mut parent = o.parent;
    while let Some(j) = parent {
        let p = &objets[j];
        position = applique(&compose(p.position, p.rotation, p.echelle), position);
        // Produit des quaternions parent × enfant, sans introduire l'échelle dans la rotation.
        let [x,y,z,w] = p.rotation; let [a,b,c,d] = rotation;
        rotation = [w*a+x*d+y*c-z*b, w*b+y*d+z*a-x*c, w*c+z*d+x*b-y*a, w*d-x*a-y*b-z*c];
        parent = p.parent;
    }
    (position, rotation)
}
/// Lumières locales, avec les valeurs par défaut de buildObject dans l'éditeur. Elles ne suivent pas encore un parent qui bouge.
fn lumieres(objets: &[Objet], r: &mut Rapport) {
    for (i, o) in objets.iter().enumerate().filter(|(_, o)| o.genre == "light" && o.actif) {
        let l = o.def.champ("light"); r.autres(l, "lumière", &["type","color","intensity","range","shadows"]); if r.ressources.lumieres.len() >= LUMIERES { r.note("lumières au-delà de 64"); continue; }
        let (genre, force, portee) = match l.champ("type").texte() { Some("spot") => (1.0, 2.0, 15.0), Some("directional") => (2.0, 1.0, 0.0), _ => (0.0, 2.0, 12.0) }; let ou = |cle, defaut: f32| nombre(l.champ(cle)).filter(|x| *x != 0.0).unwrap_or(defaut);
        let (position, rotation) = monde(objets, i); let direction = applique(&compose([0.0; 3], rotation, [1.0; 3]), [0.0, -1.0, 0.0]); let teinte = mul(couleur(l.champ("color"), 0xffffff, r), ou("intensity", force));
        r.ressources.lumieres.push(Lampe { position, portee: ou("range", portee), couleur: teinte, genre: genre + if present(l.champ("shadows")) { 4.0 } else { 0.0 }, direction, cosinus: std::f32::consts::FRAC_PI_6.cos() });
    }
}

fn camera(objets: &[Objet], r: &mut Rapport) {
    let mut choix = None;
    for (i, o) in objets.iter().enumerate().filter(|(_, o)| o.genre == "camera") {
        if choix.is_some() { r.note("caméras supplémentaires"); }
        let principale = o.def.champ("camera").champ("main") == &Valeur::Booleen(true);
        if choix.is_none() || (principale && matches!(choix, Some((_, false)))) { choix = Some((i, principale)); }
    }
    let Some((i, _)) = choix else { return };
    let o = &objets[i];
    let (position, rotation) = monde(objets, i);
    r.camera.position = position; r.camera.rotation = rotation;
    r.camera.fov = nombre(o.def.champ("camera").champ("fov")).filter(|v| *v != 0.0).unwrap_or(60.0);
}

fn charger(doc: &Valeur, racine: &Path, scene: &mut Scene) -> Result<Rapport, Erreur> {
    if !matches!(doc.champ("type"), Valeur::Null) && doc.champ("type").texte() != Some("3d") { return Err(invalide("scène 3D attendue")); }
    let Valeur::Tableau(defs) = doc.champ("objects") else { return Err(invalide("tableau objects attendu")); };
    let mut r = environnement(doc)?;
    let mut objets = Vec::with_capacity(defs.len());
    for (i, d) in defs.iter().enumerate() {
        objets.push(objet(d, racine, &mut r).map_err(|e| invalide(format!("objet {} : {e}", i + 1)))?);
    }
    photo(doc.champ("environment"), racine, &mut r);
    let ordre = hierarchie(&mut objets, &mut r);
    camera(&objets, &mut r);
    // Garder les groupes qui portent des formes, même si le groupe lui-même n'est pas dessiné.
    let mut porte = vec![false; objets.len()];
    for &i in ordre.iter().rev() {
        let o = &objets[i];
        if porte[i] || o.dessine() {
            if let Some(p) = o.parent { porte[p] = true; }
        }
    }
    let mut numeros = vec![RACINE; objets.len()]; let mut miroirs = vec![false; objets.len()];
    for i in ordre {
        let mut parent = RACINE; miroirs[i] = objets[i].echelle.iter().filter(|x| **x < 0.0).count() % 2 == 1;
        if let Some(p) = objets[i].parent {
            parent = numeros[p]; objets[i].actif &= objets[p].actif; miroirs[i] ^= miroirs[p];
        }
        let o = &objets[i]; let miroir = miroirs[i];
        if !porte[i] && o.genre == "empty" { r.note("objets vides sans géométrie descendante"); }
        if let Some(g) = o.forme {
            let mesh = o.def.champ("mesh"); let motif = nombre(mesh.champ("tile")).unwrap_or(0.0).max(0.0); let forme = r.ressources.forme(scene, g, o.echelle, motif, miroir);
            numeros[i] = scene.ajoute(parent, o.position, o.rotation, o.echelle, forme, o.matiere);
            scene.montre(numeros[i], o.actif && nombre(mesh.champ("opacity")) != Some(0.0));
            r.objets += 1;
        } else if o.modele.is_some() || porte[i] {
            let vide = r.ressources.forme(scene, Genre::Cube, [1.0; 3], 0.0, false);
            numeros[i] = scene.ajoute(parent, o.position, o.rotation, o.echelle, vide, o.matiere); scene.montre(numeros[i], false); r.supports += 1;
            let Some(fichier) = &o.modele else { continue };
            match r.ressources.modele(scene, fichier, miroir, &mut r.non_pris_en_charge) {
                Ok(pieces) => for p in pieces {
                    let mut m = p.matiere; if present(o.def.champ("mesh").champ("tint")) { m.couleur = couleur(o.def.champ("mesh").champ("tint"), 0xffffff, &mut r); }
                    let id = scene.ajoute(numeros[i], p.position, p.rotation, p.echelle, p.maillage, m); scene.montre(id, o.actif); r.objets += 1;
                },
                Err(e) => { r.note("modèles illisibles"); r.avertissements.push(format!("{} : {e}", fichier.display())); }
            }
        }
    }
    lumieres(&objets, &mut r);
    Ok(r)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{equipe::Equipe, pont::{Instance, Lot, Tampons, rugo_metal}};

    fn nulle_part() -> PathBuf { std::env::temp_dir().canonicalize().unwrap() }
    fn charge(texte: &str) -> (Scene, Rapport) {
        let mut s = Scene::new();
        let r = charger(&json::lire(texte).unwrap(), &nulle_part(), &mut s).unwrap();
        assert_eq!(s.len(), r.objets + r.supports);
        (s, r)
    }
    fn prepare(s: &mut Scene) -> (Vec<Instance>, Vec<u32>, Vec<Lot>) {
        let mut instances = vec![Instance { monde: IDENTITE, couleur: [0; 4], rugo_metal: 0, matiere: 0 }; s.len()];
        let mut visibles = vec![0; 2 * s.len()]; let mut lots = Vec::new();
        let t = Tampons { instances: instances.as_mut_ptr(), visibles: visibles.as_mut_ptr(), rayons: std::ptr::null_mut(), lumieres: std::ptr::null_mut(), image: 0, fermer: 0 };
        // Les deux tableaux gardent leurs adresses et ont une et deux cases par objet.
        unsafe { s.prepare(&mut Equipe::new(1), &[], &[], &t, &mut lots); }
        lots.retain(|l| l.passe == 0);
        visibles.truncate(lots.iter().map(|l| l.nombre as usize).sum());
        (instances, visibles, lots)
    }
    fn teinte(i: &Instance) -> V3 { [0, 1, 2].map(|k| i.couleur[k] as f32 / 65535.0) }
    fn proche(a: V3, b: V3) { for i in 0..3 { assert!((a[i] - b[i]).abs() < 2e-5, "{a:?} au lieu de {b:?}"); } }

    #[test] fn valeurs_par_defaut_et_couleurs_lineaires() {
        let (mut s, r) = charge(r##"{"objects":[{"kind":"cube"},{"kind":"plane"},{"kind":"sphere","mesh":{"color":"#0a80ff","roughness":0,"metalness":"0.5"}}]}"##);
        assert_eq!((r.objets, r.supports, r.ambiance), (3, 0, 0.55));
        assert!(r.non_pris_en_charge.is_empty() && r.avertissements.is_empty());
        assert_eq!((r.camera.position, r.camera.fov), ([0.0, 4.0, 9.0], 60.0));
        assert_eq!((r.soleil.intensite, r.soleil.ombres), (1.6, true));
        proche(r.soleil.direction, normalise([-0.6, -1.0, -0.4]));
        proche(r.soleil.couleur, [1.0, 0.921582, 0.783538]);
        assert_eq!(s.echelles, [[1.0; 3], [10.0, 1.0, 10.0], [1.0; 3]]);
        let (v, ids, lots) = prepare(&mut s);
        assert_eq!(ids, [0, 1, 2]); assert_eq!(lots.len(), 3); assert_eq!(r.ressources.maillages.len(), 3);
        proche(teinte(&v[0]), [0.584078, 0.603827, 0.658375]); proche(teinte(&v[2]), [0.003035, 0.215861, 1.0]);
        assert_eq!(v[0].rugo_metal, rugo_metal(0.75, 0.0)); assert_eq!(v[2].rugo_metal, rugo_metal(0.0, 0.5));
    }
    #[test] fn parents_apres_les_enfants_et_camera_monde() {
        let (mut s, r) = charge(r#"{"objects":[
            {"kind":"camera","camera":{"main":false,"fov":40}},
            {"kind":"sphere","parent":"sol","position":[1,2,0]},
            {"kind":"camera","parent":"sol","position":[1,2,0],"rotation":[30,0,0],"camera":{"main":true,"fov":"72"}},
            {"kind":"plane","id":"sol","parent":"g","scale":[2,3,4],"position":[1,0,0]},
            {"kind":"empty","id":"g","position":[10,0,0],"rotation":[0,90,0]}]}"#);
        assert_eq!((r.objets, r.supports, r.camera.fov), (2, 1, 72.0));
        proche(r.camera.position, [10.0, 6.0, -3.0]);
        proche(applique(&compose([0.0; 3], r.camera.rotation, [1.0; 3]), [0.0, 0.0, -1.0]), [-0.8660254, 0.5, 0.0]);
        let (v, ids, _) = prepare(&mut s);
        assert_eq!(ids, [1, 2]); proche(applique(&v[2].monde, [0.0; 3]), r.camera.position);
        s.place(0, [1.0, 0.0, 0.0]); prepare(&mut s);
        proche(applique(s.monde(2), [0.0; 3]), [1.0, 6.0, -3.0]);
    }
    #[test] fn cycles_parent_absent_et_descendant_intact() {
        let (mut s, r) = charge(r#"{"objects":[
            {"kind":"cube","parent":"a","position":[1,0,0]},
            {"kind":"cube","id":"a","parent":"b","position":[2,0,0]},
            {"kind":"cube","id":"b","parent":"a","position":[4,0,0]},
            {"kind":"cube","id":"c","parent":"c"},{"kind":"cube","parent":"absent"}]}"#);
        assert_eq!(r.avertissements.iter().filter(|x| x.contains("cycle")).count(), 3);
        assert_eq!(r.avertissements.iter().filter(|x| x.contains("parent absent")).count(), 1);
        let (v, _, _) = prepare(&mut s);
        assert_eq!(v.iter().map(|x| x.monde[3]).collect::<Vec<_>>(), [4.0, 2.0, 3.0, 0.0, 0.0]);
    }
    #[test] fn longue_chaine_sans_recursion() {
        use std::fmt::Write;
        let mut texte = String::from(r#"{"objects":[{"kind":"camera","parent":1},"#);
        for i in 1..5000 {
            write!(texte, r#"{{"kind":"empty","id":{i},"parent":{},"position":[1,0,0]}},"#, i + 1).unwrap();
        }
        texte.push_str(r#"{"kind":"empty","id":5000,"position":[1,0,0]},{"kind":"empty","id":"5000"}]}"#);
        let (_, r) = charge(&texte);
        assert_eq!(r.camera.position, [5000.0, 0.0, 0.0]); assert!(r.avertissements.is_empty());
    }
    #[test] fn supports_caches_et_limites_comptees() {
        let (mut s, r) = charge(r#"{"worldScript":"monde.mc","environment":{"nature":{"realistic":true},"post":{"enabled":true}},
            "objects":[{"kind":"model","model":"m.glb","id":"m","active":false},{"kind":"cylinder","parent":"m"},
            {"kind":"cone","mesh":{"texture":"bois.jpg","normalMap":"n.jpg","roughnessMap":"r.jpg"}},
            {"kind":"capsule","script":"joueur.js","collider":true,"rigidbody":{"enabled":true},"mesh":{"opacity":0}},
            {"kind":"tree"},{"kind":"torus"},{"kind":"light"},{"kind":"inconnu","nouveau":true}]}"#);
        assert_eq!((r.objets, r.supports), (4, 1));
        let (v, ids, _) = prepare(&mut s); assert_eq!(ids, [2, 4]); assert_eq!(v[2].rugo_metal, rugo_metal(1.0, 0.0));
        assert_eq!(r.non_pris_en_charge["scripts"], 2);
        assert_eq!(r.non_pris_en_charge["images absentes"], 3); assert_eq!(r.ressources.lumieres.len(), 1);
        for cle in ["modèles absents","collisions","corps physiques","nature","nature.tree","post-traitement","objet.inconnu","objet.nouveau"] {
            assert_eq!(r.non_pris_en_charge[cle], 1, "{cle}");
        }
    }
    #[test] fn une_erreur_ne_laisse_pas_de_demi_scene() {
        let mut s = Scene::new();
        for texte in [r#"{"type":"2d","objects":[]}"#, "{}", r#"{"objects":[{"kind":"cube"},{"kind":"sphere","position":[1,2,1e99]}]}"#] {
            assert!(charger(&json::lire(texte).unwrap(), &nulle_part(), &mut s).is_err());
            assert!(s.is_empty());
        }
    }

    struct Dossier(std::path::PathBuf);
    impl Dossier {
        fn nouveau() -> Self {
            let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
            let p = std::env::temp_dir().join(format!("maxy-projet-{}-{n}", std::process::id()));
            fs::create_dir(&p).unwrap(); Self(p)
        }
    }
    impl Drop for Dossier { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }

    #[test] fn vrai_dossier_en_lecture_seule() {
        let tmp = Dossier::nouveau(); let dir = &tmp.0;
        let cfg = r#"{"format":"scratchcode","version":2,"type":"3d","mainScene":"scenes\\Départ.scene"}"#;
        let doc = r##"{"format":"scratchcode-scene","version":1,"type":"3d","environment":{"ambient":0,
            "sun":{"direction":[0,-2,0],"intensity":0,"shadows":false,"color":"#f80"}},
            "objects":[{"kind":"camera","camera":{"fov":0,"main":false},"position":[0,2,5]},
            {"kind":"cube","name":"Boîte \uD83D\uDE00","mesh":{"color":"#fff"}}]}"##;
        fs::create_dir(dir.join("scenes")).unwrap();
        let projet = dir.join("project.maxycode"); let scene = dir.join("scenes/Départ.scene");
        fs::write(&projet, cfg).unwrap(); fs::write(&scene, doc).unwrap();
        let mut s = Scene::new(); let r = ouvrir(dir, &mut s).unwrap();
        assert_eq!((r.objets, r.ambiance, r.soleil.intensite, r.soleil.ombres), (1, 0.0, 0.0, false));
        assert_eq!(r.soleil.direction, [0.0, -1.0, 0.0]); proche(r.soleil.couleur, [1.0, 0.246201, 0.0]);
        assert_eq!((r.camera.position, r.camera.fov), ([0.0, 2.0, 5.0], 60.0));
        assert_eq!(fs::read_to_string(&projet).unwrap(), cfg); assert_eq!(fs::read_to_string(&scene).unwrap(), doc);
        fs::write(&projet, r#"{"type":"3d"}"#).unwrap();
        fs::write(dir.join("scenes/Main.scene"), "{\n?").unwrap();
        let erreur = ouvrir(dir, &mut s).err().unwrap().to_string();
        assert!(erreur.contains("Main.scene") && erreur.contains("ligne 2, colonne 1"), "{erreur}");
        assert_eq!(s.len(), 1);
    }
    #[test] fn chemins_hors_projet_refuses() {
        let tmp = Dossier::nouveau(); let dir = tmp.0.join("jeu"); fs::create_dir(&dir).unwrap();
        fs::write(tmp.0.join("dehors.scene"), r#"{"objects":[]}"#).unwrap();
        let mut s = Scene::new();
        for p in ["../dehors.scene", r"scenes\\..\\..\\dehors.scene", "/tmp/test.scene", r"C:\\test.scene", "D:test.scene", r"\\\\serveur\\partage\\test.scene"] {
            fs::write(dir.join("project.maxycode"), format!(r#"{{"type":"3d","mainScene":"{p}"}}"#)).unwrap();
            let erreur = ouvrir(&dir, &mut s).err().unwrap();
            assert!(erreur.to_string().contains("hors du projet"), "{p} : {erreur}");
        }
        #[cfg(unix)] {
            std::os::unix::fs::symlink("../dehors.scene", dir.join("lien.scene")).unwrap();
            assert!(fichier(&dir.canonicalize().unwrap(), "lien.scene").err().unwrap().to_string().contains("hors du projet"));
        }
    }
    #[test] fn projets_fournis_avec_le_moteur() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tools/packs/projets");
        for (nom, objets, modeles, fov) in [("salon", 24, 12, 62.0), ("ruelle", 8, 23, 58.0), ("canyon", 2, 39, 58.0)] {
            let mut s = Scene::new();
            let r = ouvrir(&base.join(nom).join("fichiers"), &mut s).unwrap();
            assert_eq!((r.objets, r.non_pris_en_charge["modèles absents"], r.camera.fov), (objets, modeles, fov), "{nom}");
            assert!(r.avertissements.iter().all(|a| a.starts_with("Ciel : ")), "{nom} : {:?}", r.avertissements);
            assert!(!prepare(&mut s).1.is_empty());
        }
    }
    #[test] fn lumieres_comme_dans_l_editeur() {
        let (_, r) = charge(r##"{"objects":[{"kind":"empty","id":"g","position":[1,0,0],"rotation":[0,0,90]},{"kind":"light","parent":"g","position":[0,2,0],"light":{"type":"spot","color":"#ff0000","intensity":3,"shadows":true}},{"kind":"light"},{"kind":"light","active":false}]}"##);
        let l = &r.ressources.lumieres; assert_eq!(l.len(), 2); proche(l[0].position, [-1.0, 0.0, 0.0]); proche(l[0].direction, [1.0, 0.0, 0.0]); assert_eq!((l[0].couleur, l[0].portee, l[0].genre), ([3.0, 0.0, 0.0], 15.0, 5.0)); assert_eq!((l[1].couleur, l[1].portee, l[1].genre), ([2.0; 3], 12.0, 0.0));
    }
    #[test] fn deux_murs_pareils_partagent_forme_et_matiere() {
        let (_, r) = charge(r##"{"objects":[{"kind":"cube","scale":[4,2,1],"mesh":{"tile":2,"emission":2}},{"kind":"cube","scale":[-4,2,-1],"mesh":{"tile":2,"emission":2}},{"kind":"cube","scale":[4,3,1],"mesh":{"tile":2}},{"kind":"cube","scale":[-1,1,1]}]}"##);
        assert_eq!(r.ressources.maillages.iter().map(|m| m.options).collect::<Vec<_>>(), [0, 0, crate::pont::DOUBLE_FACE]); assert_eq!(r.ressources.matieres.len(), 1); assert_eq!(r.ressources.matieres[0].lumiere_emise, [2.0; 3]);
    }
    #[test] fn modele_place_avec_son_image() {
        let tmp = Dossier::nouveau(); let dir = tmp.0.canonicalize().unwrap(); let mut bin = vec![]; for x in [0.0f32, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0] { bin.extend(x.to_le_bytes()); } bin.extend(b"\x89PNG\r\n\x1a\n"); fs::write(dir.join("m.bin"), &bin).unwrap();
        fs::write(dir.join("m.gltf"), r#"{"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0,1]}],"nodes":[{"mesh":0,"translation":[0,3,0]},{"mesh":0,"scale":[-1,1,1]}],
            "meshes":[{"primitives":[{"attributes":{"POSITION":0,"TEXCOORD_0":1},"material":0}]}],"materials":[{"doubleSided":false,"alphaMode":"MASK","alphaCutoff":0.3,"pbrMetallicRoughness":{"baseColorTexture":{"index":0},"metallicFactor":0}}],
            "textures":[{"source":0}],"images":[{"bufferView":2,"mimeType":"image/png"}],"buffers":[{"uri":"m.bin","byteLength":68}],"bufferViews":[{"buffer":0,"byteLength":36},{"buffer":0,"byteOffset":36,"byteLength":24},{"buffer":0,"byteOffset":60,"byteLength":8}],
            "accessors":[{"bufferView":0,"componentType":5126,"count":3,"type":"VEC3","min":[0,0,0],"max":[1,1,0]},{"bufferView":1,"componentType":5126,"count":3,"type":"VEC2"}]}"#).unwrap();
        let doc = r##"{"objects":[{"kind":"model","model":"m.gltf","position":[10,0,0],"scale":[2,2,2]},{"kind":"model","model":"m.gltf","mesh":{"tint":"#000"}}]}"##; let mut s = Scene::new(); let r = charger(&json::lire(doc).unwrap(), &dir, &mut s).unwrap();
        assert!(r.avertissements.is_empty(), "{:?}", r.avertissements); assert_eq!((r.objets, r.supports, r.ressources.textures.len(), r.ressources.matieres.len()), (4, 2, 1, 1)); let (v, ids, _) = prepare(&mut s); assert_eq!(ids.len(), 4);
        proche(applique(&v[1].monde, [0.0; 3]), [10.0, 6.0, 0.0]); assert_eq!((v[1].matiere, v[4].couleur[0]), (1, 0)); assert_eq!(r.ressources.maillages.iter().map(|m| m.options).collect::<Vec<_>>(), [0, 1, 3]); assert_eq!((r.ressources.matieres[0].couleur, r.ressources.matieres[0].seuil), (0, 0.3));
    }
}
