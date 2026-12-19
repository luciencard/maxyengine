// Vérifie qu'une capture montre bien le jeu de démonstration (sol vert et cube rouge), pas un écran vide ou une autre application.
// node tools/image-jeu.js capture.png [autre.png…]   Code de sortie 1 si une image n'est pas celle du jeu.
const fs = require('fs'), zlib = require('zlib');
function pixels(file) {
  const b = fs.readFileSync(file); let i = 8, w, h, bits, type; const data = [];
  while (i < b.length) { const n = b.readUInt32BE(i), k = b.toString('latin1', i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n); if (k === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); bits = d[8]; type = d[9]; if (d[12]) throw new Error('PNG entrelacé'); } else if (k === 'IDAT') data.push(d); i += n + 12; }
  const ch = { 2: 3, 6: 4 }[type]; if (!ch || bits < 8) throw new Error(`PNG type ${type}, ${bits} bits : non lu`);
  const o = bits / 8, bpp = ch * o, row = w * bpp, raw = zlib.inflateSync(Buffer.concat(data)); let prev = Buffer.alloc(row); const out = [];
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], l = Buffer.from(raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)));
    for (let x = 0; x < row; x++) { const a = x >= bpp ? l[x - bpp] : 0, u = prev[x], c = x >= bpp ? prev[x - bpp] : 0; let p = 0; if (f === 1) p = a; else if (f === 2) p = u; else if (f === 3) p = (a + u) >> 1; else if (f === 4) { const q = a + u - c, A = Math.abs(q - a), U = Math.abs(q - u), C = Math.abs(q - c); p = A <= U && A <= C ? a : U <= C ? u : c; } l[x] = (l[x] + p) & 255; }
    if (y % 4 === 0) for (let x = 0; x < w; x += 4) out.push([l[x * bpp], l[x * bpp + o], l[x * bpp + 2 * o]]);
    prev = l;
  }
  return out;
}
let ok = true;
for (const f of process.argv.slice(2)) {
  const p = pixels(f), part = t => p.filter(t).length / p.length;
  const vert = part(([r, g, b]) => g > 60 && g > r * 1.5 && g > b * 1.4), rouge = part(([r, g, b]) => r > 40 && r > g * 2.5 && r > b * 2.5), bon = vert > 0.15 && rouge > 0.01; ok = ok && bon;
  console.log(`${bon ? 'JEU_VISIBLE' : 'JEU_ABSENT'} ${f} : sol ${(vert * 100).toFixed(1)} %, cube ${(rouge * 100).toFixed(1)} %`);
}
process.exit(ok ? 0 : 1);
