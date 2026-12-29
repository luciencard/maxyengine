//! Juste ce qu'il faut de géométrie. Repère de MaxyEngine : Y vers le haut, la caméra regarde vers -Z, angles en degrés (ordre XYZ, comme three.js).
pub type V3 = [f32; 3];
/// Matrice affine 3x4, rangée par lignes.
pub type M34 = [f32; 12];
pub const IDENTITE: M34 = [1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0.];

pub fn dot(a: V3, b: V3) -> f32 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
pub fn cross(a: V3, b: V3) -> V3 { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
pub fn add(a: V3, b: V3) -> V3 { [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }
pub fn mul(a: V3, k: f32) -> V3 { [a[0] * k, a[1] * k, a[2] * k] }
pub fn normalise(a: V3) -> V3 { let l = dot(a, a).sqrt(); if l > 0.0 { mul(a, 1.0 / l) } else { [0.0, 1.0, 0.0] } }

/// Quaternion (x, y, z, w) à partir d'angles en degrés, même ordre que three.js (« XYZ »).
pub fn quaternion(deg: V3) -> [f32; 4] {
    let h = |d: f32| (d.to_radians() * 0.5).sin_cos(); let ((s1, c1), (s2, c2), (s3, c3)) = (h(deg[0]), h(deg[1]), h(deg[2]));
    [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3]
}
/// Position, rotation, échelle -> matrice.
#[inline(always)]
pub fn compose(p: V3, q: [f32; 4], s: V3) -> M34 {
    let [x, y, z, w] = q; let (x2, y2, z2) = (x + x, y + y, z + z);
    let (xx, xy, xz, yy, yz, zz, wx, wy, wz) = (x * x2, x * y2, x * z2, y * y2, y * z2, z * z2, w * x2, w * y2, w * z2);
    [(1.0 - yy - zz) * s[0], (xy - wz) * s[1], (xz + wy) * s[2], p[0], (xy + wz) * s[0], (1.0 - xx - zz) * s[1], (yz - wx) * s[2], p[1], (xz - wy) * s[0], (yz + wx) * s[1], (1.0 - xx - yy) * s[2], p[2]]
}
pub fn produit(a: &M34, b: &M34) -> M34 {
    let mut r = [0.0; 12];
    for l in 0..3 { for c in 0..4 { r[l * 4 + c] = a[l * 4] * b[c] + a[l * 4 + 1] * b[4 + c] + a[l * 4 + 2] * b[8 + c] + if c == 3 { a[l * 4 + 3] } else { 0.0 }; } }
    r
}
pub fn applique(m: &M34, p: V3) -> V3 { [0, 4, 8].map(|l| m[l] * p[0] + m[l + 1] * p[1] + m[l + 2] * p[2] + m[l + 3]) }
pub fn determinant(m: &M34) -> f32 { dot([m[0], m[1], m[2]], cross([m[4], m[5], m[6]], [m[8], m[9], m[10]])) }
/// L'inverse de `compose`. Rien si la matrice est penchée (cisaillement) ou plate : aucun trio position, rotation, échelle ne la redonne.
pub fn decompose(m: &M34) -> Option<(V3, [f32; 4], V3)> {
    let col = |c: usize| [m[c], m[4 + c], m[8 + c]]; let mut e = [0, 1, 2].map(|c| dot(col(c), col(c)).sqrt()); if e.iter().any(|x| *x < 1e-12) { return None; } if determinant(m) < 0.0 { e[0] = -e[0]; }
    let [x, y, z] = [0, 1, 2].map(|c| mul(col(c), 1.0 / e[c])); let (a, b, c) = (x[0], y[1], z[2]); let trace = a + b + c;
    let q = if trace > 0.0 { let s = 0.5 / (trace + 1.0).sqrt(); [(y[2] - z[1]) * s, (z[0] - x[2]) * s, (x[1] - y[0]) * s, 0.25 / s] }
        else if a > b && a > c { let s = 2.0 * (1.0 + a - b - c).sqrt(); [0.25 * s, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s] }
        else if b > c { let s = 2.0 * (1.0 + b - a - c).sqrt(); [(y[0] + x[1]) / s, 0.25 * s, (z[1] + y[2]) / s, (z[0] - x[2]) / s] }
        else { let s = 2.0 * (1.0 + c - a - b).sqrt(); [(z[0] + x[2]) / s, (z[1] + y[2]) / s, 0.25 * s, (x[1] - y[0]) / s] };
    let p = [m[3], m[7], m[11]]; let r = compose(p, q, e); let seuil = 1e-4 * e.iter().fold(0.0f32, |g, x| g.max(x.abs())); (0..12).filter(|i| i % 4 != 3).all(|i| (r[i] - m[i]).abs() <= seuil).then_some((p, q, e))
}
/// Plus grand étirement de la matrice : agrandit les sphères sans jamais les sous-estimer.
#[inline(always)]
pub fn etirement(m: &M34) -> f32 {
    let col = |c: usize| m[c] * m[c] + m[4 + c] * m[4 + c] + m[8 + c] * m[8 + c]; let (a, b, c) = (col(0), col(1), col(2));
    let croise = |i: usize, j: usize| (m[i] * m[j] + m[4 + i] * m[4 + j] + m[8 + i] * m[8 + j]).abs(); let (ab, ac, bc) = (croise(0, 1), croise(0, 2), croise(1, 2));
    // Borne de Gershgorin sur MᵀM : exacte sans cisaillement, prudente avec
    (a + ab + ac).max(b + ab + bc).max(c + ac + bc).sqrt()
}

/// Un plan : a·x + b·y + c·z + d >= 0 du bon côté.
pub type Plan = [f32; 4];
pub fn dans(plans: &[Plan], s: [f32; 4]) -> bool { plans.iter().all(|p| p[0] * s[0] + p[1] * s[1] + p[2] * s[2] + p[3] >= -s[3]) }

#[derive(Clone, Copy, Debug)]
pub struct Camera { pub position: V3, pub rotation: [f32; 4], pub fov: f32, pub aspect: f32, pub pres: f32, pub loin: f32 }
impl Camera {
    fn axes(&self) -> (V3, V3, V3) { let m = compose([0.0; 3], self.rotation, [1.0; 3]); ([m[0], m[4], m[8]], [m[1], m[5], m[9]], [m[2], m[6], m[10]]) }      // droite, haut, arrière
    /// Vue-projection par colonnes pour Vulkan : Y vers le bas, profondeur inversée sans limite lointaine.
    pub fn matrice(&self) -> [f32; 16] {
        let (d, h, a) = self.axes(); let f = 1.0 / (self.fov.to_radians() * 0.5).tan(); let p = self.position; let (tx, ty, tz) = (-dot(d, p), -dot(h, p), -dot(a, p)); let fx = f / self.aspect;
        [d[0] * fx, -h[0] * f, 0.0, -a[0], d[1] * fx, -h[1] * f, 0.0, -a[1], d[2] * fx, -h[2] * f, 0.0, -a[2], tx * fx, -ty * f, self.pres, -tz]
    }
    pub fn plans(&self) -> [Plan; 6] {
        let (d, h, a) = self.axes(); let av = mul(a, -1.0); let ty = (self.fov.to_radians() * 0.5).tan(); let tx = ty * self.aspect;
        let plan = |n: V3| { let n = normalise(n); [n[0], n[1], n[2], -dot(n, self.position)] };
        [plan(add(mul(av, tx), d)), plan(add(mul(av, tx), mul(d, -1.0))), plan(add(mul(av, ty), h)), plan(add(mul(av, ty), mul(h, -1.0))),
         [av[0], av[1], av[2], -dot(av, self.position) - self.pres], [a[0], a[1], a[2], -dot(a, self.position) + self.loin]]
    }
    fn coins(&self, z: f32) -> [V3; 4] { let (d, h, a) = self.axes(); let y = (self.fov.to_radians() * 0.5).tan() * z; let x = y * self.aspect; [(-x, -y), (x, -y), (-x, y), (x, y)].map(|(u, v)| add(add(self.position, mul(a, -z)), add(mul(d, u), mul(h, v)))) }
}

#[derive(Clone, Copy, Debug)]
pub struct Lumiere { pub matrice: [f32; 16], pub plans: [Plan; 6], pub texel: f32 }
/// Ombre du soleil : une boîte orthographique autour de ce que la caméra voit jusqu'à `portee` mètres, calée sur les texels pour que l'ombre ne tremble pas.
pub fn lumiere(cam: &Camera, direction: V3, portee: f32, texels: u32) -> Lumiere {
    let l = normalise(direction); let ref_haut = if l[1].abs() > 0.99 { [0.0, 0.0, 1.0] } else { [0.0, 1.0, 0.0] }; let a = mul(l, -1.0); let d = normalise(cross(ref_haut, a)); let h = cross(a, d);
    let (c1, c2) = (cam.coins(cam.pres), cam.coins(portee)); let mut centre = [0.0; 3]; for c in c1.iter().chain(&c2) { centre = add(centre, mul(*c, 0.125)); }
    let mut r: f32 = 0.0; for c in c1.iter().chain(&c2) { let e = add(*c, mul(centre, -1.0)); r = r.max(dot(e, e).sqrt()); } let r = (r * 16.0).ceil() / 16.0; let texel = 2.0 * r / texels as f32;
    let cale = |v: f32| (v / texel).round() * texel; let (cx, cy, cz) = (cale(dot(centre, d)), cale(dot(centre, h)), dot(centre, a)); let recul = r + 200.0; let prof = recul + r;       // 200 m derrière : les objets hors champ projettent aussi leur ombre
    let k = 1.0 / r; let kz = -1.0 / prof;
    let matrice = [d[0] * k, -h[0] * k, a[0] * kz, 0.0, d[1] * k, -h[1] * k, a[1] * kz, 0.0, d[2] * k, -h[2] * k, a[2] * kz, 0.0, -cx * k, cy * k, (cz + recul) / prof, 1.0];
    let n = |v: V3, w: f32| [v[0], v[1], v[2], w];
    Lumiere { matrice, plans: [n(d, r - cx), n(mul(d, -1.0), r + cx), n(h, r - cy), n(mul(h, -1.0), r + cy), n(a, r - cz), n(mul(a, -1.0), recul + cz)], texel }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn proj(m: &[f32; 16], p: V3) -> [f32; 4] { [0, 1, 2, 3].map(|l| m[l] * p[0] + m[4 + l] * p[1] + m[8 + l] * p[2] + m[12 + l]) }
    fn proche(a: f32, b: f32, e: f32) { assert!((a - b).abs() <= e, "{a} au lieu de {b}"); }
    fn cam() -> Camera { Camera { position: [3.0, 18.0, 46.0], rotation: quaternion([-20.0, 30.0, 0.0]), fov: 60.0, aspect: 16.0 / 9.0, pres: 0.1, loin: 1000.0 } }
    #[test] fn decomposer_redonne_la_matrice() {
        for (r, e) in [([10.0, 200.0, -35.0], [1.0, 2.0, 3.0]), ([180.0, 0.0, 0.0], [0.01, 0.01, 0.02]), ([0.0, 180.0, 5.0], [-1.0, 1.0, 1.0]), ([90.0, 90.0, 180.0], [5.0, 5.0, -5.0])] {
            let m = compose([1.0, -2.0, 3.0], quaternion(r), e); let (p, q, k) = decompose(&m).unwrap(); let n = compose(p, q, k); for i in 0..12 { assert!((m[i] - n[i]).abs() < 1e-4, "{r:?} {e:?} : {m:?} {n:?}"); }
        }
        assert!(decompose(&produit(&compose([0.0; 3], quaternion([0.0; 3]), [1.0, 3.0, 1.0]), &compose([0.0; 3], quaternion([0.0, 0.0, 30.0]), [1.0; 3]))).is_none()); assert!(decompose(&compose([0.0; 3], quaternion([0.0; 3]), [1.0, 0.0, 1.0])).is_none());
    }
    #[test] fn rotation_comme_three_js() {
        let m = compose([0.0; 3], quaternion([90.0, 0.0, 0.0]), [1.0; 3]); let p = applique(&m, [0.0, 1.0, 0.0]); proche(p[1], 0.0, 1e-6); proche(p[2], 1.0, 1e-6);
        // three.js : new Vector3(1,2,3).applyEuler(new Euler(.3,.7,1.1)), valeurs recalculées par RxRyRz
        let (rx, ry, rz) = (compose([0.0; 3], quaternion([20.0, 0.0, 0.0]), [1.0; 3]), compose([0.0; 3], quaternion([0.0, 40.0, 0.0]), [1.0; 3]), compose([0.0; 3], quaternion([0.0, 0.0, 65.0]), [1.0; 3]));
        let attendu = applique(&produit(&produit(&rx, &ry), &rz), [1.0, 2.0, 3.0]); let vu = applique(&compose([0.0; 3], quaternion([20.0, 40.0, 65.0]), [1.0; 3]), [1.0, 2.0, 3.0]);
        for i in 0..3 { proche(vu[i], attendu[i], 1e-5); }
    }
    #[test] fn projection_et_plans_sont_d_accord() {
        let c = cam(); let (m, pl) = (c.matrice(), c.plans()); let mut dedans = 0;
        for i in 0..20000u32 { let g = |k: u32| ((i.wrapping_mul(2654435761).wrapping_add(k.wrapping_mul(40503077)) >> 7) % 20000) as f32 / 100.0 - 100.0; let p = [g(1), g(2), g(3)]; let q = proj(&m, p);
            let marge = [q[3] - q[0].abs(), q[3] - q[1].abs(), q[3] - 0.1]; if marge.iter().any(|x| x.abs() < 0.01) { continue; }
            let vu = marge.iter().all(|x| *x > 0.0) && q[3] < 1000.0; assert_eq!(vu, dans(&pl, [p[0], p[1], p[2], 0.0]), "{p:?} {q:?}"); dedans += vu as u32; if vu { let z = q[2] / q[3]; assert!(z > 0.0 && z <= 1.0); } }
        assert!(dedans > 200);
    }
    #[test] fn l_ombre_couvre_tout_ce_que_la_camera_voit_jusqu_a_la_portee() {
        let c = cam(); let l = lumiere(&c, [-0.6, -1.0, -0.4], 100.0, 2048);
        for z in [0.1, 10.0, 50.0, 100.0] { for p in c.coins(z) { let q = proj(&l.matrice, p); assert!(q[0].abs() <= 1.01 && q[1].abs() <= 1.01 && (0.0..=1.0).contains(&q[2]), "{z} {q:?}"); assert!(dans(&l.plans, [p[0], p[1], p[2], 0.2])); } }
        // Plus loin dans le sens de la lumière = plus profond
        let p = c.coins(20.0)[0]; assert!(proj(&l.matrice, add(p, [-0.6, -1.0, -0.4]))[2] > proj(&l.matrice, p)[2]);
    }
    #[test] fn l_ombre_ne_tremble_pas_quand_la_camera_glisse() {
        let mut c = cam(); let a = lumiere(&c, [-0.6, -1.0, -0.4], 100.0, 2048); c.position[0] += 0.37; let b = lumiere(&c, [-0.6, -1.0, -0.4], 100.0, 2048);
        for k in [12, 13] { let pas = (a.matrice[k] - b.matrice[k]) * 1024.0; proche(pas, pas.round(), 0.02); }
    }
    #[test] fn etirement_jamais_sous_estime() {
        let m = produit(&compose([1.0; 3], quaternion([10.0, 50.0, 5.0]), [3.0, 1.0, 0.2]), &compose([0.0; 3], quaternion([40.0, 20.0, 70.0]), [1.0, 2.0, 1.0])); let k = etirement(&m);
        for i in 0..500 { let t = i as f32; let v = normalise([t.sin(), (t * 1.7).cos(), (t * 0.3).sin()]); let w = add(applique(&m, v), mul(applique(&m, [0.0; 3]), -1.0)); assert!(dot(w, w).sqrt() <= k * 1.0001); }
        proche(etirement(&compose([0.0; 3], quaternion([10.0, 50.0, 5.0]), [3.0, 1.0, 0.2])), 3.0, 1e-4);
    }
}
