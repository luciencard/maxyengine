//! Formes de base : mêmes dimensions, mêmes découpes et mêmes coordonnées d'image que `geometryFor` dans l'éditeur (renderer/sc3d-core.js).
//! uv : (0, 0) est le coin haut gauche de l'image.
use crate::{maths::normalise, pont::Sommet};
use std::f32::consts::{PI, TAU};
#[derive(Clone, Default)] pub struct Forme { pub sommets: Vec<Sommet>, pub indices: Vec<u32> }
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)] pub enum Genre { Cube, Plan, Sphere, Cylindre, Cone, Capsule, Tore }
impl Genre {
    pub fn nomme(s: &str) -> Option<Self> { Some(match s { "cube" => Genre::Cube, "plane" => Genre::Plan, "sphere" => Genre::Sphere, "cylinder" => Genre::Cylindre, "cone" => Genre::Cone, "capsule" => Genre::Capsule, "torus" => Genre::Tore, _ => return None }) }
    pub fn forme(self) -> Forme { match self { Genre::Cube => cube(), Genre::Plan => plan(), Genre::Sphere => sphere(32, 20), Genre::Cylindre => cylindre(0.5), Genre::Cone => cylindre(0.0), Genre::Capsule => capsule(), Genre::Tore => tore() } }
}
/// L'image se répète tous les `motif` mètres, quelle que soit l'échelle de l'objet : même calcul que `makeTiled`.
pub fn pavee(g: Genre, echelle: [f32; 3], motif: f32) -> Forme {
    let mut f = g.forme(); let [x, y, z] = echelle.map(|v| v.abs().max(0.001) / motif); let rond = (x + z) / 2.0; let tour = (rond * PI).round().max(1.0);
    for s in &mut f.sommets {
        let n = s.normale; let (u, v) = match g {
            Genre::Plan => (x, z), Genre::Cube => if n[1].abs() > 0.5 { (x, z) } else if n[0].abs() > 0.5 { (z, y) } else { (x, y) }, Genre::Tore => (rond * PI * 0.8, rond * PI * 0.3),
            Genre::Cylindre | Genre::Cone => if n[1].abs() > 0.99 { (x, z) } else { (tour, y) }, Genre::Capsule => (tour, y * 2.0), Genre::Sphere => (tour, y * PI / 2.0),
        }; s.uv = [s.uv[0] * u, 1.0 - (1.0 - s.uv[1]) * v];
    } f
}
fn grille(i: &mut Vec<u32>, a: u32, b: u32, c: u32, d: u32) { i.extend([a, b, d, b, c, d]); }
pub fn cube() -> Forme {
    let mut f = Forme::default();
    for (n, u, v) in [([1., 0., 0.], [0., 0., -1.], [0., 1., 0.]), ([-1., 0., 0.], [0., 0., 1.], [0., 1., 0.]), ([0., 1., 0.], [1., 0., 0.], [0., 0., -1.]), ([0., -1., 0.], [1., 0., 0.], [0., 0., 1.]), ([0., 0., 1.], [1., 0., 0.], [0., 1., 0.]), ([0., 0., -1.], [-1., 0., 0.], [0., 1., 0.0f32])] {
        let b = f.sommets.len() as u32; for (a, c) in [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5f32)] { f.sommets.push(Sommet { position: [0, 1, 2].map(|k| n[k] * 0.5 + u[k] * a + v[k] * c), normale: n, uv: [a + 0.5, 0.5 - c] }); } f.indices.extend([0, 1, 2, 0, 2, 3].map(|k| b + k));
    } f
}
/// Un carré tourné vers le haut, visible d'un seul côté.
pub fn plan() -> Forme { Forme { sommets: [(-0.5, 0.5), (0.5, 0.5), (0.5, -0.5), (-0.5, -0.5f32)].map(|(x, z)| Sommet { position: [x, 0.0, z], normale: [0.0, 1.0, 0.0], uv: [x + 0.5, z + 0.5] }).to_vec(), indices: vec![0, 1, 2, 0, 2, 3] } }
/// `tours` x `etages` carreaux : 2 x tours x (etages - 1) triangles.
pub fn sphere(tours: u32, etages: u32) -> Forme {
    let (mut s, mut i) = (Vec::new(), Vec::new());
    for y in 0..=etages { let (sy, cy) = (PI * y as f32 / etages as f32).sin_cos(); for x in 0..=tours { let (sx, cx) = (TAU * x as f32 / tours as f32).sin_cos(); let n = [-cx * sy, cy, sx * sy]; s.push(Sommet { position: n.map(|k| k * 0.5), normale: n, uv: [x as f32 / tours as f32, y as f32 / etages as f32] }); } }
    for y in 0..etages { for x in 0..tours { let a = y * (tours + 1) + x; let b = a + tours + 1; if y > 0 { i.extend([a + 1, a, b + 1]); } if y < etages - 1 { i.extend([a, b, b + 1]); } } }
    Forme { sommets: s, indices: i }
}
/// Rayon du haut 0,5 : cylindre ; 0 : cône.
fn cylindre(haut: f32) -> Forme {
    const N: u32 = 32; let mut f = Forme::default(); let tour = |x: u32| (TAU * x as f32 / N as f32).sin_cos();
    for v in [0.0, 1.0] { let r = haut + v * (0.5 - haut); for x in 0..=N { let (s, c) = tour(x); f.sommets.push(Sommet { position: [r * s, 0.5 - v, r * c], normale: normalise([s, 0.5 - haut, c]), uv: [x as f32 / N as f32, v] }); } }
    for x in 0..N { let (a, b) = (x, x + N + 1); if haut > 0.0 { grille(&mut f.indices, a, b, b + 1, a + 1); } else { f.indices.extend([b, b + 1, a + 1]); } }
    for (signe, r) in [(1.0f32, haut), (-1.0, 0.5)] { if r == 0.0 { continue; } let c = f.sommets.len() as u32; let n = [0.0, signe, 0.0]; f.sommets.push(Sommet { position: [0.0, signe * 0.5, 0.0], normale: n, uv: [0.5; 2] });
        for x in 0..=N { let (s, k) = tour(x); f.sommets.push(Sommet { position: [r * s, signe * 0.5, r * k], normale: n, uv: [k * 0.5 + 0.5, 0.5 - s * 0.5 * signe] }); }
        for x in 1..=N { f.indices.extend(if signe > 0.0 { [c + x, c + x + 1, c] } else { [c + x + 1, c + x, c] }); } } f
}
/// Rayon 0,5, hauteur totale 2.
fn capsule() -> Forme {
    const N: u32 = 20; let profil: Vec<(f32, f32, f32)> = [-1.0f32, 1.0].iter().flat_map(|c| (0..=8).map(move |k| { let a = PI / 16.0 * k as f32 + if *c < 0.0 { -PI / 2.0 } else { 0.0 }; (a.cos().max(0.0), a.sin(), a.sin() * 0.5 + c * 0.5) })).collect(); let m = profil.len() as u32; let mut f = Forme::default();
    for x in 0..=N { let (s, c) = (TAU * x as f32 / N as f32).sin_cos(); for (j, (r, ny, y)) in profil.iter().enumerate() { f.sommets.push(Sommet { position: [0.5 * r * s, *y, 0.5 * r * c], normale: [r * s, *ny, r * c], uv: [x as f32 / N as f32, 1.0 - j as f32 / (m - 1) as f32] }); } }
    for x in 0..N { for j in 0..m - 1 { let a = x * m + j; let b = a + m; if j > 0 { f.indices.extend([a, b, a + 1]); } if j < m - 2 { f.indices.extend([b + 1, a + 1, b]); } } } f
}
fn tore() -> Forme {
    let mut f = Forme::default(); for j in 0..=16 { let (sv, cv) = (TAU * j as f32 / 16.0).sin_cos(); for i in 0..=40 { let (su, cu) = (TAU * i as f32 / 40.0).sin_cos(); f.sommets.push(Sommet { position: [(0.4 + 0.15 * cv) * cu, (0.4 + 0.15 * cv) * su, 0.15 * sv], normale: [cv * cu, cv * su, sv], uv: [i as f32 / 40.0, 1.0 - j as f32 / 16.0] }); } }
    for j in 1..=16 { for i in 1..=40 { let (a, b) = (41 * j + i - 1, 41 * (j - 1) + i - 1); grille(&mut f.indices, a, b, b + 1, a + 1); } } f
}
#[cfg(test)]
mod tests {
    use super::*; use crate::maths::*;
    const TOUTES: [Genre; 7] = [Genre::Cube, Genre::Plan, Genre::Sphere, Genre::Cylindre, Genre::Cone, Genre::Capsule, Genre::Tore];
    #[test] fn les_faces_regardent_comme_leurs_normales() { for g in TOUTES { let f = g.forme(); for t in f.indices.chunks(3) { let s = [0, 1, 2].map(|k| f.sommets[t[k] as usize]); let m = |x: V3, y: V3| add(x, mul(y, -1.0)); let n = cross(m(s[1].position, s[0].position), m(s[2].position, s[0].position)); assert!(dot(n, n) > 0.0, "{g:?} : triangle plat"); assert!(dot(n, add(s[0].normale, add(s[1].normale, s[2].normale))) > 0.0, "{g:?}"); } } }
    #[test] fn dimensions_de_l_editeur() { for (g, d) in TOUTES.iter().zip([[1.0, 1.0, 1.0], [1.0, 0.0, 1.0], [1.0; 3], [1.0; 3], [1.0; 3], [1.0, 2.0, 1.0], [1.1, 1.1, 0.3f32]]) { let f = g.forme(); for k in 0..3 { let v = f.sommets.iter().map(|s| s.position[k]); let h = v.clone().fold(f32::MIN, f32::max) - v.fold(f32::MAX, f32::min); assert!((h - d[k]).abs() < 0.02, "{g:?} axe {k} : {h}"); } for s in &f.sommets { assert!((dot(s.normale, s.normale) - 1.0).abs() < 1e-4); assert!(s.uv.iter().all(|x| (-1e-5..=1.00001).contains(x))); } } }
    #[test] fn nombre_de_triangles() { assert_eq!(cube().indices.len(), 36); assert_eq!(sphere(100, 101).indices.len() / 3, 20000); }
    #[test] fn un_mur_de_huit_metres_a_quatre_motifs_de_deux_metres() {
        let f = pavee(Genre::Cube, [8.0, 3.0, -0.5], 2.0); let large = |n: V3| { let u: Vec<[f32; 2]> = f.sommets.iter().filter(|s| s.normale == n).map(|s| s.uv).collect(); [0, 1].map(|k| u.iter().map(|x| x[k]).fold(f32::MIN, f32::max) - u.iter().map(|x| x[k]).fold(f32::MAX, f32::min)) };
        assert_eq!(large([0.0, 0.0, 1.0]), [4.0, 1.5]); assert_eq!(large([1.0, 0.0, 0.0]), [0.25, 1.5]); assert_eq!(large([0.0, 1.0, 0.0]), [4.0, 0.25]);
    }
}
