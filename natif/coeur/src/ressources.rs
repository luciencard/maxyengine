//! Ce que la scène demande au rendu avant la première image : maillages, images, matières. Chaque chose n'est déclarée qu'une fois.
//! Les numéros donnés ici sont ceux que rendront `mxr_maillage`, `mxr_texture` et `mxr_matiere`, appelés dans le même ordre.
use crate::{formes::{self, Forme, Genre}, gltf::{self, Alpha, Repetition}, maths::*, pont::*, scene::{Matiere, Scene}};
use std::{collections::{BTreeMap, HashMap}, path::{Path, PathBuf}, sync::Arc};

pub struct Maillage { pub forme: Forme, pub options: u32 }
/// Contenu d'un fichier PNG ou JPEG, pas encore décodé.
pub struct Texture { pub nom: String, pub octets: Arc<Vec<u8>>, pub options: u32 }
/// Une partie d'un modèle importé, placée par rapport au modèle.
#[derive(Clone)] pub struct Piece { pub position: V3, pub rotation: [f32; 4], pub echelle: V3, pub maillage: u32, pub matiere: Matiere }
#[derive(Default)]
pub struct Ressources {
    pub maillages: Vec<Maillage>, pub textures: Vec<Texture>, /// La première porte le numéro 1.
    pub matieres: Vec<Images>, pub ciel: Option<Vec<u8>>, pub lumieres: Vec<Lampe>,
    formes: HashMap<(Genre, [u32; 4], bool), u32>, fichiers: HashMap<(PathBuf, u32), i32>, modeles: HashMap<(PathBuf, bool), Result<Vec<Piece>, String>>,
}
pub type Bilan = BTreeMap<String, usize>;
fn note(b: &mut Bilan, quoi: &str) { *b.entry(quoi.to_owned()).or_default() += 1; }

impl Ressources {
    fn maillage(&mut self, scene: &mut Scene, forme: Forme, options: u32) -> u32 { let n = scene.forme(&forme.sommets); assert_eq!(n as usize, self.maillages.len(), "les maillages d'un projet se déclarent tous ici"); self.maillages.push(Maillage { forme, options }); n }
    /// motif : taille d'un motif en mètres, 0 si l'image couvre l'objet. miroir : l'échelle retourne l'objet, ses faces aussi.
    pub fn forme(&mut self, scene: &mut Scene, g: Genre, echelle: V3, motif: f32, miroir: bool) -> u32 {
        let cle = (g, if motif > 0.0 { [echelle[0].abs().to_bits(), echelle[1].abs().to_bits(), echelle[2].abs().to_bits(), motif.to_bits()] } else { [0; 4] }, miroir); if let Some(n) = self.formes.get(&cle) { return *n; }
        let n = self.maillage(scene, if motif > 0.0 { formes::pavee(g, echelle, motif) } else { g.forme() }, if miroir { DOUBLE_FACE } else { 0 }); self.formes.insert(cle, n); n
    }
    /// Image du projet. -1 si elle ne peut pas être lue : la raison est notée.
    pub fn image(&mut self, chemin: &Path, options: u32, bilan: &mut Bilan) -> i32 {
        let cle = (chemin.to_owned(), options); if let Some(n) = self.fichiers.get(&cle) { return *n; }
        let n = match std::fs::read(chemin) { Ok(o) if connue(&o) => self.texture(chemin.display().to_string(), Arc::new(o), options), Ok(_) => { note(bilan, "images d'un autre format que PNG ou JPEG"); -1 } Err(_) => { note(bilan, "images absentes"); -1 } }; self.fichiers.insert(cle, n); n
    }
    fn texture(&mut self, nom: String, octets: Arc<Vec<u8>>, options: u32) -> i32 { self.textures.push(Texture { nom, octets, options }); self.textures.len() as i32 - 1 }
    /// Numéro de la matière ; 0 si elle n'a rien de particulier.
    pub fn matiere(&mut self, m: Images) -> u32 { if m == Images::default() { return 0; } if let Some(i) = self.matieres.iter().position(|x| *x == m) { return i as u32 + 1; } self.matieres.push(m); self.matieres.len() as u32 }
    pub fn modele(&mut self, scene: &mut Scene, chemin: &Path, miroir: bool, bilan: &mut Bilan) -> Result<Vec<Piece>, String> {
        let cle = (chemin.to_owned(), miroir); if let Some(m) = self.modeles.get(&cle) { return m.clone(); }
        let r = match gltf::ouvrir(chemin) { Ok(m) => Ok(self.range_modele(scene, chemin, m, miroir, bilan)), Err(e) => { for (k, n) in e.non_pris_en_charge { *bilan.entry(format!("modèle.{k}")).or_default() += n; } Err(e.message) } }; self.modeles.insert(cle, r.clone()); r
    }
    fn range_modele(&mut self, scene: &mut Scene, chemin: &Path, m: gltf::Modele, miroir: bool, bilan: &mut Bilan) -> Vec<Piece> {
        for (k, n) in &m.non_pris_en_charge { *bilan.entry(format!("modèle.{k}")).or_default() += n; }
        let images: Vec<Arc<Vec<u8>>> = m.images.into_iter().map(|i| Arc::new(i.octets)).collect(); let mut faites: HashMap<(usize, u32), i32> = HashMap::new(); let mut matieres = vec![];
        for q in &m.matieres {
            let mut pose: Option<([f32; 4], [f32; 2])> = None; let mut carte = |t: &Option<gltf::Texture>, srgb: u32, res: &mut Ressources, bilan: &mut Bilan| -> i32 {
                let Some(t) = t else { return -1 }; if t.coordonnees != 0 { return -1; } if !connue(&images[t.image]) { note(bilan, "modèle.images d'un autre format que PNG ou JPEG"); return -1; }
                let (s, c) = t.rotation.sin_cos(); let ici = ([c * t.echelle[0], -s * t.echelle[1], s * t.echelle[0], c * t.echelle[1]], t.decalage); if pose.is_some_and(|p| p != ici) { note(bilan, "modèle.images d'une matière placées différemment"); } pose.get_or_insert(ici);
                let mode = |r: Repetition, miroir: u32, bord: u32| match r { Repetition::Repeter => 0, Repetition::Miroir => miroir, Repetition::Bord => bord }; let options = srgb | mode(t.repetition[0], MIROIR_U, BORD_U) | mode(t.repetition[1], MIROIR_V, BORD_V);
                *faites.entry((t.image, options)).or_insert_with(|| res.texture(format!("{} (image {})", chemin.display(), t.image), images[t.image].clone(), options))
            };
            let couleur = carte(&q.carte_couleur, SRGB, self, bilan); let relief = carte(&q.relief, 0, self, bilan); let mr = carte(&q.metal_rugosite, 0, self, bilan); let occlusion = carte(&q.occlusion, 0, self, bilan); let emission = carte(&q.carte_emission, SRGB, self, bilan); let (uv, decalage) = pose.unwrap_or(([1.0, 0.0, 0.0, 1.0], [0.0; 2]));
            let mut maillage = if q.double_face { DOUBLE_FACE } else { 0 }; if q.alpha != Alpha::Opaque { maillage |= MASQUE; } if q.alpha == Alpha::Melange { note(bilan, "modèle.transparence (découpée au lieu d'être mélangée)"); }
            let n = self.matiere(Images { couleur, relief, rugosite: mr, metal: mr, occlusion, emission, options: if q.double_face { DOUBLE_FACE } else { 0 } | if q.sans_eclairage { SANS_ECLAIRAGE } else { 0 }, seuil: match q.alpha { Alpha::Opaque => 0.0, Alpha::Masque => q.seuil, Alpha::Melange => 0.5 },
                lumiere_emise: q.emission, force_relief: if relief < 0 { 1.0 } else { q.force_relief }, uv, decalage, force_occlusion: if occlusion < 0 { 1.0 } else { q.force_occlusion }, reserve: 0.0 });
            matieres.push((Matiere { couleur: [q.couleur[0], q.couleur[1], q.couleur[2]], alpha: q.couleur[3], rugosite: q.rugosite, metal: q.metal, numero: n }, maillage));
        }
        let formes: Vec<Forme> = m.morceaux.iter().map(|p| Forme { sommets: p.sommets.iter().map(|s| Sommet { position: s.position, normale: s.normale, uv: s.uv0 }).collect(), indices: p.indices.clone() }).collect(); let mut faits: HashMap<(usize, bool), u32> = HashMap::new(); let mut pieces = vec![];
        for p in &m.poses {
            let (matiere, options) = matieres[m.morceaux[p.morceau].matiere]; let retourne = (determinant(&p.monde) < 0.0) != miroir;
            if let Some((position, rotation, echelle)) = decompose(&p.monde) {
                let maillage = *faits.entry((p.morceau, retourne)).or_insert_with(|| self.maillage(scene, formes[p.morceau].clone(), options | if retourne { DOUBLE_FACE } else { 0 })); pieces.push(Piece { position, rotation, echelle, maillage, matiere });
            } else {      // pose penchée : la transformation est appliquée aux sommets
                let (a, b, c) = ([p.monde[0], p.monde[1], p.monde[2]], [p.monde[4], p.monde[5], p.monde[6]], [p.monde[8], p.monde[9], p.monde[10]]); let signe = if determinant(&p.monde) < 0.0 { -1.0 } else { 1.0 }; let mut f = formes[p.morceau].clone();
                for s in &mut f.sommets { s.position = applique(&p.monde, s.position); s.normale = normalise(mul([dot(cross(b, c), s.normale), dot(cross(c, a), s.normale), dot(cross(a, b), s.normale)], signe)); } if signe < 0.0 { for t in f.indices.chunks_exact_mut(3) { t.swap(1, 2); } }
                let maillage = self.maillage(scene, f, options | if miroir { DOUBLE_FACE } else { 0 }); pieces.push(Piece { position: [0.0; 3], rotation: [0.0, 0.0, 0.0, 1.0], echelle: [1.0; 3], maillage, matiere });
            }
        }
        pieces
    }
}
fn connue(o: &[u8]) -> bool { o.starts_with(&[0xff, 0xd8, 0xff]) || o.starts_with(b"\x89PNG\r\n\x1a\n") }
