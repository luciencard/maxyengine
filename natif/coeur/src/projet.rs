//! Ouverture en lecture seule de la scène de départ d'un projet 3D.
use crate::{json::{self, Valeur}, maths::*, scene::{Matiere, Scene, RACINE}};
use std::{collections::{BTreeMap, HashMap}, fs, io, path::Path};

/// Numéros déjà déclarés par Scene::forme dans la scène de destination.
pub struct Formes { pub cube: u32, pub sphere: u32 }
#[derive(Debug)]
pub struct Soleil { pub direction: V3, pub couleur: V3, pub intensite: f32, pub ombres: bool }
#[derive(Debug)]
pub struct Rapport {
    /// Objets géométriques ajoutés, même inactifs. Les supports invisibles de la hiérarchie sont comptés à part.
    pub objets: usize, pub supports: usize, pub camera: Camera, pub soleil: Soleil, pub ambiance: f32,
    pub ciel_haut: V3, pub ciel_bas: V3,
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

fn fichier(racine: &Path, nom: &str) -> Result<Valeur, Erreur> {
    // Même sous Unix, refuser les chemins Windows absolus, UNC et les remontées avec une barre inversée.
    let relatif = nom.replace('\\', "/");
    if relatif.starts_with('/') || relatif.contains(':') || relatif.split('/').any(|s| s == "..") {
        return Err(invalide(format!("chemin hors du projet : {nom}")));
    }
    let contexte = |e: io::Error| io::Error::new(e.kind(), format!("{nom} : {e}"));
    let chemin = racine.join(relatif).canonicalize().map_err(contexte)?;
    if !chemin.starts_with(racine) { return Err(invalide(format!("lien hors du projet : {nom}"))); }
    let octets = fs::read(chemin).map_err(contexte)?;
    json::lire_octets(&octets).map_err(|e| invalide(format!("{nom} : {e}")))
}

/// Ajoute les objets à la scène. Les fichiers et les transformations sont validés avant le premier ajout.
pub fn ouvrir(dossier: &Path, scene: &mut Scene, formes: &Formes) -> Result<Rapport, Erreur> {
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
    charger(&doc, scene, formes).map_err(|e| invalide(format!("{nom} : {e}")))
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
        ciel_haut: [0.0; 3], ciel_bas: [0.0; 3], non_pris_en_charge: BTreeMap::new(), avertissements: vec![] };
    r.ciel_haut = couleur(env.champ("skyTop"), 0x5d9fe8, &mut r);
    r.ciel_bas = couleur(env.champ("skyBottom"), 0xdcecfb, &mut r);
    r.soleil.couleur = couleur(sun.champ("color"), 0xfff6e5, &mut r);
    if present(doc.champ("worldScript")) { r.note("scripts"); }
    if present(env.champ("nature").champ("realistic")) { r.note("nature"); }
    if present(env.champ("fog").champ("enabled")) { r.note("brouillard"); }
    if present(env.champ("post").champ("enabled")) { r.note("post-traitement"); }
    if present(env.champ("hdri")) { r.note("ciel HDRI"); }
    if present(env.champ("physics")) || nombre(env.champ("gravity")).is_some_and(|g| g != 9.81) { r.note("réglages physiques"); }
    r.autres(doc, "scène", &["format","version","type","objects","environment","worldScript"]);
    r.autres(env, "environnement", &["sun","ambient","skyTop","skyBottom","fog","gravity","physics","nature","post","hdri","hdriIntensity","hdriRotation","hdriBlur","hdriSun"]);
    r.autres(sun, "soleil", &["color","intensity","direction","shadows"]);
    Ok(r)
}

fn matiere(m: &Valeur, r: &mut Rapport) -> Matiere {
    if ["texture","normalMap","roughnessMap","metalnessMap","aoMap"].iter().any(|k| present(m.champ(k))) { r.note("matières à textures"); }
    if nombre(m.champ("opacity")).is_some_and(|x| x > 0.0 && x < 1.0) { r.note("transparence"); }
    if nombre(m.champ("emission")).unwrap_or(0.0) > 0.0 { r.note("émission"); }
    if ["castShadow","receiveShadow"].iter().any(|k| m.champ(k) == &Valeur::Booleen(false)) { r.note("ombres par objet"); }
    r.autres(m, "matière", &["color","roughness","metalness","texture","normalMap","roughnessMap","metalnessMap","aoMap","tile","relief","opacity","emission","emissionColor","castShadow","receiveShadow"]);
    Matiere { couleur: couleur(m.champ("color"), 0xc9ccd4, r), metal: nombre(m.champ("metalness")).unwrap_or(0.0),
        rugosite: nombre(m.champ("roughness")).unwrap_or(if present(m.champ("roughnessMap")) { 1.0 } else { 0.75 }) }
}

struct Objet<'a> {
    def: &'a Valeur, genre: &'a str, parent: Option<usize>, actif: bool, maillage: Option<u32>,
    position: V3, rotation: [f32; 4], echelle: V3, matiere: Matiere,
}
fn objet<'a>(d: &'a Valeur, formes: &Formes, r: &mut Rapport) -> Result<Objet<'a>, Erreur> {
    let genre = d.champ("kind").texte().ok_or_else(|| invalide("type d'objet absent"))?;
    let maillage = match genre {
        "cube" | "plane" => Some(formes.cube),
        "sphere" => Some(formes.sphere),
        "cylinder" | "cone" | "capsule" => { r.note(&format!("{genre} remplacé par un cube")); Some(formes.cube) }
        "empty" | "camera" => None,
        "model" => { r.note("modèles importés"); None }
        "light" => { r.note("lumières locales"); None }
        "terrain" | "tree" | "water" | "rock" => { r.note(&format!("nature.{genre}")); None }
        _ => { r.note(&format!("objet.{genre}")); None }
    };
    if present(d.champ("script")) { r.note("scripts"); }
    if present(d.champ("collider")) { r.note("collisions"); }
    if present(d.champ("rigidbody").champ("enabled")) { r.note("corps physiques"); }
    r.autres(d, "objet", &["id","name","kind","parent","active","position","rotation","scale","mesh","camera","script","collider","rigidbody","model","light","terrain","tree","water","rock","particles"]);
    r.autres(d.champ("camera"), "caméra", &["main","fov"]);
    Ok(Objet { def: d, genre, parent: None, actif: d.champ("active") != &Valeur::Booleen(false), maillage,
        position: vecteur(d, "position", [0.0; 3])?, rotation: quaternion(vecteur(d, "rotation", [0.0; 3])?),
        echelle: vecteur(d, "scale", if genre == "plane" { [10.0, 1.0, 10.0] } else { [1.0; 3] })?,
        matiere: matiere(d.champ("mesh"), r) })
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

fn camera(objets: &[Objet], r: &mut Rapport) {
    let mut choix = None;
    for (i, o) in objets.iter().enumerate().filter(|(_, o)| o.genre == "camera") {
        if choix.is_some() { r.note("caméras supplémentaires"); }
        let principale = o.def.champ("camera").champ("main") == &Valeur::Booleen(true);
        if choix.is_none() || (principale && matches!(choix, Some((_, false)))) { choix = Some((i, principale)); }
    }
    let Some((i, _)) = choix else { return };
    let o = &objets[i];
    let mut position = o.position; let mut rotation = o.rotation; let mut parent = o.parent;
    while let Some(j) = parent {
        let p = &objets[j];
        position = applique(&compose(p.position, p.rotation, p.echelle), position);
        // Produit des quaternions parent × enfant, sans introduire l'échelle dans la rotation.
        let [x,y,z,w] = p.rotation; let [a,b,c,d] = rotation;
        rotation = [w*a+x*d+y*c-z*b, w*b+y*d+z*a-x*c, w*c+z*d+x*b-y*a, w*d-x*a-y*b-z*c];
        parent = p.parent;
    }
    r.camera.position = position; r.camera.rotation = rotation;
    r.camera.fov = nombre(o.def.champ("camera").champ("fov")).filter(|v| *v != 0.0).unwrap_or(60.0);
}

fn charger(doc: &Valeur, scene: &mut Scene, formes: &Formes) -> Result<Rapport, Erreur> {
    if !matches!(doc.champ("type"), Valeur::Null) && doc.champ("type").texte() != Some("3d") { return Err(invalide("scène 3D attendue")); }
    let Valeur::Tableau(defs) = doc.champ("objects") else { return Err(invalide("tableau objects attendu")); };
    let mut r = environnement(doc)?;
    let mut objets = Vec::with_capacity(defs.len());
    for (i, d) in defs.iter().enumerate() {
        objets.push(objet(d, formes, &mut r).map_err(|e| invalide(format!("objet {} : {e}", i + 1)))?);
    }
    let ordre = hierarchie(&mut objets, &mut r);
    camera(&objets, &mut r);
    // Garder les groupes qui portent des formes, même si le groupe lui-même n'est pas dessiné.
    let mut porte = vec![false; objets.len()];
    for &i in ordre.iter().rev() {
        let o = &objets[i];
        if porte[i] || o.maillage.is_some() {
            if let Some(p) = o.parent { porte[p] = true; }
        }
    }
    let mut numeros = vec![RACINE; objets.len()];
    for i in ordre {
        let mut parent = RACINE;
        if let Some(p) = objets[i].parent {
            parent = numeros[p]; objets[i].actif &= objets[p].actif;
        }
        let o = &objets[i];
        if !porte[i] && o.genre == "empty" { r.note("objets vides sans géométrie descendante"); }
        let (mut position, mut rotation, mut echelle) = (o.position, o.rotation, o.echelle);
        // Un plan parent ne doit pas aplatir ses enfants. Seul son cube reçoit l'épaisseur.
        if porte[i] && (o.maillage.is_none() || o.genre == "plane") {
            parent = scene.ajoute(parent, position, rotation, echelle, formes.cube, o.matiere);
            scene.montre(parent, false); numeros[i] = parent; r.supports += 1;
            position = [0.0; 3]; rotation = quaternion([0.0; 3]); echelle = [1.0; 3];
        }
        if let Some(m) = o.maillage {
            if o.genre == "plane" { echelle[1] *= 0.001; }
            let id = scene.ajoute(parent, position, rotation, echelle, m, o.matiere);
            if numeros[i] == RACINE { numeros[i] = id; }
            scene.montre(id, o.actif && nombre(o.def.champ("mesh").champ("opacity")) != Some(0.0));
            r.objets += 1;
        }
    }
    Ok(r)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{equipe::Equipe, formes, pont::{Instance, Lot, Tampons, rugo_metal}};

    fn nouvelle() -> (Scene, Formes) {
        let mut s = Scene::new();
        let sphere = s.forme(&formes::sphere(8, 6).sommets); let cube = s.forme(&formes::cube().sommets);
        (s, Formes { cube, sphere })
    }
    fn charge(texte: &str) -> (Scene, Rapport) {
        let (mut s, f) = nouvelle();
        let r = charger(&json::lire(texte).unwrap(), &mut s, &f).unwrap();
        assert_eq!(s.len(), r.objets + r.supports);
        (s, r)
    }
    fn prepare(s: &mut Scene) -> (Vec<Instance>, Vec<u32>, Vec<Lot>) {
        let mut instances = vec![Instance { monde: IDENTITE, couleur: [0.0; 3], rugo_metal: 0 }; s.len()];
        let mut visibles = vec![0; 2 * s.len()]; let mut lots = Vec::new();
        let t = Tampons { instances: instances.as_mut_ptr(), visibles: visibles.as_mut_ptr(), rayons: std::ptr::null_mut(), image: 0, fermer: 0 };
        // Les deux tableaux gardent leurs adresses et ont une et deux cases par objet.
        unsafe { s.prepare(&mut Equipe::new(1), &[], &[], &t, &mut lots); }
        lots.retain(|l| l.passe == 0);
        visibles.truncate(lots.iter().map(|l| l.nombre as usize).sum());
        (instances, visibles, lots)
    }
    fn proche(a: V3, b: V3) { for i in 0..3 { assert!((a[i] - b[i]).abs() < 1e-5, "{a:?} au lieu de {b:?}"); } }

    #[test] fn valeurs_par_defaut_et_couleurs_lineaires() {
        let (mut s, r) = charge(r##"{"objects":[{"kind":"cube"},{"kind":"plane"},{"kind":"sphere","mesh":{"color":"#0a80ff","roughness":0,"metalness":"0.5"}}]}"##);
        assert_eq!((r.objets, r.supports, r.ambiance), (3, 0, 0.55));
        assert!(r.non_pris_en_charge.is_empty() && r.avertissements.is_empty());
        assert_eq!((r.camera.position, r.camera.fov), ([0.0, 4.0, 9.0], 60.0));
        assert_eq!((r.soleil.intensite, r.soleil.ombres), (1.6, true));
        proche(r.soleil.direction, normalise([-0.6, -1.0, -0.4]));
        proche(r.soleil.couleur, [1.0, 0.921582, 0.783538]);
        assert_eq!(s.echelles, [[1.0; 3], [10.0, 0.001, 10.0], [1.0; 3]]);
        let (v, ids, lots) = prepare(&mut s);
        assert_eq!(ids, [2, 0, 1]); assert_eq!(lots[0].maillage, 0);
        proche(v[0].couleur, [0.584078, 0.603827, 0.658375]); proche(v[2].couleur, [0.003035, 0.215861, 1.0]);
        assert_eq!(v[0].rugo_metal, rugo_metal(0.75, 0.0)); assert_eq!(v[2].rugo_metal, rugo_metal(0.0, 0.5));
    }
    #[test] fn parents_apres_les_enfants_et_camera_monde() {
        let (mut s, r) = charge(r#"{"objects":[
            {"kind":"camera","camera":{"main":false,"fov":40}},
            {"kind":"sphere","parent":"sol","position":[1,2,0]},
            {"kind":"camera","parent":"sol","position":[1,2,0],"rotation":[30,0,0],"camera":{"main":true,"fov":"72"}},
            {"kind":"plane","id":"sol","parent":"g","scale":[2,3,4],"position":[1,0,0]},
            {"kind":"empty","id":"g","position":[10,0,0],"rotation":[0,90,0]}]}"#);
        assert_eq!((r.objets, r.supports, r.camera.fov), (2, 2, 72.0));
        proche(r.camera.position, [10.0, 6.0, -3.0]);
        proche(applique(&compose([0.0; 3], r.camera.rotation, [1.0; 3]), [0.0, 0.0, -1.0]), [-0.8660254, 0.5, 0.0]);
        let (v, ids, _) = prepare(&mut s);
        assert_eq!(ids, [3, 2]); proche(applique(&v[3].monde, [0.0; 3]), r.camera.position);
        s.place(0, [1.0, 0.0, 0.0]); prepare(&mut s);
        proche(applique(s.monde(3), [0.0; 3]), [1.0, 6.0, -3.0]);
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
        assert_eq!((r.objets, r.supports), (3, 1));
        let (v, ids, _) = prepare(&mut s); assert_eq!(ids, [2]); assert_eq!(v[2].rugo_metal, rugo_metal(1.0, 0.0));
        assert_eq!(r.non_pris_en_charge["scripts"], 2);
        for cle in ["modèles importés","cylinder remplacé par un cube","cone remplacé par un cube","capsule remplacé par un cube",
            "matières à textures","collisions","corps physiques","nature","nature.tree","post-traitement","lumières locales","objet.torus","objet.inconnu","objet.nouveau"] {
            assert_eq!(r.non_pris_en_charge[cle], 1, "{cle}");
        }
    }
    #[test] fn une_erreur_ne_laisse_pas_de_demi_scene() {
        let (mut s, f) = nouvelle();
        for texte in [r#"{"type":"2d","objects":[]}"#, "{}", r#"{"objects":[{"kind":"cube"},{"kind":"sphere","position":[1,2,1e99]}]}"#] {
            assert!(charger(&json::lire(texte).unwrap(), &mut s, &f).is_err());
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
        let (mut s, f) = nouvelle(); let r = ouvrir(dir, &mut s, &f).unwrap();
        assert_eq!((r.objets, r.ambiance, r.soleil.intensite, r.soleil.ombres), (1, 0.0, 0.0, false));
        assert_eq!(r.soleil.direction, [0.0, -1.0, 0.0]); proche(r.soleil.couleur, [1.0, 0.246201, 0.0]);
        assert_eq!((r.camera.position, r.camera.fov), ([0.0, 2.0, 5.0], 60.0));
        assert_eq!(fs::read_to_string(&projet).unwrap(), cfg); assert_eq!(fs::read_to_string(&scene).unwrap(), doc);
        fs::write(&projet, r#"{"type":"3d"}"#).unwrap();
        fs::write(dir.join("scenes/Main.scene"), "{\n?").unwrap();
        let erreur = ouvrir(dir, &mut s, &f).unwrap_err().to_string();
        assert!(erreur.contains("Main.scene") && erreur.contains("ligne 2, colonne 1"), "{erreur}");
        assert_eq!(s.len(), 1);
    }
    #[test] fn chemins_hors_projet_refuses() {
        let tmp = Dossier::nouveau(); let dir = tmp.0.join("jeu"); fs::create_dir(&dir).unwrap();
        fs::write(tmp.0.join("dehors.scene"), r#"{"objects":[]}"#).unwrap();
        let (mut s, f) = nouvelle();
        for p in ["../dehors.scene", r"scenes\\..\\..\\dehors.scene", "/tmp/test.scene", r"C:\\test.scene", "D:test.scene", r"\\\\serveur\\partage\\test.scene"] {
            fs::write(dir.join("project.maxycode"), format!(r#"{{"type":"3d","mainScene":"{p}"}}"#)).unwrap();
            let erreur = ouvrir(&dir, &mut s, &f).unwrap_err();
            assert!(erreur.to_string().contains("hors du projet"), "{p} : {erreur}");
        }
        #[cfg(unix)] {
            std::os::unix::fs::symlink("../dehors.scene", dir.join("lien.scene")).unwrap();
            assert!(fichier(&dir.canonicalize().unwrap(), "lien.scene").unwrap_err().to_string().contains("hors du projet"));
        }
    }
    #[test] fn projets_fournis_avec_le_moteur() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tools/packs/projets");
        for (nom, objets, modeles, fov) in [("salon", 24, 12, 62.0), ("ruelle", 8, 23, 58.0), ("canyon", 2, 39, 58.0)] {
            let (mut s, f) = nouvelle();
            let r = ouvrir(&base.join(nom).join("fichiers"), &mut s, &f).unwrap();
            assert_eq!((r.objets, r.non_pris_en_charge["modèles importés"], r.camera.fov), (objets, modeles, fov), "{nom}");
            assert!(r.avertissements.is_empty(), "{nom} : {:?}", r.avertissements);
            assert!(!prepare(&mut s).1.is_empty());
        }
    }
}
