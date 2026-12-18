// Signature des paquets : certificat X.509 auto-signé, signature JAR (.aab) et « APK Signature Scheme v2 » (.apk). Aucune dépendance.
'use strict';
const crypto = require('crypto');
const { writeZip } = require('./zip');
// ---------- DER ----------
const len = n => { if (n < 128) return Buffer.from([n]); const b = []; for (; n; n = Math.floor(n / 256)) b.unshift(n & 255); return Buffer.from([0x80 | b.length, ...b]); };
const tlv = (t, ...c) => { const d = Buffer.concat(c); return Buffer.concat([Buffer.from([t]), len(d.length), d]); };
const seq = (...c) => tlv(0x30, ...c), set = (...c) => tlv(0x31, ...c), NUL = Buffer.from([5, 0]);
const int = b => { b = Buffer.isBuffer(b) ? b : Buffer.from([b]); while (b.length > 1 && !b[0] && !(b[1] & 0x80)) b = b.subarray(1); return tlv(2, b[0] & 0x80 ? Buffer.concat([Buffer.from([0]), b]) : b); };
const oid = s => { const [a, b, ...r] = s.split('.').map(Number), o = [a * 40 + b]; for (let n of r) { const t = [n & 127]; while ((n = Math.floor(n / 128))) t.unshift((n & 127) | 128); o.push(...t); } return tlv(6, Buffer.from(o)); };
const SHA256 = seq(oid('2.16.840.1.101.3.4.2.1'), NUL), RSA_SHA256 = seq(oid('1.2.840.113549.1.1.11'), NUL), RSA = seq(oid('1.2.840.113549.1.1.1'), NUL);
const read = (b, p = 0) => { let l = b[p + 1], h = 2; if (l & 128) { const n = l & 127; l = 0; for (let i = 0; i < n; i++) l = l * 256 + b[p + 2 + i]; h += n; } return { tag: b[p], start: p + h, end: p + h + l, all: b.subarray(p, p + h + l) }; };

/** Nouvelle clé RSA et son certificat (valable 30 ans, comme le demande Google Play). Renvoie { key, cert } en PEM. */
function newKey(name) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const cn = seq(set(seq(oid('2.5.4.3'), tlv(0x0c, Buffer.from(String(name || 'Jeu MaxyStudio').slice(0, 60))))));
  const time = d => { const s = d.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z'; return d.getUTCFullYear() < 2050 ? tlv(0x17, Buffer.from(s.slice(2))) : tlv(0x18, Buffer.from(s)); };
  const now = new Date(Date.now() - 864e5), end = new Date(now); end.setUTCFullYear(end.getUTCFullYear() + 30);
  const serial = crypto.randomBytes(12); serial[0] = (serial[0] & 0x7f) | 1;
  const tbs = seq(tlv(0xa0, int(2)), int(serial), RSA_SHA256, cn, seq(time(now), time(end)), cn, publicKey.export({ type: 'spki', format: 'der' }));
  const der = seq(tbs, RSA_SHA256, tlv(3, Buffer.from([0]), crypto.sign('sha256', tbs, privateKey)));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: `-----BEGIN CERTIFICATE-----\n${der.toString('base64').replace(/.{64}/g, '$&\n').trim()}\n-----END CERTIFICATE-----\n` };
}
const certDer = pem => Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64');

// ---------- Signature JAR (bundle .aab) ----------
const wrap = l => { const b = Buffer.from(l); if (b.length <= 70) return l + '\r\n'; const out = []; for (let i = 0, n = 70; i < b.length; i += n, n = i ? 69 : 70) { out.push((i ? ' ' : '') + b.toString('latin1', i, i + n)); } return Buffer.from(out.join('\r\n') + '\r\n', 'latin1'); };
const line = l => { const w = wrap(l); return Buffer.isBuffer(w) ? w : Buffer.from(w); };
const b64 = b => crypto.createHash('sha256').update(b).digest('base64');
function signJar(entries, { key, cert }) {
  const mf = [Buffer.from('Manifest-Version: 1.0\r\nCreated-By: MaxyStudio\r\n\r\n')], sf = [];
  for (const [n, v] of Object.entries(entries)) {
    const s = Buffer.concat([line('Name: ' + n), line('SHA-256-Digest: ' + b64(v.data || v)), Buffer.from('\r\n')]);
    mf.push(s); sf.push(line('Name: ' + n), line('SHA-256-Digest: ' + b64(s)), Buffer.from('\r\n'));
  }
  const M = Buffer.concat(mf), S = Buffer.concat([Buffer.from(`Signature-Version: 1.0\r\nCreated-By: MaxyStudio\r\nSHA-256-Digest-Manifest: ${b64(M)}\r\n\r\n`), ...sf]);
  // PKCS#7 détaché : certificat + signature du fichier .SF
  const der = certDer(cert), tbs = read(der, read(der).start); let p = tbs.start; const f = []; while (p < tbs.end) { const e = read(der, p); f.push(e); p = e.end; }
  const serial = f[1].all, issuer = f[3].all;
  const si = seq(int(1), seq(issuer, serial), SHA256, RSA, tlv(4, crypto.sign('sha256', S, key)));
  const p7 = seq(oid('1.2.840.113549.1.7.2'), tlv(0xa0, seq(int(1), set(SHA256), seq(oid('1.2.840.113549.1.7.1')), tlv(0xa0, der), set(si))));
  return { 'META-INF/MANIFEST.MF': M, 'META-INF/MAXY.SF': S, 'META-INF/MAXY.RSA': p7, ...entries };
}

// ---------- APK Signature Scheme v2 ----------
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const lp = (...c) => { const d = Buffer.concat(c); return Buffer.concat([u32(d.length), d]); };
function signApk(zip, { key, cert }) {
  const e = zip.length - 22, cd = zip.readUInt32LE(e + 16), parts = [zip.subarray(0, cd), zip.subarray(cd, e), zip.subarray(e)], hashes = [];
  for (const s of parts) for (let i = 0; i < s.length; i += 1 << 20) { const c = s.subarray(i, i + (1 << 20)); hashes.push(crypto.createHash('sha256').update(Buffer.from([0xa5])).update(u32(c.length)).update(c).digest()); }
  const digest = crypto.createHash('sha256').update(Buffer.from([0x5a])).update(u32(hashes.length)).update(Buffer.concat(hashes)).digest();
  const ALG = u32(0x0103); // RSASSA-PKCS1-v1_5 avec SHA-256
  const signed = Buffer.concat([lp(lp(ALG, lp(digest))), lp(lp(certDer(cert))), lp()]);
  const sig = crypto.sign('sha256', signed, key), pub = crypto.createPublicKey(key).export({ type: 'spki', format: 'der' });
  const block = lp(lp(lp(signed), lp(lp(ALG, lp(sig))), lp(pub)));
  const pair = Buffer.concat([u64(block.length + 4), u32(0x7109871a), block]), size = u64(pair.length + 24);
  const sb = Buffer.concat([size, pair, size, Buffer.from('APK Sig Block 42')]), end = Buffer.from(parts[2]); end.writeUInt32LE(cd + sb.length, 16);
  return Buffer.concat([parts[0], sb, parts[1], end]);
}
module.exports = { newKey, signJar, signApk, certDer, writeZip };
