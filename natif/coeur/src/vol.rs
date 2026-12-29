//! Caméra libre de l'aperçu : clic maintenu pour regarder, flèches ou touches W A S D (à leur place sur le clavier) pour avancer.
use crate::maths::*;
#[repr(C)] #[derive(Clone, Copy, Default)] struct Point { x: i32, y: i32 }
#[link(name = "user32")]
extern "system" { fn GetAsyncKeyState(k: i32) -> i16; fn GetCursorPos(p: *mut Point) -> i32; fn GetForegroundWindow() -> isize; fn GetWindowThreadProcessId(f: isize, p: *mut u32) -> u32; fn MapVirtualKeyW(code: u32, sens: u32) -> u32; }

pub struct Vol { position: V3, lacet: f32, tangage: f32, souris: Option<Point> }
/// Tourner la tête (lacet) puis la lever (tangage).
fn rotation(lacet: f32, tangage: f32) -> [f32; 4] { let ((sy, cy), (sx, cx)) = ((lacet * 0.5).sin_cos(), (tangage * 0.5).sin_cos()); [cy * sx, sy * cx, -sy * sx, cy * cx] }
impl Vol {
    pub fn new(c: &Camera) -> Vol { let m = compose([0.0; 3], c.rotation, [1.0; 3]); Vol { position: c.position, lacet: m[2].atan2(m[10]), tangage: (-m[6]).clamp(-1.0, 1.0).asin(), souris: None } }
    pub fn avance(&mut self, dt: f32) {
        let mut a_nous = 0; unsafe { GetWindowThreadProcessId(GetForegroundWindow(), &mut a_nous) }; if a_nous != std::process::id() { self.souris = None; return; }
        let bas = |k: i32| unsafe { GetAsyncKeyState(k) } < 0; let place = |code: u32| bas(unsafe { MapVirtualKeyW(code, 1) } as i32);
        let mut p = Point::default(); unsafe { GetCursorPos(&mut p) };
        if bas(1) || bas(2) { if let Some(v) = self.souris { self.lacet -= (p.x - v.x) as f32 * 0.0035; self.tangage = (self.tangage - (p.y - v.y) as f32 * 0.0035).clamp(-1.55, 1.55); } self.souris = Some(p); } else { self.souris = None; }
        let sens = |plus: bool, moins: bool| plus as i32 as f32 - moins as i32 as f32;
        let (av, cote, haut) = (sens(bas(0x26) || place(0x11), bas(0x28) || place(0x1f)), sens(bas(0x27) || place(0x20), bas(0x25) || place(0x1e)), sens(bas(0x20), bas(0x11)));
        self.bouge(av, cote, haut, dt.min(0.1) * if bas(0x10) { 12.0 } else { 3.0 });
    }
    fn bouge(&mut self, av: f32, cote: f32, haut: f32, pas: f32) {
        let ((sy, cy), (sx, cx)) = (self.lacet.sin_cos(), self.tangage.sin_cos()); let p = &mut self.position;
        p[0] += (-sy * cx * av + cy * cote) * pas; p[1] += (sx * av + haut) * pas; p[2] += (-cy * cx * av - sy * cote) * pas;
    }
    pub fn camera(&self, c: &Camera) -> Camera { Camera { position: self.position, rotation: rotation(self.lacet, self.tangage), ..*c } }
}
#[cfg(test)] mod tests {
    use super::*;
    fn cam(r: V3) -> Camera { Camera { position: [1.0, 2.0, 3.0], rotation: quaternion(r), fov: 60.0, aspect: 1.0, pres: 0.1, loin: 100.0 } }
    #[test] fn part_de_la_vue_du_projet() {
        for r in [[0.0, 0.0, 0.0], [-20.0, 0.0, 0.0], [0.0, 75.0, 0.0], [0.0, -160.0, 0.0]] { let c = cam(r); let v = Vol::new(&c).camera(&c); let (a, b) = (compose([0.0; 3], c.rotation, [1.0; 3]), compose([0.0; 3], v.rotation, [1.0; 3])); for i in 0..12 { assert!((a[i] - b[i]).abs() < 1e-5, "{r:?} {a:?} {b:?}"); } }
    }
    #[test] fn avance_la_ou_on_regarde() {
        for r in [[-20.0, 0.0, 0.0], [0.0, 75.0, 0.0]] { let c = cam(r); let m = compose([0.0; 3], c.rotation, [1.0; 3]); let mut v = Vol::new(&c); v.bouge(1.0, 0.0, 0.0, 2.0); let p = v.camera(&c).position; for (i, k) in [2, 6, 10].into_iter().enumerate() { assert!((p[i] - (c.position[i] - 2.0 * m[k])).abs() < 1e-5); }
            let mut v = Vol::new(&c); v.bouge(0.0, 1.0, 0.0, 2.0); let p = v.camera(&c).position; for (i, k) in [0, 4, 8].into_iter().enumerate() { assert!((p[i] - (c.position[i] + 2.0 * m[k])).abs() < 1e-5); } }
    }
}
