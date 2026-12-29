//! Programme d'essai et de mesure du moteur natif.
//!   maxy-natif cubes-2000            les mêmes cubes que `npm run banc -- Cubes-2000-0`
//!   maxy-natif foule-2000            pareil, et chaque cube tourne
//!   maxy-natif spheres-1000          1000 sphères de 20 000 triangles
//!   maxy-natif chemin/du/projet       un projet 3D de MaxyEngine (formes, modèles glTF, images, ciel photo, lumières ; ce qui manque est listé)
//! Options : --images=600 --chauffe=90 --fils=N --taille=1920x1080 --capture=fichier.bmp --synchro --validation --regarder (sans fin, caméra libre dans un projet, Échap pour sortir)
//!           --rayons (éclairage par lancer de rayons) --fixe (la caméra ne bouge pas) --cachee (sans fenêtre visible)
//!           --trajet=N (images pour un tour complet) --arret=N (la caméra s'arrête à cette image du trajet)
//!           --sans-lampes (ignore les lumières locales du projet)
use maxy_coeur::{equipe::Equipe, formes, maths::*, pont::*, projet, ressources, scene::*, vol};
use std::ffi::{c_char, CStr, CString};
use std::time::Instant;

#[repr(C)] struct Rendu { _prive: [u8; 0] }
#[link(name = "maxy_rendu")]
extern "C" {
    fn mxr_version() -> u32;
    fn mxr_creer(c: *const Config) -> *mut Rendu;
    fn mxr_detruire(r: *mut Rendu);
    fn mxr_erreur() -> *const c_char;
    fn mxr_carte(r: *const Rendu) -> *const c_char;
    fn mxr_maillage(r: *mut Rendu, s: *const Sommet, ns: u32, i: *const u32, ni: u32, options: u32) -> i32;
    fn mxr_texture(r: *mut Rendu, o: *const u8, n: u32, options: u32) -> i32;
    fn mxr_matiere(r: *mut Rendu, m: *const Images) -> i32;
    fn mxr_ciel(r: *mut Rendu, o: *const u8, n: u32, s: *mut SoleilPhoto) -> i32;
    fn mxr_commencer(r: *mut Rendu, t: *mut Tampons) -> i32;
    fn mxr_finir(r: *mut Rendu, v: *const Vue, l: *const Lot, n: u32, objets: u32) -> i32;
    fn mxr_bas(r: *const Rendu, maillage: i32) -> u64;
    fn mxr_stats(r: *const Rendu, s: *mut Stats);
    fn mxr_capture(r: *mut Rendu, f: *const c_char) -> i32;
}
fn erreur() -> ! { eprintln!("Erreur du rendu : {}", unsafe { CStr::from_ptr(mxr_erreur()) }.to_string_lossy()); std::process::exit(1) }
fn lineaire(hex: u32) -> V3 { [16, 8, 0].map(|d| { let c = (hex >> d & 255) as f32 / 255.0; if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) } }) }
fn mediane(v: &[f64]) -> f64 { let mut s = v.to_vec(); s.sort_by(f64::total_cmp); if s.is_empty() { 0.0 } else { s[s.len() / 2] } }

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let opt = |n: &str| args.iter().find_map(|a| a.strip_prefix(&format!("--{n}=")).map(str::to_string)); let oui = |n: &str| args.iter().any(|a| a == &format!("--{n}")); let nombre = |n: &str, d: usize| opt(n).and_then(|v| v.parse().ok()).unwrap_or(d);
    let nom = args.iter().find(|a| !a.starts_with("--")).cloned().unwrap_or("cubes-2000".into()); let dossier = std::path::Path::new(&nom).join("project.maxycode").is_file(); let (genre, n) = if dossier { Some(("projet".to_string(), 0)) } else { None }.or_else(|| nom.split_once('-').and_then(|(g, n)| Some((g.to_string(), n.parse::<usize>().ok()?)))).unwrap_or_else(|| { eprintln!("Scène inconnue : {nom}"); std::process::exit(2) });
    let (images, chauffe) = (nombre("images", 600), nombre("chauffe", 90)); let fils = nombre("fils", std::thread::available_parallelism().map_or(4, |x| x.get()).min(8));
    let taille = opt("taille").unwrap_or("1920x1080".into()); let (l, h) = taille.split_once('x').and_then(|(a, b)| Some((a.parse().ok()?, b.parse().ok()?))).unwrap_or((1920u32, 1080u32));

    let mut eq = Equipe::new(fils); let mut sc = Scene::new(); const OMBRE: u32 = 2048; let brun = Matiere::unie(lineaire(0xb08060), 0.8, 0.0); let droit = [0.0, 0.0, 0.0, 1.0];
    let mut maillages: Vec<ressources::Maillage> = vec![]; let mut projet = None;
    if dossier {
        let t0 = Instant::now(); let mut p = projet::ouvrir(std::path::Path::new(&nom), &mut sc).unwrap_or_else(|e| { eprintln!("Projet illisible : {e}"); std::process::exit(1) });
        maillages = std::mem::take(&mut p.ressources.maillages); if oui("sans-lampes") { p.ressources.lumieres.clear(); }
        eprintln!("{} objets dessinés, {} maillages, {} images, {} matières, {} lumières, lus en {:.0} ms. Pas encore pris en charge : {}", p.objets, maillages.len(), p.ressources.textures.len(), p.ressources.matieres.len(), p.ressources.lumieres.len(), t0.elapsed().as_secs_f64() * 1e3, p.non_pris_en_charge.iter().map(|(k, v)| format!("{k} ({v})")).collect::<Vec<_>>().join(", ")); for a in &p.avertissements { eprintln!("Attention : {a}"); } projet = Some(p);
    } else {
        for f in [formes::cube(), if genre == "spheres" { formes::sphere(100, 101) } else { formes::sphere(48, 24) }] { sc.forme(&f.sommets); maillages.push(ressources::Maillage { forme: f, options: 0 }); } let numeros = [0, 1]; sc.ajoute(RACINE, [0.0, -0.5, 0.0], droit, [120.0, 1.0, 120.0], numeros[0], brun); let cote = (n as f64).sqrt().ceil() as usize;
        for i in 0..n { sc.ajoute(RACINE, [((i % cote) as f32 - cote as f32 / 2.0) * 2.2, 0.5, ((i / cote) as f32 - cote as f32 / 2.0) * 2.2], droit, [1.0; 3], numeros[(genre == "spheres") as usize], brun); }
    }
    if unsafe { mxr_version() } != VERSION { eprintln!("maxy_rendu.dll n'a pas la bonne version"); std::process::exit(1) }
    let conf = Config { largeur: l, hauteur: h, max_objets: sc.len().max(1) as u32, max_visibles: 2 * sc.len().max(1) as u32, ombre_taille: OMBRE, synchro: oui("synchro") as u32, validation: oui("validation") as u32, eclairage: oui("rayons") as u32, cachee: oui("cachee") as u32, reserve: 0 };
    let r = unsafe { mxr_creer(&conf) }; if r.is_null() { erreur() }
    let t0 = Instant::now(); for (i, m) in maillages.iter().enumerate() { let f = &m.forme; if unsafe { mxr_maillage(r, f.sommets.as_ptr(), f.sommets.len() as u32, f.indices.as_ptr(), f.indices.len() as u32, m.options) } != i as i32 { erreur() } }
    if oui("rayons") { for k in 0..maillages.len() { let b = unsafe { mxr_bas(r, k as i32) }; if b == 0 { eprintln!("Cette carte ne lance pas de rayons : éclairage simple."); break; } sc.rayons(k as u32, b); } }
    let mut photo = SoleilPhoto::default(); let lampes = projet.as_ref().map_or(vec![], |p| p.ressources.lumieres.clone());
    if let Some(p) = &projet {
        for (i, t) in p.ressources.textures.iter().enumerate() { if unsafe { mxr_texture(r, t.octets.as_ptr(), t.octets.len() as u32, t.options) } != i as i32 { eprintln!("{}", t.nom); erreur() } }
        for (i, m) in p.ressources.matieres.iter().enumerate() { if unsafe { mxr_matiere(r, m) } != i as i32 + 1 { erreur() } }
        if let Some(c) = &p.ressources.ciel { if unsafe { mxr_ciel(r, c.as_ptr(), c.len() as u32, &mut photo) } != 0 { erreur() } } eprintln!("Envoyé à la carte graphique en {:.0} ms", t0.elapsed().as_secs_f64() * 1e3);
    }

    let mut base = Camera { position: [0.0, 18.0, 46.0], rotation: quaternion([-20.0, 0.0, 0.0]), fov: 60.0, aspect: l as f32 / h as f32, pres: 0.1, loin: 1000.0 }; let mut soleil = normalise([-0.6, -1.0, -0.4]); let (mut coul_soleil, mut haut, mut horizon, mut sol) = (mul(lineaire(0xfff6e5), 4.0), lineaire(0x4a86c8), mul(lineaire(0xcfe2f0), 0.9), mul(lineaire(0x6b5a48), 0.6));
    if let Some(p) = &projet { base = Camera { aspect: base.aspect, pres: base.pres, ..p.camera }; soleil = p.soleil.direction; coul_soleil = mul(p.soleil.couleur, p.soleil.intensite * 2.5); haut = p.ciel_haut; horizon = p.ciel_bas; sol = p.ciel_bas; }
    let mut ciel_photo = [0.0; 4]; if let Some((p, f)) = projet.as_ref().and_then(|p| Some((p, p.photo?))) {      // mêmes règles que applyHdri dans l'éditeur
        ciel_photo = [f.force, f.rotation, f.flou * 7.0, 0.0]; let clair = photo.eclat > 60.0 && photo.direction[1] > 0.02; let (s, c) = f.rotation.sin_cos(); let d = photo.direction; let mut force = p.soleil.intensite;
        if f.soleil { force *= if clair { 1.6 } else { 0.12 }; if clair { soleil = [-(d[0] * c + d[2] * s), -d[1], d[0] * s - d[2] * c]; } } coul_soleil = mul(if f.soleil && clair { photo.couleur } else { p.soleil.couleur }, force);
        if oui("details") { eprintln!("SOLEIL {{\"direction\":{soleil:?},\"couleur\":{coul_soleil:?}}}"); }
    }
    let (mut lots, mut t_image, mut t_coeur, mut t_gpu, mut t_attente) = (vec![], vec![], vec![], vec![], vec![]); let mut stats = Stats::default(); let sans_fin = oui("regarder"); let mut dernier = Instant::now(); let mut image = 0usize; let mut vol = if sans_fin && projet.is_some() && !oui("fixe") { Some(vol::Vol::new(&base)) } else { None };
    loop {
        if !sans_fin && image >= images + chauffe { break; }
        let mut t = Tampons { instances: std::ptr::null_mut(), visibles: std::ptr::null_mut(), rayons: std::ptr::null_mut(), lumieres: std::ptr::null_mut(), image: 0, fermer: 0 }; if unsafe { mxr_commencer(r, &mut t) } != 0 { erreur() } if t.fermer != 0 { break; }
        let debut = Instant::now();
        // Même trajet que P.measure dans renderer/maxy-perf.js
        let u = if oui("fixe") { 0.0 } else { image.saturating_sub(chauffe).min(nombre("arret", usize::MAX)) as f32 / nombre("trajet", images) as f32 }; let s = (u * std::f32::consts::TAU).sin(); let y = quaternion([0.0, (s * 0.7).to_degrees(), 0.0]); let q = base.rotation;
        let cam = Camera { position: [base.position[0], base.position[1], base.position[2] - s * 1.2], rotation: [y[3] * q[0] + y[1] * q[2], y[3] * q[1] + y[1] * q[3], y[3] * q[2] - y[1] * q[0], y[3] * q[3] - y[1] * q[1]], ..base }; let cam = if let Some(v) = &mut vol { v.avance(dernier.elapsed().as_secs_f32()); v.camera(&base) } else { cam };
        if genre == "foule" { let a = image as f32; sc.tourne_tous(&mut eq, 1, &|i| quaternion([0.0, a + i as f32, 0.0])); }
        let lum = lumiere(&cam, soleil, 100.0, OMBRE); unsafe { sc.prepare(&mut eq, &cam.plans(), &lum.plans, &t, &mut lots) };
        let c4 = |c: V3, k: f32| [c[0] * k, c[1] * k, c[2] * k, 0.0];
        let vue = Vue { vue_projection: cam.matrice(), lumiere_projection: lum.matrice, camera: [cam.position[0], cam.position[1], cam.position[2], 1.0], soleil_direction: [soleil[0], soleil[1], soleil[2], lum.texel], soleil_couleur: c4(coul_soleil, 1.0), ciel_haut: c4(haut, 1.0), ciel_horizon: c4(horizon, 1.0), sol_couleur: c4(sol, 1.0), ciel_photo, nombres: [lampes.len() as u32, 0, 0, 0] }; unsafe { std::ptr::copy_nonoverlapping(lampes.as_ptr(), t.lumieres, lampes.len()) };
        let coeur = debut.elapsed().as_secs_f64() * 1e3;
        if !sans_fin && image + 1 == images + chauffe { if let Some(f) = opt("capture") { let c = CString::new(f).unwrap(); unsafe { mxr_capture(r, c.as_ptr()) }; } }
        if unsafe { mxr_finir(r, &vue, lots.as_ptr(), lots.len() as u32, sc.len() as u32) } != 0 { erreur() }
        unsafe { mxr_stats(r, &mut stats) }; let ici = Instant::now(); let dt = (ici - dernier).as_secs_f64() * 1e3; dernier = ici;
        if image >= chauffe && image + 1 < images + chauffe { t_image.push(dt); t_coeur.push(coeur + stats.commandes_ms); t_gpu.push(stats.gpu_ms); t_attente.push(stats.attente_ms); } image += 1;
        if sans_fin { t_image.clear(); }
    }
    let carte = unsafe { CStr::from_ptr(mxr_carte(r)) }.to_string_lossy().into_owned(); unsafe { mxr_detruire(r) }; if sans_fin { return; }
    if oui("details") { let mut k: Vec<usize> = (0..t_image.len()).collect(); k.sort_by(|a, b| t_image[*b].total_cmp(&t_image[*a])); for &i in k.iter().take(12) { eprintln!("image {i} : {:.2} ms, processeur {:.2}, attente {:.2}", t_image[i], t_coeur[i], t_attente[i]); } }
    let moyenne = t_image.iter().sum::<f64>() / t_image.len().max(1) as f64; let mut tri = t_image.clone(); tri.sort_by(|a, b| b.total_cmp(a)); let p1 = &tri[..(tri.len() / 100).max(1).min(tri.len())]; let bas = p1.iter().sum::<f64>() / p1.len().max(1) as f64;
    println!("{{\"moteur\":\"MaxyEngine natif\",\"scene\":{nom:?},\"fps\":{:.1},\"low1\":{:.1},\"ms\":{:.4},\"processeur\":{:.4},\"carte\":{:.4},\"attente\":{:.4},\"dessins\":{},\"triangles\":{},\"fils\":{},\"taille\":\"{l}x{h}\",\"gpu\":\"{carte}\"}}", 1e3 / moyenne, 1e3 / bas, moyenne, mediane(&t_coeur), mediane(&t_gpu), mediane(&t_attente), stats.dessins, stats.triangles, eq.taille());
}
