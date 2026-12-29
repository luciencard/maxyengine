//! Lecture stricte du JSON des projets, sans dépendance. Les positions comptent les caractères, à partir de 1.
use std::{collections::BTreeMap, fmt};

#[derive(Debug, PartialEq)]
pub enum Valeur {
    Null, Booleen(bool), Nombre(f64), Texte(String), Tableau(Vec<Valeur>), Objet(BTreeMap<String, Valeur>),
}
impl Valeur {
    pub fn champ(&self, nom: &str) -> &Self {
        if let Self::Objet(o) = self { o.get(nom).unwrap_or(&Self::Null) } else { &Self::Null }
    }
    pub fn texte(&self) -> Option<&str> { if let Self::Texte(s) = self { Some(s) } else { None } }
}

#[derive(Debug, PartialEq)]
pub struct Erreur { pub ligne: usize, pub colonne: usize, pub message: &'static str }
impl fmt::Display for Erreur {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result { write!(f, "ligne {}, colonne {} : {}", self.ligne, self.colonne, self.message) }
}
impl std::error::Error for Erreur {}

pub fn lire_octets(octets: &[u8]) -> Result<Valeur, Erreur> {
    let texte = std::str::from_utf8(octets).map_err(|e| {
        let debut = String::from_utf8_lossy(&octets[..e.valid_up_to()]);
        Lecteur { texte: &debut, reste: "" }.erreur("UTF-8 incorrect")
    })?;
    lire(texte)
}

pub fn lire(texte: &str) -> Result<Valeur, Erreur> {
    let mut l = Lecteur { texte, reste: texte };
    let v = l.valeur(0)?;
    l.blancs();
    if !l.reste.is_empty() { return Err(l.erreur("texte après la valeur")); }
    Ok(v)
}

// Le début de « reste » est toujours une limite de caractère UTF-8.
struct Lecteur<'a> { texte: &'a str, reste: &'a str }
impl Lecteur<'_> {
    fn erreur(&self, message: &'static str) -> Erreur {
        let (mut ligne, mut colonne, mut cr) = (1, 1, false);
        for c in self.texte[..self.texte.len() - self.reste.len()].chars() {
            match c {
                '\n' if cr => (),
                '\n' | '\r' => { ligne += 1; colonne = 1; }
                _ => colonne += 1,
            }
            cr = c == '\r';
        }
        Erreur { ligne, colonne, message }
    }
    fn blancs(&mut self) { self.reste = self.reste.trim_start_matches([' ', '\t', '\n', '\r']); }
    fn prend(&mut self, s: &str) -> bool {
        if let Some(r) = self.reste.strip_prefix(s) { self.reste = r; true } else { false }
    }
    fn valeur(&mut self, niveau: usize) -> Result<Valeur, Erreur> {
        self.blancs();
        match self.reste.as_bytes().first() {
            Some(b'[' | b'{') if niveau >= 128 => Err(self.erreur("plus de 128 niveaux")),
            Some(b'[') => {
                self.prend("["); self.blancs();
                let mut t = Vec::new();
                if !self.prend("]") {
                    loop {
                        t.push(self.valeur(niveau + 1)?); self.blancs();
                        if self.prend("]") { break; }
                        if !self.prend(",") { return Err(self.erreur("virgule ou ] attendu")); }
                    }
                }
                Ok(Valeur::Tableau(t))
            }
            Some(b'{') => {
                self.prend("{"); self.blancs();
                let mut o = BTreeMap::new();
                if !self.prend("}") {
                    loop {
                        self.blancs(); let nom = self.chaine()?; self.blancs();
                        if !self.prend(":") { return Err(self.erreur("deux-points attendu")); }
                        o.insert(nom, self.valeur(niveau + 1)?); self.blancs();
                        if self.prend("}") { break; }
                        if !self.prend(",") { return Err(self.erreur("virgule ou } attendu")); }
                    }
                }
                Ok(Valeur::Objet(o))
            }
            Some(b'"') => self.chaine().map(Valeur::Texte),
            Some(b'-' | b'0'..=b'9') => self.nombre().map(Valeur::Nombre),
            _ if self.prend("true") => Ok(Valeur::Booleen(true)),
            _ if self.prend("false") => Ok(Valeur::Booleen(false)),
            _ if self.prend("null") => Ok(Valeur::Null),
            _ => Err(self.erreur("valeur JSON attendue")),
        }
    }
    fn chiffres(&mut self) -> Result<(), Erreur> {
        let n = self.reste.len();
        self.reste = self.reste.trim_start_matches(|c: char| c.is_ascii_digit());
        if self.reste.len() == n { return Err(self.erreur("chiffre attendu")); }
        Ok(())
    }
    fn nombre(&mut self) -> Result<f64, Erreur> {
        let debut = self.reste;
        self.prend("-");
        if !self.prend("0") { self.chiffres()?; }
        if self.prend(".") { self.chiffres()?; }
        if self.prend("e") || self.prend("E") {
            if !self.prend("+") { self.prend("-"); }
            self.chiffres()?;
        }
        debut[..debut.len() - self.reste.len()].parse::<f64>().ok().filter(|v| v.is_finite())
            .ok_or_else(|| self.erreur("nombre hors limites"))
    }
    fn hexa(&mut self) -> Result<u32, Erreur> {
        let mut n = 0;
        for _ in 0..4 {
            let d = self.reste.chars().next().and_then(|c| c.to_digit(16)).ok_or_else(|| self.erreur("chiffre hexadécimal attendu"))?;
            n = n * 16 + d; self.reste = &self.reste[1..];
        }
        Ok(n)
    }
    fn unicode(&mut self) -> Result<char, Erreur> {
        let mut n = self.hexa()?;
        if (0xd800..=0xdbff).contains(&n) {
            if !self.prend("\\u") { return Err(self.erreur("paire UTF-16 incomplète")); }
            let bas = self.hexa()?;
            if !(0xdc00..=0xdfff).contains(&bas) { return Err(self.erreur("paire UTF-16 incorrecte")); }
            n = 0x10000 + ((n - 0xd800) << 10) + (bas - 0xdc00);
        }
        char::from_u32(n).ok_or_else(|| self.erreur("code Unicode incorrect"))
    }
    fn chaine(&mut self) -> Result<String, Erreur> {
        if !self.prend("\"") { return Err(self.erreur("guillemet attendu")); }
        let mut s = String::new();
        loop {
            let fin = self.reste.find(|c: char| c == '"' || c == '\\' || c < ' ').unwrap_or(self.reste.len());
            s.push_str(&self.reste[..fin]); self.reste = &self.reste[fin..];
            if self.prend("\"") { return Ok(s); }
            if !self.prend("\\") { return Err(self.erreur(if self.reste.is_empty() { "chaîne non terminée" } else { "caractère de contrôle" })); }
            let c = match self.reste.chars().next() {
                Some(c @ ('"' | '\\' | '/' | 'b' | 'f' | 'n' | 'r' | 't' | 'u')) => c,
                _ => return Err(self.erreur("échappement inconnu")),
            };
            self.reste = &self.reste[1..];
            s.push(match c {
                'b' => '\x08', 'f' => '\x0c', 'n' => '\n', 'r' => '\r', 't' => '\t', 'u' => self.unicode()?, _ => c,
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn texte_nombres_et_echappements() {
        let v = lire(r#" {"clé":"été 水 \uD83D\uDE00\u00e9\"\\\/\b\f\n\r\t","t":[true,false,null,-0.125E+2,{},[]],"a":0,"a":1} "#).unwrap();
        assert_eq!(v.champ("clé").texte(), Some("été 水 \u{1f600}é\"\\/\x08\x0c\n\r\t"));
        assert_eq!(v.champ("a"), &Valeur::Nombre(1.0));
        assert_eq!(v.champ("t"), &Valeur::Tableau(vec![Valeur::Booleen(true), Valeur::Booleen(false), Valeur::Null, Valeur::Nombre(-12.5), Valeur::Objet(BTreeMap::new()), Valeur::Tableau(vec![])]));
    }
    #[test] fn erreurs_et_positions() {
        for s in ["", "nul", "null true", "+1", "01", "-", "1.", ".1", "1e", "1E-", "1e999", "NaN", "[1,]", "{,}", "{\"a\":0,}", "{\"a\" 2}", "\"a\n\"", "\"\\", r#""\q""#, r#""\u12é0""#, r#""\udc01""#, r#""\ud800""#, r#""\ud800\u0030""#] {
            assert!(lire(s).is_err(), "{s:?}");
        }
        let e = lire("[\r\n \"été\", ?]").unwrap_err();
        assert_eq!((e.ligne, e.colonne), (2, 9));
        let e = lire_octets(b"[\n\"\xc3\xa9\xff\"]").unwrap_err();
        assert_eq!((e.ligne, e.colonne, e.message), (2, 3, "UTF-8 incorrect"));
    }
    #[test] fn limite_de_profondeur() {
        let imbrique = |n| format!("{}0{}", "[".repeat(n), "]".repeat(n));
        assert!(lire(&imbrique(128)).is_ok());
        assert!(lire(&imbrique(129)).is_err());
        assert!(lire(&"{\"a\":".repeat(10000)).is_err());
    }
    #[test] fn deux_mille_textes_sans_panique() {
        let mut graine = 234729u32;
        let mut tire = || { graine = graine.wrapping_mul(1664525).wrapping_add(1013904223); (graine >> 8) as usize };
        let lettres: Vec<_> = " []{},:\"\\uabcdef0123456789-+.eE\n\r\t\0é東\u{1f600}".chars().collect();
        for i in 0..2000 {
            let mut s = ["", "\"", "{\"a\":", "[", "\"\\u", "0."][i % 6].to_owned();
            for _ in 0..tire() % 128 { s.push(lettres[tire() % lettres.len()]); }
            let _ = lire(&s);
        }
    }
}
