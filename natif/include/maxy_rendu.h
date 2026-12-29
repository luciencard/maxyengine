// Interface entre le cœur (Rust) et le rendu (C++/Vulkan). Licence MIT.
//
// Règles du contrat, vérifiées des deux côtés par des tests de taille et de décalage :
//  - rien d'autre que du C : ni exception, ni objet C++, ni type Rust ne passe la frontière ;
//  - le cœur possède la scène, le rendu possède la mémoire de la carte graphique ;
//  - à chaque image, mxr_commencer prête au cœur deux tableaux déjà visibles par la carte graphique.
//    Le cœur y écrit directement (aucune copie entre les deux), puis mxr_finir dessine ;
//  - entre commencer et finir, ces tableaux appartiennent au cœur. Après finir, il n'y touche plus ;
//  - toutes les fonctions s'appellent depuis le fil qui a créé le rendu.
#ifndef MAXY_RENDU_H
#define MAXY_RENDU_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif

#define MXR_VERSION 3u            // à changer dès qu'une structure change
#define MXR_IMAGES_EN_VOL 2u      // le cœur doit réécrire un objet modifié pendant autant d'images

typedef struct MxrRendu MxrRendu;

#define MXR_LUMIERES 64u          // lumières locales au plus dans une image

typedef struct { float position[3]; float normale[3]; float uv[2]; } MxrSommet;                       // 32 octets ; uv : (0, 0) = coin haut gauche de l'image
/// Un objet : matrice monde 3x4 rangée par lignes, puis la matière. Couleur, rugosité et métal multiplient les images de la matière.
typedef struct { float monde[12]; uint16_t couleur[4]; uint32_t rugo_metal; uint32_t matiere; } MxrInstance;      // 64 octets ; tout en unorm16 ; matiere = mxr_matiere, 0 = unie
/// Le même objet pour le lancer de rayons (disposition de VkAccelerationStructureInstanceKHR). bas = mxr_bas du maillage.
typedef struct { float monde[12]; uint32_t numero_masque, maillage_options; uint64_t bas; } MxrRayon;     // 64 octets ; masque dans les 8 bits du haut, 0 = invisible
/// « Dessine `nombre` objets avec ce maillage » : leurs numéros sont dans visibles[premier..premier+nombre].
typedef struct { uint32_t maillage, premier, nombre, passe; } MxrLot;                                 // passe : 0 caméra, 1 ombre

/// Images d'une matière : numéros donnés par mxr_texture, -1 = aucune. Canaux lus : relief rgb, rugosité g, métal b, occlusion r.
enum { MXR_DOUBLE_FACE = 2, MXR_SANS_ECLAIRAGE = 4 };                                                 // MxrMatiere.options
typedef struct {
  int32_t couleur, relief, rugosite, metal, occlusion, emission;
  uint32_t options; float seuil;                                      // seuil : sous cet alpha, un maillage MXR_MASQUE est troué
  float lumiere_emise[3], force_relief;
  float uv[4], decalage[2], force_occlusion, reserve;                 // uv' = (uv[0] u + uv[1] v, uv[2] u + uv[3] v) + decalage
} MxrMatiere;                                                                                         // 80 octets
enum { MXR_POINT = 0, MXR_PROJECTEUR = 1, MXR_DIRECTIONNELLE = 2, MXR_FAIT_OMBRE = 4 };
typedef struct { float position[3], portee, couleur[3], genre, direction[3], cosinus; } MxrLumiere;   // 48 octets ; genre : une des trois sortes + MXR_FAIT_OMBRE (ombres : rayons seulement)
/// Ce que la photo du ciel dit du soleil : vers où il est, sa couleur, son éclat.
typedef struct { float direction[3], eclat, couleur[3], moyenne; } MxrSoleilPhoto;                    // 32 octets

typedef struct {
  float vue_projection[16];       // par colonnes, profondeur inversée (1 = près, 0 = infini)
  float lumiere_projection[16];   // par colonnes, profondeur 0..1
  float camera[4];
  float soleil_direction[4];      // sens dans lequel la lumière voyage ; w = taille d'un texel d'ombre en mètres
  float soleil_couleur[4];
  float ciel_haut[4], ciel_horizon[4], sol_couleur[4];
  float ciel_photo[4];            // force (0 = pas de photo), rotation en radians, flou du fond (0 = net)
  uint32_t nombres[4];            // lumières locales, puis zéros
} MxrVue;                                                                                             // 256 octets

typedef struct { uint32_t largeur, hauteur, max_objets, max_visibles, ombre_taille, synchro, validation, eclairage, cachee, reserve; } MxrConfig;      // eclairage : 0 simple, 1 rayons si la carte le permet ; cachee : fenêtre invisible (mesures, captures)
typedef struct { MxrInstance* instances; uint32_t* visibles; MxrRayon* rayons; MxrLumiere* lumieres; uint32_t image; uint32_t fermer; } MxrTampons;    // rayons = NULL en éclairage simple
typedef struct { double gpu_ms, gpu_ombre_ms, attente_ms, commandes_ms; uint32_t dessins, reserve; uint64_t triangles; } MxrStats;

uint32_t    mxr_version(void);
MxrRendu*   mxr_creer(const MxrConfig* config);                     // NULL en cas d'échec : voir mxr_erreur
void        mxr_detruire(MxrRendu* r);
const char* mxr_erreur(void);
const char* mxr_carte(const MxrRendu* r);
enum { MXR_MASQUE = 1 };                                           // options d'un maillage, avec MXR_DOUBLE_FACE
int32_t     mxr_maillage(MxrRendu* r, const MxrSommet* sommets, uint32_t n_sommets, const uint32_t* indices, uint32_t n_indices, uint32_t options);  // numéro, ou -1
enum { MXR_SRGB = 1, MXR_MIROIR_U = 2, MXR_BORD_U = 4, MXR_MIROIR_V = 8, MXR_BORD_V = 16 };          // options d'une image ; sans rien, elle se répète
int32_t     mxr_texture(MxrRendu* r, const uint8_t* fichier, uint32_t octets, uint32_t options);      // contenu d'un fichier PNG ou JPEG ; numéro, ou -1
int32_t     mxr_matiere(MxrRendu* r, const MxrMatiere* matiere);    // numéro (à partir de 1), ou -1
int32_t     mxr_ciel(MxrRendu* r, const uint8_t* fichier, uint32_t octets, MxrSoleilPhoto* soleil);   // photo à 360 degrés, fichier .hdr ; 0 = réussi
uint64_t    mxr_bas(const MxrRendu* r, int32_t maillage);          // adresse à mettre dans MxrRayon.bas, 0 en éclairage simple
int32_t     mxr_commencer(MxrRendu* r, MxrTampons* tampons);        // 0 = réussi
int32_t     mxr_finir(MxrRendu* r, const MxrVue* vue, const MxrLot* lots, uint32_t n_lots, uint32_t n_objets);
void        mxr_stats(const MxrRendu* r, MxrStats* stats);          // de la dernière image terminée ; commandes_ms = temps processeur du rendu, hors attente et hors affichage
int32_t     mxr_capture(MxrRendu* r, const char* fichier_bmp);      // la prochaine image est écrite dans ce fichier

#ifdef __cplusplus
}
#endif
#endif
