//! Une petite équipe de fils qui restent prêts : on leur donne un travail découpé en morceaux, et `executer` rend la main quand tout est fini.
use std::sync::atomic::{AtomicUsize, Ordering::*};
use std::sync::{Arc, Condvar, Mutex};
use std::thread::JoinHandle;

type Travail = *const (dyn Fn(usize) + Sync);
#[derive(Clone, Copy)] struct Envoi(Travail);
// Sûr : `executer` n'en sort pas avant que tous les fils aient fini, donc la fonction pointée vit assez longtemps, et elle est `Sync`.
unsafe impl Send for Envoi {}
struct Etat { tour: u64, travail: Option<Envoi>, morceaux: usize, actifs: usize, fin: bool }
struct Commun { etat: Mutex<Etat>, debut: Condvar, fini: Condvar, suivant: AtomicUsize, panique: AtomicUsize }
pub struct Equipe { commun: Arc<Commun>, fils: Vec<JoinHandle<()>> }

impl Equipe {
    /// `fils` compte aussi celui qui appelle : 1 = tout se fait sur place.
    pub fn new(fils: usize) -> Self {
        let commun = Arc::new(Commun { etat: Mutex::new(Etat { tour: 0, travail: None, morceaux: 0, actifs: 0, fin: false }), debut: Condvar::new(), fini: Condvar::new(), suivant: AtomicUsize::new(0), panique: AtomicUsize::new(0) });
        let fils = (1..fils.max(1)).map(|_| { let c = commun.clone(); std::thread::spawn(move || {
            let mut vu = 0;
            loop {
                let (envoi, n) = { let mut e = c.etat.lock().unwrap(); while !e.fin && e.tour == vu { e = c.debut.wait(e).unwrap(); } if e.fin { return; } vu = e.tour; (e.travail.unwrap(), e.morceaux) };
                let f = unsafe { &*envoi.0 };
                if std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| loop { let i = c.suivant.fetch_add(1, Relaxed); if i >= n { break; } f(i); })).is_err() { c.panique.store(1, Relaxed); }
                let mut e = c.etat.lock().unwrap(); e.actifs -= 1; if e.actifs == 0 { c.fini.notify_one(); }
            }
        }) }).collect();
        Equipe { commun, fils }
    }
    pub fn taille(&self) -> usize { self.fils.len() + 1 }
    /// Appelle `f(0)`, `f(1)`, … `f(morceaux - 1)`, chacun une seule fois, dans un ordre quelconque.
    pub fn executer(&mut self, morceaux: usize, f: &(dyn Fn(usize) + Sync)) {
        if self.fils.is_empty() || morceaux <= 1 { for i in 0..morceaux { f(i); } return; }
        let c = &*self.commun; c.suivant.store(0, Relaxed);
        // Attend les autres fils même si `f` panique ici : ils utilisent encore `f`
        struct Attente<'a>(&'a Commun);
        impl Drop for Attente<'_> { fn drop(&mut self) { let mut e = self.0.etat.lock().unwrap(); while e.actifs > 0 { e = self.0.fini.wait(e).unwrap(); } e.travail = None; } }
        { let mut e = c.etat.lock().unwrap(); e.travail = Some(Envoi(unsafe { std::mem::transmute::<*const (dyn Fn(usize) + Sync + '_), Travail>(f) })); e.morceaux = morceaux; e.actifs = self.fils.len(); e.tour += 1; } c.debut.notify_all();
        { let _attente = Attente(c); loop { let i = c.suivant.fetch_add(1, Relaxed); if i >= morceaux { break; } f(i); } }
        if c.panique.swap(0, Relaxed) != 0 { panic!("un fil de l'équipe a paniqué"); }
    }
}
impl Drop for Equipe { fn drop(&mut self) { self.commun.etat.lock().unwrap().fin = true; self.commun.debut.notify_all(); for f in self.fils.drain(..) { let _ = f.join(); } } }

/// Un tableau que plusieurs fils remplissent chacun à des endroits différents.
pub struct Partage<T>(*mut T, usize);
unsafe impl<T: Send> Sync for Partage<T> {}
impl<T> Partage<T> {
    pub fn new(t: &mut [T]) -> Self { Partage(t.as_mut_ptr(), t.len()) }
    /// # Safety
    /// `p` doit pointer `n` cases accessibles en écriture pendant toute la vie de l'objet.
    pub unsafe fn brut(p: *mut T, n: usize) -> Self { Partage(p, n) }
    /// # Safety
    /// Deux fils ne doivent jamais demander la même case en même temps.
    #[allow(clippy::mut_from_ref)] #[inline(always)] pub unsafe fn case(&self, i: usize) -> &mut T { debug_assert!(i < self.1); &mut *self.0.add(i) }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn chaque_morceau_une_seule_fois() {
        let mut e = Equipe::new(8);
        for n in [0, 1, 2, 7, 100, 1000] { for _ in 0..200 { let c: Vec<AtomicUsize> = (0..n).map(|_| AtomicUsize::new(0)).collect(); e.executer(n, &|i| { c[i].fetch_add(1, Relaxed); }); assert!(c.iter().all(|x| x.load(Relaxed) == 1)); } }
    }
    #[test] fn une_panique_remonte_et_l_equipe_reste_utilisable() {
        let mut e = Equipe::new(4);
        assert!(std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| e.executer(64, &|i| if i == 33 { panic!("exprès") }))).is_err());
        let s = AtomicUsize::new(0); e.executer(10, &|i| { s.fetch_add(i, Relaxed); }); assert_eq!(s.load(Relaxed), 45);
    }
}
