/* ABI de MaxyEngine, version 1 : le contrat entre le moteur et un script compilé en WebAssembly.
   - les objets sont désignés par un numéro (0 = aucun), jamais par un pointeur ;
   - les nombres sont des double ou des int32 ;
   - les textes sont en UTF-8, avec leur longueur en octets (pas de zéro final).
   Un script qui annonce une autre version est refusé avec un message clair. */
#ifndef MAXY_ABI_H
#define MAXY_ABI_H
#include <stdint.h>
#define MAXY_ABI_VERSION 1
#ifdef __cplusplus
extern "C" {
#endif
#define MAXY_IMPORT(nom) __attribute__((import_module("maxy"), import_name(#nom)))
#define MAXY_EXPORT(nom) extern "C" __attribute__((export_name(#nom), used, nodebug, visibility("default")))

/* Propriétés d'un objet : maxy_object_get / maxy_object_set */
enum {
  MAXY_X = 0, MAXY_Y, MAXY_Z, MAXY_ROT_X, MAXY_ROT_Y, MAXY_ROT_Z,   /* rotations en degrés */
  MAXY_SCALE_X, MAXY_SCALE_Y, MAXY_SCALE_Z, MAXY_VEL_X, MAXY_VEL_Y, MAXY_VEL_Z,
  MAXY_VISIBLE, MAXY_ON_GROUND, MAXY_DIRECTION, MAXY_SIZE, MAXY_EXISTS,
  MAXY_WALKING                                                       /* 2.39 : marche en cours (lecture seule) */
};
/* Actions : maxy_object_call (nombres) et maxy_object_text (texte) */
enum { MAXY_MOVE = 0, MAXY_FORWARD, MAXY_ROTATE, MAXY_LOOK_AT, MAXY_PHYSICS, MAXY_JUMP, MAXY_DESTROY, MAXY_GO_TO, MAXY_TURN,
       MAXY_WALK_TO, MAXY_STOP_WALKING, MAXY_DETACH, MAXY_WALK_SPEED };          /* 2.39 : marcher (point), s'arrêter, détacher, vitesse de la marche suivante */
enum { MAXY_TOUCHING = 0, MAXY_DISTANCE, MAXY_SAY, MAXY_COLOR, MAXY_ANIMATION, MAXY_CLIP, MAXY_LOOK_AT_OBJECT,
       MAXY_WALK_TO_OBJECT, MAXY_CAN_SEE, MAXY_ATTACH, MAXY_PATH_LENGTH,         /* 2.39 : marcher vers un objet, le voir, s'y attacher, longueur du chemin */
       MAXY_TOUCHING_TILES };                                                    /* 2.40 : touche une tuile pleine de la carte nommée */
/* 2.40, projets 2D : cartes de tuiles (maxy_tile) et lumières (maxy_light) */
enum { MAXY_TILE_GET = 0, MAXY_TILE_SET, MAXY_TILE_AT, MAXY_TILE_SOLID_AT, MAXY_TILE_FILL, MAXY_TILE_SCROLL };
enum { MAXY_LIGHT_CREATE = 0, MAXY_LIGHT_REMOVE, MAXY_LIGHT_MOVE, MAXY_LIGHT_FOLLOW, MAXY_LIGHT_COLOR, MAXY_LIGHT_SET, MAXY_LIGHT_GET,   /* SET et GET : le texte est x, y, radius, intensity, glow, flicker ou visible */
       MAXY_LIGHTS_SET, MAXY_LIGHTS_GET, MAXY_LIGHTS_AMBIENT };                 /* toute la scène : le texte est enabled ou darkness ; AMBIENT : une couleur */
/* Valeurs du monde : maxy_world */
enum { MAXY_TIME = 0, MAXY_AXIS_H, MAXY_AXIS_V, MAXY_MOUSE_X, MAXY_MOUSE_Y, MAXY_MOUSE_DOWN, MAXY_IS_3D };

/* ---------- Ce que le moteur donne au script ---------- */
MAXY_IMPORT(log)           void    maxy_log(int32_t niveau, const char *t, int32_t n);             /* 0 normal, 1 attention, 2 erreur */
MAXY_IMPORT(panic)         void    maxy_panic(const char *t, int32_t n) __attribute__((noreturn)); /* arrête ce script */
MAXY_IMPORT(tick)          void    maxy_tick(void);                                                /* garde des boucles */
MAXY_IMPORT(object_find)   int32_t maxy_object_find(const char *t, int32_t n);
MAXY_IMPORT(object_name)   int32_t maxy_object_name(int32_t o, char *out, int32_t cap);            /* renvoie la longueur totale */
MAXY_IMPORT(object_get)    double  maxy_object_get(int32_t o, int32_t propriete);
MAXY_IMPORT(object_set)    void    maxy_object_set(int32_t o, int32_t propriete, double v);
MAXY_IMPORT(object_call)   void    maxy_object_call(int32_t o, int32_t action, double a, double b, double c);
MAXY_IMPORT(object_text)   double  maxy_object_text(int32_t o, int32_t action, const char *t, int32_t n, double a);
MAXY_IMPORT(world)         double  maxy_world(int32_t valeur);
MAXY_IMPORT(key)           int32_t maxy_key(const char *t, int32_t n, int32_t vient_d_etre_appuyee);
MAXY_IMPORT(random)        double  maxy_random(double a, double b);
MAXY_IMPORT(height)        int32_t maxy_height(int32_t eau, double x, double z, double *out);      /* 0 : rien à cet endroit */
MAXY_IMPORT(var_get)       double  maxy_var_get(const char *t, int32_t n);
MAXY_IMPORT(var_set)       void    maxy_var_set(const char *t, int32_t n, double v);
MAXY_IMPORT(var_text)      int32_t maxy_var_text(const char *t, int32_t n, char *out, int32_t cap);
MAXY_IMPORT(var_set_text)  void    maxy_var_set_text(const char *t, int32_t n, const char *v, int32_t vn);
MAXY_IMPORT(send)          void    maxy_send(const char *t, int32_t n);
MAXY_IMPORT(go_to_scene)   void    maxy_go_to_scene(const char *t, int32_t n);
MAXY_IMPORT(ui_text)       void    maxy_ui_text(const char *t, int32_t n, const char *v, int32_t vn);
MAXY_IMPORT(ui_value)      void    maxy_ui_value(const char *t, int32_t n, double v);
MAXY_IMPORT(ui_show)       void    maxy_ui_show(const char *t, int32_t n, int32_t visible);
MAXY_IMPORT(tile)          double  maxy_tile(int32_t action, const char *carte, int32_t n, double a, double b, double c, double d, double e);
MAXY_IMPORT(light)         double  maxy_light(int32_t action, const char *nom, int32_t n, const char *t, int32_t tn, double a, double b, double c);
/* 4 : commandes de jeu. Deux textes supplémentaires pour les quatre états d'animation. */
enum { MAXY_DRIVE, MAXY_CAR_SPEED, MAXY_RAGDOLL, MAXY_STAND, MAXY_FADE, MAXY_BLEND, MAXY_STATE,
       MAXY_SAVE_SLOT, MAXY_LOAD_SLOT, MAXY_SLOT_VERSION, MAXY_DELETE_SLOT, MAXY_CINE, MAXY_STOP_CINE, MAXY_CINE_PLAYING,
       MAXY_DIALOGUE, MAXY_NEXT_DIALOGUE, MAXY_CHOOSE, MAXY_STOP_DIALOGUE, MAXY_DIALOGUE_ACTIVE, MAXY_QUEST, MAXY_SET_QUEST };
MAXY_IMPORT(command) double maxy_command(int32_t op, int32_t o, const char *a, int32_t an, const char *b, int32_t bn, double x, double y, double z, double h, const char *c, int32_t cn, const char *d, int32_t dn);
MAXY_IMPORT(read_text) int32_t maxy_read_text(int32_t op, const char *a, int32_t an, double x, char *out, int32_t cap);

/* ---------- Ce que le script donne au moteur ----------
   int32_t maxy_abi(void)                    version de l'ABI
   void    maxy_create(int32_t objet)        crée le script, attaché à cet objet
   char   *maxy_text(int32_t n)              mémoire où le moteur écrit un texte de n octets
   int32_t maxy_start(void), maxy_update(double dt), maxy_fixed_update(double dt), maxy_collision(int32_t autre),
           maxy_message(int32_t n), maxy_click(void), maxy_destroy(void)
   Elles renvoient 1 si le script ne s'en sert pas : le moteur ne les appelle alors plus. */
#ifdef __cplusplus
}
#endif
#endif
