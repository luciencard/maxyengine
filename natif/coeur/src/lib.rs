//! Cœur natif de MaxyEngine. Licence MIT.
//! Il possède la scène. Il ne connaît pas Vulkan : il remplit les tableaux décrits dans `include/maxy_rendu.h`.
pub mod equipe;
pub mod formes;
pub mod gltf;
pub mod json;
pub mod maths;
pub mod pont;
pub mod projet;
pub mod ressources;
pub mod scene; #[cfg(windows)] pub mod vol;
