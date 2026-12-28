// MaxyEngine en C++. Un script = une classe qui hérite de maxy::Script, et MAXY_SCRIPT(Classe) à la fin.
// Ce fichier n'utilise pas <string> ni <vector> : ils multiplient par dix le temps de compilation. Text et List les remplacent.
// Tu peux quand même écrire #include <vector> dans ton script.
#pragma once
#include "maxy_abi.h"
#include <math.h>
#include <stddef.h>
#include <stdlib.h>
#include <string.h>

// Sans lignes de débogage, le code d'ici recopié dans un script porte la ligne du script : une erreur montre ton code, pas celui-ci.
#pragma clang attribute push(__attribute__((nodebug)), apply_to = hasType(functionType))
namespace maxy {

/// Un texte prêté : accepte "un texte", un Text ou un std::string.
struct TextRef {
  const char *p = ""; int n = 0;
  constexpr TextRef() = default;
  constexpr TextRef(const char *t) : p(t ? t : ""), n(t ? (int)__builtin_strlen(t) : 0) {}
  constexpr TextRef(const char *t, int len) : p(t), n(len) {}
  template <class S> requires requires(const S &s) { s.data(); s.size(); } constexpr TextRef(const S &s) : p(s.data()), n(s.size()) {}
};
inline bool same(TextRef a, TextRef b) { return a.n == b.n && !memcmp(a.p, b.p, (size_t)a.n); }

/// Un texte (UTF-8) : Text nom = "Zoé"; nom += " gagne"; if (nom == "…")
class Text {
  char *p_ = nullptr; int n_ = 0, cap_ = 0;
  void room(int n) { if (n + 1 <= cap_) return; cap_ = n + 1 < 2 * cap_ ? 2 * cap_ : n + 16; char *q = (char *)realloc(p_, (size_t)cap_); if (!q) abort(); p_ = q; }
public:
  Text() = default;
  Text(TextRef t) { *this += t; }
  Text(const char *t) : Text(TextRef(t)) {}
  Text(const Text &o) : Text(TextRef(o.data(), o.n_)) {}
  Text(Text &&o) : p_(o.p_), n_(o.n_), cap_(o.cap_) { o.p_ = nullptr; o.n_ = o.cap_ = 0; }
  template <class S> requires requires(const S &s) { s.data(); s.size(); s.substr(); } Text(const S &s) : Text(TextRef(s)) {}
  ~Text() { free(p_); }
  Text &operator=(Text o) { char *p = p_; int n = n_, c = cap_; p_ = o.p_; n_ = o.n_; cap_ = o.cap_; o.p_ = p; o.n_ = n; o.cap_ = c; return *this; }
  Text &operator+=(TextRef t) { if (t.n > 0) { const ptrdiff_t own = p_ && t.p >= p_ && t.p <= p_ + n_ ? t.p - p_ : -1; room(n_ + t.n); memcpy(p_ + n_, own >= 0 ? p_ + own : t.p, (size_t)t.n); n_ += t.n; p_[n_] = 0; } return *this; }
  const char *data() const { return p_ ? p_ : ""; }
  const char *c_str() const { return data(); }
  /// Longueur en octets (une lettre accentuée en compte deux).
  int size() const { return n_; }
  bool empty() const { return !n_; }
  bool contains(TextRef t) const { for (int i = 0; i + t.n <= n_; i++) if (!memcmp(data() + i, t.p, (size_t)t.n)) return true; return false; }
  bool starts_with(TextRef t) const { return t.n <= n_ && !memcmp(data(), t.p, (size_t)t.n); }
  /// Texte de n octets à remplir (utilisé par le moteur).
  char *resize(int n) { room(n); p_[n] = 0; n_ = n; return p_; }
  friend bool operator==(const Text &a, const Text &b) { return same(a, b); }
  friend bool operator==(const Text &a, const char *b) { return same(a, b); }
  friend Text operator+(Text a, TextRef b) { a += b; return a; }
};

struct Vec3 {
  float x = 0, y = 0, z = 0;
  constexpr Vec3 operator+(Vec3 o) const { return {x + o.x, y + o.y, z + o.z}; }
  constexpr Vec3 operator-(Vec3 o) const { return {x - o.x, y - o.y, z - o.z}; }
  constexpr Vec3 operator*(float k) const { return {x * k, y * k, z * k}; }
  constexpr Vec3 operator/(float k) const { return {x / k, y / k, z / k}; }
  constexpr Vec3 operator-() const { return {-x, -y, -z}; }
  Vec3 &operator+=(Vec3 o) { return *this = *this + o; }
  Vec3 &operator-=(Vec3 o) { return *this = *this - o; }
  Vec3 &operator*=(float k) { return *this = *this * k; }
  constexpr float dot(Vec3 o) const { return x * o.x + y * o.y + z * o.z; }
  constexpr Vec3 cross(Vec3 o) const { return {y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x}; }
  float length() const { return ::sqrtf(dot(*this)); }
  Vec3 normalized() const { const float l = length(); return l > 0 ? *this / l : Vec3{}; }
};

namespace detail {
  struct Here {};
  /** Un nombre qui se lit et s'écrit dans le moteur : me.x += 1 */
  struct Prop {
    int id, p;
    operator float() const { return (float)maxy_object_get(id, p); }
    Prop &operator=(double v) { maxy_object_set(id, p, v); return *this; }
    Prop &operator=(const Prop &o) { return *this = (double)(float)o; }
    Prop &operator+=(double v) { return *this = maxy_object_get(id, p) + v; }
    Prop &operator-=(double v) { return *this = maxy_object_get(id, p) - v; }
    Prop &operator*=(double v) { return *this = maxy_object_get(id, p) * v; }
    Prop &operator/=(double v) { return *this = maxy_object_get(id, p) / v; }
  };
}
}  // namespace maxy
inline void *operator new(size_t, void *p, maxy::detail::Here) noexcept { return p; }
inline void operator delete(void *, void *, maxy::detail::Here) noexcept {}
namespace maxy {

// ---------- Textes ----------
inline Text to_text(TextRef t) { return Text(t); }
inline Text to_text(const char *t) { return Text(t); }
inline Text to_text(const Text &t) { return t; }
inline Text to_text(char c) { return Text(TextRef(&c, 1)); }
inline Text to_text(bool b) { return b ? "true" : "false"; }
inline Text to_text(unsigned long long v) { char b[24]; int i = 24; do b[--i] = (char)('0' + v % 10); while (v /= 10); return TextRef(b + i, 24 - i); }
inline Text to_text(long long v) { Text t; if (v < 0) t += "-"; t += to_text(v < 0 ? 0ull - (unsigned long long)v : (unsigned long long)v); return t; }
inline Text to_text(int v) { return to_text((long long)v); }
inline Text to_text(long v) { return to_text((long long)v); }
inline Text to_text(unsigned v) { return to_text((unsigned long long)v); }
inline Text to_text(unsigned long v) { return to_text((unsigned long long)v); }
/// 6 décimales au plus, sans zéros inutiles ; 1.5e20 pour les très grands nombres.
inline Text to_text(double v) {
  if (v != v) return "NaN";
  Text t; if (v < 0) { v = -v; if (v >= 0.0000005) t += "-"; }
  if (v > 1.7976931348623157e308) { t += "inf"; return t; }
  int e = 0; if (v >= 1e15) while (v >= 10) { v /= 10; e++; }
  unsigned long long whole = (unsigned long long)v, part = (unsigned long long)((v - (double)whole) * 1e6 + 0.5); if (part >= 1000000) { whole++; part = 0; }
  t += to_text(whole);
  if (part) { char d[7] = {'.'}; int n = 7; for (int i = 6; i > 0; i--, part /= 10) d[i] = (char)('0' + part % 10); while (d[n - 1] == '0') n--; t += TextRef(d, n); }
  if (e) { t += "e"; t += to_text(e); }
  return t;
}
inline Text to_text(float v) {      // un float n'a que 7 chiffres justes : 0.1f s'écrit 0.1
  const double a = v < 0 ? -(double)v : (double)v; double unit = 1e6; for (double x = a; x >= 1 && unit > 1; x /= 10) unit /= 10;
  return a < 1e7 ? to_text(round((double)v * unit) / unit) : to_text((double)v);
}
inline Text to_text(Vec3 v) { return Text("(") + to_text(v.x) + ", " + to_text(v.y) + ", " + to_text(v.z) + ")"; }
inline Text to_text(const detail::Prop &p) { return to_text((float)p); }
class Object;
class Var;
Text to_text(const Object &o);
Text to_text(const Var &v);
template <class... A> Text join(const A &...a) { Text s; ((s += to_text(a)), ...); return s; }

/// Écrit dans la console : log("Score : ", score)
template <class... A> void log(const A &...a) { const Text s = join(a...); maxy_log(0, s.data(), s.size()); }
template <class... A> void warn(const A &...a) { const Text s = join(a...); maxy_log(1, s.data(), s.size()); }
/// Arrête ce script avec un message.
template <class... A> [[noreturn]] void panic(const A &...a) { const Text s = join(a...); maxy_panic(s.data(), s.size()); }

/// Une liste : List<int> notes; notes.add(12); for (int n : notes) … Lire hors de la liste arrête le script avec un message.
template <class T> class List {
  T *p_ = nullptr; int n_ = 0, cap_ = 0;
  void check(int i) const { if (i < 0 || i >= n_) panic("case ", i, " demandée, mais la liste a ", n_, n_ > 1 ? " éléments (0 à " : " élément (0 à ", n_ - 1, ")"); }
public:
  List() = default;
  List(const List &o) { for (const T &v : o) add(v); }
  List(List &&o) : p_(o.p_), n_(o.n_), cap_(o.cap_) { o.p_ = nullptr; o.n_ = o.cap_ = 0; }
  template <class... A> requires(sizeof...(A) > 0 && (__is_convertible(A, T) && ...)) List(A... a) { (add(T(a)), ...); }
  ~List() { clear(); ::operator delete(p_); }
  List &operator=(List o) { T *p = p_; int n = n_, c = cap_; p_ = o.p_; n_ = o.n_; cap_ = o.cap_; o.p_ = p; o.n_ = n; o.cap_ = c; return *this; }
  void add(T v) {
    if (n_ == cap_) {
      const int c = cap_ ? cap_ * 2 : 8; T *q = (T *)::operator new((size_t)c * sizeof(T));
      for (int i = 0; i < n_; i++) { ::new ((void *)(q + i), detail::Here{}) T(static_cast<T &&>(p_[i])); p_[i].~T(); }
      ::operator delete(p_); p_ = q; cap_ = c;
    }
    ::new ((void *)(p_ + n_), detail::Here{}) T(static_cast<T &&>(v)); n_++;
  }
  void remove_at(int i) { check(i); for (; i + 1 < n_; i++) p_[i] = static_cast<T &&>(p_[i + 1]); p_[--n_].~T(); }
  void clear() { while (n_) p_[--n_].~T(); }
  int size() const { return n_; }
  bool empty() const { return !n_; }
  T &operator[](int i) { check(i); return p_[i]; }
  const T &operator[](int i) const { check(i); return p_[i]; }
  T *begin() { return p_; } T *end() { return p_ + n_; }
  const T *begin() const { return p_; } const T *end() const { return p_ + n_; }
};

/// Liaisons de attach() : fixe, rotule, corde, ressort, charnières autour de x, y ou z.
enum class Joint { Fixed, Ball, Rope, Spring, HingeX, HingeY, HingeZ };

namespace detail {
inline double command(int op, int id = 0, TextRef a = {}, TextRef b = {}, double x = 0, double y = 0, double z = 0, double h = 0, TextRef c = {}, TextRef d = {}) {
  return maxy_command(op, id, a.p, a.n, b.p, b.n, x, y, z, h, c.p, c.n, d.p, d.n);
}
inline Text read(int op, TextRef a, int version = 0) {
  Text t; const int n = maxy_read_text(op, a.p, a.n, version, t.resize(64), 64);
  t.resize(n); if (n > 64) maxy_read_text(op, a.p, a.n, version, t.resize(n), n);
  return t;
}
}

/// Un objet du jeu. Copier un Object ne copie pas l'objet : les deux désignent le même.
class Object {
  int id_ = 0;
  double get(int p) const { return maxy_object_get(id_, p); }
  void set(int p, double v) const { maxy_object_set(id_, p, v); }
  void call(int a, double p = 0, double q = 0, double r = 0) const { maxy_object_call(id_, a, p, q, r); }
  double with(int a, TextRef t, double n = 0) const { return maxy_object_text(id_, a, t.p, t.n, n); }
public:
  detail::Prop x, y, z;
  explicit Object(int id = 0) : id_(id), x{id, MAXY_X}, y{id, MAXY_Y}, z{id, MAXY_Z} {}
  Object(const Object &o) : Object(o.id_) {}
  Object &operator=(const Object &o) { id_ = o.id_; x.id = y.id = z.id = id_; return *this; }
  bool operator==(const Object &o) const { return id_ == o.id_; }
  int id() const { return id_; }
  /// Faux si l'objet n'existe pas ou plus : if (auto porte = find("Porte")) …
  explicit operator bool() const { return id_ && get(MAXY_EXISTS) != 0; }

  Text name() const { Text t; const int n = maxy_object_name(id_, t.resize(64), 64); t.resize(n); if (n > 64) maxy_object_name(id_, t.resize(n), n); return t; }
  Vec3 position() const { return {(float)get(MAXY_X), (float)get(MAXY_Y), (float)get(MAXY_Z)}; }
  void set_position(Vec3 p) const { set(MAXY_X, p.x); set(MAXY_Y, p.y); set(MAXY_Z, p.z); }
  void set_position(float px, float py, float pz) const { set_position(Vec3{px, py, pz}); }
  /// En degrés.
  Vec3 rotation() const { return {(float)get(MAXY_ROT_X), (float)get(MAXY_ROT_Y), (float)get(MAXY_ROT_Z)}; }
  void set_rotation(Vec3 r) const { set(MAXY_ROT_X, r.x); set(MAXY_ROT_Y, r.y); set(MAXY_ROT_Z, r.z); }
  Vec3 scale() const { return {(float)get(MAXY_SCALE_X), (float)get(MAXY_SCALE_Y), (float)get(MAXY_SCALE_Z)}; }
  void set_scale(Vec3 s) const { set(MAXY_SCALE_X, s.x); set(MAXY_SCALE_Y, s.y); set(MAXY_SCALE_Z, s.z); }
  Vec3 velocity() const { return {(float)get(MAXY_VEL_X), (float)get(MAXY_VEL_Y), (float)get(MAXY_VEL_Z)}; }
  void set_velocity(Vec3 v) const { set(MAXY_VEL_X, v.x); set(MAXY_VEL_Y, v.y); set(MAXY_VEL_Z, v.z); }
  bool visible() const { return get(MAXY_VISIBLE) != 0; }
  void set_visible(bool on) const { set(MAXY_VISIBLE, on); }
  bool on_ground() const { return get(MAXY_ON_GROUND) != 0; }
  /// Projets 2D : direction en degrés, taille en %.
  float direction() const { return (float)get(MAXY_DIRECTION); }
  void set_direction(float d) const { set(MAXY_DIRECTION, d); }
  float size() const { return (float)get(MAXY_SIZE); }
  void set_size(float s) const { set(MAXY_SIZE, s); }

  /// Se déplace en tenant compte des collisions.
  void move(float dx, float dy = 0, float dz = 0) const { call(MAXY_MOVE, dx, dy, dz); }
  void move(Vec3 d) const { move(d.x, d.y, d.z); }
  void move_forward(float d) const { call(MAXY_FORWARD, d); }
  void rotate(float rx, float ry, float rz) const { call(MAXY_ROTATE, rx, ry, rz); }
  void look_at(Vec3 p) const { call(MAXY_LOOK_AT, p.x, p.y, p.z); }
  void look_at(TextRef objet) const { with(MAXY_LOOK_AT_OBJECT, objet); }
  void physics(bool on) const { call(MAXY_PHYSICS, on); }
  void jump(float force = 6) const { call(MAXY_JUMP, force); }
  void destroy() const { call(MAXY_DESTROY); }
  void go_to(float px, float py) const { call(MAXY_GO_TO, px, py); }
  void turn(float degres) const { call(MAXY_TURN, degres); }
  bool touching(TextRef nom = "anything") const { return with(MAXY_TOUCHING, nom) != 0; }
  float distance_to(TextRef nom) const { return (float)with(MAXY_DISTANCE, nom); }
  template <class T> void say(const T &t, float secondes = 0) const { with(MAXY_SAY, join(t), secondes); }
  void set_color(TextRef couleur) const { with(MAXY_COLOR, couleur); }
  void play_animation(TextRef nom, bool une_fois = false) const { with(MAXY_ANIMATION, nom, une_fois); }
  bool drive(float gas, float turn = 0, float brake = 0, bool hand = false) const { return detail::command(MAXY_DRIVE, id_, {}, {}, gas, turn, brake, hand) != 0; }
  float vehicle_speed() const { return (float)detail::command(MAXY_CAR_SPEED, id_); }
  bool ragdoll(float dx = 0, float dy = 0, float dz = 0) const { return detail::command(MAXY_RAGDOLL, id_, {}, {}, dx, dy, dz) != 0; }
  void stand_up(float seconds = 0.4f) const { detail::command(MAXY_STAND, id_, {}, {}, seconds); }
  bool fade_animation(TextRef clip, float seconds = 0.25f) const { return detail::command(MAXY_FADE, id_, clip, {}, seconds) != 0; }
  bool blend_animation(TextRef a, TextRef b, float weight, float seconds = 0.25f) const { return detail::command(MAXY_BLEND, id_, a, b, weight, seconds) != 0; }
  bool animation_state(float speed, bool air = false, TextRef idle = "Idle", TextRef walk = "Walk", TextRef run = "Run", TextRef jump = "Jump", float seconds = 0.2f) const { return detail::command(MAXY_STATE, id_, idle, walk, speed, air, seconds, 0, run, jump) != 0; }
  void play_clip(TextRef nom, bool une_fois = false) const { with(MAXY_CLIP, nom, une_fois); }

  /// 3D : marche vers un objet ou un point en contournant les obstacles (vitesse en mètres par seconde).
  void walk_to(TextRef objet, float vitesse = 3) const { with(MAXY_WALK_TO_OBJECT, objet, vitesse); }
  void walk_to(Vec3 p, float vitesse = 3) const { call(MAXY_WALK_SPEED, vitesse); call(MAXY_WALK_TO, p.x, p.y, p.z); }
  void walk_to(float px, float py, float pz, float vitesse = 3) const { walk_to(Vec3{px, py, pz}, vitesse); }
  void stop_walking() const { call(MAXY_STOP_WALKING); }
  bool walking() const { return get(MAXY_WALKING) != 0; }
  /// Longueur du chemin jusqu'à l'objet, ou -1 s'il est inaccessible.
  float path_length(TextRef objet) const { return (float)with(MAXY_PATH_LENGTH, objet); }
  /// Vrai si l'objet est devant, sans mur entre les deux, à max mètres au plus (0 : sans limite).
  bool can_see(TextRef objet, float max = 0) const { return with(MAXY_CAN_SEE, objet, max) != 0; }
  /// 3D, physique Rapier : relie cet objet à un autre. Faux si c'est impossible (voir la console).
  bool attach(TextRef objet, Joint type = Joint::Fixed) const { return with(MAXY_ATTACH, objet, (double)(int)type) != 0; }
  void detach() const { call(MAXY_DETACH); }
  /// 2D : vrai si le lutin touche une tuile pleine de cette carte (sol, mur).
  bool touching_solid_tiles(TextRef carte = "Tuiles") const { return with(MAXY_TOUCHING_TILES, carte) != 0; }
};
inline Text to_text(const Object &o) { return o.name(); }

// ---------- Le jeu ----------
inline Object find(TextRef nom) { return Object(maxy_object_find(nom.p, nom.n)); }
inline float time() { return (float)maxy_world(MAXY_TIME); }
/// "horizontal" ou "vertical" : flèches, ZQSD, manette, de -1 à 1.
inline float axis(TextRef a) { return (float)maxy_world(same(a, "vertical") ? MAXY_AXIS_V : MAXY_AXIS_H); }
inline bool key(TextRef k) { return maxy_key(k.p, k.n, 0) != 0; }
inline bool key_pressed(TextRef k) { return maxy_key(k.p, k.n, 1) != 0; }
struct Mouse { float x, y; bool down; };
inline Mouse mouse() { return {(float)maxy_world(MAXY_MOUSE_X), (float)maxy_world(MAXY_MOUSE_Y), maxy_world(MAXY_MOUSE_DOWN) != 0}; }
inline float random(float a = 0, float b = 1) { return (float)maxy_random(a, b); }
inline void send(TextRef message) { maxy_send(message.p, message.n); }
inline void go_to_scene(TextRef nom) { maxy_go_to_scene(nom.p, nom.n); }
inline bool save_slot(TextRef slot, TextRef text, int version = 1) { return detail::command(MAXY_SAVE_SLOT, 0, slot, text, version) != 0; }
inline Text load_slot(TextRef slot, int version = 0) { return detail::read(MAXY_LOAD_SLOT, slot, version); }
inline int slot_version(TextRef slot) { return (int)detail::command(MAXY_SLOT_VERSION, 0, slot); }
inline bool delete_slot(TextRef slot) { return detail::command(MAXY_DELETE_SLOT, 0, slot) != 0; }
inline void play_cine(TextRef name) { detail::command(MAXY_CINE, 0, name); }
inline void stop_cine() { detail::command(MAXY_STOP_CINE); }
inline bool cine_playing() { return detail::command(MAXY_CINE_PLAYING) != 0; }
inline void start_dialogue(TextRef name) { detail::command(MAXY_DIALOGUE, 0, name); }
inline void next_dialogue() { detail::command(MAXY_NEXT_DIALOGUE); }
inline void choose_dialogue(int index) { detail::command(MAXY_CHOOSE, 0, {}, {}, index); }
inline void stop_dialogue() { detail::command(MAXY_STOP_DIALOGUE); }
inline bool dialogue_active() { return detail::command(MAXY_DIALOGUE_ACTIVE) != 0; }
inline Text quest(TextRef name) { return detail::read(MAXY_QUEST, name); }
inline void set_quest(TextRef name, TextRef state) { detail::command(MAXY_SET_QUEST, 0, name, state); }
/// Hauteur du sol ou de l'eau ; « sinon » s'il n'y en a pas à cet endroit.
inline float terrain_height(float x, float z, float sinon = 0) { double h; return maxy_height(0, x, z, &h) ? (float)h : sinon; }
inline float water_height(float x, float z, float sinon = 0) { double h; return maxy_height(1, x, z, &h) ? (float)h : sinon; }

/// Variables de la Scène, partagées avec tous les langages : vars["score"] += 10;
class Var {
  Text k_;
public:
  explicit Var(TextRef k) : k_(k) {}
  Var(const Var &) = default;
  operator double() const { return maxy_var_get(k_.data(), k_.size()); }
  Text str() const { Text t; const int n = maxy_var_text(k_.data(), k_.size(), t.resize(64), 64); t.resize(n); if (n > 64) maxy_var_text(k_.data(), k_.size(), t.resize(n), n); return t; }
  template <class T> requires(__is_arithmetic(T)) Var &operator=(T v) { maxy_var_set(k_.data(), k_.size(), (double)v); return *this; }
  Var &operator=(TextRef v) { maxy_var_set_text(k_.data(), k_.size(), v.p, v.n); return *this; }
  Var &operator=(const char *v) { return *this = TextRef(v); }
  Var &operator=(const Var &o) { const Text t = o.str(); maxy_var_set_text(k_.data(), k_.size(), t.data(), t.size()); return *this; }
  Var &operator+=(double v) { return *this = (double)*this + v; }
  Var &operator-=(double v) { return *this = (double)*this - v; }
  Var &operator*=(double v) { return *this = (double)*this * v; }
};
inline Text to_text(const Var &v) { return v.str(); }
struct Vars { Var operator[](TextRef k) const { return Var(k); } };
inline constexpr Vars vars{};

/// Élément de l'onglet Interface : ui("Score").set_text("Score : ", 10);
struct Ui {
  Text n;
  template <class... A> void set_text(const A &...a) const { const Text s = join(a...); maxy_ui_text(n.data(), n.size(), s.data(), s.size()); }
  void set_value(double pourcent) const { maxy_ui_value(n.data(), n.size(), pourcent); }
  void show() const { maxy_ui_show(n.data(), n.size(), 1); }
  void hide() const { maxy_ui_show(n.data(), n.size(), 0); }
};
inline Ui ui(TextRef nom) { return {Text(nom)}; }

/// Carte de tuiles d'un projet 2D : tilemap("Tuiles").set(3, 5, 2); Colonnes et rangées depuis 0, en haut à gauche ; -1 = vide.
struct Tilemap {
  Text n;
  double call(int a, double p, double q, double r = 0, double s = 0, double t = 0) const { return maxy_tile(a, n.data(), n.size(), p, q, r, s, t); }
  int tile(int colonne, int rangee) const { return (int)call(MAXY_TILE_GET, colonne, rangee); }
  void set(int colonne, int rangee, int tuile) const { call(MAXY_TILE_SET, colonne, rangee, tuile); }
  /// La tuile à cet endroit de la scène.
  int tile_at(float x, float y) const { return (int)call(MAXY_TILE_AT, x, y); }
  bool solid_at(float x, float y) const { return call(MAXY_TILE_SOLID_AT, x, y) != 0; }
  void fill(int c1, int r1, int c2, int r2, int tuile) const { call(MAXY_TILE_FILL, c1, r1, c2, r2, tuile); }
  void scroll(float x, float y) const { call(MAXY_TILE_SCROLL, x, y); }
};
inline Tilemap tilemap(TextRef nom = "Tuiles") { return {Text(nom)}; }

/// Lumière 2D : light2d("Torche").set_radius(200);
struct Light2D {
  Text n;
  double call(int a, TextRef t = {}, double p = 0, double q = 0, double r = 0) const { return maxy_light(a, n.data(), n.size(), t.p, t.n, p, q, r); }
  float x() const { return (float)call(MAXY_LIGHT_GET, "x"); }
  float y() const { return (float)call(MAXY_LIGHT_GET, "y"); }
  float radius() const { return (float)call(MAXY_LIGHT_GET, "radius"); }
  float intensity() const { return (float)call(MAXY_LIGHT_GET, "intensity"); }
  bool visible() const { return call(MAXY_LIGHT_GET, "visible") != 0; }
  void set_position(float px, float py) const { call(MAXY_LIGHT_MOVE, {}, px, py); }
  void set_radius(float v) const { call(MAXY_LIGHT_SET, "radius", v); }
  void set_intensity(float v) const { call(MAXY_LIGHT_SET, "intensity", v); }
  void set_glow(float v) const { call(MAXY_LIGHT_SET, "glow", v); }
  void set_flicker(float v) const { call(MAXY_LIGHT_SET, "flicker", v); }
  void set_visible(bool on) const { call(MAXY_LIGHT_SET, "visible", on); }
  void set_color(TextRef couleur) const { call(MAXY_LIGHT_COLOR, couleur); }
  /// Suit un lutin, décalée de dx et dy.
  void follow(TextRef lutin, float dx = 0, float dy = 0) const { call(MAXY_LIGHT_FOLLOW, lutin, dx, dy); }
  void remove() const { call(MAXY_LIGHT_REMOVE); }
};
inline Light2D light2d(TextRef nom) { return {Text(nom)}; }
inline Light2D create_light2d(TextRef nom, float x, float y, float rayon = 160, TextRef couleur = "#ffd9a0") { const Light2D l = light2d(nom); l.call(MAXY_LIGHT_CREATE, couleur, x, y, rayon); return l; }
/// Toute la scène 2D : lights2d.enable(); lights2d.set_darkness(0.8f);
struct Lights2D {
  void enable(bool on = true) const { maxy_light(MAXY_LIGHTS_SET, "", 0, "enabled", 7, on, 0, 0); }
  bool enabled() const { return maxy_light(MAXY_LIGHTS_GET, "", 0, "enabled", 7, 0, 0, 0) != 0; }
  /// De 0 (plein jour) à 1 (noir).
  void set_darkness(float v) const { maxy_light(MAXY_LIGHTS_SET, "", 0, "darkness", 8, v, 0, 0); }
  float darkness() const { return (float)maxy_light(MAXY_LIGHTS_GET, "", 0, "darkness", 8, 0, 0, 0); }
  void set_ambient(TextRef couleur) const { maxy_light(MAXY_LIGHTS_AMBIENT, "", 0, couleur.p, couleur.n, 0, 0, 0); }
};
inline constexpr Lights2D lights2d{};

/// L'objet du script en cours, déjà prêt dans le constructeur de la classe.
inline Object self_object;

/// Classe de base d'un script. Écris seulement les méthodes dont tu as besoin.
class Script {
public:
  template <class... A> static void log(const A &...a) { maxy::log(a...); }
  template <class... A> static void warn(const A &...a) { maxy::warn(a...); }
  template <class... A> [[noreturn]] static void panic(const A &...a) { maxy::panic(a...); }
  static float time() { return maxy::time(); }
  static float random(float a = 0, float b = 1) { return maxy::random(a, b); }
  /// L'objet qui porte ce script.
  Object me = self_object;
  virtual ~Script() = default;
  virtual void start() { unused_ = true; }
  virtual void update(float) { unused_ = true; }
  virtual void fixed_update(float) { unused_ = true; }
  virtual void on_collision(Object) { unused_ = true; }
  virtual void on_message(Text) { unused_ = true; }
  virtual void on_click() { unused_ = true; }
  virtual void on_destroy() { unused_ = true; }
  bool unused_ = false;
};

}  // namespace maxy
#pragma clang attribute pop

#define MAXY_SCRIPT(Classe)                                                                                              \
  static_assert(__is_base_of(maxy::Script, Classe), "la classe donnée à MAXY_SCRIPT doit hériter de maxy::Script"); \
  static maxy::Script *maxy_s_ = nullptr;                                                                                \
  static maxy::Text maxy_in_;                                                                                           \
  static int32_t maxy_end_() { const bool u = maxy_s_->unused_; maxy_s_->unused_ = false; return u; }                    \
  MAXY_EXPORT(maxy_abi) int32_t maxy_abi_() { return MAXY_ABI_VERSION; }                                                 \
  MAXY_EXPORT(maxy_create) void maxy_create_(int32_t o) { maxy_tick(); maxy::self_object = maxy::Object(o); maxy_s_ = new Classe(); } \
  MAXY_EXPORT(maxy_text) char *maxy_text_(int32_t n) { return maxy_in_.resize(n); }             \
  MAXY_EXPORT(maxy_start) int32_t maxy_start_() { maxy_s_->start(); return maxy_end_(); }                                \
  MAXY_EXPORT(maxy_update) int32_t maxy_update_(double dt) { maxy_s_->update((float)dt); return maxy_end_(); }           \
  MAXY_EXPORT(maxy_fixed_update) int32_t maxy_fixed_(double dt) { maxy_s_->fixed_update((float)dt); return maxy_end_(); } \
  MAXY_EXPORT(maxy_collision) int32_t maxy_collision_(int32_t o) { maxy_s_->on_collision(maxy::Object(o)); return maxy_end_(); } \
  MAXY_EXPORT(maxy_message) int32_t maxy_message_(int32_t n) { maxy_s_->on_message(n ? maxy_in_ : maxy::Text()); return maxy_end_(); } \
  MAXY_EXPORT(maxy_click) int32_t maxy_click_() { maxy_s_->on_click(); return maxy_end_(); }                             \
  MAXY_EXPORT(maxy_destroy) int32_t maxy_destroy_() { maxy_s_->on_destroy(); return maxy_end_(); }
