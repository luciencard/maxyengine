/**
 * Kroma2D Studio v6 — moteur IA 100 % local (ONNX Runtime : DirectML puis CPU).
 * Module Node pur : utilisé par electron/ai-worker.cjs (processus séparé) et par les tests.
 */
const path = require('node:path');
const fs = require('node:fs');
const { FACE_SUBSET, BLENDSHAPES } = require('./ai-face-data.cjs');

const MODELS = {
  birefnet: { file: 'birefnet-lite.onnx', gpuFile: 'birefnet-lite-fp16.onnx', label: 'BiRefNet Lite', task: 'Détourage HD', license: 'MIT' },
  isnet: { file: 'isnet-general-use.onnx', label: 'IS-Net Général', task: 'Détourage rapide', license: 'Apache-2.0' },
  isnetAnime: { file: 'isnet-anime.onnx', label: 'IS-Net Anime', task: 'Détourage dessin', license: 'Apache-2.0' },
  esrgan2: { file: 'realesrgan-x2.onnx', label: 'Real-ESRGAN ×2', task: 'Super-résolution', license: 'BSD-3-Clause' },
  esrgan4: { file: 'realesrgan-x4.onnx', label: 'Real-ESRGAN ×4', task: 'Super-résolution', license: 'BSD-3-Clause' },
  depth: { file: 'depth-anything-v2-small.onnx', label: 'Depth Anything V2 S', task: 'Profondeur', license: 'Apache-2.0' },
  rife: { file: 'rife-4.25-lite.onnx', label: 'RIFE 4.25 Lite', task: 'Interpolation', license: 'MIT' },
  poseDetect: { file: 'blazepose-detector.onnx', label: 'BlazePose Détecteur', task: 'Mocap corps', license: 'Apache-2.0' },
  pose: { file: 'blazepose-heavy.onnx', label: 'BlazePose Heavy 33 pts', task: 'Mocap corps', license: 'Apache-2.0' },
  movenet: { file: 'movenet-thunder.onnx', label: 'MoveNet Thunder 17 pts', task: 'Mocap rapide', license: 'Apache-2.0' },
  faceDetect: { file: 'face-detector.onnx', label: 'BlazeFace', task: 'Mocap visage', license: 'Apache-2.0' },
  face: { file: 'face-landmarks.onnx', label: 'Face Landmarks 478 pts', task: 'Mocap visage', license: 'Apache-2.0' },
  blendshapes: { file: 'face-blendshapes.onnx', label: 'Face Blendshapes 52', task: 'Mocap visage', license: 'Apache-2.0' },
};
const HEAVY = new Set(['birefnet', 'isnet', 'isnetAnime', 'esrgan2', 'esrgan4', 'depth']);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sigmoid = (x) => 1 / (1 + Math.exp(-clamp(x, -80, 80)));

/** Rééchantillonne une image à `ch` canaux : moyenne de surface en réduction, bilinéaire sinon. */
function resize(src, sw, sh, dw, dh, ch) {
  const pass = (inp, w, h, nw) => {
    const out = new Float32Array(nw * h * ch), r = w / nw;
    for (let x = 0; x < nw; x++) {
      const idx = [], wt = [];
      if (r > 1) {
        const a = x * r, b = Math.min(w, a + r);
        for (let i = Math.floor(a); i < Math.ceil(b - 1e-6); i++) { idx.push(Math.min(i, w - 1)); wt.push((Math.min(b, i + 1) - Math.max(a, i)) / (b - a)); }
      } else {
        const p = clamp((x + 0.5) * r - 0.5, 0, w - 1), i = Math.floor(p), f = p - i;
        idx.push(i, Math.min(w - 1, i + 1)); wt.push(1 - f, f);
      }
      for (let y = 0; y < h; y++) for (let c = 0; c < ch; c++) {
        let s = 0;
        for (let k = 0; k < idx.length; k++) s += inp[(y * w + idx[k]) * ch + c] * wt[k];
        out[(y * nw + x) * ch + c] = s;
      }
    }
    return out;
  };
  const flip = (inp, w, h) => {
    const o = new Float32Array(w * h * ch);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) o[(x * h + y) * ch + c] = inp[(y * w + x) * ch + c];
    return o;
  };
  const a = pass(src, sw, sh, dw);
  return flip(pass(flip(a, dw, sh), sh, dw, dh), dh, dw);
}

/** Étend la couleur du sujet sous les pixels transparents (évite les halos). */
function bleed(data, w, h, alpha) {
  const out = new Uint8ClampedArray(data), known = new Uint8Array(w * h);
  let front = [];
  for (let i = 0; i < w * h; i++) if (alpha[i] >= 250) { known[i] = 1; front.push(i); }
  if (!front.length || front.length === w * h) return out;
  for (let it = 0; it < 24 && front.length; it++) {
    const next = [];
    for (const i of front) {
      const x = i % w, y = (i / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, j = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || known[j]) continue;
        known[j] = 1; next.push(j);
        out[j * 4] = out[i * 4]; out[j * 4 + 1] = out[i * 4 + 1]; out[j * 4 + 2] = out[i * 4 + 2];
      }
    }
    front = next;
  }
  return out;
}

/** Recadrage carré orienté → tenseur NHWC RGB. */
function warpCrop(img, r, n, scale, offset) {
  const { data, width: w, height: h } = img, out = new Float32Array(n * n * 3), c = Math.cos(r.rot), s = Math.sin(r.rot);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = ((x + 0.5) / n - 0.5) * r.size, v = ((y + 0.5) / n - 0.5) * r.size;
    const px = r.cx + u * c - v * s - 0.5, py = r.cy + u * s + v * c - 0.5;
    const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
    for (let k = 0; k < 3; k++) {
      let acc = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const xx = x0 + i, yy = y0 + j;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        acc += data[(yy * w + xx) * 4 + k] * (i ? fx : 1 - fx) * (j ? fy : 1 - fy);
      }
      out[(y * n + x) * 3 + k] = (acc / 255) * scale + offset;
    }
  }
  return out;
}
const unwarp = (r, u, v) => {
  const a = (u - 0.5) * r.size, b = (v - 0.5) * r.size;
  return [r.cx + a * Math.cos(r.rot) - b * Math.sin(r.rot), r.cy + a * Math.sin(r.rot) + b * Math.cos(r.rot)];
};
function anchors(size, strides) {
  const out = [];
  for (let i = 0; i < strides.length;) {
    let k = i;
    while (k < strides.length && strides[k] === strides[i]) k++;
    const g = Math.ceil(size / strides[i]), per = (k - i) * 2;
    for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) for (let n = 0; n < per; n++) out.push([(x + 0.5) / g, (y + 0.5) / g]);
    i = k;
  }
  return out;
}
const POSE_ANCHORS = anchors(224, [8, 16, 32, 32, 32]);
const FACE_ANCHORS = anchors(128, [8, 16, 16, 16]);

function createAiCore({ modelsDir, cacheFile = null, preferGpu = true, log = () => {} }) {
  const ort = require(process.env.KROMA_ORT || 'onnxruntime-node');
  const sessions = new Map(), stats = {}, gpuFailed = new Set();
  let gpu = preferGpu, track = { pose: null }, order = [], chain = Promise.resolve(), cancelled = false;
  const file = (id) => path.join(modelsDir, MODELS[id].file);

  /**
   * PC portables : l'adaptateur 0 est souvent la puce intégrée (jusqu'à 45× plus lente que la carte dédiée).
   * On mesure donc une vraie inférence sur chaque adaptateur et on garde le plus rapide.
   */
  let device = null, devices = [];
  async function pickDevice() {
    if (device !== null) return device;
    try {
      const c = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      if (Number.isInteger(c.device) && Date.now() - c.at < 7 * 864e5) { devices = c.devices; return (device = c.device); }
    } catch { /* pas encore mesuré */ }
    const N = 256, z = () => new ort.Tensor('float32', new Float32Array(3 * N * N), [1, 3, N, N]);
    for (let d = 0; d < 4; d++) {
      let s;
      try {
        s = await ort.InferenceSession.create(file('rife'), { executionProviders: [{ name: 'dml', deviceId: d }], enableMemPattern: false, executionMode: 'sequential', logSeverityLevel: 4 });
        let ms = 0;
        for (let i = 0; i < 3; i++) { const t = performance.now(); await s.run({ img0: z(), img1: z(), timestep: new ort.Tensor('float32', new Float32Array([0.5]), [1, 1, 1, 1]) }); ms = performance.now() - t; }
        devices.push({ id: d, ms: Math.round(ms * 10) / 10 });
      } catch { if (!s) break; } finally { if (s) await s.release(); }
    }
    if (!devices.length) throw new Error('aucun GPU DirectX 12 utilisable');
    device = devices.reduce((a, b) => (b.ms < a.ms ? b : a)).id;
    log(`GPU mesurés : ${devices.map((d) => `n°${d.id} ${d.ms} ms`).join(', ')} → n°${device}`);
    if (cacheFile) try { fs.writeFileSync(cacheFile, JSON.stringify({ device, devices, at: Date.now() })); } catch { /* cache facultatif */ }
    return device;
  }

  async function load(id, forceCpu) {
    if (sessions.has(id) && !(forceCpu && sessions.get(id).backend !== 'CPU')) { order = [...order.filter((x) => x !== id), id]; return sessions.get(id); }
    if (!fs.existsSync(file(id))) throw new Error(`Modèle IA absent : ${MODELS[id].file}. Installez les modèles IA depuis Coffre, « Modèles IA ».`);
    if (sessions.has(id)) await unload(id);
    if (HEAVY.has(id)) for (const o of order.filter((x) => HEAVY.has(x)).slice(0, -1)) await unload(o);
    const t = performance.now();
    let s = null, backend = 'CPU';
    // Les tout petits modèles vont plus vite sur CPU que via un aller-retour GPU.
    if (gpu && !forceCpu && !gpuFailed.has(id) && !['faceDetect', 'blendshapes', 'face', 'poseDetect'].includes(id)) {
      try {
        s = await ort.InferenceSession.create(MODELS[id].gpuFile ? path.join(modelsDir, MODELS[id].gpuFile) : file(id), { executionProviders: [{ name: 'dml', deviceId: await pickDevice() }], enableMemPattern: false, executionMode: 'sequential', logSeverityLevel: 3 });
        backend = 'DirectML';
      } catch (e) { log(`${id}: DirectML indisponible (${e.message.slice(0, 160)}), bascule CPU`); }
    }
    if (!s) s = await ort.InferenceSession.create(file(id), { executionProviders: ['cpu'], logSeverityLevel: 3 });
    const e = { s, backend };
    sessions.set(id, e); order = [...order.filter((x) => x !== id), id];
    stats[id] = { ...(stats[id] || { runs: 0, lastMs: null }), backend, loadMs: Math.round(performance.now() - t) };
    return e;
  }
  async function unload(id) {
    const e = sessions.get(id);
    if (!e) return;
    sessions.delete(id); order = order.filter((x) => x !== id);
    await e.s.release();
  }
  async function infer(id, tensors, cpu = false) {
    const go = async (e) => {
      const feeds = {};
      e.s.inputNames.forEach((n, i) => { feeds[n] = new ort.Tensor(tensors[i][2] || 'float32', tensors[i][0], tensors[i][1]); });
      const t = performance.now(), out = await e.s.run(feeds);
      const ms = performance.now() - t, st = stats[id];
      st.runs++; st.lastMs = Math.round(ms * 10) / 10;
      return e.s.outputNames.map((n) => out[n]);
    };
    const e = await load(id, cpu && !sessions.has(id));
    try { return await go(e); } catch (err) {
      if (e.backend === 'CPU') throw err;
      gpuFailed.add(id);
      log(`${id}: échec DirectML (${err.message.slice(0, 160)}), reprise sur CPU`);
      return go(await load(id, true));
    }
  }

  async function matte(img, model = 'birefnet', count = 1) {
    if (!fs.existsSync(path.join(modelsDir, MODELS[model].file))) model = 'birefnet'; // modèle retiré du dossier : on garde un détourage fonctionnel
    const { data, width: w, height: h } = img, N = 1024, r = resize(data, w, h, N, N, 4), t = new Float32Array(N * N * 3);
    const mean = model === 'isnet' ? [0.5, 0.5, 0.5] : [0.485, 0.456, 0.406];
    const std = model === 'birefnet' ? [0.229, 0.224, 0.225] : [1, 1, 1];
    for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) {
      // Les zones déjà transparentes sont présentées en gris moyen.
      const a = r[i * 4 + 3] / 255;
      t[c * N * N + i] = ((r[i * 4 + c] * a + 127 * (1 - a)) / 255 - mean[c]) / std[c];
    }
    // BiRefNet compile ses shaders GPU pendant ~20 s : pour une image isolée, le CPU (~5 s) répond plus vite.
    if (model === 'birefnet' && count >= 6 && gpu && sessions.get(model)?.backend === 'CPU' && !gpuFailed.has(model)) await unload(model);
    const outs = await infer(model, [[t, [1, 3, N, N]]], model === 'birefnet' && count < 6);
    const o = model === 'birefnet' ? outs[outs.length - 1].data : outs[0].data, m = new Float32Array(N * N);
    if (model === 'birefnet') for (let i = 0; i < m.length; i++) m[i] = sigmoid(o[i]);
    else {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < m.length; i++) { lo = Math.min(lo, o[i]); hi = Math.max(hi, o[i]); }
      for (let i = 0; i < m.length; i++) m[i] = (o[i] - lo) / Math.max(1e-6, hi - lo);
    }
    return resize(m, N, N, w, h, 1);
  }

  /** Voix Piper (VITS) : phonèmes numérotés vers onde sonore. Toujours sur processeur, plus rapide que la carte graphique pour des phrases courtes. */
  const voices = new Map();
  async function voice(id) {
    if (!/^[\w-]+$/.test(id)) throw new Error('Voix inconnue');
    if (!voices.has(id)) { const file = path.join(modelsDir, 'tts', `${id}.onnx`); if (!fs.existsSync(file)) throw new Error('Cette voix n’est pas installée : ouvrez IA locale pour la récupérer'); if (voices.size > 1) { const [k, v] = voices.entries().next().value; voices.delete(k); await v.s.release(); } voices.set(id, { cfg: JSON.parse(fs.readFileSync(`${file}.json`, 'utf8')), s: await ort.InferenceSession.create(file, { executionProviders: ['cpu'], intraOpNumThreads: 4 }) }); }
    return voices.get(id);
  }

  const tasks = {
    /** sentences : [{ ipa, pause }] ; renvoie une onde et l'instant de chaque phrase. */
    async speak({ voice: id, speaker = 0, sentences, speed = 1, variation = 1 }, progress) {
      const { cfg, s } = await voice(id), map = cfg.phoneme_id_map, sr = cfg.audio.sample_rate, out = [], marks = []; let total = 0;
      for (const [k, { ipa, pause }] of sentences.entries()) {
        if (cancelled) throw new Error('Annulé'); const ids = [map['^'][0], map._[0]]; for (const ch of [...ipa.normalize('NFD')]) { const v = map[ch]; if (v) ids.push(...v, map._[0]); } ids.push(map.$[0]);
        const feed = { input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]), input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]), scales: new ort.Tensor('float32', Float32Array.from([cfg.inference.noise_scale * variation, cfg.inference.length_scale / clamp(speed, 0.3, 3), cfg.inference.noise_w * variation]), [3]) };
        if (s.inputNames.includes('sid')) feed.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(clamp(Math.round(speaker), 0, cfg.num_speakers - 1))]), [1]);
        const r = await s.run(feed), a = Float32Array.from(r[s.outputNames[0]].data), gap = Math.round(sr * pause); marks.push({ start: total / sr, end: (total + a.length) / sr, ipa }); out.push(a, new Float32Array(gap)); total += a.length + gap; progress((k + 1) / sentences.length);
      }
      const audio = new Float32Array(total); let o = 0; for (const a of out) { audio.set(a, o); o += a.length; } return { audio, sampleRate: sr, marks };
    },
    async removeBackground({ image, model = 'birefnet', threshold = 0, prevAlpha = null, prevImage = null, count = 1 }) {
      const { width: w, height: h } = image, m = await matte(image, model, count), alpha = new Uint8ClampedArray(w * h);
      for (let i = 0; i < alpha.length; i++) {
        let a = m[i];
        if (prevAlpha && prevImage) {
          // Stabilité temporelle : on lisse seulement là où l'image n'a pas bougé.
          const d = Math.abs(image.data[i * 4] - prevImage[i * 4]) + Math.abs(image.data[i * 4 + 1] - prevImage[i * 4 + 1]) + Math.abs(image.data[i * 4 + 2] - prevImage[i * 4 + 2]);
          a += (prevAlpha[i] / 255 - a) * 0.6 * Math.max(0, 1 - d / 36);
        }
        a = clamp((a - 0.03) / 0.94, 0, 1);
        if (threshold > 0) a = a >= threshold ? 1 : 0;
        alpha[i] = Math.round(a * image.data[i * 4 + 3]);
      }
      const out = bleed(image.data, w, h, alpha);
      for (let i = 0; i < alpha.length; i++) out[i * 4 + 3] = alpha[i];
      return { image: { data: out, width: w, height: h }, alpha };
    },

    async upscale({ image, scale = 4 }, progress) {
      const id = scale === 2 ? 'esrgan2' : 'esrgan4', { width: w, height: h } = image, T = 256, P = 16, step = T - 2 * P;
      const al = new Uint8ClampedArray(w * h); for (let i = 0; i < al.length; i++) al[i] = image.data[i * 4 + 3];
      const src = bleed(image.data, w, h, al), W = w * scale, H = h * scale, out = new Uint8ClampedArray(W * H * 4);
      const nx = Math.ceil(w / step), ny = Math.ceil(h / step);
      const mir = (v, n) => { if (n === 1) return 0; const p = 2 * (n - 1); v = ((v % p) + p) % p; return v < n ? v : p - v; };
      for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
        if (cancelled) throw new Error('Annulé');
        const t = new Float32Array(3 * T * T);
        for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
          const i = (mir(ty * step + y - P, h) * w + mir(tx * step + x - P, w)) * 4;
          for (let c = 0; c < 3; c++) t[c * T * T + y * T + x] = src[i + c] / 255;
        }
        const [o] = await infer(id, [[t, [1, 3, T, T]]]), TT = T * scale, d = o.data;
        for (let y = 0; y < step * scale; y++) {
          const Y = ty * step * scale + y; if (Y >= H) break;
          for (let x = 0; x < step * scale; x++) {
            const X = tx * step * scale + x; if (X >= W) break;
            const s = (y + P * scale) * TT + x + P * scale;
            for (let c = 0; c < 3; c++) out[(Y * W + X) * 4 + c] = d[c * TT * TT + s] * 255;
          }
        }
        progress((ty * nx + tx + 1) / (nx * ny));
      }
      const A = resize(al, w, h, W, H, 1);
      for (let i = 0; i < W * H; i++) out[i * 4 + 3] = A[i];
      return { image: { data: out, width: W, height: H } };
    },

    /** Profondeur 16 bits : 65535 = proche, 0 = loin. */
    async depth({ image }) {
      const { width: w, height: h, data } = image, k = 518 / Math.max(w, h), f = (v) => Math.max(14, Math.round((v * k) / 14) * 14), W = f(w), H = f(h);
      const r = resize(data, w, h, W, H, 4), t = new Float32Array(3 * W * H), mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
      for (let i = 0; i < W * H; i++) { const a = r[i * 4 + 3] / 255; for (let c = 0; c < 3; c++) t[c * W * H + i] = ((r[i * 4 + c] * a) / 255 - mean[c]) / std[c]; }
      const [o] = await infer('depth', [[t, [1, 3, H, W]]]), oh = o.dims[o.dims.length - 2], ow = o.dims[o.dims.length - 1];
      const d = resize(o.data, ow, oh, w, h, 1);
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < d.length; i++) if (data[i * 4 + 3] > 16) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); }
      const depth = new Uint16Array(w * h);
      for (let i = 0; i < d.length; i++) depth[i] = data[i * 4 + 3] > 16 ? Math.round(clamp((d[i] - lo) / Math.max(1e-6, hi - lo), 0, 1) * 65535) : 0;
      return { depth, width: w, height: h };
    },

    /** Images intermédiaires entre a et b aux instants `times` (0..1), alpha compris. */
    async interpolate({ a, b, times }) {
      const { width: w, height: h } = a, W = Math.ceil(w / 64) * 64, H = Math.ceil(h / 64) * 64;
      const hasA = [a, b].some((im) => { for (let i = 3; i < im.data.length; i += 4) if (im.data[i] < 255) return true; return false; });
      const pack = (im, alpha) => {
        const t = new Float32Array(3 * W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = (Math.min(y, h - 1) * w + Math.min(x, w - 1)) * 4, al = im.data[i + 3] / 255;
          for (let c = 0; c < 3; c++) t[c * W * H + y * W + x] = alpha ? al : (im.data[i + c] / 255) * al;
        }
        return t;
      };
      const ca = pack(a), cb = pack(b), aa = hasA && pack(a, true), ab = hasA && pack(b, true), dims = [1, 3, H, W], frames = [];
      for (const tm of times) {
        if (cancelled) throw new Error('Annulé');
        const ts = [new Float32Array([tm]), [1, 1, 1, 1]];
        const c = (await infer('rife', [[ca, dims], [cb, dims], ts]))[0].data;
        const m = hasA ? (await infer('rife', [[aa, dims], [ab, dims], ts]))[0].data : null, out = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const s = y * W + x, i = (y * w + x) * 4, al = m ? clamp(m[s], 0, 1) : 1;
          if (al > 0.004) for (let q = 0; q < 3; q++) out[i + q] = (c[q * W * H + s] / al) * 255;
          out[i + 3] = al * 255;
        }
        frames.push({ data: out, width: w, height: h });
      }
      return { frames };
    },

    /** 33 points corps [x, y, z, visibilité] normalisés 0..1 + points monde en mètres. */
    async pose({ image, reset = false }) {
      const { width: w, height: h } = image;
      if (reset) track.pose = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        let roi = track.pose;
        if (!roi) {
          const full = { cx: w / 2, cy: h / 2, size: Math.max(w, h), rot: 0 };
          const outs = await infer('poseDetect', [[warpCrop(image, full, 224, 2, -1), [1, 224, 224, 3]]]);
          const reg = outs.find((o) => o.dims[2] === 12).data, cls = outs.find((o) => o.dims[2] === 1).data;
          let best = 0; for (let i = 1; i < cls.length; i++) if (cls[i] > cls[best]) best = i;
          if (sigmoid(cls[best]) < 0.5) return { found: false };
          const an = POSE_ANCHORS[best], kp = (k) => unwarp(full, reg[best * 12 + 4 + k * 2] / 224 + an[0], reg[best * 12 + 5 + k * 2] / 224 + an[1]);
          roi = roiFrom(kp(0), kp(1));
        }
        const outs = await infer('pose', [[warpCrop(image, roi, 256, 1, 0), [1, 256, 256, 3]]]);
        const by = (n) => outs.find((o) => o.data.length === n)?.data, ld = by(195), flag = by(1), world = by(117);
        const score = flag[0] < 0 || flag[0] > 1 ? sigmoid(flag[0]) : flag[0];
        if (score < 0.5) { track.pose = null; if (attempt === 0 && roi) continue; return { found: false }; }
        const p = (i) => unwarp(roi, ld[i * 5] / 256, ld[i * 5 + 1] / 256);
        track.pose = roiFrom(p(33), p(34));
        const landmarks = [], w3 = [], c = Math.cos(roi.rot), s = Math.sin(roi.rot);
        for (let i = 0; i < 33; i++) {
          const [x, y] = p(i);
          landmarks.push([x / w, y / h, (ld[i * 5 + 2] / 256) * (roi.size / w), sigmoid(ld[i * 5 + 3])]);
          if (world) w3.push([world[i * 3] * c - world[i * 3 + 1] * s, world[i * 3] * s + world[i * 3 + 1] * c, world[i * 3 + 2]]);
        }
        return { found: true, score, landmarks, world: w3 };
      }
      return { found: false };
    },

    /** 478 points visage + 52 blendshapes ARKit. `hint` : zone de recherche issue du corps. */
    async face({ image, hint = null }) {
      const { width: w, height: h } = image;
      const full = hint ? { cx: hint.x * w, cy: hint.y * h, size: hint.size * w, rot: 0 } : { cx: w / 2, cy: h / 2, size: Math.max(w, h), rot: 0 };
      const outs = await infer('faceDetect', [[warpCrop(image, full, 128, 2, -1), [1, 128, 128, 3]]]);
      const reg = outs.find((o) => o.dims[2] === 16).data, cls = outs.find((o) => o.dims[2] === 1).data;
      let best = 0; for (let i = 1; i < cls.length; i++) if (cls[i] > cls[best]) best = i;
      if (sigmoid(cls[best]) < 0.5) return { found: false };
      const an = FACE_ANCHORS[best], g = (k) => reg[best * 16 + k] / 128, at = (k) => unwarp(full, g(k) + an[0], g(k + 1) + an[1]);
      const [cx, cy] = at(0), re = at(4), le = at(6), size = Math.max(g(2), g(3)) * full.size * 1.5;
      const roi = { cx, cy, size, rot: Math.atan2(le[1] - re[1], le[0] - re[0]) };
      const o2 = await infer('face', [[warpCrop(image, roi, 256, 1, 0), [1, 256, 256, 3]]]);
      const ld = o2.find((o) => o.data.length === 1434).data, pts = [];
      for (let i = 0; i < 478; i++) { const [x, y] = unwarp(roi, ld[i * 3] / 256, ld[i * 3 + 1] / 256); pts.push([x / w, y / h, (ld[i * 3 + 2] / 256) * (size / w)]); }
      const inp = new Float32Array(292);
      FACE_SUBSET.forEach((id, i) => { inp[i * 2] = pts[id][0] * w; inp[i * 2 + 1] = pts[id][1] * h; });
      const b = (await infer('blendshapes', [[inp, [1, 146, 2]]]))[0].data, blendshapes = {};
      BLENDSHAPES.forEach((n, i) => { blendshapes[n] = Math.round(b[i] * 1000) / 1000; });
      return { found: true, score: sigmoid(cls[best]), landmarks: pts, blendshapes, rollDeg: (roi.rot * 180) / Math.PI };
    },

    /** 17 points COCO, une passe : mode rapide. */
    async poseFast({ image }) {
      const { width: w, height: h } = image, N = 256, full = { cx: w / 2, cy: h / 2, size: Math.max(w, h), rot: 0 }, f = warpCrop(image, full, N, 255, 0);
      const e = await load('movenet'), type = e.s.inputMetadata?.[0]?.type || 'int32';
      const [o] = await infer('movenet', [[type === 'int32' ? Int32Array.from(f) : f, [1, N, N, 3], type]]), landmarks = [];
      for (let i = 0; i < 17; i++) { const [x, y] = unwarp(full, o.data[i * 3 + 1], o.data[i * 3]); landmarks.push([x / w, y / h, 0, o.data[i * 3 + 2]]); }
      const score = landmarks.reduce((a, b) => a + b[3], 0) / 17;
      return { found: score > 0.25, score, landmarks };
    },

    async status() {
      const list = Object.entries(MODELS).map(([id, m]) => {
        const files = [m.file, m.gpuFile].filter(Boolean).map((f) => path.join(modelsDir, f)), ok = files.every((f) => fs.existsSync(f));
        return { id, ...m, installed: ok, bytes: files.reduce((a, f) => a + (fs.existsSync(f) ? fs.statSync(f).size : 0), 0), loaded: sessions.has(id), backend: null, lastMs: null, loadMs: null, runs: 0, ...stats[id] };
      });
      return { gpuEnabled: gpu, device, devices, modelsDir, runtime: ort.env.versions?.node || ort.env.versions?.common || '', models: list };
    },
    async setGpu({ enabled }) { gpu = Boolean(enabled); for (const id of [...sessions.keys()]) await unload(id); return tasks.status(); },
    async unload({ id }) { for (const x of id ? [id] : [...sessions.keys()]) await unload(x); return tasks.status(); },
    async benchmark({ id }) {
      const n = (w, h) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { d[i * 4] = i % w; d[i * 4 + 1] = (i / w) & 255; d[i * 4 + 2] = 128; d[i * 4 + 3] = 255; } return { data: d, width: w, height: h }; };
      const im = n(256, 256), blank = (...d) => [new Float32Array(d.reduce((a, b) => a * b, 1)), d];
      const run = {
        birefnet: () => matte(im, 'birefnet'), isnet: () => matte(im, 'isnet'), isnetAnime: () => matte(im, 'isnetAnime'),
        esrgan2: () => tasks.upscale({ image: n(128, 128), scale: 2 }, () => {}), esrgan4: () => tasks.upscale({ image: n(128, 128), scale: 4 }, () => {}),
        depth: () => tasks.depth({ image: im }), rife: () => tasks.interpolate({ a: im, b: im, times: [0.5] }), movenet: () => tasks.poseFast({ image: im }),
        poseDetect: () => infer('poseDetect', [blank(1, 224, 224, 3)]), pose: () => infer('pose', [blank(1, 256, 256, 3)]),
        faceDetect: () => infer('faceDetect', [blank(1, 128, 128, 3)]), face: () => infer('face', [blank(1, 256, 256, 3)]), blendshapes: () => infer('blendshapes', [blank(1, 146, 2)]),
      }[id];
      if (!run) throw new Error(`Modèle inconnu : ${id}`);
      await run(); await run(); // la première passe inclut la compilation des shaders GPU
      return tasks.status();
    },
  };
  function roiFrom([x0, y0], [x1, y1]) {
    return { cx: x0, cy: y0, size: Math.hypot(x1 - x0, y1 - y0) * 2 * 1.25, rot: Math.PI / 2 - Math.atan2(-(y1 - y0), x1 - x0) };
  }

  return {
    /** Une tâche à la fois : les sessions DirectML ne sont pas réentrantes. */
    run(task, args = {}, progress = () => {}) {
      if (!Object.hasOwn(tasks, task)) return Promise.reject(new Error(`Tâche IA inconnue : ${task}`));
      const p = chain.then(() => { cancelled = false; return tasks[task](args, progress); });
      chain = p.catch(() => {});
      return p;
    },
    cancel() { cancelled = true; },
    async dispose() { await chain; for (const v of voices.values()) await v.s.release(); voices.clear(); for (const id of [...sessions.keys()]) await unload(id); },
  };
}

module.exports = { createAiCore, MODELS };
