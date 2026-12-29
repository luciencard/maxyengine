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

#define MXR_VERSION 1u            // à changer dès qu'une structure change
#define MXR_IMAGES_EN_VOL 2u      // le cœur doit réécrire un objet modifié pendant autant d'images

typedef struct MxrRendu MxrRendu;

typedef struct { float position[3]; float normale[3]; } MxrSommet;                                    // 24 octets
/// Un objet : matrice monde 3x4 rangée par lignes, puis la matière.
typedef struct { float monde[12]; float couleur[3]; uint32_t rugo_metal; } MxrInstance;               // 64 octets ; rugo_metal = deux unorm16
/// « Dessine `nombre` objets avec ce maillage » : leurs numéros sont dans visibles[premier..premier+nombre].
typedef struct { uint32_t maillage, premier, nombre, passe; } MxrLot;                                 // passe : 0 caméra, 1 ombre

typedef struct {
  float vue_projection[16];       // par colonnes, profondeur inversée (1 = près, 0 = infini)
  float lumiere_projection[16];   // par colonnes, profondeur 0..1
  float camera[4];
  float soleil_direction[4];      // sens dans lequel la lumière voyage ; w = taille d'un texel d'ombre en mètres
  float soleil_couleur[4];
  float ciel_haut[4], ciel_horizon[4], sol_couleur[4];
} MxrVue;                                                                                             // 224 octets

typedef struct { uint32_t largeur, hauteur, max_objets, max_visibles, ombre_taille, synchro, validation, reserve; } MxrConfig;
typedef struct { MxrInstance* instances; uint32_t* visibles; uint32_t image; uint32_t fermer; } MxrTampons;
typedef struct { double gpu_ms, gpu_ombre_ms, attente_ms, commandes_ms; uint32_t dessins, reserve; uint64_t triangles; } MxrStats;

uint32_t    mxr_version(void);
MxrRendu*   mxr_creer(const MxrConfig* config);                     // NULL en cas d'échec : voir mxr_erreur
void        mxr_detruire(MxrRendu* r);
const char* mxr_erreur(void);
const char* mxr_carte(const MxrRendu* r);
int32_t     mxr_maillage(MxrRendu* r, const MxrSommet* sommets, uint32_t n_sommets, const uint32_t* indices, uint32_t n_indices);  // numéro, ou -1
int32_t     mxr_commencer(MxrRendu* r, MxrTampons* tampons);        // 0 = réussi
int32_t     mxr_finir(MxrRendu* r, const MxrVue* vue, const MxrLot* lots, uint32_t n_lots);
void        mxr_stats(const MxrRendu* r, MxrStats* stats);          // de la dernière image terminée ; commandes_ms = temps processeur du rendu, hors attente et hors affichage
int32_t     mxr_capture(MxrRendu* r, const char* fichier_bmp);      // la prochaine image est écrite dans ce fichier

#ifdef __cplusplus
}
#endif
#endif
