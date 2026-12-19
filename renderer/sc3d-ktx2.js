// Textures KTX2 : elles restent compressées dans la mémoire de la carte graphique (quatre fois moins de place qu'un PNG ou un JPG).
// Le décodeur n'est chargé que si le jeu a une texture KTX2.
import * as THREE from 'three';

let loader = null;
function getLoader() {
  return loader = loader || import('three/addons/loaders/KTX2Loader.js').then(({ KTX2Loader }) => {
    // Formats que la carte sait lire : demandés à un petit contexte à part, le moteur n'est pas encore forcément démarré
    const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2'), l = new KTX2Loader();
    l.setTranscoderPath(new URL('libs/basis/', import.meta.resolve('three/addons/')).href).detectSupport({ extensions: { has: n => !!(gl && gl.getExtension(n)) } });
    const lose = gl && gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    return l;
  });
}
/** Texture vide, remplie quand le fichier est décodé (comme THREE.TextureLoader). */
export function loadKtx2(url) {
  const t = new THREE.CompressedTexture([], 1, 1); t.version = 0; t.name = url.split('/').pop();
  t.flipY = false; t.repeat.set(1, -1); t.offset.set(0, 1);   // une image KTX2 commence en haut, une image three.js en bas
  getLoader().then(l => l.loadAsync(url)).then(f => {
    if (!f.isCompressedTexture || f.isCompressedArrayTexture || f.isCompressedCubeTexture) throw new Error('ce n’est pas une image simple');
    for (const k of ['image', 'mipmaps', 'format', 'type', 'minFilter', 'magFilter', 'generateMipmaps', 'premultiplyAlpha']) t[k] = f[k];
    t.needsUpdate = true;
  }).catch(e => console.error(`Texture ${t.name} illisible : ${e && e.message || e}`));
  return t;
}
/** Pour les modèles glTF qui contiennent des textures KTX2. */
export const ktx2ForModels = { load(url, ok, progress, fail) { getLoader().then(l => l.load(url, ok, progress, fail), fail); } };
