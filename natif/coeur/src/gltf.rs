//! glTF 2.0 statique. Les indices des poses, matières et textures désignent les tableaux du modèle.
use crate::{json::{self, Valeur as V}, maths::*};
use std::{borrow::Cow, collections::BTreeMap, fmt, fs, io::{self, Read}, ops::Range, path::Path};

type Bilan = BTreeMap<String, usize>;
#[derive(Debug, Default)]
pub struct Modele {
    pub morceaux: Vec<Morceau>, pub matieres: Vec<Matiere>, pub images: Vec<Image>,
    pub poses: Vec<Pose>, pub non_pris_en_charge: Bilan,
}
#[derive(Debug)]
pub struct Morceau { pub sommets: Vec<Sommet>, pub indices: Vec<u32>, pub matiere: usize }
#[derive(Debug, Clone, Copy, Default)]
pub struct Sommet { pub position: V3, pub normale: V3, pub tangente: [f32; 4], pub uv0: [f32; 2] }
#[derive(Debug)]
pub struct Pose { pub morceau: usize, pub monde: M34 }
#[derive(Debug, PartialEq, Eq)]
pub enum TypeImage { Png, Jpeg, Autre }
#[derive(Debug)]
pub struct Image { pub octets: Vec<u8>, pub type_image: TypeImage }
#[derive(Debug, PartialEq, Eq)]
pub enum Alpha { Opaque, Masque, Melange }
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Repetition { Repeter, Miroir, Bord }
#[derive(Debug)]
pub struct Texture {
    pub image: usize, pub decalage: [f32; 2], pub echelle: [f32; 2], pub rotation: f32,
    pub repetition: [Repetition; 2], pub coordonnees: usize,
}
impl Texture {
    /// Une même géométrie peut employer des transformations différentes selon la carte.
    pub fn uv(&self, uv: [f32; 2]) -> [f32; 2] {
        let (s, c) = self.rotation.sin_cos();
        let (x, y) = (uv[0] * self.echelle[0], uv[1] * self.echelle[1]);
        [self.decalage[0] + c*x - s*y, self.decalage[1] + s*x + c*y]
    }
}
#[derive(Debug)]
pub struct Matiere {
    pub couleur: [f32; 4], pub metal: f32, pub rugosite: f32, pub emission: V3,
    pub carte_couleur: Option<Texture>, pub relief: Option<Texture>, pub force_relief: f32,
    pub metal_rugosite: Option<Texture>, pub occlusion: Option<Texture>, pub force_occlusion: f32,
    pub carte_emission: Option<Texture>, pub alpha: Alpha, pub seuil: f32, pub double_face: bool,
    pub sans_eclairage: bool,
}

#[derive(Debug)]
pub struct Erreur { pub message: String, pub non_pris_en_charge: Bilan }
impl fmt::Display for Erreur {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result { f.write_str(&self.message) }
}
impl std::error::Error for Erreur {}
impl From<io::Error> for Erreur { fn from(e: io::Error) -> Self { erreur(e.to_string()) } }
type Res<T> = Result<T, Erreur>;
fn erreur(s: impl Into<String>) -> Erreur { Erreur { message: s.into(), non_pris_en_charge: Bilan::new() } }
fn note(b: &mut Bilan, nom: &str, n: usize) {
    if n != 0 { *b.entry(nom.to_owned()).or_default() += n; }
}
fn liste<'a>(v: &'a V, cle: &str) -> Res<&'a [V]> {
    match v.champ(cle) { V::Tableau(a) => Ok(a), V::Null => Ok(&[]), _ => Err(erreur(format!("{cle} : tableau attendu"))) }
}
fn entier(v: &V) -> Res<usize> {
    match v {
        V::Nombre(x) if *x >= 0. && *x <= u32::MAX as f64 && x.fract() == 0. => Ok(*x as usize),
        _ => Err(erreur("entier positif ou nul attendu")),
    }
}
fn indice(v: &V, cle: &str) -> Res<usize> { entier(v.champ(cle)).map_err(|_| erreur(format!("{cle} incorrect ou absent"))) }
fn option(v: &V, cle: &str, defaut: usize) -> Res<usize> {
    if v.champ(cle) == &V::Null { Ok(defaut) } else { indice(v, cle) }
}
fn element<'a, T>(t: &'a [T], i: usize, nom: &str) -> Res<&'a T> {
    t.get(i).ok_or_else(|| erreur(format!("{nom} {i} hors limites")))
}
fn booleen(v: &V, cle: &str) -> Res<bool> {
    match v.champ(cle) { V::Booleen(b) => Ok(*b), V::Null => Ok(false), _ => Err(erreur(format!("{cle} incorrect"))) }
}
fn nombre(v: &V) -> Res<f32> {
    match v { V::Nombre(n) if (*n as f32).is_finite() => Ok(*n as f32), _ => Err(erreur("nombre incorrect")) }
}
fn facteur(v: &V, cle: &str, defaut: f32) -> Res<f32> {
    match v.champ(cle) { V::Null => Ok(defaut), x => nombre(x) }
}
fn vecteur<const N: usize>(v: &V, cle: &str, mut a: [f32; N]) -> Res<[f32; N]> {
    if v.champ(cle) != &V::Null {
        let t = liste(v, cle)?;
        if t.len() != N { return Err(erreur(format!("{cle} : {N} composantes attendues"))); }
        for (x, val) in a.iter_mut().zip(t) { *x = nombre(val)?; }
    }
    Ok(a)
}
fn ext<'a>(v: &'a V, nom: &str) -> &'a V { v.champ("extensions").champ(nom) }

// Limites cumulées, y compris si plusieurs morceaux relisent le même accesseur.
const MIO: usize = 1 << 20;
const MAX_FICHIER: usize = 128 * MIO;
struct Budget(usize);
impl Budget {
    fn prend<T>(&mut self, n: usize) -> Res<()> {
        self.0 = self.0.checked_sub(taille(n, size_of::<T>())?).ok_or_else(|| erreur("modèle trop volumineux"))?;
        Ok(())
    }
    fn reserve<T>(&mut self, t: &mut Vec<T>, n: usize) -> Res<()> {
        self.prend::<T>(n)?;
        t.try_reserve_exact(n).map_err(|_| erreur("mémoire insuffisante"))
    }
    fn tableau<T: Default + Clone>(&mut self, n: usize) -> Res<Vec<T>> {
        let mut t = Vec::new(); self.reserve(&mut t, n)?; t.resize(n, T::default()); Ok(t)
    }
}
fn taille(n: usize, pas: usize) -> Res<usize> { n.checked_mul(pas).ok_or_else(|| erreur("taille excessive")) }
fn tranche(t: &[u8], debut: usize, n: usize) -> Res<&[u8]> {
    t.get(debut..).and_then(|s| s.get(..n)).ok_or_else(|| erreur("plage d'octets hors limites"))
}
fn fichier(p: &Path, budget: &mut Budget, attendu: Option<usize>) -> Res<Vec<u8>> {
    if !p.is_file() { return Err(erreur("fichier ordinaire attendu")); }
    let f = fs::File::open(p).map_err(|e| erreur(format!("{} : {e}", p.display())))?;
    let meta = f.metadata()?;
    if !meta.is_file() || meta.len() > MAX_FICHIER as u64 { return Err(erreur("fichier non ordinaire ou trop grand")); }
    if attendu.is_some_and(|n| meta.len() != n as u64) { return Err(erreur("taille du fichier différente de byteLength")); }
    let mut t = budget.tableau(meta.len() as usize)?;
    f.take(meta.len()).read_exact(&mut t)?;
    Ok(t)
}
pub fn ouvrir(fichier: &Path) -> Result<Modele, Erreur> {
    let chemin = fichier.canonicalize()?;
    let t = self::fichier(&chemin, &mut Budget(MAX_FICHIER), None)?;
    lire(&t, chemin.parent())
}

fn conteneur<'a>(t: &'a [u8], bilan: &mut Bilan) -> Res<(&'a [u8], Option<&'a [u8]>)> {
    if !t.starts_with(b"glTF") { return Ok((t.strip_prefix(b"\xef\xbb\xbf").unwrap_or(t), None)); }
    fn mot(t: &[u8]) -> usize { u32::from_le_bytes([t[0], t[1], t[2], t[3]]) as usize }
    if t.len() < 12 || mot(&t[4..]) != 2 || mot(&t[8..]) != t.len() { return Err(erreur("en-tête GLB 2 incorrect")); }
    let (mut reste, mut doc, mut bin) = (&t[12..], None, None);
    while !reste.is_empty() {
        let entete = tranche(reste, 0, 8)?;
        let n = mot(entete);
        if n % 4 != 0 { return Err(erreur("bloc GLB non aligné")); }
        let bloc = tranche(reste, 8, n)?;
        match &entete[4..] {
            b"JSON" if doc.is_none() => doc = Some(bloc),
            _ if doc.is_none() => return Err(erreur("premier bloc JSON attendu")),
            b"BIN\0" if bin.is_none() => bin = Some(bloc),
            b"JSON" | b"BIN\0" => return Err(erreur("bloc GLB en double")),
            _ => note(bilan, "bloc GLB inconnu", 1),
        }
        reste = &reste[8+n..];
    }
    Ok((doc.ok_or_else(|| erreur("JSON absent"))?, bin))
}

// Un petit JSON rempli de tableaux vides peut coûter bien plus que son poids en octets.
fn document(t: &[u8]) -> Res<V> {
    if t.len() > 64 * MIO { return Err(erreur("JSON trop grand")); }
    let (mut chaine, mut echappe, mut signes) = (false, false, 0);
    for &c in t {
        if echappe { echappe = false; }
        else if c == b'"' { chaine = !chaine; }
        else if chaine { echappe = c == b'\\'; }
        else if matches!(c, b'[' | b'{' | b',' | b':') {
            signes += 1;
            if signes > 500_000 { return Err(erreur("JSON trop complexe")); }
        }
    }
    let d = json::lire_octets(t).map_err(|e| erreur(e.to_string()))?;
    if d.champ("asset").champ("version").texte() != Some("2.0") { return Err(erreur("glTF 2.0 attendu")); }
    if d.champ("asset").champ("minVersion").texte().is_some_and(|s| s != "2.0") { return Err(erreur("version minimale glTF incompatible")); }
    Ok(d)
}

fn pourcents(t: &[u8]) -> Res<Cow<'_, [u8]>> {
    if !t.contains(&b'%') { return Ok(Cow::Borrowed(t)); }
    let mut r = Vec::with_capacity(t.len());
    let mut it = t.iter().copied();
    while let Some(c) = it.next() {
        if c != b'%' { r.push(c); continue; }
        let mut chiffre = || it.next().and_then(|x| (x as char).to_digit(16)).ok_or_else(|| erreur("échappement URI incorrect"));
        r.push((16 * chiffre()? + chiffre()?) as u8);
    }
    Ok(Cow::Owned(r))
}
fn base64(t: &[u8], budget: &mut Budget) -> Res<Vec<u8>> {
    let mut r = vec![]; budget.reserve(&mut r, t.len().div_ceil(4) * 3)?;
    let (mut bits, mut n, mut fin) = (0u16, 0, 0);
    for &c in t {
        if c.is_ascii_whitespace() { continue; }
        if c == b'=' { fin += 1; continue; }
        if fin != 0 { return Err(erreur("base64 après le remplissage")); }
        let v = match c {
            b'A'..=b'Z' => c-b'A', b'a'..=b'z' => c-b'a'+26, b'0'..=b'9' => c-b'0'+52,
            b'+' => 62, b'/' => 63, _ => return Err(erreur("base64 incorrect")),
        };
        bits = (bits << 6) | v as u16; n += 6;
        if n >= 8 { n -= 8; r.push((bits >> n) as u8); bits &= (1 << n)-1; }
    }
    if bits != 0 || n == 6 || (fin != 0 && fin * 2 != n) { return Err(erreur("fin de base64 incorrecte")); }
    Ok(r)
}
fn ressource(uri: &str, dossier: Option<&Path>, budget: &mut Budget, attendu: Option<usize>) -> Res<Vec<u8>> {
    if let Some(data) = uri.strip_prefix("data:") {
        let (entete, corps) = data.split_once(',').ok_or_else(|| erreur("URI data incomplète"))?;
        let t = pourcents(corps.as_bytes())?;
        if entete.rsplit(';').next().is_some_and(|s| s.eq_ignore_ascii_case("base64")) { return base64(&t, budget); }
        budget.prend::<u8>(t.len())?;
        return Ok(t.into_owned());
    }
    if uri.len() > 4096 { return Err(erreur("chemin trop long")); }
    let t = pourcents(uri.as_bytes())?;
    let nom = std::str::from_utf8(&t).map_err(|_| erreur("chemin non UTF-8"))?.replace('\\', "/");
    if nom.starts_with('/') || nom.contains([':', '\0']) || nom.split('/').any(|p| p == "..") {
        return Err(erreur("chemin hors du dossier du modèle"));
    }
    let racine = dossier.ok_or_else(|| erreur("dossier requis pour le fichier voisin"))?.canonicalize()?;
    let chemin = racine.join(&nom).canonicalize().map_err(|e| erreur(format!("{nom} : {e}")))?;
    if !chemin.starts_with(&racine) { return Err(erreur("lien hors du dossier du modèle")); }
    fichier(&chemin, budget, attendu)
}

struct Vue<'a> { octets: Option<&'a [u8]>, pas: usize }
fn tampons<'a>(d: &V, bin: Option<&'a [u8]>, dossier: Option<&Path>, budget: &mut Budget) -> Res<Vec<Option<Cow<'a, [u8]>>>> {
    let mut t = vec![];
    let exige = liste(d, "extensionsRequired")?.iter().any(|e| e.texte().is_some_and(est_meshopt));
    for (i, v) in liste(d, "buffers")?.iter().enumerate() {
        let n = indice(v, "byteLength")?;
        if n == 0 || n > MAX_FICHIER { return Err(erreur("taille du tampon incorrecte")); }
        let data = match (v.champ("uri"), bin) {
            (V::Texte(s), _) => Cow::Owned(ressource(s, dossier, budget, Some(n))?),
            (V::Null, Some(b)) if i == 0 => {
                if b.len().saturating_sub(n) > 3 { return Err(erreur("bourrage BIN excessif")); }
                Cow::Borrowed(tranche(b, 0, n)?)
            }
            (V::Null, _) if meshopt(v) || exige => {
                t.push(None); continue;
            }
            _ => return Err(erreur("tampon sans URI ni bloc BIN")),
        };
        if data.len() != n { return Err(erreur("taille du tampon différente de byteLength")); }
        t.push(Some(data));
    }
    Ok(t)
}
fn est_meshopt(s: &str) -> bool { matches!(s, "EXT_meshopt_compression" | "KHR_meshopt_compression") }
fn meshopt(v: &V) -> bool { ext(v, "EXT_meshopt_compression") != &V::Null || ext(v, "KHR_meshopt_compression") != &V::Null }
fn vues<'a>(d: &V, t: &'a [Option<Cow<[u8]>>], bilan: &mut Bilan) -> Res<Vec<Vue<'a>>> {
    let mut vues = vec![];
    for v in liste(d, "bufferViews")? {
        let tampon = element(t, indice(v, "buffer")?, "tampon")?;
        let (debut, n, pas) = (option(v, "byteOffset", 0)?, indice(v, "byteLength")?, option(v, "byteStride", 0)?);
        if n == 0 || pas > 252 || pas % 4 != 0 { return Err(erreur("taille ou pas de vue incorrect")); }
        if meshopt(v) { note(bilan, "meshopt", 1); }
        let octets = match tampon {
            Some(t) => Some(tranche(t, debut, n)?),
            None if meshopt(v) => None,
            None => return Err(erreur("vue sans tampon")),
        };
        vues.push(Vue { octets, pas });
    }
    Ok(vues)
}
fn vue<'a>(v: &V, vues: &[Vue<'a>]) -> Res<&'a [u8]> {
    element(vues, indice(v, "bufferView")?, "vue")?.octets.ok_or_else(|| erreur("vue compressée meshopt sans repli"))
}
fn images(d: &V, vues: &[Vue], dossier: Option<&Path>, budget: &mut Budget, copies: &mut Budget) -> Res<Vec<Image>> {
    let mut r = vec![];
    for v in liste(d, "images")? {
        let uri = v.champ("uri").texte();
        let octets = match (uri, v.champ("bufferView")) {
            (Some(s), V::Null) => ressource(s, dossier, budget, None)?,
            (None, V::Nombre(_)) => {
                let t = vue(v, vues)?;
                copies.prend::<u8>(t.len())?; budget.prend::<u8>(t.len())?;
                t.to_vec()
            }
            _ => return Err(erreur("source de l'image incorrecte")),
        };
        let nom = uri.unwrap_or("");
        let mime = v.champ("mimeType").texte().or_else(|| nom.strip_prefix("data:")?.split([';', ',']).next());
        let suffixe = if nom.starts_with("data:") { "" } else { nom.rsplit('.').next().unwrap_or("") };
        let type_image = if octets.starts_with(b"\x89PNG\r\n\x1a\n") || mime == Some("image/png") || suffixe.eq_ignore_ascii_case("png") {
            TypeImage::Png
        } else if octets.starts_with(&[255, 216]) || mime == Some("image/jpeg") || suffixe.eq_ignore_ascii_case("jpg") || suffixe.eq_ignore_ascii_case("jpeg") {
            TypeImage::Jpeg
        } else { TypeImage::Autre };
        r.push(Image { octets, type_image });
    }
    Ok(r)
}

// Chaque plage est validée jusqu'à la dernière composante avant de réserver le tableau de destination.
#[derive(Clone, Copy)]
struct Format { code: usize, largeur: usize, normalise: bool }
impl Format {
    fn lire(v: &V, index: bool) -> Res<Self> {
        let code = indice(v, "componentType")?;
        let normalise = booleen(v, "normalized")?;
        if index && (normalise || !matches!(code, 5121 | 5123 | 5125)) { return Err(erreur("type d'indice incorrect")); }
        let largeur = match code { 5120 | 5121 => 1, 5122 | 5123 => 2, 5125 | 5126 => 4, _ => return Err(erreur("type de composante inconnu")) };
        Ok(Self { code, largeur, normalise })
    }
    // Le passage par f64 conserve tous les bits des indices u32.
    fn valeur(self, b: &[u8]) -> f64 {
        let (x, max) = match self.code {
            5120 => (b[0] as i8 as f64, 127.),
            5121 => (b[0] as f64, 255.),
            5122 => (i16::from_le_bytes([b[0], b[1]]) as f64, 32767.),
            5123 => (u16::from_le_bytes([b[0], b[1]]) as f64, 65535.),
            5125 => (u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as f64, u32::MAX as f64),
            _ => return f32::from_le_bytes([b[0], b[1], b[2], b[3]]) as f64,
        };
        if self.normalise { (x / max).max(-1.) } else { x }
    }
}
struct Plage<'a, const N: usize> { t: &'a [u8], pas: usize, format: Format }
impl<'a, const N: usize> Plage<'a, N> {
    fn lire(v: &V, vues: &[Vue<'a>], n: usize, format: Format, creux: bool) -> Res<Self> {
        let bloc = element(vues, indice(v, "bufferView")?, "vue")?;
        let largeur = N * format.largeur;
        let pas = if bloc.pas == 0 { largeur } else { bloc.pas };
        if pas < largeur || (creux && bloc.pas != 0) { return Err(erreur("byteStride incompatible")); }
        let longueur = taille(n-1, pas)?.checked_add(largeur).ok_or_else(|| erreur("accesseur trop grand"))?;
        let t = tranche(vue(v, vues)?, option(v, "byteOffset", 0)?, longueur)?;
        Ok(Self { t, pas, format })
    }
    fn valeur(&self, i: usize) -> [f64; N] {
        std::array::from_fn(|k| self.format.valeur(&self.t[i*self.pas + k*self.format.largeur..]))
    }
}
struct Acces<'a, const N: usize> {
    n: usize, base: Option<Plage<'a, N>>, creux: Option<(usize, Plage<'a, 1>, Plage<'a, N>)>,
}
struct Donnees<'a> { acces: &'a [V], vues: &'a [Vue<'a>] }
impl<'a> Donnees<'a> {
    fn acces<const N: usize>(&self, v: &V, cle: &str) -> Res<Option<Acces<'a, N>>> {
        if v.champ(cle) == &V::Null { return Ok(None); }
        let a = element(self.acces, indice(v, cle)?, "accesseur")?;
        let attendu = match N { 1 => "SCALAR", 2 => "VEC2", 3 => "VEC3", _ => "VEC4" };
        if a.champ("type").texte() != Some(attendu) { return Err(erreur(format!("{cle} : {attendu} attendu"))); }
        let n = indice(a, "count")?;
        if n == 0 || n > 12 * MIO { return Err(erreur("nombre d'éléments incorrect")); }
        let f = Format::lire(a, N == 1)?;
        let base = if a.champ("bufferView") == &V::Null {
            if option(a, "byteOffset", 0)? != 0 || n > MIO { return Err(erreur("accesseur sans vue incorrect ou trop grand")); }
            None
        } else { Some(Plage::lire(a, self.vues, n, f, false)?) };
        let s = a.champ("sparse");
        let creux = if s == &V::Null { None } else {
            let k = indice(s, "count")?;
            if k == 0 || k > n { return Err(erreur("nombre d'éléments creux incorrect")); }
            let i = s.champ("indices");
            Some((k, Plage::lire(i, self.vues, k, Format::lire(i, true)?, true)?,
                Plage::lire(s.champ("values"), self.vues, k, f, true)?))
        };
        Ok(Some(Acces { n, base, creux }))
    }
}
impl<const N: usize> Acces<'_, N> {
    fn parcours(&self, mut ecrire: impl FnMut(usize, [f64; N])) -> Res<()> {
        if let Some(p) = &self.base { for i in 0..self.n { ecrire(i, p.valeur(i)); } }
        if let Some((k, indices, valeurs)) = &self.creux {
            let mut suivant = 0;
            for j in 0..*k {
                let [x] = indices.valeur(j);
                let i = x as usize;
                if i < suivant || i >= self.n { return Err(erreur("indice creux non croissant ou hors limites")); }
                suivant = i + 1;
                ecrire(i, valeurs.valeur(j));
            }
        }
        Ok(())
    }
    fn remplit<T>(&self, t: &mut [T], mut ecrire: impl FnMut(&mut T, [f32; N])) -> Res<()> {
        if t.len() != self.n { return Err(erreur("nombres d'éléments différents")); }
        let mut valide = true;
        self.parcours(|i, v| {
            valide &= v.iter().all(|x| x.is_finite());
            ecrire(&mut t[i], v.map(|x| x as f32));
        })?;
        if !valide { return Err(erreur("composante non finie")); }
        Ok(())
    }
}

fn repetition(v: &V, cle: &str) -> Res<Repetition> {
    match option(v, cle, 10497)? {
        10497 => Ok(Repetition::Repeter), 33648 => Ok(Repetition::Miroir), 33071 => Ok(Repetition::Bord),
        _ => Err(erreur("répétition de texture inconnue")),
    }
}
fn matiere(d: &V, v: &V, bilan: &mut Bilan) -> Res<Matiere> {
    let mut carte = |info: &V| -> Res<Option<Texture>> {
        if info == &V::Null { return Ok(None); }
        let t = element(liste(d, "textures")?, indice(info, "index")?, "texture")?;
        let image = indice(t, "source")?;
        element(liste(d, "images")?, image, "image")?;
        let s = match t.champ("sampler") {
            V::Null => &V::Null, i => element(liste(d, "samplers")?, entier(i)?, "échantillonneur")?,
        };
        let tr = ext(info, "KHR_texture_transform");
        let coordonnees = option(tr, "texCoord", option(info, "texCoord", 0)?)?;
        if coordonnees != 0 { note(bilan, "texture hors UV0", 1); }
        Ok(Some(Texture { image, decalage: vecteur(tr, "offset", [0.; 2])?, echelle: vecteur(tr, "scale", [1.; 2])?,
            rotation: facteur(tr, "rotation", 0.)?, coordonnees, repetition: [repetition(s, "wrapS")?, repetition(s, "wrapT")?] }))
    };
    let p = v.champ("pbrMetallicRoughness");
    let force = facteur(ext(v, "KHR_materials_emissive_strength"), "emissiveStrength", 1.)?;
    let emission = fini(mul(vecteur(v, "emissiveFactor", [0.; 3])?, force))?;
    let alpha = match v.champ("alphaMode") {
        V::Null => Alpha::Opaque,
        a => match a.texte() { Some("OPAQUE") => Alpha::Opaque, Some("MASK") => Alpha::Masque, Some("BLEND") => Alpha::Melange,
            _ => return Err(erreur("mode alpha inconnu")) },
    };
    Ok(Matiere {
        couleur: vecteur(p, "baseColorFactor", [1.; 4])?, metal: facteur(p, "metallicFactor", 1.)?,
        rugosite: facteur(p, "roughnessFactor", 1.)?, emission,
        carte_couleur: carte(p.champ("baseColorTexture"))?, metal_rugosite: carte(p.champ("metallicRoughnessTexture"))?,
        relief: carte(v.champ("normalTexture"))?, force_relief: facteur(v.champ("normalTexture"), "scale", 1.)?,
        occlusion: carte(v.champ("occlusionTexture"))?, force_occlusion: facteur(v.champ("occlusionTexture"), "strength", 1.)?,
        carte_emission: carte(v.champ("emissiveTexture"))?, alpha, seuil: facteur(v, "alphaCutoff", 0.5)?,
        double_face: booleen(v, "doubleSided")?, sans_eclairage: ext(v, "KHR_materials_unlit") != &V::Null,
    })
}

fn fini<const N: usize>(a: [f32; N]) -> Res<[f32; N]> {
    if a.iter().all(|x| x.is_finite()) { Ok(a) } else { Err(erreur("calcul hors limites")) }
}
fn difference(a: V3, b: V3) -> V3 { add(a, mul(b, -1.)) }
fn unite(v: V3) -> Res<V3> {
    let m = fini(v)?.into_iter().map(f32::abs).fold(0., f32::max);
    Ok(if m == 0. { [0., 1., 0.] } else { normalise(v.map(|x| x / m)) })
}
fn triangles(mode: usize, src: Vec<u32>, budget: &mut Budget) -> Res<Vec<u32>> {
    if src.len() < 3 || (mode == 4 && src.len() % 3 != 0) { return Err(erreur("triangle incomplet")); }
    if mode == 4 { return Ok(src); }
    let mut r = vec![]; budget.reserve(&mut r, taille(src.len()-2, 3)?)?;
    for i in 2..src.len() {
        let (a, b) = if mode == 6 { (0, i-1) } else if i % 2 == 0 { (i-2, i-1) } else { (i-1, i-2) };
        r.extend([src[a], src[b], src[i]]);
    }
    Ok(r)
}
fn normales(s: &[Sommet], indices: &mut [u32], budget: &mut Budget) -> Res<Vec<Sommet>> {
    // Une arête vive peut porter deux normales différentes au même sommet.
    let mut r = vec![]; budget.reserve(&mut r, indices.len())?;
    for tri in indices.chunks_exact_mut(3) {
        let [a, b, c] = [0, 1, 2].map(|j| s[tri[j] as usize].position);
        let normale = unite(cross(difference(b, a), difference(c, a)))?;
        for i in tri {
            let sommet = s[*i as usize]; *i = r.len() as u32;
            r.push(Sommet { normale, ..sommet });
        }
    }
    Ok(r)
}
fn tangentes(s: &mut [Sommet], indices: &[u32], carte: &Texture, budget: &mut Budget) -> Res<()> {
    let mut axes = budget.tableau::<[V3; 2]>(s.len())?;
    for tri in indices.chunks_exact(3) {
        let [a, b, c] = [0, 1, 2].map(|i| s[tri[i] as usize]);
        let (u, v) = (difference(b.position, a.position), difference(c.position, a.position));
        let [p, q, r] = [a, b, c].map(|x| carte.uv(x.uv0));
        let (du, dv, eu, ev) = (q[0]-p[0], q[1]-p[1], r[0]-p[0], r[1]-p[1]);
        let det = du*ev - dv*eu;
        if det == 0. { continue; }
        let t = fini(mul(difference(mul(u, ev), mul(v, dv)), 1./det))?;
        let h = fini(mul(difference(mul(v, du), mul(u, eu)), 1./det))?;
        for &i in tri { let a = &mut axes[i as usize]; a[0] = add(a[0], t); a[1] = add(a[1], h); }
    }
    for (sommet, [t, h]) in s.iter_mut().zip(axes) {
        let n = unite(sommet.normale)?;
        let mut axe = difference(t, mul(n, dot(n, t)));
        if dot(axe, axe) < 1e-20 { axe = cross(if n[0].abs() < 0.9 { [1., 0., 0.] } else { [0., 1., 0.] }, n); }
        let t = unite(axe)?;
        let signe = if dot(cross(n, t), fini(h)?) < 0. { -1. } else { 1. };
        sommet.tangente = [t[0], t[1], t[2], signe];
    }
    Ok(())
}
fn morceau(p: &V, data: &Donnees, matiere: usize, modele: &mut Modele, budget: &mut Budget) -> Res<()> {
    let bilan = &mut modele.non_pris_en_charge;
    note(bilan, "formes clés", liste(p, "targets")?.len());
    let mode = option(p, "mode", 4)?;
    if mode > 6 { return Err(erreur("mode de primitive inconnu")); }
    if mode < 4 { note(bilan, if mode == 0 { "points" } else { "lignes" }, 1); return Ok(()); }
    let attr = p.champ("attributes");
    let V::Objet(champs) = attr else { return Err(erreur("attributs absents")); };
    let draco = ext(p, "KHR_draco_mesh_compression") != &V::Null;
    if draco { note(bilan, "Draco", 1); }
    for (nom, i) in champs.iter().map(|(k,v)| (k.as_str(), v)).chain([("indices", p.champ("indices"))]) {
        if i == &V::Null { continue; }
        if !matches!(nom, "indices" | "POSITION" | "NORMAL" | "TANGENT" | "TEXCOORD_0") {
            note(bilan, &format!("attribut {nom}"), 1);
        }
        let a = element(data.acces, entier(i)?, "accesseur")?;
        if a.champ("bufferView") != &V::Null {
            if element(data.vues, indice(a, "bufferView")?, "vue")?.octets.is_none() { return Ok(()); }
        } else if draco && a.champ("sparse") == &V::Null { return Ok(()); }
    }
    let pos = data.acces::<3>(attr, "POSITION")?.ok_or_else(|| erreur("POSITION absente"))?;
    let norm = data.acces::<3>(attr, "NORMAL")?;
    let tang = data.acces::<4>(attr, "TANGENT")?;
    let uv = data.acces::<2>(attr, "TEXCOORD_0")?;
    let idx = data.acces::<1>(p, "indices")?;
    let n = pos.n;
    if norm.as_ref().is_some_and(|a| a.n != n) || tang.as_ref().is_some_and(|a| a.n != n) || uv.as_ref().is_some_and(|a| a.n != n) {
        return Err(erreur("nombre de sommets différent selon les attributs"));
    }
    let mut indices = if let Some(a) = idx {
        let mut t = budget.tableau(a.n)?;
        a.parcours(|i, [x]| t[i] = x as u32)?;
        if t.iter().any(|&i| i as usize >= n) { return Err(erreur("indice de sommet hors limites")); }
        t
    } else {
        let mut t = vec![]; budget.reserve(&mut t, n)?; t.extend(0..n as u32); t
    };
    indices = triangles(mode, indices, budget)?;
    let mut sommets = budget.tableau::<Sommet>(n)?;
    pos.remplit(&mut sommets, |s, v| s.position = v)?;
    if let Some(a) = &tang { a.remplit(&mut sommets, |s, v| s.tangente = v)?; }
    if let Some(a) = uv {
        // Certains modèles de la bibliothèque ont des NaN dans les UV, même sans texture.
        a.parcours(|i, v| sommets[i].uv0 = v.map(|x| {
            if x.is_finite() { x as f32 } else { note(bilan, "composante UV non finie", 1); 0. }
        }))?;
    }
    if let Some(a) = norm { a.remplit(&mut sommets, |s, v| s.normale = v)?; }
    else { sommets = normales(&sommets, &mut indices, budget)?; }
    if tang.is_none() {
        if let Some(carte) = &modele.matieres[matiere].relief { tangentes(&mut sommets, &indices, carte, budget)?; }
    }
    modele.morceaux.push(Morceau { sommets, indices, matiere });
    Ok(())
}

const Q: [f32; 4] = [0., 0., 0., 1.];
fn trs(p: V3, q: [f32; 4], s: V3) -> Res<M34> {
    let l = q.iter().map(|&x| x*x).sum::<f32>().sqrt();
    if l == 0. || !l.is_finite() { return Err(erreur("quaternion incorrect")); }
    fini(compose(p, q.map(|x| x/l), s))
}
fn locale(v: &V) -> Res<M34> {
    if v.champ("matrix") == &V::Null {
        return trs(vecteur(v, "translation", [0.; 3])?, vecteur(v, "rotation", Q)?, vecteur(v, "scale", [1.; 3])?);
    }
    let m = vecteur(v, "matrix", [0.; 16])?;
    if [m[3], m[7], m[11], m[15]] != [0., 0., 0., 1.] { return Err(erreur("matrice non affine")); }
    Ok([m[0],m[4],m[8],m[12], m[1],m[5],m[9],m[13], m[2],m[6],m[10],m[14]])
}
fn instances(v: &V, monde: M34, pieces: &Range<usize>, data: &Donnees, m: &mut Modele, budget: &mut Budget) -> Res<()> {
    let extension = ext(v, "EXT_mesh_gpu_instancing");
    let a = extension.champ("attributes");
    let mut n = 1;
    if extension != &V::Null {
        let V::Objet(champs) = a else { return Err(erreur("attributs d'instances absents")); };
        if champs.is_empty() { return Err(erreur("instances sans attributs")); }
        for (j, (nom, i)) in champs.iter().enumerate() {
            let k = indice(element(data.acces, entier(i)?, "accesseur")?, "count")?;
            if k == 0 || k > MIO || (j > 0 && k != n) { return Err(erreur("nombre d'instances incorrect")); }
            n = k;
            if !matches!(nom.as_str(), "TRANSLATION" | "ROTATION" | "SCALE") { note(&mut m.non_pris_en_charge, "attribut d'instance", 1); }
        }
    }
    if pieces.is_empty() { return Ok(()); }
    let p = data.acces::<3>(a, "TRANSLATION")?;
    let q = data.acces::<4>(a, "ROTATION")?;
    let s = data.acces::<3>(a, "SCALE")?;
    let nb = taille(n, pieces.len())?;
    budget.prend::<Pose>(nb)?;
    m.poses.try_reserve(nb).map_err(|_| erreur("trop de poses"))?;
    let mut pose = |monde| m.poses.extend(pieces.clone().map(|morceau| Pose { morceau, monde }));
    if extension == &V::Null { pose(monde); return Ok(()); }
    let mut t = Vec::new(); budget.reserve(&mut t, n)?; t.resize(n, ([0.; 3], Q, [1.; 3]));
    if let Some(p) = p { p.remplit(&mut t, |x, v| x.0 = v)?; }
    if let Some(q) = q { q.remplit(&mut t, |x, v| x.1 = v)?; }
    if let Some(s) = s { s.remplit(&mut t, |x, v| x.2 = v)?; }
    for (p, q, s) in t { pose(fini(produit(&monde, &trs(p, q, s)?))?); }
    Ok(())
}
fn hierarchie(d: &V, maillages: &[Range<usize>], data: &Donnees, m: &mut Modele, budget: &mut Budget) -> Res<()> {
    let noeuds = liste(d, "nodes")?;
    let mut enfant = vec![false; noeuds.len()];
    for v in noeuds {
        for i in liste(v, "children")? {
            let i = entier(i)?;
            if *element(&enfant, i, "enfant")? { return Err(erreur("nœud avec plusieurs parents ou cycle")); }
            enfant[i] = true;
        }
    }
    // Parcours itératif de toute la forêt, même si la scène choisie ne montre qu'une racine.
    let mut ordre: Vec<_> = (0..noeuds.len()).filter(|&i| !enfant[i]).collect();
    let mut j = 0;
    while j < ordre.len() {
        for i in liste(&noeuds[ordre[j]], "children")? { ordre.push(entier(i)?); }
        j += 1;
    }
    if j != noeuds.len() { return Err(erreur("cycle dans la hiérarchie des nœuds")); }
    let scenes = liste(d, "scenes")?;
    let mut visible = vec![false; noeuds.len()];
    if scenes.is_empty() && d.champ("scene") == &V::Null {
        for (i, &e) in enfant.iter().enumerate() { visible[i] = !e; }
    } else {
        let scene = element(scenes, option(d, "scene", 0)?, "scène")?;
        for i in liste(scene, "nodes")? {
            let i = entier(i)?;
            if *element(&visible, i, "racine")? { return Err(erreur("racine de scène en double")); }
            // Un parent temporaire hors scène peut encore référencer cette racine.
            enfant[i] = false;
            visible[i] = true;
        }
    }
    let mut parents = budget.tableau::<M34>(noeuds.len())?;
    for i in ordre {
        if !visible[i] { continue; }
        let v = &noeuds[i];
        let local = locale(v)?;
        let monde = if enfant[i] { fini(produit(&parents[i], &local))? } else { local };
        if v.champ("mesh") != &V::Null {
            instances(v, monde, element(maillages, indice(v, "mesh")?, "maillage")?, data, m, budget)?;
        } else if ext(v, "EXT_mesh_gpu_instancing") != &V::Null { return Err(erreur("instances sans maillage")); }
        for k in liste(v, "children")? {
            let k = entier(k)?;
            if visible[k] { return Err(erreur("racine déjà incluse dans la scène")); }
            visible[k] = true; parents[k] = monde;
        }
    }
    Ok(())
}

fn connue(nom: &str) -> bool {
    matches!(nom, "KHR_materials_emissive_strength" | "KHR_materials_unlit" | "KHR_texture_transform" |
        "KHR_mesh_quantization" | "EXT_mesh_gpu_instancing" | "KHR_draco_mesh_compression") || est_meshopt(nom)
}
fn extensions(d: &V, bilan: &mut Bilan) -> Res<()> {
    for k in ["animations", "skins", "cameras"] {
        note(bilan, match k { "skins" => "peaux", "cameras" => "caméras", _ => k }, liste(d, k)?.len());
    }
    let mut inconnues = vec![];
    for e in liste(d, "extensionsRequired")? {
        let nom = e.texte().ok_or_else(|| erreur("nom d'extension incorrect"))?;
        if !connue(nom) { inconnues.push(nom); }
    }
    if !inconnues.is_empty() {
        note(bilan, "extensions exigées inconnues", inconnues.len());
        return Err(Erreur { message: format!("extensions exigées inconnues : {}", inconnues.join(", ")), non_pris_en_charge: std::mem::take(bilan) });
    }
    // Certains exportateurs omettent extensionsUsed. Compter les occurrences dans les objets.
    let mut pile = vec![d];
    while let Some(v) = pile.pop() {
        match v {
            V::Tableau(a) => pile.extend(a),
            V::Objet(o) => {
                if let V::Objet(ext) = v.champ("extensions") {
                    for nom in ext.keys() {
                        if !connue(nom) { note(bilan, nom, 1); }
                    }
                }
                for (cle, enfant) in o {
                    if cle != "extras" && matches!(enfant, V::Tableau(_) | V::Objet(_)) { pile.push(enfant); }
                }
            }
            _ => (),
        }
    }
    for e in liste(d, "extensionsUsed")? {
        let nom = e.texte().ok_or_else(|| erreur("nom d'extension incorrect"))?;
        if !connue(nom) && !bilan.contains_key(nom) { note(bilan, nom, 1); }
    }
    Ok(())
}

/// Charge la scène par défaut (à défaut, la première ou toutes les racines).
pub fn lire(octets: &[u8], dossier: Option<&Path>) -> Result<Modele, Erreur> {
    if octets.len() > MAX_FICHIER { return Err(erreur("fichier trop grand")); }
    let mut m = Modele::default();
    let mut budget = Budget(256 * MIO);
    let (texte, bin) = conteneur(octets, &mut m.non_pris_en_charge)?;
    let d = document(texte)?;
    extensions(&d, &mut m.non_pris_en_charge)?;
    let t = tampons(&d, bin, dossier, &mut budget)?;
    // Une déclaration minuscule ne doit pas suffire à créer des millions de sommets ou de poses.
    let source = t.iter().flatten().filter(|b| matches!(b, Cow::Owned(_))).fold(octets.len(), |n, b| n.saturating_add(b.len()));
    let mut expansion = Budget((8 * MIO).saturating_add(source.saturating_mul(64)));
    let vues = vues(&d, &t, &mut m.non_pris_en_charge)?;
    let data = Donnees { acces: liste(&d, "accessors")?, vues: &vues };
    m.images = images(&d, &vues, dossier, &mut budget, &mut expansion)?;
    budget.0 = budget.0.min(expansion.0);
    let matieres = liste(&d, "materials")?;
    budget.reserve(&mut m.matieres, matieres.len())?;
    for v in matieres { m.matieres.push(matiere(&d, v, &mut m.non_pris_en_charge)?); }
    let mut maillages = vec![];
    for mesh in liste(&d, "meshes")? {
        let debut = m.morceaux.len();
        for p in liste(mesh, "primitives")? {
            let id = if p.champ("material") == &V::Null {
                if m.matieres.len() == matieres.len() { m.matieres.push(matiere(&d, &V::Null, &mut m.non_pris_en_charge)?); }
                matieres.len()
            } else {
                let id = indice(p, "material")?; element(matieres, id, "matière")?; id
            };
            morceau(p, &data, id, &mut m, &mut budget)?;
        }
        maillages.push(debut..m.morceaux.len());
    }
    hierarchie(&d, &maillages, &data, &mut m, &mut budget)?;
    Ok(m)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test] fn longue_hierarchie_et_extension_facultative() {
        let mut doc = String::from(r#"{"asset":{"version":"2.0"},"nodes":["#);
        for i in 1..10000 { doc.push_str(&format!(r#"{{"children":[{i}]}},"#)); }
        doc.push_str(r#"{"extensions":{"TEST_extension":{}}}]}"#);
        let m = lire(doc.as_bytes(), None).unwrap();
        assert_eq!(m.non_pris_en_charge["TEST_extension"], 1);
    }
    #[test] fn uv_non_finies_signalees_positions_non_finies_refusees() {
        let mut bin = vec![0u8; 36];
        bin[..4].copy_from_slice(&f32::NAN.to_le_bytes());
        let doc = r#"{"asset":{"version":"2.0"},"buffers":[{"byteLength":36}],
            "bufferViews":[{"buffer":0,"byteLength":36}],
            "accessors":[{"type":"VEC3","count":3,"componentType":5126},
            {"type":"VEC2","count":3,"componentType":5126,"bufferView":0}],
            "meshes":[{"primitives":[{"attributes":{"POSITION":0,"TEXCOORD_0":1}}]}]}"#;
        let m = lire(&glb(doc, &bin), None).unwrap();
        assert_eq!(m.non_pris_en_charge["composante UV non finie"], 1);
        assert_eq!(m.morceaux[0].sommets[0].uv0, [0.;2]);
        let invalide = doc.replace(r#""type":"VEC3""#, r#""type":"VEC3","bufferView":0"#);
        assert!(lire(&glb(&invalide, &bin), None).is_err());
    }
    #[test] fn amplification_refusee() {
        let doc = br#"{"asset":{"version":"2.0"},"accessors":[{"type":"VEC3","count":999999,"componentType":5126}],
            "meshes":[{"primitives":[{"attributes":{"POSITION":0}}]}]}"#;
        assert!(lire(doc, None).unwrap_err().message.contains("volumineux"));
    }

    fn glb(doc: &str, bin: &[u8]) -> Vec<u8> {
        let mut t = b"glTF\x02\0\0\0\0\0\0\0".to_vec();
        for (nom, s, remplissage) in [(b"JSON", doc.as_bytes(), b' '), (b"BIN\0", bin, 0)] {
            let n = s.len().next_multiple_of(4);
            t.extend((n as u32).to_le_bytes()); t.extend(nom); t.extend(s);
            t.resize(t.len()+n-s.len(), remplissage);
        }
        let n = t.len() as u32; t[8..12].copy_from_slice(&n.to_le_bytes()); t
    }
    // Carré en bande. La dernière position est corrigée par l'accesseur creux.
    const BIN: &[u8] = &[
        0,0,0,99, 0,0,0,0,   1,0,0,99, 255,0,0,0,
        0,1,0,99, 0,255,0,0, 9,9,9,99, 255,255,0,0,
        3, 1,1,0, 0,1,2,3,  7,6,5,4,
    ];
    const DOC: &str = r#"{
        "asset":{"version":"2.0"},"buffers":[{"byteLength":44}],
        "bufferViews":[{"buffer":0,"byteLength":32,"byteStride":8},
            {"buffer":0,"byteOffset":32,"byteLength":1},{"buffer":0,"byteOffset":33,"byteLength":3},
            {"buffer":0,"byteOffset":36,"byteLength":4},{"buffer":0,"byteOffset":40,"byteLength":4}],
        "accessors":[{"bufferView":0,"type":"VEC3","componentType":5120,"count":4,
            "sparse":{"count":1,"indices":{"bufferView":1,"componentType":5121},"values":{"bufferView":2}}},
            {"bufferView":0,"byteOffset":4,"type":"VEC2","componentType":5121,"normalized":true,"count":4},
            {"bufferView":3,"type":"SCALAR","componentType":5121,"count":4}],
        "meshes":[{"primitives":[{"attributes":{"POSITION":0,"TEXCOORD_0":1},"indices":2,"mode":5,"material":0}]}],
        "nodes":[{"mesh":0,"matrix":[1,0,0,0,0,1,0,0,0,0,1,0,2,0,0,1]},
            {"translation":[3,4,5],"rotation":[0,0,1,0],"scale":[2,3,4],"children":[0]},
            {"children":[1],"translation":[99,0,0]}],"scenes":[{"nodes":[2]},{"nodes":[1]}],"scene":1,
        "images":[{"bufferView":4,"mimeType":"image/png"}],"textures":[{"source":0,"sampler":0}],
        "samplers":[{"wrapS":33648,"wrapT":33071}],
        "materials":[{"pbrMetallicRoughness":{"baseColorFactor":[1,0,0.5,1],"metallicFactor":0.2,"roughnessFactor":0.7,
            "baseColorTexture":{"index":0,"extensions":{"KHR_texture_transform":{"offset":[1,2],"scale":[3,4],"rotation":1.57079633}}},
            "metallicRoughnessTexture":{"index":0}},"normalTexture":{"index":0,"scale":0.3},
            "occlusionTexture":{"index":0,"strength":0.8},"emissiveTexture":{"index":0},"emissiveFactor":[1,0.5,0],
            "extensions":{"KHR_materials_emissive_strength":{"emissiveStrength":4}},
            "alphaMode":"MASK","alphaCutoff":0.25,"doubleSided":true}]
    }"#;
    #[test] fn hierarchie_creux_pas_bande_et_cartes() {
        let m = lire(&glb(DOC, BIN), None).unwrap();
        assert_eq!(m.poses.len(), 1);
        assert_eq!(applique(&m.poses[0].monde, [1.,1.,1.]), [-3.,1.,9.]);
        let p = &m.morceaux[m.poses[0].morceau];
        assert_eq!(p.indices, [0,1,2,3,4,5]);
        assert_eq!(p.sommets[5].position, [1.,1.,0.]);
        assert_eq!(p.sommets[5].uv0, [1.,1.]);
        for v in &p.sommets {
            assert_eq!(v.normale, [0.,0.,1.]); assert_eq!(v.tangente, [1.,0.,0.,1.]);
        }
        let a = &m.matieres[p.matiere];
        assert_eq!((a.couleur, a.metal, a.rugosite, a.emission), ([1.,0.,0.5,1.],0.2,0.7,[4.,2.,0.]));
        assert_eq!((&a.alpha, a.seuil, a.double_face), (&Alpha::Masque,0.25,true));
        assert_eq!((a.force_relief, a.force_occlusion), (0.3,0.8));
        let carte = a.carte_couleur.as_ref().unwrap();
        assert_eq!(carte.repetition, [Repetition::Miroir,Repetition::Bord]);
        let [u,v] = carte.uv([1.,1.]); assert!((u+3.).abs() < 1e-5 && (v-5.).abs() < 1e-5);
        assert_eq!(m.images[carte.image].octets, [7,6,5,4]);
        assert_eq!(m.images[0].type_image, TypeImage::Png);
        assert!(m.non_pris_en_charge.is_empty());
    }
    #[test] fn instances_et_eventail() {
        let doc = DOC.replace(r#""mesh":0"#, r#""mesh":0,"extensions":{"EXT_mesh_gpu_instancing":{"attributes":{"TRANSLATION":0}}}"#)
            .replace(r#""mode":5"#, r#""mode":6"#);
        let m = lire(&glb(&doc, BIN), None).unwrap();
        assert_eq!((m.morceaux.len(),m.poses.len()), (1,4));
        assert_eq!(applique(&m.poses[3].monde, [0.;3]), [-3.,1.,5.]);
        assert_eq!(m.morceaux[0].sommets[3].position, [0.;3]);
        assert_eq!(m.morceaux[0].sommets[5].normale, [0.,0.,-1.]);
    }
    #[test] fn donnees_integrees_et_voisines() {
        let doc = r#"{"asset":{"version":"2.0"},"images":[{"uri":"data:image/jpeg;base64,%2F9g="},{"uri":"data:,%00%27A"}]}"#;
        let m = lire(doc.as_bytes(), None).unwrap();
        assert_eq!(m.images[0].octets, [255,216]); assert_eq!(m.images[0].type_image, TypeImage::Jpeg);
        assert_eq!(m.images[1].octets, [0,39,65]); assert_eq!(m.images[1].type_image, TypeImage::Autre);
        let d = std::env::temp_dir().join(format!("maxy-gltf-{}", std::process::id()));
        fs::create_dir(&d).unwrap();
        let (bin, nom) = (d.join("mon fichier.bin"), d.join("test.gltf"));
        fs::write(&bin, BIN).unwrap();
        fs::write(&nom, DOC.replace(r#""byteLength":44"#, r#""byteLength":44,"uri":"mon%20fichier.bin""#)).unwrap();
        let resultat = ouvrir(&nom);
        fs::remove_file(bin).unwrap(); fs::remove_file(nom).unwrap(); fs::remove_dir(d).unwrap();
        assert_eq!(resultat.unwrap().morceaux[0].sommets.len(), 6);
    }
    #[test] fn chemins_et_cycles_refuses() {
        for chemin in ["../x", "%2e%2e%2fx", "..%5Cx", "D:/x", "/x", "%5C%5Cserveur/x", "https://x", "x:flux"] {
            let doc = format!(r#"{{"asset":{{"version":"2.0"}},"images":[{{"uri":"{chemin}"}}]}}"#);
            assert!(lire(doc.as_bytes(), Some(Path::new("."))).unwrap_err().message.contains("hors du dossier"));
        }
        let doc = br#"{"asset":{"version":"2.0"},"nodes":[{},{"children":[2]},{"children":[1]}],"scenes":[{"nodes":[0]}]}"#;
        assert!(lire(doc, None).unwrap_err().message.contains("cycle"));
    }

    #[test] fn types_et_normalisation() {
        for (code, octets, brut, attendu) in [
            (5120, [128,0,0,0], -128., -1.), (5121, [255,0,0,0], 255., 1.),
            (5122, [0,128,0,0], -32768., -1.), (5123, [255,255,0,0], 65535., 1.),
            (5125, [255;4], 4294967295., 1.), (5126, 1.5f32.to_le_bytes(), 1.5, 1.5),
        ] {
            for (norm, valeur) in [(true, attendu), (false, brut)] {
                let v = json::lire(&format!(r#"{{"componentType":{code},"normalized":{norm}}}"#)).unwrap();
                assert_eq!(Format::lire(&v, false).unwrap().valeur(&octets), valeur);
            }
        }
    }
    #[test] fn creux_sans_base_et_tailles_invalides() {
        let sans_base = DOC.replace(r#""bufferView":0,"type":"VEC3""#, r#""type":"VEC3""#);
        let m = lire(&glb(&sans_base, BIN), None).unwrap();
        let s = &m.morceaux[0].sommets;
        assert_eq!(s[1].position, [0.;3]); assert_eq!(s[5].position, [1.,1.,0.]);
        for doc in [
            DOC.replace(r#""byteOffset":4,"#, r#""byteOffset":4294967295,"#),
            DOC.replace(r#""count":4"#, r#""count":4294967295"#),
            DOC.replace(r#""byteStride":8"#, r#""byteStride":252"#),
            DOC.replace(r#""byteLength":32"#, r#""byteLength":28"#),
            DOC.replace(r#""material":0"#, r#""material":99"#),
            DOC.replace(r#""byteLength":44"#, r#""byteLength":4294967295"#),
        ] { assert!(lire(&glb(&doc, BIN), None).is_err()); }
        for i in [32,36] {
            let mut bin = BIN.to_vec(); bin[i] = 4;
            assert!(lire(&glb(DOC, &bin), None).is_err());
        }
        let mut budget = Budget(64);
        assert!(budget.tableau::<Sommet>(usize::MAX).is_err());
    }
    #[test] fn limites_signalees() {
        let doc = br#"{"asset":{"version":"2.0"},"extensionsRequired":["TEST_inconnu","TEST_autre"]}"#;
        let e = lire(doc, None).unwrap_err();
        assert!(e.message.contains("TEST_inconnu")); assert_eq!(e.non_pris_en_charge["extensions exigées inconnues"], 2);
        let doc = r#"{"asset":{"version":"2.0"},"animations":[{},{}],"skins":[{}],
            "extensionsRequired":["EXT_meshopt_compression","KHR_draco_mesh_compression"],
            "buffers":[{"byteLength":16}],"bufferViews":[{"buffer":0,"byteLength":16,"extensions":{"EXT_meshopt_compression":{}}}],
            "accessors":[{"bufferView":0},{}],"meshes":[{"primitives":[{"attributes":{"POSITION":0}},
            {"attributes":{"POSITION":1},"targets":[{}],"extensions":{"KHR_draco_mesh_compression":{}}}]}]}"#;
        let m = lire(doc.as_bytes(), None).unwrap();
        assert!(m.morceaux.is_empty());
        for (k,n) in [("animations",2),("peaux",1),("formes clés",1),("Draco",1),("meshopt",1)] {
            assert_eq!(m.non_pris_en_charge[k], n);
        }
    }
    #[test] fn deux_mille_fichiers_abimes() {
        let mut graine = 0x31415926u32;
        let mut tire = || { graine = graine.wrapping_mul(1664525).wrapping_add(1013904223); (graine >> 8) as usize };
        let binaire = glb(DOC, BIN);
        let texte = DOC.replace(r#""byteLength":44"#, r#""byteLength":44,"uri":"data:,%00%00%00%63%00%00%00%00%01%00%00%63%FF%00%00%00%00%01%00%63%00%FF%00%00%09%09%09%63%FF%FF%00%00%03%01%01%00%00%01%02%03%07%06%05%04""#);
        assert!(lire(texte.as_bytes(), None).is_ok());
        for i in 0..2000 {
            let mut t = if i%2 == 0 { binaire.clone() } else { texte.as_bytes().to_vec() };
            if i%5 == 0 { t.truncate(tire()%t.len()); }
            else {
                for _ in 0..=tire()%4 {
                    let j = if i%4 == 0 { t.len()-1-tire()%BIN.len() } else { tire()%t.len() };
                    t[j] ^= (1+tire()%255) as u8;
                }
            }
            let _ = lire(&t, None);
        }
    }

    #[test] fn bibliotheque() {
        let racine = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../library/modeles");
        if !racine.try_exists().unwrap() { eprintln!("library/modeles absent, essai sauté"); return; }
        let debut = std::time::Instant::now();
        let (mut ok, mut refus, mut poses, mut morceaux) = (0, 0, 0, 0);
        let mut dossiers = vec![racine];
        while let Some(d) = dossiers.pop() {
            for entree in fs::read_dir(d).unwrap() {
                let e = entree.unwrap();
                let p = e.path();
                if e.file_type().unwrap().is_dir() { dossiers.push(p); continue; }
                if !p.extension().is_some_and(|s| s.eq_ignore_ascii_case("glb") || s.eq_ignore_ascii_case("gltf")) { continue; }
                match ouvrir(&p) {
                    Ok(m) if m.poses.is_empty() => { refus += 1; eprintln!("{} : aucune pose", p.display()); }
                    Ok(m) => { ok += 1; poses += m.poses.len(); morceaux += m.morceaux.len(); }
                    Err(e) => { refus += 1; eprintln!("{} : {e}", p.display()); }
                }
            }
        }
        eprintln!("Bibliothèque : {ok} réussis, {refus} refusés, {morceaux} morceaux, {poses} poses en {:.3} s", debut.elapsed().as_secs_f64());
        assert_eq!(refus, 0);
    }
}
