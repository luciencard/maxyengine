// MaxyEngine en C++. Un script = une classe qui hérite de maxy::Script, et MAXY_SCRIPT(Classe) à la fin.
#pragma once
#include "maxy_abi.h"
#include <cmath>
#include <cstddef>
#include <cstdlib>
#include <string>
#include <string_view>
#include <type_traits>
#include <vector>

namespace maxy {

using text = std::string_view;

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
  float length() const { return std::sqrt(dot(*this)); }
  Vec3 normalized() const { const float l = length(); return l > 0 ? *this / l : Vec3{}; }
};

namespace detail {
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

// ---------- Textes ----------
inline std::string to_text(text t) { return std::string(t); }
inline std::string to_text(const char *t) { return t ? t : ""; }
inline std::string to_text(const std::string &t) { return t; }
inline std::string to_text(char c) { return std::string(1, c); }
inline std::string to_text(bool b) { return b ? "true" : "false"; }
template <class T> requires std::is_integral_v<T> std::string to_text(T v) { return std::to_string(v); }
template <class T> requires std::is_floating_point_v<T> std::string to_text(T v) {
  if (std::isnan(v)) return "NaN";
  if (std::isinf(v)) return v < 0 ? "-inf" : "inf";
  std::string s = std::to_string((double)v);      // 6 décimales au plus, sans zéros inutiles
  while (s.back() == '0') s.pop_back();
  if (s.back() == '.') s.pop_back();
  return s == "-0" ? "0" : s;
}
inline std::string to_text(Vec3 v) { return "(" + to_text(v.x) + ", " + to_text(v.y) + ", " + to_text(v.z) + ")"; }
inline std::string to_text(const detail::Prop &p) { return to_text((float)p); }
class Object;
class Var;
std::string to_text(const Object &o);
std::string to_text(const Var &v);
template <class... A> std::string join(const A &...a) { std::string s; ((s += to_text(a)), ...); return s; }

/// Écrit dans la console : log("Score : ", score)
template <class... A> void log(const A &...a) { const std::string s = join(a...); maxy_log(0, s.data(), (int)s.size()); }
template <class... A> void warn(const A &...a) { const std::string s = join(a...); maxy_log(1, s.data(), (int)s.size()); }
/// Arrête ce script avec un message.
template <class... A> [[noreturn]] void panic(const A &...a) { const std::string s = join(a...); maxy_panic(s.data(), (int)s.size()); }

/// Un objet du jeu. Copier un Object ne copie pas l'objet : les deux désignent le même.
class Object {
  int id_ = 0;
  double get(int p) const { return maxy_object_get(id_, p); }
  void set(int p, double v) const { maxy_object_set(id_, p, v); }
  void call(int a, double p = 0, double q = 0, double r = 0) const { maxy_object_call(id_, a, p, q, r); }
  double with(int a, text t, double n = 0) const { return maxy_object_text(id_, a, t.data(), (int)t.size(), n); }
public:
  detail::Prop x, y, z;
  explicit Object(int id = 0) : id_(id), x{id, MAXY_X}, y{id, MAXY_Y}, z{id, MAXY_Z} {}
  Object(const Object &o) : Object(o.id_) {}
  Object &operator=(const Object &o) { id_ = o.id_; x.id = y.id = z.id = id_; return *this; }
  bool operator==(const Object &o) const { return id_ == o.id_; }
  int id() const { return id_; }
  /// Faux si l'objet n'existe pas ou plus : if (auto porte = find("Porte")) …
  explicit operator bool() const { return id_ && get(MAXY_EXISTS) != 0; }

  std::string name() const {
    char b[128]; const int n = maxy_object_name(id_, b, sizeof b); if (n <= (int)sizeof b) return {b, (size_t)n};
    std::string s((size_t)n, 0); maxy_object_name(id_, s.data(), n); return s;
  }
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
  void look_at(text objet) const { with(MAXY_LOOK_AT_OBJECT, objet); }
  void physics(bool on) const { call(MAXY_PHYSICS, on); }
  void jump(float force = 6) const { call(MAXY_JUMP, force); }
  void destroy() const { call(MAXY_DESTROY); }
  void go_to(float px, float py) const { call(MAXY_GO_TO, px, py); }
  void turn(float degres) const { call(MAXY_TURN, degres); }
  bool touching(text nom = "anything") const { return with(MAXY_TOUCHING, nom) != 0; }
  float distance_to(text nom) const { return (float)with(MAXY_DISTANCE, nom); }
  template <class T> void say(const T &t, float secondes = 0) const { with(MAXY_SAY, join(t), secondes); }
  void set_color(text couleur) const { with(MAXY_COLOR, couleur); }
  void play_animation(text nom, bool une_fois = false) const { with(MAXY_ANIMATION, nom, une_fois); }
  void play_clip(text nom, bool une_fois = false) const { with(MAXY_CLIP, nom, une_fois); }
};
inline std::string to_text(const Object &o) { return o.name(); }

// ---------- Le jeu ----------
inline Object find(text nom) { return Object(maxy_object_find(nom.data(), (int)nom.size())); }
inline float time() { return (float)maxy_world(MAXY_TIME); }
/// "horizontal" ou "vertical" : flèches, ZQSD, manette, de -1 à 1.
inline float axis(text a) { return (float)maxy_world(a == "vertical" ? MAXY_AXIS_V : MAXY_AXIS_H); }
inline bool key(text k) { return maxy_key(k.data(), (int)k.size(), 0) != 0; }
inline bool key_pressed(text k) { return maxy_key(k.data(), (int)k.size(), 1) != 0; }
struct Mouse { float x, y; bool down; };
inline Mouse mouse() { return {(float)maxy_world(MAXY_MOUSE_X), (float)maxy_world(MAXY_MOUSE_Y), maxy_world(MAXY_MOUSE_DOWN) != 0}; }
inline float random(float a = 0, float b = 1) { return (float)maxy_random(a, b); }
inline void send(text message) { maxy_send(message.data(), (int)message.size()); }
inline void go_to_scene(text nom) { maxy_go_to_scene(nom.data(), (int)nom.size()); }
/// Hauteur du sol ou de l'eau ; « sinon » s'il n'y en a pas à cet endroit.
inline float terrain_height(float x, float z, float sinon = 0) { double h; return maxy_height(0, x, z, &h) ? (float)h : sinon; }
inline float water_height(float x, float z, float sinon = 0) { double h; return maxy_height(1, x, z, &h) ? (float)h : sinon; }

/// Variables de la Scène, partagées avec tous les langages : vars["score"] += 10;
class Var {
  std::string k_;
public:
  explicit Var(text k) : k_(k) {}
  Var(const Var &) = default;
  operator double() const { return maxy_var_get(k_.data(), (int)k_.size()); }
  std::string str() const {
    char b[256]; const int n = maxy_var_text(k_.data(), (int)k_.size(), b, sizeof b); if (n <= (int)sizeof b) return {b, (size_t)n};
    std::string s((size_t)n, 0); maxy_var_text(k_.data(), (int)k_.size(), s.data(), n); return s;
  }
  template <class T> requires std::is_arithmetic_v<T> Var &operator=(T v) { maxy_var_set(k_.data(), (int)k_.size(), (double)v); return *this; }
  Var &operator=(text v) { maxy_var_set_text(k_.data(), (int)k_.size(), v.data(), (int)v.size()); return *this; }
  Var &operator=(const std::string &v) { return *this = text(v); }
  Var &operator=(const char *v) { return *this = text(v); }
  Var &operator=(const Var &o) { return *this = (double)o; }
  Var &operator+=(double v) { return *this = (double)*this + v; }
  Var &operator-=(double v) { return *this = (double)*this - v; }
  Var &operator*=(double v) { return *this = (double)*this * v; }
};
inline std::string to_text(const Var &v) { return v.str(); }
struct Vars { Var operator[](text k) const { return Var(k); } };
inline constexpr Vars vars{};

/// Élément de l'onglet Interface : ui("Score").set_text("Score : ", 10);
struct Ui {
  std::string n;
  template <class... A> void set_text(const A &...a) const { const std::string s = join(a...); maxy_ui_text(n.data(), (int)n.size(), s.data(), (int)s.size()); }
  void set_value(double pourcent) const { maxy_ui_value(n.data(), (int)n.size(), pourcent); }
  void show() const { maxy_ui_show(n.data(), (int)n.size(), 1); }
  void hide() const { maxy_ui_show(n.data(), (int)n.size(), 0); }
};
inline Ui ui(text nom) { return {std::string(nom)}; }

/// L'objet du script en cours, déjà prêt dans le constructeur de la classe.
inline Object self_object;

/// Classe de base d'un script. Écris seulement les méthodes dont tu as besoin.
class Script {
public:
  /// L'objet qui porte ce script.
  Object me = self_object;
  virtual ~Script() = default;
  virtual void start() { unused_ = true; }
  virtual void update(float) { unused_ = true; }
  virtual void fixed_update(float) { unused_ = true; }
  virtual void on_collision(Object) { unused_ = true; }
  virtual void on_message(text) { unused_ = true; }
  virtual void on_click() { unused_ = true; }
  virtual void on_destroy() { unused_ = true; }
  bool unused_ = false;
};

}  // namespace maxy

#define MAXY_SCRIPT(Classe)                                                                                              \
  static_assert(std::is_base_of_v<maxy::Script, Classe>, "la classe donnée à MAXY_SCRIPT doit hériter de maxy::Script"); \
  static maxy::Script *maxy_s_ = nullptr;                                                                                \
  static std::string maxy_in_;                                                                                           \
  static int32_t maxy_end_() { const bool u = maxy_s_->unused_; maxy_s_->unused_ = false; return u; }                    \
  MAXY_EXPORT(maxy_abi) int32_t maxy_abi_() { return MAXY_ABI_VERSION; }                                                 \
  MAXY_EXPORT(maxy_create) void maxy_create_(int32_t o) { maxy_tick(); maxy::self_object = maxy::Object(o); maxy_s_ = new Classe(); } \
  MAXY_EXPORT(maxy_text) char *maxy_text_(int32_t n) { maxy_in_.resize((size_t)n); return maxy_in_.data(); }             \
  MAXY_EXPORT(maxy_start) int32_t maxy_start_() { maxy_s_->start(); return maxy_end_(); }                                \
  MAXY_EXPORT(maxy_update) int32_t maxy_update_(double dt) { maxy_s_->update((float)dt); return maxy_end_(); }           \
  MAXY_EXPORT(maxy_fixed_update) int32_t maxy_fixed_(double dt) { maxy_s_->fixed_update((float)dt); return maxy_end_(); } \
  MAXY_EXPORT(maxy_collision) int32_t maxy_collision_(int32_t o) { maxy_s_->on_collision(maxy::Object(o)); return maxy_end_(); } \
  MAXY_EXPORT(maxy_message) int32_t maxy_message_(int32_t n) { const std::string m = maxy_in_.substr(0, (size_t)n); maxy_s_->on_message(m); return maxy_end_(); } \
  MAXY_EXPORT(maxy_click) int32_t maxy_click_() { maxy_s_->on_click(); return maxy_end_(); }                             \
  MAXY_EXPORT(maxy_destroy) int32_t maxy_destroy_() { maxy_s_->on_destroy(); return maxy_end_(); }
