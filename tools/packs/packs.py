"""Fabrique un pack du magasin de MaxyEngine à partir de Poly Haven (polyhaven.com, licence CC0).
Usage : python tools/packs/packs.py <id du pack> <dossier de sortie> [--max N]
        python tools/packs/packs.py --liste <dossier des .json produits> <packs.json>
Produit <id>.zip et <id>.json (taille, empreinte, image d'aperçu). Lancé par .github/workflows/packs.yml.
"""
import base64, concurrent.futures as cf, hashlib, io, json, struct, sys, time, urllib.request, zipfile
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
UA = {'User-Agent': 'MaxyEngine-packs/1.0'}
API = 'https://api.polyhaven.com'
URL = 'https://github.com/luciencard/maxyengine/releases/download/packs/'
SOURCE = {'source': 'Poly Haven (polyhaven.com)', 'licence': 'CC0'}
LIMIT = 1_900_000_000   # GitHub refuse les fichiers de 2 Go et plus

# cats : catégories gardées ; res : taille des images ; top : nombre (les plus téléchargés d'abord) ; gros : modèles plus lourds écartés
PACKS = {
    'matieres-essentielles': dict(kind='matieres', cats=None, res='1k', top=80, name='Matières essentielles', description='Les 80 surfaces les plus utilisées : brique, bois, béton, herbe, métal. Le pack à prendre en premier, léger à télécharger.'),
    'matieres-murs': dict(kind='matieres', cats=['brick', 'plaster-concrete', 'concrete', 'plaster', 'roofing', 'wall'], no=['wood', 'rock', 'fabric'], res='2k', name='Murs, briques et béton', description='Façades, enduits, béton brut ou peint, toitures. Images 2K avec relief et rugosité.'),
    'matieres-bois': dict(kind='matieres', cats=['wood', 'raw wood', 'bark'], res='2k', name='Bois, parquets et écorces', description='Planches, parquets, contreplaqué, écorces d\'arbres. Images 2K avec relief et rugosité.'),
    'matieres-tissus-metal': dict(kind='matieres', cats=['fabric', 'leather', 'metal', 'tiles', 'cotton', 'wool', 'denim', 'knitted', 'fur', 'carpet'], res='2k', name='Tissus, cuir, métal et carrelage', description='Pour les intérieurs, les vêtements et les machines. Images 2K avec relief, rugosité et métal.'),
    'matieres-sols': dict(kind='matieres', cats=['terrain', 'rock', 'sand', 'gravel', 'snow', 'road', 'asphalt', 'cobblestone', 'aerial'], no=['brick', 'wood'], res='2k', name='Sols, roches et routes', description='Terre, herbe, sable, neige, falaises, pavés et goudron. Images 2K avec relief et rugosité.'),
    'ciels-essentiels': dict(kind='ciels', cats=['skies', 'pure skies'], res='2k', top=24, name='Ciels essentiels', description='24 ciels photographiés : matin, plein jour, coucher de soleil, nuages, nuit. Ils éclairent la scène et placent le soleil.'),
    'ciels-exterieurs': dict(kind='ciels', cats=['outdoor'], no=['pure skies'], res='2k', top=200, name='Extérieurs : ville et nature', description='200 lieux photographiés à 360° : rues, forêts, plages, montagnes, champs.'),
    'ciels-4k': dict(kind='ciels', cats=['pure skies'], res='4k', name='Ciels purs en 4K', description='Le ciel seul, sans sol ni bâtiments, en 4K. À mettre derrière tes propres décors.'),
    'ciels-interieurs': dict(kind='ciels', cats=['indoor', 'studio'], res='2k', top=130, name='Intérieurs et studios photo', description='Ateliers, salles, entrepôts et studios. Pour éclairer une pièce ou présenter un objet.'),
    'modeles-essentiels': dict(kind='modeles', cats=None, res='1k', top=60, gros=12, name='Modèles essentiels', description='60 objets réalistes parmi les plus utilisés : meubles, plantes, rochers, outils. Léger à télécharger.'),
    'modeles-interieur': dict(kind='modeles', cats=['furniture', 'seating', 'table', 'shelves', 'decorative', 'appliances', 'lighting', 'food', 'dishes', 'office', 'vases', 'wall decoration', 'books', 'bed', 'instrument', 'potted plants'], no=['nature'], res='2k', gros=60, name='Mobilier et décoration', description='Fauteuils, tables, lampes, vaisselle, cadres, électroménager. Textures 2K.'),
    'modeles-industrie': dict(kind='modeles', cats=['industrial', 'tools', 'containers', 'structures', 'buildings', 'electronics', 'ships', 'weapons'], no=['nature', 'furniture'], res='2k', gros=60, name='Industrie, outils et ville', description='Barils, caisses, machines, outils, barrières, éléments de bâtiments. Textures 2K.'),
    'modeles-nature': dict(kind='modeles', cats=['nature', 'plants', 'rocks', 'ground cover', 'trees', 'grass', 'flowers'], res='1k', gros=70, name='Nature photoréaliste', description='Rochers et falaises scannés, arbres, buissons, fleurs, souches et bois mort.'),
    'projets-realistes': dict(kind='projets', name='Projets réalistes', description='Des scènes complètes à ouvrir et à modifier, en vue à la première personne.'),
}
FR = {'brick': 'brique', 'wood': 'bois', 'raw wood': 'bois brut', 'floor': 'sol', 'wall': 'mur', 'concrete': 'béton', 'plaster-concrete': 'béton enduit', 'plaster': 'plâtre enduit', 'terrain': 'terre herbe', 'rock': 'roche rocher', 'rocks': 'rocher', 'sand': 'sable', 'snow': 'neige',
      'fabric': 'tissu', 'leather': 'cuir', 'metal': 'métal', 'tiles': 'carrelage', 'road': 'route', 'asphalt': 'goudron', 'cobblestone': 'pavés', 'gravel': 'gravier', 'bark': 'écorce', 'roofing': 'toit', 'outdoor': 'extérieur', 'indoor': 'intérieur', 'nature': 'nature', 'urban': 'ville',
      'sunrise-sunset': 'coucher lever de soleil', 'morning-afternoon': 'matin après-midi', 'midday': 'midi plein jour', 'night': 'nuit', 'overcast': 'couvert nuages', 'clear': 'ciel bleu', 'studio': 'studio', 'furniture': 'meuble', 'seating': 'chaise fauteuil siège', 'table': 'table',
      'shelves': 'étagère', 'lighting': 'lampe', 'decorative': 'décoration', 'food': 'nourriture', 'dishes': 'vaisselle', 'plants': 'plante', 'trees': 'arbre', 'flowers': 'fleur', 'grass': 'herbe', 'tools': 'outil', 'containers': 'caisse baril', 'industrial': 'industrie', 'electronics': 'électronique', 'structures': 'structure', 'buildings': 'bâtiment', 'ships': 'bateau', 'vases': 'vase'}
TYPE = {'matieres': 'textures', 'ciels': 'hdris', 'modeles': 'models'}
MAPS = [('texture', ('Diffuse', 'diffuse', 'col_1', 'coll1'), 'couleur'), ('normalMap', ('nor_gl',), 'relief'), ('roughnessMap', ('Rough',), 'rugosite'), ('aoMap', ('AO',), 'occlusion'), ('metalnessMap', ('Metal',), 'metal')]


def get(url, tries=6):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                raise RuntimeError(f'{url} : {e}') from e
            time.sleep(2 ** i)


def fetch(f):
    data = get(f['url'])
    if f.get('md5') and hashlib.md5(data).hexdigest() != f['md5']:
        raise RuntimeError('fichier abîmé : ' + f['url'])
    return data


def thumb(slug, w=176, h=176):
    im = Image.open(io.BytesIO(get(f'https://cdn.polyhaven.com/asset_img/thumbs/{slug}.png?width={w * 2}&height={h * 2}'))).convert('RGBA')
    im.thumbnail((w, h)); b = io.BytesIO(); im.save(b, 'WEBP', quality=80)
    return b.getvalue()


def glb(gltf, files):
    """Un modèle glTF et ses fichiers (images, .bin) réunis dans un seul .glb"""
    g = json.loads(gltf); blob = bytearray(); starts = []
    def add(d):
        while len(blob) % 4: blob.append(0)
        at = len(blob); blob.extend(d); return at
    for b in g.get('buffers', []): starts.append(add(files[b['uri']]))
    for v in g.get('bufferViews', []): v['byteOffset'] = v.get('byteOffset', 0) + starts[v['buffer']]; v['buffer'] = 0
    for im in g.get('images', []):
        uri = im.pop('uri'); d = files[uri]; at = add(d)
        g.setdefault('bufferViews', []).append({'buffer': 0, 'byteOffset': at, 'byteLength': len(d)})
        im['bufferView'] = len(g['bufferViews']) - 1; im['mimeType'] = 'image/png' if uri.lower().endswith('.png') else 'image/jpeg'
    while len(blob) % 4: blob.append(0)
    g['buffers'] = [{'byteLength': len(blob)}]
    j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    return struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob)


def build(kind, slug, info, res, gros=None):
    """Renvoie (élément de pack.json, { chemin: contenu }) ou None si l'asset ne convient pas."""
    f = json.loads(get(f'{API}/files/{slug}')); out = {}
    cats = info.get('categories', [])
    it = {'name': info['name'], 'tags': ' '.join([FR.get(c, '') for c in cats] + info.get('tags', [])[:12]).strip(), 'by': ', '.join(info.get('authors', {}))}
    if kind == 'matieres':
        it.update(type='matiere', file=f'matieres/{slug}', maps={}, tile=round((info.get('dimensions') or [2000])[0] / 1000, 2) or 2)
        for key, names, fr in MAPS:
            m = next((f[n] for n in names if n in f), None); m = m and (m.get(res) or m.get('1k') or {}).get('jpg')
            if m: out[f'matieres/{slug}/{fr}.jpg'] = fetch(m); it['maps'][key] = f'{fr}.jpg'
        if not {'texture', 'normalMap', 'roughnessMap'} <= set(it['maps']): return None
    elif kind == 'ciels':
        m = f.get('hdri', {}).get(res, {}).get('hdr')
        if not m: return None
        it.update(type='ciel', file=f'ciels/{slug}.hdr'); out[it['file']] = fetch(m)
    else:
        m = f.get('gltf', {}).get(res, {}).get('gltf')
        if not m or (m['size'] + sum(x['size'] for x in m.get('include', {}).values())) > (gros or 1e9) * 1e6: return None
        it.update(type='modele', file=f'modeles/{slug}.glb'); out[it['file']] = glb(fetch(m), {k: fetch(v) for k, v in m.get('include', {}).items()})
    it['thumb'] = f'apercus/{slug}.webp'; out[it['thumb']] = thumb(slug)
    return it, out


def choose(p):
    a = json.loads(get(f"{API}/assets?type={TYPE[p['kind']]}"))
    ok = [(k, v) for k, v in a.items() if (not p.get('cats') or set(p['cats']) & set(v['categories'])) and not set(p.get('no', [])) & set(v['categories'])]
    return sorted(ok, key=lambda kv: -kv[1].get('download_count', 0))


def cover(images):
    """Image du magasin : 264 x 132, jusqu'à 8 aperçus."""
    n = 2 if len(images) < 8 else 8; cols, rows = (2, 1) if n == 2 else (4, 2); w, h = 264 // cols, 132 // rows
    im = Image.new('RGB', (264, 132), '#1b1d21')
    for i, d in enumerate(images[:n]):
        t = Image.open(io.BytesIO(d)).convert('RGBA'); s = max(w / t.width, h / t.height); t = t.resize((round(t.width * s), round(t.height * s)), Image.LANCZOS)
        x, y = (t.width - w) // 2, (t.height - h) // 2; t = t.crop((x, y, x + w, y + h)); im.paste(t, ((i % cols) * w, (i // cols) * h), t)
    b = io.BytesIO(); im.save(b, 'WEBP', quality=72)
    return 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode()


def projects(z, log):
    """Projets d'exemple : sources dans tools/packs/projets/<nom>/, contenus Poly Haven listés dans contenus.json."""
    items, covers = [], []
    for d in sorted((HERE / 'projets').iterdir()):
        meta = json.loads((d / 'projet.json').read_text('utf-8')); b = io.BytesIO()
        with zipfile.ZipFile(b, 'w') as pz:
            for f in sorted((d / 'fichiers').rglob('*')):
                if f.is_file(): pz.writestr(f.relative_to(d / 'fichiers').as_posix(), f.read_bytes(), zipfile.ZIP_DEFLATED)
            for kind, slugs in meta['contenus'].items():
                infos = json.loads(get(f'{API}/assets?type={TYPE[kind]}'))
                for s, res in slugs.items():
                    it, out = build(kind, s, infos[s], res)
                    for rel, data in out.items():
                        if not rel.startswith('apercus/'): pz.writestr('assets/' + rel, data, zipfile.ZIP_STORED if rel.endswith('.jpg') else zipfile.ZIP_DEFLATED)
        z.writestr(f'projets/{d.name}.maxycode', b.getvalue(), zipfile.ZIP_STORED)
        covers.append((d / 'apercu.jpg').read_bytes()); log(d.name, len(b.getvalue()))
        items.append({'type': 'projet', 'name': meta['name'], 'description': meta['description'], 'file': f'projets/{d.name}.maxycode'})
    return items, covers


def main(pid, outdir, cap=None):
    p, outdir = PACKS[pid], Path(outdir); outdir.mkdir(parents=True, exist_ok=True)
    path, items, covers, unpacked = outdir / f'{pid}.zip', [], [], 0
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        if p['kind'] == 'projets':
            items, covers = projects(z, print)
        else:
            todo = choose(p); want = min(cap or 10 ** 9, p.get('top', 10 ** 9)); size = 0
            with cf.ThreadPoolExecutor(6) as ex:
                while todo and len(items) < want and size < LIMIT - 60_000_000:
                    lot, todo = todo[:min(12, want - len(items))], todo[min(12, want - len(items)):]
                    for r in ex.map(lambda kv: build(p['kind'], kv[0], kv[1], p['res'], p.get('gros')), lot):
                        if not r or size + sum(map(len, r[1].values())) > LIMIT: continue
                        for rel, data in r[1].items():
                            z.writestr(rel, data, zipfile.ZIP_STORED if rel.endswith(('.jpg', '.webp')) else zipfile.ZIP_DEFLATED); size += len(data)
                        items.append(r[0]); covers.append(r[1][r[0]['thumb']])
                    print(len(items), f'{size / 1e6:.0f} Mo', flush=True)
        meta = {'id': pid, 'version': 1, 'name': p['name'], **SOURCE, 'items': items}
        z.writestr('pack.json', json.dumps(meta, ensure_ascii=False, separators=(',', ':')))
        z.writestr('LICENCE.txt', 'Contenus de Poly Haven (https://polyhaven.com), licence CC0 1.0 :\nutilisables librement, même dans un jeu vendu, sans obligation de citer.\n\n' + '\n'.join(f"{i['name']} : {i.get('by', '')}" for i in items) + '\n')
        unpacked = sum(i.file_size for i in z.infolist())
    h = hashlib.sha256()
    with path.open('rb') as f:
        for c in iter(lambda: f.read(1 << 20), b''): h.update(c)
    e = {'id': pid, 'version': 1, 'kind': p['kind'], 'name': p['name'], 'description': p['description'], **SOURCE, 'count': len(items), 'size': path.stat().st_size, 'unpacked': unpacked, 'sha256': h.hexdigest(), 'url': URL + path.name, 'cover': cover(covers)}
    if p['kind'] == 'projets': e['projects'] = [{k: i[k] for k in ('name', 'description', 'file')} for i in items]
    (outdir / f'{pid}.json').write_text(json.dumps(e, ensure_ascii=False), 'utf-8')
    print(pid, len(items), e['size'], e['sha256'])


if __name__ == '__main__':
    if sys.argv[1] == '--liste':
        found = {f.stem: json.loads(f.read_text('utf-8')) for f in Path(sys.argv[2]).rglob('*.json')}
        out = Path(sys.argv[3]); old = {p['id']: p for p in json.loads(out.read_text('utf-8'))['packs']} if out.exists() else {}
        old.update(found)
        out.write_text(json.dumps({'version': 1, 'packs': [old[k] for k in PACKS if k in old]}, ensure_ascii=False, indent=1), 'utf-8'); print(len(old), 'packs')
    else:
        main(sys.argv[1], sys.argv[2], int(sys.argv[sys.argv.index('--max') + 1]) if '--max' in sys.argv else None)
