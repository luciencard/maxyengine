// Encode une image en KTX2 (Basis Universal, licence Apache 2.0). Utilisé seulement par l'éditeur, en dehors du fil principal.
// Entrée : { id, buffer, kind: 'couleur' | 'donnees' | 'relief' }. Sortie : { id, data, width, height, from: [largeur, hauteur] } ou { id, error }.
import BASIS from './basis_encoder.js';
const MAX = 12 * 1024 * 1024;   // limite de l'encodeur, en pixels
let ready = null;
async function start() {
  const wasmBinary = await (await fetch(new URL('./basis_encoder.wasm', import.meta.url))).arrayBuffer();
  const m = await BASIS({ wasmBinary }); m.initializeBasis(); return m;
}
/** Pixels exacts : passer par un canvas 2D abîmerait les couleurs des zones transparentes. */
async function pixels(buffer) {
  const opt = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }, blob = new Blob([buffer]);
  let bmp = await createImageBitmap(blob, opt); const from = [bmp.width, bmp.height];
  // Les cartes graphiques lisent ces images par carrés de 4 × 4 pixels : les deux côtés doivent être des multiples de 4
  const k = Math.min(1, Math.sqrt(MAX / (from[0] * from[1]))), fit = v => Math.max(4, (k < 1 ? Math.floor : Math.round)(v * k / 4) * 4), width = fit(from[0]), height = fit(from[1]);
  if (width !== from[0] || height !== from[1]) { bmp.close(); bmp = await createImageBitmap(blob, { ...opt, resizeWidth: width, resizeHeight: height, resizeQuality: 'high' }); }
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2'); if (!gl) throw new Error('carte graphique indisponible');
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp); bmp.close();
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer()); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
  const data = new Uint8Array(width * height * 4); gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
  const err = gl.getError(), lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
  if (err) throw new Error('image trop grande pour la carte graphique');
  return { data, width, height, from };
}
self.onmessage = async e => {
  const { id, buffer, kind } = e.data; let enc = null;
  try {
    const m = await (ready = ready || start()), img = await pixels(buffer), color = kind === 'couleur';
    enc = new m.BasisEncoder();
    enc.setTexType(0); enc.setUASTC(true); enc.setCreateKTX2File(true); enc.setKTX2UASTCSupercompression(true); enc.setMipGen(true);
    enc.setKTX2AndBasisSRGBTransferFunc(color); enc.setPerceptual(color); enc.setMipSRGB(color); if (kind === 'relief') enc.setNormalMapPreset();
    enc.setPackUASTCFlags(kind === 'relief' ? 1 : 0);   // mode rapide : 3 s pour une image 2048 × 2048, contre 4 minutes en mode lent, pour la même taille de fichier
    if (enc.setSliceSourceImage(0, img.data, img.width, img.height, 0) === false) throw new Error('image refusée');
    const out = new Uint8Array(Math.ceil(img.data.length * 4 / 3) + 65536), n = enc.encode(out);
    if (!n) throw new Error('conversion impossible');
    const data = out.slice(0, n); self.postMessage({ id, data, width: img.width, height: img.height, from: img.from }, [data.buffer]);
  } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); } finally { if (enc) enc.delete(); }
};
