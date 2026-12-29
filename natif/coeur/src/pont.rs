//! Les structures partagées avec le rendu C++. Même ordre et même taille que `include/maxy_rendu.h` (vérifié par les tests ici et par `static_assert` là-bas).
pub const VERSION: u32 = 2;
/// Un objet modifié est réécrit pendant autant d'images : chaque image en vol a sa propre copie.
pub const IMAGES_EN_VOL: u8 = 2;

#[repr(C)] #[derive(Clone, Copy, Debug, PartialEq)] pub struct Sommet { pub position: [f32; 3], pub normale: [f32; 3] }
#[repr(C)] #[derive(Clone, Copy, Debug, PartialEq)] pub struct Instance { pub monde: [f32; 12], pub couleur: [f32; 3], pub rugo_metal: u32 }
/// Le même objet pour le lancer de rayons : numéro et masque de visibilité, numéro du maillage et options, adresse de sa structure.
#[repr(C)] #[derive(Clone, Copy, Debug, PartialEq)] pub struct Rayon { pub monde: [f32; 12], pub numero_masque: u32, pub maillage_options: u32, pub bas: u64 }
#[repr(C)] #[derive(Clone, Copy, Debug, PartialEq, Eq)] pub struct Lot { pub maillage: u32, pub premier: u32, pub nombre: u32, pub passe: u32 }
#[repr(C)] #[derive(Clone, Copy, Debug, PartialEq)] pub struct Vue {
    pub vue_projection: [f32; 16], pub lumiere_projection: [f32; 16], pub camera: [f32; 4], pub soleil_direction: [f32; 4], pub soleil_couleur: [f32; 4],
    pub ciel_haut: [f32; 4], pub ciel_horizon: [f32; 4], pub sol_couleur: [f32; 4],
}
#[repr(C)] #[derive(Clone, Copy, Debug)] pub struct Config { pub largeur: u32, pub hauteur: u32, pub max_objets: u32, pub max_visibles: u32, pub ombre_taille: u32, pub synchro: u32, pub validation: u32, pub eclairage: u32 }
#[repr(C)] #[derive(Clone, Copy, Debug)] pub struct Tampons { pub instances: *mut Instance, pub visibles: *mut u32, pub rayons: *mut Rayon, pub image: u32, pub fermer: u32 }
#[repr(C)] #[derive(Clone, Copy, Debug, Default)] pub struct Stats { pub gpu_ms: f64, pub gpu_ombre_ms: f64, pub attente_ms: f64, pub commandes_ms: f64, pub dessins: u32, pub reserve: u32, pub triangles: u64 }

/// Rugosité et métal, chacun entre 0 et 1, sur 16 bits.
pub fn rugo_metal(rugosite: f32, metal: f32) -> u32 { let u = |x: f32| (x.clamp(0.0, 1.0) * 65535.0 + 0.5) as u32; u(rugosite) | u(metal) << 16 }

#[cfg(test)]
mod tests {
    use super::*;
    use std::mem::{offset_of, size_of};
    #[test] fn tailles_du_contrat() {
        assert_eq!([size_of::<Sommet>(), size_of::<Instance>(), size_of::<Lot>(), size_of::<Vue>(), size_of::<Config>(), size_of::<Tampons>(), size_of::<Stats>(), size_of::<Rayon>()], [24, 64, 16, 224, 32, 32, 48, 64]);
        assert_eq!([offset_of!(Instance, couleur), offset_of!(Instance, rugo_metal), offset_of!(Vue, camera), offset_of!(Stats, triangles)], [48, 60, 128, 40]);
    }
    #[test] fn version_identique_a_l_en_tete_c() {
        let c = include_str!("../../include/maxy_rendu.h");
        let lis = |nom: &str| c.lines().find_map(|l| l.strip_prefix(&format!("#define {nom} "))).unwrap().split('u').next().unwrap().trim().parse::<u32>().unwrap();
        assert_eq!(lis("MXR_VERSION"), VERSION); assert_eq!(lis("MXR_IMAGES_EN_VOL"), IMAGES_EN_VOL as u32);
    }
    #[test] fn matiere_sur_16_bits() { assert_eq!(rugo_metal(1.0, 0.0), 0xffff); assert_eq!(rugo_metal(-3.0, 9.0), 0xffff_0000); }
}
