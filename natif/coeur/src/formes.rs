//! Formes de base, mêmes dimensions que dans l'éditeur (cube de 1 m, sphère de 1 m de diamètre).
use crate::pont::Sommet;
pub struct Forme { pub sommets: Vec<Sommet>, pub indices: Vec<u32> }
pub fn cube() -> Forme {
    let (mut s, mut i) = (Vec::new(), Vec::new());
    for (n, u, v) in [([1., 0., 0.], [0., 0., -1.], [0., 1., 0.]), ([-1., 0., 0.], [0., 0., 1.], [0., 1., 0.]), ([0., 1., 0.], [1., 0., 0.], [0., 0., -1.]), ([0., -1., 0.], [1., 0., 0.], [0., 0., 1.]), ([0., 0., 1.], [1., 0., 0.], [0., 1., 0.]), ([0., 0., -1.], [-1., 0., 0.], [0., 1., 0.0f32])] {
        let b = s.len() as u32; for (a, c) in [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5f32)] { s.push(Sommet { position: [0, 1, 2].map(|k| n[k] * 0.5 + u[k] * a + v[k] * c), normale: n }); } i.extend([0, 1, 2, 0, 2, 3].map(|k| b + k));
    }
    Forme { sommets: s, indices: i }
}
/// `tours` x `etages` carreaux : 2 x tours x (etages - 1) triangles.
pub fn sphere(tours: u32, etages: u32) -> Forme {
    let (mut s, mut i) = (Vec::new(), Vec::new());
    for y in 0..=etages { let (sy, cy) = (std::f32::consts::PI * y as f32 / etages as f32).sin_cos(); for x in 0..=tours { let (sx, cx) = (std::f32::consts::TAU * x as f32 / tours as f32).sin_cos(); let n = [-cx * sy, cy, sx * sy]; s.push(Sommet { position: n.map(|k| k * 0.5), normale: n }); } }
    for y in 0..etages { for x in 0..tours { let a = y * (tours + 1) + x; let b = a + tours + 1; if y > 0 { i.extend([a + 1, a, b + 1]); } if y < etages - 1 { i.extend([a, b, b + 1]); } } }
    Forme { sommets: s, indices: i }
}
#[cfg(test)]
mod tests {
    use super::*; use crate::maths::*;
    #[test] fn les_faces_regardent_vers_l_exterieur() { for f in [cube(), sphere(16, 8)] { for t in f.indices.chunks(3) { let [a, b, c] = [0, 1, 2].map(|k| f.sommets[t[k] as usize].position); let m = |x: V3, y: V3| add(x, mul(y, -1.0)); assert!(dot(cross(m(b, a), m(c, a)), add(a, add(b, c))) > 0.0); } } }
    #[test] fn nombre_de_triangles() { assert_eq!(cube().indices.len(), 36); assert_eq!(sphere(100, 101).indices.len() / 3, 20000); }
}
