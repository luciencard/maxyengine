/**
 * Kroma2D Studio v4.0 — Headless Batch Processor & CLI Runner
 * 100% pure Node stdlib (zlib/fs/path/child_process). Zero native C++ addons.
 * Usage:
 *   Kroma2D-Studio.exe --batch --input <dir> --output <dir> --ops removeBg,outline,resize:64x64 --format png|atlas|gif|mp4 --fps 8
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');

// CRC32 table for PNG chunk encoding
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/** Encode RGBA buffer { width, height, data } as standard 32-bit PNG Buffer */
function encodePng(img) {
  const { width, height, data } = img;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    Buffer.from(data.buffer, data.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/** Decode standard 8-bit RGB/RGBA PNG Buffer -> { width, height, data: Uint8ClampedArray } */
function decodePng(buf) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(sig)) throw new Error('Signature PNG invalide');
  let off = 8;
  let width = 0, height = 0, bitDepth = 8, colorType = 6;
  const idatParts = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString('ascii');
    const chunkData = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
    } else if (type === 'IDAT') {
      idatParts.push(chunkData);
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`PNG non supporté (bitDepth=${bitDepth}, colorType=${colorType}). Utilisez RGB/RGBA 8-bit.`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const inflated = zlib.inflateSync(Buffer.concat(idatParts));
  const out = Buffer.alloc(height * stride);

  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)];
    const srcOff = y * (stride + 1) + 1;
    const dstOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const raw = inflated[srcOff + x];
      const left = x >= bpp ? out[dstOff + x - bpp] : 0;
      const up = y > 0 ? out[dstOff - stride + x] : 0;
      const upLeft = (y > 0 && x >= bpp) ? out[dstOff - stride + x - bpp] : 0;
      let val = raw;
      if (filter === 1) val = (raw + left) & 0xff;
      else if (filter === 2) val = (raw + up) & 0xff;
      else if (filter === 3) val = (raw + Math.floor((left + up) / 2)) & 0xff;
      else if (filter === 4) val = (raw + paethPredictor(left, up, upLeft)) & 0xff;
      out[dstOff + x] = val;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  if (bpp === 4) {
    rgba.set(out);
  } else {
    for (let i = 0, j = 0; i < out.length; i += 3, j += 4) {
      rgba[j] = out[i]; rgba[j + 1] = out[i + 1]; rgba[j + 2] = out[i + 2]; rgba[j + 3] = 255;
    }
  }
  return { width, height, data: rgba };
}

function hexToRgb(hex) {
  const clean = (hex || '#000000').replace('#', '');
  return [
    parseInt(clean.slice(0, 2) || '00', 16),
    parseInt(clean.slice(2, 4) || '00', 16),
    parseInt(clean.slice(4, 6) || '00', 16),
  ];
}

function opRemoveBg(img, tolerance = 28) {
  const { width, height } = img;
  const d = new Uint8ClampedArray(img.data);
  const corners = [
    [0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1],
  ];
  const visited = new Uint8Array(width * height);
  const stack = [];
  for (const [cx, cy] of corners) {
    const idx = cy * width + cx;
    if (d[idx * 4 + 3] === 0) continue;
    stack.push([cx, cy, d[idx * 4], d[idx * 4 + 1], d[idx * 4 + 2]]);
  }
  while (stack.length > 0) {
    const [x, y, br, bg, bb] = stack.pop();
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const p = y * width + x;
    if (visited[p]) continue;
    const i = p * 4;
    if (d[i + 3] === 0) { visited[p] = 1; continue; }
    const dist = Math.abs(d[i] - br) + Math.abs(d[i + 1] - bg) + Math.abs(d[i + 2] - bb);
    if (dist <= tolerance * 3) {
      visited[p] = 1;
      d[i + 3] = 0;
      stack.push([x + 1, y, br, bg, bb], [x - 1, y, br, bg, bb], [x, y + 1, br, bg, bb], [x, y - 1, br, bg, bb]);
    }
  }
  return { width, height, data: d };
}

function opOutline(img, colorHex = '#0a0a0c') {
  const { width, height, data } = img;
  const out = new Uint8ClampedArray(data);
  const [cr, cg, cb] = hexToRgb(colorHex);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] > 20) continue;
      const n =
        (x > 0 && data[i - 4 + 3] > 20) ||
        (x < width - 1 && data[i + 4 + 3] > 20) ||
        (y > 0 && data[i - width * 4 + 3] > 20) ||
        (y < height - 1 && data[i + width * 4 + 3] > 20);
      if (n) {
        out[i] = cr; out[i + 1] = cg; out[i + 2] = cb; out[i + 3] = 255;
      }
    }
  }
  return { width, height, data: out };
}

function opResize(img, nw, nh) {
  const w = Math.max(1, nw);
  const h = Math.max(1, nh);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1, Math.floor((y * img.height) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.floor((x * img.width) / w));
      const si = (sy * img.width + sx) * 4;
      const di = (y * w + x) * 4;
      out[di] = img.data[si]; out[di + 1] = img.data[si + 1]; out[di + 2] = img.data[si + 2]; out[di + 3] = img.data[si + 3];
    }
  }
  return { width: w, height: h, data: out };
}

function opPaletteSwap(img, fromHex, toHex, tol = 18) {
  const [fr, fg, fb] = hexToRgb(fromHex);
  const [tr, tg, tb] = hexToRgb(toHex);
  const out = new Uint8ClampedArray(img.data);
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) continue;
    if (Math.abs(out[i] - fr) + Math.abs(out[i + 1] - fg) + Math.abs(out[i + 2] - fb) <= tol * 3) {
      out[i] = tr; out[i + 1] = tg; out[i + 2] = tb;
    }
  }
  return { width: img.width, height: img.height, data: out };
}

function opTrim(img) {
  let minX = img.width, minY = img.height, maxX = -1, maxY = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] > 10) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return img;
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((minY + y) * img.width + (minX + x)) * 4;
      const di = (y * w + x) * 4;
      out[di] = img.data[si]; out[di + 1] = img.data[si + 1]; out[di + 2] = img.data[si + 2]; out[di + 3] = img.data[si + 3];
    }
  }
  return { width: w, height: h, data: out };
}

function applyOpList(img, opsStr) {
  let cur = img;
  const ops = (opsStr || '').split(',').map((s) => s.trim()).filter(Boolean);
  for (const op of ops) {
    if (op === 'removeBg' || op.startsWith('removeBg:')) {
      const tol = op.includes(':') ? Number(op.split(':')[1]) || 28 : 28;
      cur = opRemoveBg(cur, tol);
    } else if (op === 'outline' || op.startsWith('outline:')) {
      const col = op.includes(':') ? op.split(':')[1] : '#0a0a0c';
      cur = opOutline(cur, col);
    } else if (op.startsWith('resize:')) {
      const [w, h] = op.slice(7).toLowerCase().split('x').map(Number);
      if (w > 0 && h > 0) cur = opResize(cur, w, h);
    } else if (op.startsWith('paletteSwap:')) {
      const pair = op.slice(12).split('->');
      if (pair.length === 2) cur = opPaletteSwap(cur, pair[0], pair[1]);
    } else if (op === 'trim') {
      cur = opTrim(cur);
    }
  }
  return cur;
}

function buildAtlasNode(items) {
  const maxW = Math.max(...items.map((it) => it.img.width));
  const maxH = Math.max(...items.map((it) => it.img.height));
  const cols = Math.max(1, Math.ceil(Math.sqrt(items.length)));
  const rows = Math.ceil(items.length / cols);
  const pad = 2;
  const sheetW = cols * maxW + (cols + 1) * pad;
  const sheetH = rows * maxH + (rows + 1) * pad;
  const data = new Uint8ClampedArray(sheetW * sheetH * 4);
  const frames = [];

  items.forEach((it, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = pad + col * (maxW + pad);
    const oy = pad + row * (maxH + pad);
    for (let y = 0; y < it.img.height; y++) {
      for (let x = 0; x < it.img.width; x++) {
        const si = (y * it.img.width + x) * 4;
        const di = ((oy + y) * sheetW + (ox + x)) * 4;
        data[di] = it.img.data[si]; data[di + 1] = it.img.data[si + 1]; data[di + 2] = it.img.data[si + 2]; data[di + 3] = it.img.data[si + 3];
      }
    }
    frames.push({ name: it.name, frame: { x: ox, y: oy, w: it.img.width, h: it.img.height } });
  });

  return {
    png: encodePng({ width: sheetW, height: sheetH, data }),
    json: JSON.stringify({ meta: { app: 'Kroma2D Studio CLI', version: '4.0.0', size: { w: sheetW, h: sheetH } }, frames }, null, 2),
  };
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const body = a.slice(2);
      const eqIdx = body.indexOf('=');
      if (eqIdx > 0) {
        const k = body.slice(0, eqIdx);
        const v = body.slice(eqIdx + 1);
        out[k] = v;
      } else {
        const next = argv[i + 1];
        if (!next || next.startsWith('--')) out[body] = true;
        else { out[body] = next; i++; }
      }
    }
  }
  return out;
}

function printHelp() {
  console.log(`Kroma2D Studio v${require('../package.json').version} — Mode CLI Headless
Usage:
  Kroma2D-Studio.exe --batch --input="<dossier>" --output="<dossier>" [--ops="removeBg,outline,resize:64x64,trim"] [--format=png|atlas|gif|mp4] [--fps=8]

Options:
  --help         Affiche cette aide
  --batch        Exécute le traitement par lots sans interface graphique
  --input        Dossier source contenant les fichiers PNG
  --output       Dossier destination
  --ops          Chaîne d'opérations: removeBg[:tol], outline[:#hex], resize:WxH, paletteSwap:#from->#to, trim
  --format       Format de sortie: png (défaut), atlas, gif, mp4
  --fps          FPS pour gif/mp4 (défaut: 8)
`);
}

function runCliBatch(argv, opts = {}) {
  const args = parseArgs(argv);
  if (args.help) { printHelp(); return 0; }
  if (!args.batch) return null;

  const inputDir = args.input;
  const outputDir = args.output;
  if (!inputDir || !outputDir) {
    console.error('[Kroma2D CLI] Erreur: --input et --output sont requis.');
    return 1;
  }
  if (!fs.existsSync(inputDir)) {
    console.error(`[Kroma2D CLI] Erreur: dossier introuvable: ${inputDir}`);
    return 1;
  }
  fs.mkdirSync(outputDir, { recursive: true });

  const format = String(args.format || 'png').toLowerCase();
  const ops = String(args.ops || '');
  const fps = Math.max(1, Math.min(60, Number(args.fps || 8)));
  const ffmpeg = opts.ffmpegPath || 'ffmpeg';

  const pngFiles = fs.readdirSync(inputDir).filter((f) => f.toLowerCase().endsWith('.png')).sort();
  if (pngFiles.length === 0) {
    console.error('[Kroma2D CLI] Aucun fichier PNG trouvé dans', inputDir);
    return 1;
  }

  console.log(`[Kroma2D CLI] Traitement de ${pngFiles.length} image(s) | ops="${ops || 'aucune'}" | format=${format}`);
  const processed = [];
  for (const fname of pngFiles) {
    const img = decodePng(fs.readFileSync(path.join(inputDir, fname)));
    const outImg = applyOpList(img, ops);
    processed.push({ name: fname, img: outImg });
  }

  if (format === 'atlas') {
    const atlas = buildAtlasNode(processed);
    fs.writeFileSync(path.join(outputDir, 'atlas.png'), atlas.png);
    fs.writeFileSync(path.join(outputDir, 'atlas.json'), atlas.json, 'utf8');
    console.log(`[Kroma2D CLI] Atlas exporté -> ${path.join(outputDir, 'atlas.png')}`);
  } else if (format === 'gif' || format === 'mp4') {
    const tmpFrames = path.join(outputDir, '__tmp_cli_frames');
    fs.mkdirSync(tmpFrames, { recursive: true });
    processed.forEach((p, idx) => {
      fs.writeFileSync(path.join(tmpFrames, `frame_${String(idx + 1).padStart(6, '0')}.png`), encodePng(p.img));
    });
    const outFile = path.join(outputDir, `output.${format}`);
    const ffArgs = format === 'mp4'
      ? ['-y', '-framerate', String(fps), '-start_number', '1', '-i', path.join(tmpFrames, 'frame_%06d.png'), '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2:0:0:color=black', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', outFile]
      : ['-y', '-framerate', String(fps), '-start_number', '1', '-i', path.join(tmpFrames, 'frame_%06d.png'), outFile];
    const r = spawnSync(ffmpeg, ffArgs, { windowsHide: true });
    fs.rmSync(tmpFrames, { recursive: true, force: true });
    if (r.status !== 0) {
      console.error(`[Kroma2D CLI] Erreur FFmpeg (${r.status})`);
      return 1;
    }
    console.log(`[Kroma2D CLI] Export ${format.toUpperCase()} -> ${outFile}`);
  } else {
    for (const p of processed) {
      fs.writeFileSync(path.join(outputDir, p.name), encodePng(p.img));
    }
    console.log(`[Kroma2D CLI] ${processed.length} PNG écrit(s) dans ${outputDir}`);
  }
  return 0;
}

if (require.main === module) {
  const code = runCliBatch(process.argv.slice(2));
  process.exit(code === null ? 0 : code);
}

module.exports = { runCliBatch, encodePng, decodePng, applyOpList, buildAtlasNode };
