// Paquet MSIX pour le Microsoft Store (Partner Center le signe lui-même). Aucun outil Windows nécessaire.
'use strict';
const zlib = require('zlib'), crypto = require('crypto'), { promisify } = require('util');
const { writeZip, crc32 } = require('./zip'), deflate = promisify(zlib.deflateRaw);
const x = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const B = 65536, STORED = /\.(png|jpe?g|webp|gif|mp3|ogg|m4a|mp4|woff2?|zip|maxycode)$/i;
const TYPES = { xml: 'text/xml', png: 'image/png', jpg: 'image/jpeg', html: 'text/html', js: 'text/javascript', json: 'application/json', txt: 'text/plain' };
const version4 = v => { const p = String(v).split('.').map(n => Math.min(65535, parseInt(n, 10) || 0)); return `${p[0] || 1}.${p[1] || 0}.${p[2] || 0}.0`; };

function manifest(g, exe) {
  return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10" xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10" xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities" IgnorableNamespaces="uap rescap">
  <Identity Name="${x(g.ms.identite)}" Publisher="${x(g.ms.editeur)}" Version="${version4(g.version)}" ProcessorArchitecture="x64" />
  <Properties><DisplayName>${x(g.name)}</DisplayName><PublisherDisplayName>${x(g.ms.nomEditeur)}</PublisherDisplayName><Logo>Images\\StoreLogo.png</Logo></Properties>
  <Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" /></Dependencies>
  <Resources><Resource Language="${x(g.langue || 'fr-FR')}" /></Resources>
  <Applications>
    <Application Id="Jeu" Executable="jeu\\${x(exe)}" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="${x(g.name)}" Description="${x(g.description || g.name)}" BackgroundColor="transparent" Square150x150Logo="Images\\Square150x150Logo.png" Square44x44Logo="Images\\Square44x44Logo.png">
        <uap:DefaultTile Wide310x150Logo="Images\\Wide310x150Logo.png" />
      </uap:VisualElements>
    </Application>
  </Applications>
  <Capabilities><rescap:Capability Name="runFullTrust" /></Capabilities>
</Package>
`;
}
/** app : { chemin: Buffer } du dossier Windows ; images : { 'StoreLogo.png': Buffer, ... } */
async function buildMsix(app, g, exe, images) {
  const F = {}; for (const [n, d] of Object.entries(app)) F['jeu/' + n] = d;
  for (const [n, d] of Object.entries(images)) F['Images/' + n] = d;
  F['AppxManifest.xml'] = Buffer.from(manifest(g, exe));
  const enc = n => n.split('/').map(s => encodeURIComponent(s).replace(/%5B/g, '%5B')).join('/'), out = {}, map = [];
  for (const [n, d] of Object.entries(F)) {
    const blocks = []; for (let i = 0; i < d.length; i += B) blocks.push(d.subarray(i, i + B));
    const comp = !STORED.test(n) && d.length > 0, z = [];
    // chaque bloc de 64 Ko est compressé à part : Windows peut le vérifier et ne mettre à jour que ce qui change
    if (comp) for (let i = 0; i < blocks.length; i += 64) z.push(...await Promise.all(blocks.slice(i, i + 64).map(b => deflate(b, { finishFlush: zlib.constants.Z_FULL_FLUSH }))));
    const body = comp ? Buffer.concat([...z, Buffer.from([3, 0])]) : d, e = enc(n);
    out[e] = { raw: { method: comp ? 8 : 0, crc: crc32(d), size: d.length, data: body } };
    map.push(`<File Name="${x(n.replace(/\//g, '\\'))}" Size="${d.length}" LfhSize="${30 + Buffer.byteLength(e)}">${blocks.map((b, i) => `<Block Hash="${crypto.createHash('sha256').update(b).digest('base64')}"${comp ? ` Size="${z[i].length}"` : ''}/>`).join('')}</File>`);
  }
  out['AppxBlockMap.xml'] = Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<BlockMap xmlns="http://schemas.microsoft.com/appx/2010/blockmap" HashMethod="http://www.w3.org/2001/04/xmlenc#sha256">${map.join('')}</BlockMap>`);
  const exts = new Map(), over = [];
  for (const n of Object.keys(F)) { const b = n.split('/').pop(), i = b.lastIndexOf('.'); if (i > 0 && /^[\w-]+$/.test(b.slice(i + 1))) exts.set(b.slice(i + 1).toLowerCase(), 1); else over.push(n); }
  out['[Content_Types].xml'] = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${[...exts.keys()].map(e => `<Default Extension="${e}" ContentType="${TYPES[e] || 'application/octet-stream'}"/>`).join('')}<Override PartName="/AppxManifest.xml" ContentType="application/vnd.ms-appx.manifest+xml"/><Override PartName="/AppxBlockMap.xml" ContentType="application/vnd.ms-appx.blockmap+xml"/>${over.map(n => `<Override PartName="/${x(enc(n))}" ContentType="application/octet-stream"/>`).join('')}</Types>`);
  return writeZip(out);
}
module.exports = { buildMsix, version4 };
