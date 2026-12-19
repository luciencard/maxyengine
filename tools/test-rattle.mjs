// Essais du traducteur Rattle (renderer/rattle.js) : node tools/test-rattle.mjs
import { compileRattle, rattleScript, rtTemplate } from '../renderer/rattle.js';
let ok = 0, ko = 0;
const check = (name, got, want) => { const g = typeof got === 'string' ? got : JSON.stringify(got), w = typeof want === 'string' ? want : JSON.stringify(want); if (want instanceof RegExp ? want.test(g) : g === w) ok++; else { ko++; console.log(`RATÉ ${name}\n   reçu    ${g}\n   attendu ${want instanceof RegExp ? want : w}`); } };
const HEAD = '#![dialect(Rust)]\nuse maxy::*;\nuse std::collections::HashMap;\n#[derive(Default)]\nstruct S { n: i32 }\n';
const maxy = { vars: {}, axis: () => 1, key: () => false, keyPressed: () => false, time: 2, random: () => 0, send() {}, find: n => (n === 'Ami' ? me('Ami') : null), ui: () => ({}) };
const me = (name = 'Moi') => ({ name, x: 0, y: 0, z: 0, direction: 90, size: 100, visible: true, rotation: { x: 0, y: 0, z: 0 }, position: {}, moved: [], move(...a) { this.moved.push(a); }, moveForward(d) { this.z += d; }, rotate() {}, jump() {} });
/** Lance un script : body va dans start(), top en dehors. Renvoie les lignes affichées, ou l'erreur. */
const run = (body, top = '', o = me()) => { const out = []; try { const s = rattleScript({ src: `${HEAD}${top}\nimpl Script for S {\nfn start(&mut self, me: &mut Object) {\n${body}\n}\n}`, rel: 'scripts/t.rt', maxy, me: o, print: t => out.push(t) }); s.start(); return out; } catch (e) { return 'ERREUR ' + e.message; } };
const p = (name, body, want, top) => check(name, run(body, top), want);

p('calcul', 'let a = 7; let b = 2; println!("{} {} {} {}", a / b, a % b, -a / b, 7.0 / 2.0);', ['3 1 -3 3.5']);
p('ombre et mut', 'let x = 1; let x = x + 1; let mut y = x; y += 3; y *= 2; println!("{x} {y}");', ['2 10']);
p('si expression', 'let a = if 3 > 2 { "oui" } else { "non" }; println!("{}", a);', ['oui']);
p('boucles', 'let mut s = 0; for i in 0..5 { if i == 3 { continue; } s += i; } let mut n = 0; while n < 10 { n += 3; } let r = loop { n -= 1; if n < 5 { break n * 2; } }; println!("{s} {n} {r}");', ['7 4 8']);
p('boucle étiquetée', "let mut c = 0; 'a: for i in 0..10 { for j in 0..10 { if j == 2 { continue 'a; } if i == 3 { break 'a; } c += 1; } } println!(\"{c}\");", ['6']);
p('vecteurs', 'let mut v = vec![3, 1, 2]; v.push(5); v.sort(); let t: i32 = v.iter().sum(); let d: Vec<i32> = v.iter().map(|x| x * 2).filter(|x| *x > 2).collect(); println!("{:?} {} {:?} {}", v, t, d, v.len());', ['[1, 2, 3, 5] 11 [4, 6, 10] 4']);
p('iter_mut', 'let mut v = vec![1, 2, 3]; for x in v.iter_mut() { *x += 10; } for x in &mut v { *x *= 2; } v[0] = 5; println!("{:?}", v);', ['[5, 24, 26]']);
p('struct et méthodes', 'let mut b = Balle::new(2.0); b.avance(0.5); println!("{} {:?}", b.x, b);', ['1 Balle { x: 1.0, v: 2.0 }'].map(s => s.replace('1.0', '1').replace('2.0', '2')), '#[derive(Debug, Clone)] struct Balle { x: f32, v: f32 } impl Balle { fn new(v: f32) -> Self { Self { x: 0.0, v } } fn avance(&mut self, dt: f32) { self.x += self.v * dt; } }');
p('enum et match', 'for e in [Etat::Repos, Etat::Court(3.5), Etat::Mort { par: "loup".to_string() }] { let t = match &e { Etat::Repos => "repos".to_string(), Etat::Court(v) if *v > 3.0 => format!("vite {v}"), Etat::Court(_) => "lent".into(), Etat::Mort { par } => format!("tué par {}", par) }; println!("{t}"); }', ['repos', 'vite 3.5', 'tué par loup'], 'enum Etat { Repos, Court(f32), Mort { par: String } }');
p('Copy', 'let a = P { x: 1 }; let mut b = a; b.x = 9; println!("{} {}", a.x, b.x);', ['1 9'], '#[derive(Clone, Copy)] struct P { x: i32 }');
p('&mut scalaire', 'let mut n = 4; double(&mut n); let r = &mut n; *r += 1; println!("{}", n);', ['9'], 'fn double(n: &mut i32) { *n *= 2; }');
p('&mut champ et case', 'let mut v = vec![1, 2]; double(&mut v[1]); self.n = 3; double(&mut self.n); println!("{:?} {}", v, self.n);', ['[1, 4] 6'], 'fn double(n: &mut i32) { *n *= 2; }');
p('écrire à travers &mut struct', 'let mut a = P { x: 1 }; change(&mut a); println!("{}", a.x);', ['7'], 'struct P { x: i32 } fn change(p: &mut P) { *p = P { x: 7 }; }');
p('Option', 'let v = vec![4, 8]; if let Some(x) = v.iter().find(|x| **x > 5) { println!("{x}"); } let Some(y) = v.first() else { return; }; println!("{} {}", y, v.get(9).is_none()); println!("{}", v.iter().max().unwrap_or(&0));', ['8', '4 true', '8']);
p('Result et ?', 'println!("{:?} {:?}", lit("12"), lit("x").is_err()); match lit("5") { Ok(n) => println!("{n}"), Err(e) => println!("{e}") }', ['Ok(13) true', '6'], 'fn lit(s: &str) -> Result<i32, String> { let n = s.parse::<i32>().map_err(|e| e.to_string())?; Ok(n + 1) }');
p('HashMap', 'let mut m: HashMap<String, i32> = HashMap::new(); for w in "a b a".split(\' \') { *m.entry(w.to_string()).or_insert(0) += 1; } println!("{} {:?}", m["a"], m.get("z")); for (_, v) in m.iter_mut() { *v += 1; } println!("{}", m.values().sum::<i32>());', ['2 None', '5']);
p('HashSet', 'let mut s = HashSet::new(); s.insert(3); s.insert(3); println!("{} {}", s.len(), s.contains(&3));', ['1 true'], 'use std::collections::HashSet;');
p('trait', 'let f: Vec<Box<dyn Forme>> = vec![Box::new(Rond { r: 1.0 }), Box::new(Carre { c: 2.0 })]; for x in f.iter() { println!("{:.2} {}", x.aire(), x.nom()); }', ['3.14 forme', '4.00 carré'], 'trait Forme { fn aire(&self) -> f32; fn nom(&self) -> String { "forme".to_string() } } struct Rond { r: f32 } struct Carre { c: f32 } impl Forme for Rond { fn aire(&self) -> f32 { self.r * self.r * std::f32::consts::PI } } impl Forme for Carre { fn aire(&self) -> f32 { self.c * self.c } fn nom(&self) -> String { "carré".into() } }');
p('générique', 'println!("{} {}", grand(3, 8), grand(2.5, 1.0));', ['8 2.5'], 'fn grand<T: PartialOrd>(a: T, b: T) -> T { if a > b { a } else { b } }');
p('format', 'println!("{:>5}|{:<4}|{:03}|{:.1}|{:+}|{{}}|{:^5}", 42, "ab", 7, 3.14159, 5, "x");', ['   42|ab  |007|3.1|+5|{}|  x  ']);
p('textes', 'let s = "Été chaud"; println!("{} {} {} {}", s.len(), s.chars().count(), s.to_uppercase(), s.replace("chaud", "frais")); let mut t = String::new(); t.push_str("ab"); t.push(\'c\'); println!("{t} {:?}", t.pop());', ['11 9 ÉTÉ CHAUD Été frais', /./].slice(0, 1).concat(['abc Some("c")']));
p('opérateurs', 'let a = V { x: 1 } + V { x: 2 }; println!("{}", a.x);', ['3'], 'struct V { x: i32 } impl std::ops::Add for V { type Output = V; fn add(self, o: V) -> V { V { x: self.x + o.x } } }');
p('Vec3', 'let a = Vec3::new(1.0, 2.0, 2.0); let b = a * 2.0 + Vec3::new(0.0, 1.0, 0.0); println!("{} {} {}", a.length(), b.y, me.position().x);', ['3 5 0']);
p('Display', 'println!("{}", P { x: 4 });', ['<4>'], 'struct P { x: i32 } impl std::fmt::Display for P { fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result { write!(f, "<{}>", self.x) } }');
p('tuple', 'let (a, mut b) = (1, "z".to_string()); b += "y"; let t = (a, b.clone()); println!("{} {} {:?}", t.0, t.1, t);', ['1 zy (1, "zy")']);
p('motifs', 'for n in [0, 5, 12] { println!("{}", match n { 0 => "zéro", 1..=9 => "petit", _ => "grand" }); } let a = [1, 2, 3]; if let [x, .., z] = a { println!("{x}{z}"); }', ['zéro', 'petit', 'grand', '13']);
p('fermeture', 'let mut t = 0; let mut f = |x: i32| { t += x; }; f(2); f(3); println!("{t}");', ['5']);
p('retain et take', 'let mut v = vec![1, 2, 3, 4]; v.retain(|x| x % 2 == 0); let mut o = Some(5); let p = o.take(); println!("{:?} {:?} {:?}", v, o, p);', ['[2, 4] None Some(5)']);
p('conversions', 'let a = 3.9_f32 as i32; let b = 300 as u8; let c = -1.0_f32 as u32; let d = 5 as f32 / 2.0; println!("{a} {b} {c} {d}");', ['3 44 0 2.5']);
p('objet', 'me.x += 5.0; me.move_forward(2.0); println!("{} {} {}", me.x, me.z, me.name()); if let Some(a) = find("Ami") { println!("{}", a.name()); } println!("{}", find("X").is_none());', ['5 2 Moi', 'Ami', 'true']);
p('récursif', 'println!("{}", fib(15));', ['610'], 'fn fib(n: u32) -> u32 { if n < 2 { n } else { fib(n - 1) + fib(n - 2) } }');
p('&& avec let', 'let a = Some(3); if let Some(x) = a && x > 2 { println!("ok {x}"); } else { println!("non"); }', ['ok 3']);
p('mem::swap', 'let mut a = vec![1]; let mut b = vec![2, 3]; std::mem::swap(&mut a, &mut b); println!("{:?} {:?}", a, b);', ['[2, 3] [1]']);
p('iterateur perso', 'let mut s = 0; for x in (Compte { n: 0 }) { s += x; } println!("{s}");', ['6'], 'struct Compte { n: i32 } impl Iterator for Compte { type Item = i32; fn next(&mut self) -> Option<i32> { self.n += 1; if self.n < 4 { Some(self.n) } else { None } } }');
p('tri', 'let mut v = vec![(2, "b"), (1, "a")]; v.sort_by_key(|x| x.0); let mut f = vec![2.5, 1.5]; f.sort_by(|a, b| b.partial_cmp(a).unwrap()); println!("{:?} {:?}", v, f);', [/./].slice(1).concat(['[(1, "a"), (2, "b")] [2.5, 1.5]']));
// Contrats
const C = 'fn ajoute(a: i32, g: i32) -> i32 requires { 0 ≤ g } ensures { result ≡ a + g } { a + g } fn faux(a: i32) -> i32 ensures { result > a } { a }';
p('contrat tenu', 'println!("{}", ajoute(1, 2));', ['3'], C);
p('requires cassé', 'ajoute(1, -2);', /requires.*0 ≤ g/, C);
p('ensures cassé', 'faux(1);', /ensures.*result > a/, C);
// Erreurs pendant le jeu : message et ligne
p('indice', 'let v = vec![1];\nlet i = 4;\nprintln!("{}", v[i]);', /ligne 11 : indice 4 hors/);
p('débordement', 'let a: u8 = 250; let b = a + 10; println!("{b}");', /trop grand pour un u8/);
p('négatif', 'let v: Vec<i32> = vec![]; let n = v.len() - 1; println!("{n}");', /négatif/);
p('zéro', 'let z = 0; println!("{}", 4 / z);', /division par zéro/);
p('unwrap', 'let o: Option<i32> = None; o.unwrap();', /unwrap\(\) sur None/);
p('sans fin', 'loop { }', /boucle sans fin/);
// Erreurs de types : message utile et bonne ligne
const bad = (name, body, want, top) => p(name, body, want, top);
bad('type', 'let a: i32 = "x";', /ligne 9 : .*i32 attendu, String reçu/);
bad('float entier', 'me.x += 5;', /ligne 9 : .*5\.0/);
bad('non mut', 'let a = 1;\na = 2;', /ligne 10 : .*let mut a/);
bad('inconnu', 'let vitesse = 1; println!("{}", vitese);', /vitesse/);
bad('match incomplet', 'let e = E::A; match e { E::A => {} }', /il manque B/, 'enum E { A, B }');
bad('champ', 'self.m = 2;', /pas de champ « m »/);
bad('méthode', 'me.saute(3.0);', /pas de méthode « saute »/);
bad('point-virgule', 'let a = 1\nlet b = 2;', /ligne 10 : .*;/);
bad('accolade', 'if true { ', /accolade|attendu/);
bad('unsafe', 'unsafe { }', /unsafe/);
// Un vrai petit jeu, comme une IA l'écrirait
const JEU = `#![dialect(Rust)]
use maxy::*;

#[derive(Clone, Copy, PartialEq, Debug)]
enum Phase { Attente, Vague(u32), Fini }

#[derive(Clone, Debug)]
struct Ennemi { pos: Vec3, vie: i32, vitesse: f32 }

struct Arene { phase: Phase, ennemis: Vec<Ennemi>, score: u32, minuteur: f32, cible: Option<usize> }

const VIE_MAX: i32 = 3;

impl Arene {
    fn vague(&mut self, n: u32) {
        self.ennemis = (0..n).map(|i| Ennemi { pos: Vec3::new(i as f32 * 2.0, 0.0, 10.0), vie: VIE_MAX, vitesse: 1.0 + n as f32 * 0.5 }).collect();
        self.phase = Phase::Vague(n);
    }
    fn proche(&self, p: Vec3) -> Option<usize> {
        self.ennemis.iter().enumerate()
            .min_by(|(_, a), (_, b)| a.pos.distance(p).partial_cmp(&b.pos.distance(p)).unwrap())
            .map(|(i, _)| i)
    }
}

impl Script for Arene {
    fn new() -> Self { Arene { phase: Phase::Attente, ennemis: Vec::new(), score: 0, minuteur: 1.0, cible: None } }
    fn update(&mut self, me: &mut Object, dt: f32) {
        match self.phase {
            Phase::Attente => {
                self.minuteur -= dt;
                if self.minuteur <= 0.0 { self.vague(2); }
            }
            Phase::Vague(n) => {
                let joueur = me.position();
                for e in self.ennemis.iter_mut() {
                    let d = (joueur - e.pos).normalize();
                    e.pos += d * e.vitesse * dt;
                }
                self.cible = self.proche(joueur);
                if let Some(i) = self.cible {
                    self.ennemis[i].vie -= 1;
                    if self.ennemis[i].vie <= 0 { self.ennemis.remove(i); self.score += 10 * n; }
                }
                if self.ennemis.is_empty() {
                    if n >= 3 { self.phase = Phase::Fini; println!("Fini : {} points", self.score); } else { self.vague(n + 1); }
                }
            }
            Phase::Fini => {}
        }
        set_number_var("score", self.score as f32);
    }
}`;
{ const l = [], c = compileRattle(JEU, 'arene.rt'); check('jeu : types', c.errors, []); if (!c.errors.length) { const s = rattleScript({ src: JEU, rel: 'arene.rt', maxy, me: me(), print: x => l.push(x) }); try { for (let i = 0; i < 100; i++) s.update(0.1); check('jeu : joué', [l, maxy.vars.score], [['Fini : 130 points'], 130]); } catch (e) { check('jeu : joué', e.message, ''); } } }
p('copie de champ', 'let mut a = Vec3::new(1.0, 0.0, 0.0); let b = a; a.x = 5.0; let mut v = vec![a]; let mut c = v[0]; c.x = 9.0; v[0].y = 2.0; println!("{} {} {} {}", b.x, a.x, c.x, v[0].y);', ['1 5 9 2']);
p('ordre évalué', 'let mut v = vec![1, 2, 3]; let n = v.len() + { v.push(4); v.len() }; println!("{n}");', ['7']);
p('while let', 'let mut v = vec![1, 2]; while let Some(x) = v.pop() { println!("{x}"); }', ['2', '1']);
p('bool retour anticipé', 'println!("{} {}", pair(4), pair(3));', ['vrai faux'], 'fn pair(n: i32) -> &\'static str { if n % 2 == 0 { return "vrai"; } "faux" }');
p('as dans format', 'let a = 7; println!("{:.1} {}", a as f32 / 2.0, a as f32);', ['3.5 7']);
p('ghost', 'let mut b = Bourse { or: 3 }; b.paye(5);', /ghost positif/, 'struct Bourse { or: i32, ghost positif: { 0 ≤ or } } impl Bourse { fn paye(&mut self, n: i32) { self.or -= n; } }');
p('old', 'let mut b = Bourse { or: 3 }; b.gagne(5); println!("{}", b.or);', ['8'], 'struct Bourse { or: i32 } impl Bourse { fn gagne(&mut self, n: i32) requires { 0 ≤ n } ensures { self.new.or ≡ self.old.or + n } { self.or += n; } }');
p('nom réservé', 'let class = 1; let var = 2; println!("{}", class + var);', ['3']);
p('échappement', 'println!("{}", "<b>\\"`${1+1}`\\\\");', ['<b>"`${1+1}`\\']);
for (const t of ['2d','3d']) { const c = compileRattle(rtTemplate(t, 'Héros 1'), 'a.rt'); check('modèle ' + t, c.errors, []); if (!c.errors.length) { const o = me(), l = []; const s = rattleScript({ src: rtTemplate(t, 'Héros 1'), rel: 'a.rt', maxy, me: o, print: x => l.push(x) }); s.update(0.5); s.onClick(); check('modèle joué ' + t, [t === '2d' ? o.x : o.z, l[0]], [t === '2d' ? 120 : 2.5, 'Moi : 10 points']); } }
console.log(`${ok} réussis, ${ko} ratés`); process.exit(ko ? 1 : 0);
