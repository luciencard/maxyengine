//! La scène : chaque donnée dans son propre tableau, pour que le processeur lise à la suite. Un parent est toujours créé avant ses enfants.
use crate::equipe::{Equipe, Partage};
use crate::maths::*;
use crate::pont::*;

pub const RACINE: u32 = u32::MAX;
const MORCEAU: usize = 2048;
#[derive(Clone, Copy, Debug, PartialEq)] pub struct Matiere { pub couleur: V3, pub alpha: f32, pub rugosite: f32, pub metal: f32, /// Numéro donné par `mxr_matiere`, 0 = sans image.
    pub numero: u32 }
impl Matiere { pub const fn unie(couleur: V3, rugosite: f32, metal: f32) -> Self { Matiere { couleur, alpha: 1.0, rugosite, metal, numero: 0 } } }
#[derive(Default)] struct Tri { camera: Vec<Vec<u32>>, ombre: Vec<Vec<u32>> }

pub struct Scene {
    pub positions: Vec<V3>, pub rotations: Vec<[f32; 4]>, pub echelles: Vec<V3>,
    parents: Vec<u32>, enfants: Vec<u32>, maillages: Vec<u32>, matieres: Vec<Matiere>, visibles: Vec<bool>,
    mondes: Vec<M34>, spheres: Vec<[f32; 4]>, sales: Vec<bool>, a_ecrire: Vec<u8>, formes: Vec<[f32; 4]>, bas: Vec<u64>, tris: Vec<Tri>,
}
impl Default for Scene { fn default() -> Self { Self::new() } }
impl Scene {
    pub fn new() -> Self { Scene { positions: vec![], rotations: vec![], echelles: vec![], parents: vec![], enfants: vec![], maillages: vec![], matieres: vec![], visibles: vec![], mondes: vec![], spheres: vec![], sales: vec![], a_ecrire: vec![], formes: vec![], bas: vec![], tris: vec![] } }
    pub fn len(&self) -> usize { self.positions.len() }
    pub fn is_empty(&self) -> bool { self.positions.is_empty() }
    /// Déclare un maillage. Les numéros se suivent, comme ceux de `mxr_maillage`.
    pub fn forme(&mut self, s: &[Sommet]) -> u32 {
        let (mut bas, mut haut) = ([f32::MAX; 3], [f32::MIN; 3]); for p in s { for k in 0..3 { bas[k] = bas[k].min(p.position[k]); haut[k] = haut[k].max(p.position[k]); } }
        let c = [0, 1, 2].map(|k| (bas[k] + haut[k]) * 0.5); let r = s.iter().map(|p| { let e = add(p.position, mul(c, -1.0)); dot(e, e) }).fold(0.0, f32::max).sqrt(); self.formes.push([c[0], c[1], c[2], r]); self.bas.push(0); self.formes.len() as u32 - 1
    }
    /// Adresse donnée par `mxr_bas` : nécessaire à l'éclairage par rayons.
    pub fn rayons(&mut self, forme: u32, bas: u64) { self.bas[forme as usize] = bas; self.a_ecrire.fill(IMAGES_EN_VOL); }
    pub fn ajoute(&mut self, parent: u32, position: V3, rotation: [f32; 4], echelle: V3, maillage: u32, matiere: Matiere) -> u32 {
        let id = self.len() as u32; assert!(parent == RACINE || parent < id, "le parent doit exister avant l'enfant"); assert!((maillage as usize) < self.formes.len(), "maillage inconnu");
        self.positions.push(position); self.rotations.push(rotation); self.echelles.push(echelle); self.parents.push(parent); self.maillages.push(maillage); self.matieres.push(matiere); self.visibles.push(true);
        self.mondes.push(IDENTITE); self.spheres.push([0.0; 4]); self.sales.push(true); self.a_ecrire.push(0); if parent != RACINE { self.enfants.push(id); } id
    }
    pub fn place(&mut self, id: u32, p: V3) { self.positions[id as usize] = p; self.sales[id as usize] = true; }
    pub fn tourne(&mut self, id: u32, q: [f32; 4]) { self.rotations[id as usize] = q; self.sales[id as usize] = true; }
    pub fn matiere(&mut self, id: u32, m: Matiere) { self.matieres[id as usize] = m; self.a_ecrire[id as usize] = IMAGES_EN_VOL; }
    pub fn montre(&mut self, id: u32, oui: bool) { self.visibles[id as usize] = oui; self.a_ecrire[id as usize] = IMAGES_EN_VOL; }
    pub fn monde(&self, id: u32) -> &M34 { &self.mondes[id as usize] }
    /// Tourne tous les objets, sur tous les fils : le cas « tout bouge » des mesures.
    pub fn tourne_tous(&mut self, eq: &mut Equipe, de: usize, f: &(dyn Fn(usize) -> [f32; 4] + Sync)) {
        let n = self.len(); let (r, s) = (Partage::new(&mut self.rotations), Partage::new(&mut self.sales));
        eq.executer(n.div_ceil(MORCEAU), &|m| for i in (m * MORCEAU).max(de)..((m + 1) * MORCEAU).min(n) { unsafe { *r.case(i) = f(i); *s.case(i) = true; } });
    }

    /// Met les matrices à jour, écrit ce qui a changé et liste ce qui se voit.
    /// # Safety
    /// `t.instances` (et `t.rayons` s'il n'est pas nul) doit avoir au moins `len()` cases et `t.visibles` deux fois plus. Ce sont les tableaux prêtés par `mxr_commencer`.
    pub unsafe fn prepare(&mut self, eq: &mut Equipe, camera: &[Plan], ombre: &[Plan], t: &Tampons, lots: &mut Vec<Lot>) {
        let n = self.len(); let nm = self.formes.len(); let morceaux = n.div_ceil(MORCEAU); lots.clear();
        if self.tris.len() < morceaux { self.tris.resize_with(morceaux, Tri::default); }
        for x in &mut self.tris { x.camera.resize_with(nm, Vec::new); x.ombre.resize_with(nm, Vec::new); }
        // 1. Objets sans parent, en parallèle
        {
            let (mo, sp, ae) = (Partage::new(&mut self.mondes), Partage::new(&mut self.spheres), Partage::new(&mut self.a_ecrire)); let (pa, sa, po, ro, ec, ma, fo) = (&self.parents, &self.sales, &self.positions, &self.rotations, &self.echelles, &self.maillages, &self.formes);
            eq.executer(morceaux, &|m| for i in m * MORCEAU..((m + 1) * MORCEAU).min(n) { if sa[i] && pa[i] == RACINE { let w = compose(po[i], ro[i], ec[i]); *mo.case(i) = w; *sp.case(i) = sphere(&w, fo[ma[i] as usize]); *ae.case(i) = IMAGES_EN_VOL; } });
        }
        // 2. Enfants, dans l'ordre : le parent est toujours déjà calculé
        for &e in &self.enfants { let (i, p) = (e as usize, self.parents[e as usize] as usize); if self.sales[i] || self.sales[p] { let w = produit(&self.mondes[p], &compose(self.positions[i], self.rotations[i], self.echelles[i])); self.mondes[i] = w; self.spheres[i] = sphere(&w, self.formes[self.maillages[i] as usize]); self.a_ecrire[i] = IMAGES_EN_VOL; self.sales[i] = true; } }
        // 3. Écriture directe dans la mémoire de la carte, et tri de ce qui se voit
        {
            let (tr, ae, sa, sortie) = (Partage::new(&mut self.tris), Partage::new(&mut self.a_ecrire), Partage::new(&mut self.sales), Partage::brut(t.instances, n)); let rayons = (!t.rayons.is_null()).then(|| Partage::brut(t.rayons, n)); let bas = &self.bas; let (mo, sp, mt, ma, vi) = (&self.mondes, &self.spheres, &self.matieres, &self.maillages, &self.visibles);
            eq.executer(morceaux, &|m| {
                let x = tr.case(m); for l in x.camera.iter_mut().chain(&mut x.ombre) { l.clear(); }
                for i in m * MORCEAU..((m + 1) * MORCEAU).min(n) {
                    let reste = ae.case(i); if *reste > 0 { let q = mt[i]; *sortie.case(i) = Instance { monde: mo[i], couleur: [unorm16(q.couleur[0]), unorm16(q.couleur[1]), unorm16(q.couleur[2]), unorm16(q.alpha)], rugo_metal: rugo_metal(q.rugosite, q.metal), matiere: q.numero };
                        if let Some(r) = &rayons { let k = ma[i]; *r.case(i) = Rayon { monde: mo[i], numero_masque: i as u32 | (vi[i] as u32 * 255) << 24, maillage_options: k | 1 << 24, bas: bas[k as usize] }; } *reste -= 1; } *sa.case(i) = false;
                    if vi[i] { let k = ma[i] as usize; if dans(camera, sp[i]) { x.camera[k].push(i as u32); } if dans(ombre, sp[i]) { x.ombre[k].push(i as u32); } }
                }
            });
        }
        // 4. Un seul dessin par maillage et par passe
        let mut fin = 0usize;
        for passe in 0..2 { for k in 0..nm { let debut = fin; for x in &self.tris[..morceaux] { let l = if passe == 0 { &x.camera[k] } else { &x.ombre[k] }; std::ptr::copy_nonoverlapping(l.as_ptr(), t.visibles.add(fin), l.len()); fin += l.len(); } if fin > debut { lots.push(Lot { maillage: k as u32, premier: debut as u32, nombre: (fin - debut) as u32, passe: passe as u32 }); } } }
    }
}
#[inline(always)] fn sphere(m: &M34, f: [f32; 4]) -> [f32; 4] { let c = applique(m, [f[0], f[1], f[2]]); [c[0], c[1], c[2], f[3] * etirement(m)] }

#[cfg(test)]
mod tests {
    use super::*; use crate::formes;
    const GRIS: Matiere = Matiere::unie([0.5; 3], 0.8, 0.0);
    const Q: [f32; 4] = [0.0, 0.0, 0.0, 1.0];
    struct Faux { i: Vec<Instance>, v: Vec<u32> }
    impl Faux { fn new(n: usize) -> Self { Faux { i: vec![Instance { monde: [f32::NAN; 12], couleur: [0; 4], rugo_metal: 0, matiere: 0 }; n], v: vec![0; 2 * n] } } fn t(&mut self) -> Tampons { Tampons { instances: self.i.as_mut_ptr(), visibles: self.v.as_mut_ptr(), rayons: std::ptr::null_mut(), lumieres: std::ptr::null_mut(), image: 0, fermer: 0 } } }
    fn tout() -> [Plan; 1] { [[0.0, 0.0, 0.0, 1.0]] }
    fn camera() -> Camera { Camera { position: [0.0, 18.0, 46.0], rotation: quaternion([-20.0, 0.0, 0.0]), fov: 60.0, aspect: 16.0 / 9.0, pres: 0.1, loin: 1000.0 } }
    fn grille(n: usize) -> Scene { let mut s = Scene::new(); let c = s.forme(&formes::cube().sommets); let b = s.forme(&formes::sphere(8, 6).sommets); for i in 0..n { s.ajoute(RACINE, [(i % 97) as f32 * 3.0 - 140.0, (i % 5) as f32, (i / 97) as f32 * -3.0 + 60.0], quaternion([i as f32, 0.0, 3.0 * i as f32]), [1.0, 1.0 + (i % 3) as f32, 1.0], if i % 4 == 0 { b } else { c }, GRIS); } s }
    #[test] fn un_enfant_suit_son_parent() {
        let mut s = Scene::new(); let c = s.forme(&formes::cube().sommets); let a = s.ajoute(RACINE, [10.0, 0.0, 0.0], Q, [2.0; 3], c, GRIS); let b = s.ajoute(a, [1.0, 0.0, 0.0], Q, [1.0; 3], c, GRIS); let d = s.ajoute(b, [0.0, 1.0, 0.0], Q, [1.0; 3], c, GRIS);
        let (mut f, mut e, mut l) = (Faux::new(3), Equipe::new(4), vec![]); unsafe { s.prepare(&mut e, &tout(), &tout(), &f.t(), &mut l) }; let p = |s: &Scene, i| applique(s.monde(i), [0.0; 3]); assert_eq!((p(&s, b), p(&s, d)), ([12.0, 0.0, 0.0], [12.0, 2.0, 0.0]));
        s.place(a, [0.0, 5.0, 0.0]); unsafe { s.prepare(&mut e, &tout(), &tout(), &f.t(), &mut l) }; assert_eq!((p(&s, b), p(&s, d)), ([2.0, 5.0, 0.0], [2.0, 7.0, 0.0])); assert_eq!(f.i[2].monde, *s.monde(d));
    }
    #[test] fn seul_ce_qui_change_est_reecrit_dans_les_deux_images_en_vol() {
        let mut s = grille(5000); let (mut a, mut b, mut e, mut l) = (Faux::new(5000), Faux::new(5000), Equipe::new(4), vec![]);
        unsafe { s.prepare(&mut e, &tout(), &tout(), &a.t(), &mut l); s.prepare(&mut e, &tout(), &tout(), &b.t(), &mut l); } assert_eq!(a.i, b.i);
        for x in a.i.iter_mut().chain(&mut b.i) { x.couleur = [9; 4]; } s.place(4321, [1.0, 2.0, 3.0]);
        for f in [&mut a, &mut b] { unsafe { s.prepare(&mut e, &tout(), &tout(), &f.t(), &mut l) }; let ecrits: Vec<usize> = (0..5000).filter(|&i| f.i[i].couleur != [9; 4]).collect(); assert_eq!(ecrits, [4321]); assert_eq!(f.i[4321].monde[3], 1.0); }
        a.i[4321].couleur = [9; 4]; unsafe { s.prepare(&mut e, &tout(), &tout(), &a.t(), &mut l) }; assert_eq!(a.i[4321].couleur, [9; 4]);
    }
    #[test] fn le_tri_ne_perd_aucun_objet_visible_et_ne_depend_pas_du_nombre_de_fils() {
        let cam = camera(); let lum = lumiere(&cam, [-0.6, -1.0, -0.4], 100.0, 2048); let mut ref_: Option<(Vec<Lot>, Vec<u32>)> = None;
        for fils in [1, 3, 8] {
            let mut s = grille(20000); let (mut f, mut e, mut l) = (Faux::new(20000), Equipe::new(fils), vec![]); unsafe { s.prepare(&mut e, &cam.plans(), &lum.plans, &f.t(), &mut l) };
            let fin = l.iter().map(|x| x.premier + x.nombre).max().unwrap() as usize; let vus: std::collections::HashSet<u32> = l.iter().filter(|x| x.passe == 0).flat_map(|x| f.v[x.premier as usize..(x.premier + x.nombre) as usize].to_vec()).collect();
            for i in 0..20000u32 { let centre = applique(s.monde(i), [0.0; 3]); if dans(&cam.plans(), [centre[0], centre[1], centre[2], 0.0]) { assert!(vus.contains(&i)); } }
            assert!(vus.len() > 1000 && vus.len() < 19000, "{}", vus.len()); for x in &l { for &i in &f.v[x.premier as usize..(x.premier + x.nombre) as usize] { assert_eq!(s.maillages[i as usize], x.maillage); } }
            f.v.truncate(fin); match &ref_ { None => ref_ = Some((l, f.v)), Some(r) => { assert_eq!(r.0, l); assert_eq!(r.1, f.v); } }
        }
    }
    #[test] fn les_rayons_suivent_les_objets() {
        let mut s = grille(3000); s.rayons(0, 77); s.rayons(1, 88); let vide = Rayon { monde: [0.0; 12], numero_masque: 9, maillage_options: 9, bas: 9 }; let (mut f, mut e, mut l, mut r) = (Faux::new(3000), Equipe::new(4), vec![], vec![vide; 3000]); let mut t = f.t(); t.rayons = r.as_mut_ptr();
        unsafe { s.prepare(&mut e, &tout(), &tout(), &t, &mut l); s.prepare(&mut e, &tout(), &tout(), &t, &mut l) }; assert_eq!((r[4].bas, r[5].bas, r[5].numero_masque), (88, 77, 5 | 255 << 24)); assert_eq!(r[2999].monde, *s.monde(2999));
        r.fill(vide); s.montre(12, false); unsafe { s.prepare(&mut e, &tout(), &tout(), &t, &mut l) }; assert_eq!(r[12].numero_masque, 12); assert_eq!(r[13], vide);
    }
    #[test] fn un_objet_cache_ne_se_dessine_pas() { let mut s = grille(3); s.montre(1, false); let (mut f, mut e, mut l) = (Faux::new(3), Equipe::new(1), vec![]); unsafe { s.prepare(&mut e, &tout(), &tout(), &f.t(), &mut l) }; assert_eq!(l.iter().filter(|x| x.passe == 0).map(|x| x.nombre).sum::<u32>(), 2); }
    #[test] #[should_panic(expected = "le parent doit exister")] fn parent_inconnu_refuse() { let mut s = Scene::new(); let c = s.forme(&formes::cube().sommets); s.ajoute(7, [0.0; 3], Q, [1.0; 3], c, GRIS); }
}
