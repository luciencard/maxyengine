"""Construit les personnages « Humains » de la bibliothèque à partir des packs gratuits de Quaternius (CC0) :
Universal Base Characters [Standard] et Universal Animation Library [Standard].
Usage : python -I tools/build-humains.py <corps.zip> <animations.zip> <studio-app/library> [<dossier des paquets Python>]
Les corps d'origine sont en sous-vêtements et pèsent 12 Mo : ici ils sont habillés (t-shirt, pantalon, chaussures), recolorés,
allégés, et reçoivent les animations dont un jeu a besoin. Rien n'est exécuté depuis les archives.
"""
import io, json, struct, sys, zipfile
from pathlib import Path
if len(sys.argv) > 4: sys.path.append(sys.argv[4])
import numpy as np
from PIL import Image

CT = {5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
TEX = 1024
# nom du clip dans MaxyEngine : clip de Quaternius. « Idle, Walk, Run, Jump » sont les noms attendus par défaut par le moteur.
CLIPS = {'Idle': 'Idle_Loop', 'Walk': 'Walk_Loop', 'Run': 'Jog_Fwd_Loop', 'Sprint': 'Sprint_Loop', 'Jump': 'Jump_Loop', 'JumpStart': 'Jump_Start', 'JumpLand': 'Jump_Land',
         'Crouch': 'Crouch_Idle_Loop', 'CrouchWalk': 'Crouch_Fwd_Loop', 'Roll': 'Roll', 'Swim': 'Swim_Fwd_Loop', 'SwimIdle': 'Swim_Idle_Loop', 'Sit': 'Sitting_Idle_Loop', 'Drive': 'Driving_Loop',
         'Talk': 'Idle_Talking_Loop', 'Dance': 'Dance_Loop', 'Interact': 'Interact', 'PickUp': 'PickUp_Table', 'Push': 'Push_Loop', 'Punch': 'Punch_Cross', 'Hit': 'Hit_Chest', 'Die': 'Death01',
         'PistolIdle': 'Pistol_Idle_Loop', 'PistolShoot': 'Pistol_Shoot', 'PistolReload': 'Pistol_Reload', 'SwordIdle': 'Sword_Idle', 'SwordAttack': 'Sword_Attack'}
# fichier, nom affiché, corps, peau, cheveux, t-shirt, pantalon, chaussures (sRGB)
GENS = [('human-man-1', 'Homme 1', 'Male', (112, 74, 54), (22, 19, 19), (47, 92, 140), (52, 54, 62), (232, 232, 228)),
        ('human-man-2', 'Homme 2', 'Male', (201, 146, 114), (74, 50, 36), (76, 112, 82), (120, 104, 82), (58, 48, 42)),
        ('human-man-3', 'Homme 3', 'Male', (226, 178, 150), (150, 112, 70), (150, 152, 156), (44, 62, 94), (40, 42, 48)),
        ('human-woman-1', 'Femme 1', 'Female', (104, 68, 50), (20, 17, 18), (214, 160, 52), (44, 58, 88), (236, 234, 230)),
        ('human-woman-2', 'Femme 2', 'Female', (198, 142, 110), (62, 42, 34), (164, 54, 56), (48, 48, 54), (214, 212, 208)),
        ('human-woman-3', 'Femme 3', 'Female', (228, 180, 154), (128, 62, 38), (226, 224, 218), (92, 104, 122), (120, 62, 52))]


class Glb:
    def __init__(s, b):
        n = struct.unpack('<I', b[12:16])[0]
        s.j, s.b = json.loads(b[20:20 + n]), b[28 + n:]
        s.names = [s.j['nodes'][k]['name'] for k in s.j['skins'][0]['joints']]

    def acc(s, i):
        a = s.j['accessors'][i]; v = s.j['bufferViews'][a['bufferView']]; c = NC[a['type']]
        assert not v.get('byteStride') or v['byteStride'] == c * np.dtype(CT[a['componentType']]).itemsize
        return np.frombuffer(s.b, CT[a['componentType']], a['count'] * c, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, c)

    def rest(s):
        n = [s.j['nodes'][k] for k in s.j['skins'][0]['joints']]
        return np.array([k.get('translation', (0, 0, 0)) for k in n], float), np.array([k.get('rotation', (0, 0, 0, 1)) for k in n], float)

    def parents(s):
        js = s.j['skins'][0]['joints']; p = [-1] * len(js)
        for i, k in enumerate(js):
            for c in s.j['nodes'][k].get('children', []):
                if c in js: p[js.index(c)] = i
        return p

    def part(s, word):
        for n in s.j['nodes']:
            if 'mesh' in n and word in n['name']:
                p = s.j['meshes'][n['mesh']]['primitives'][0]; a = p['attributes']; v = s.acc(a['POSITION']).astype(float)
                return {'v': v, 'n': s.acc(a['NORMAL']).astype(float), 'uv': s.acc(a['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in a else np.full((len(v), 2), 0.5), 'j': s.acc(a['JOINTS_0']).astype(int),
                        'w': s.acc(a['WEIGHTS_0']).astype(float), 'i': s.acc(p['indices']).reshape(-1, 3).astype(int)}


step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0); bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)


def qrot(q, v):
    u = q[..., :3]; t = 2 * np.cross(u, v); return v + q[..., 3:] * t + np.cross(u, t)


def feet(T, Q, par, names, rest):
    """Hauteur des semelles (talons et pointes) image par image. T, Q : [images, os, 3 ou 4] ; rest : pose de repos, debout sur le sol."""
    G0, P0 = world(rest[0][None], rest[1][None], par); G, P = world(T, Q, par); out = []
    for bone, dz in (('foot_l', -0.05), ('foot_r', -0.05), ('ball_l', 0.075), ('ball_r', 0.075)):
        b = names.index(bone); sole = np.array([P0[0, b, 0], 0, P0[0, b, 2] + dz]); inv = G0[0, b] * [-1, -1, -1, 1]
        out.append((P[:, b] + qrot(G[:, b], np.repeat(qrot(inv, sole - P0[0, b])[None], len(P), 0)))[:, 1])
    return np.stack(out, 1)


def world(T, Q, par):
    G, P = np.zeros_like(Q), np.zeros_like(T)
    for i, p in enumerate(par):
        if p < 0: G[:, i], P[:, i] = Q[:, i], T[:, i]
        else: G[:, i] = qmul(G[:, p], Q[:, i]); P[:, i] = P[:, p] + qrot(G[:, p], T[:, i])
    return G, P


def hands(T, U, Q, par, names):
    """Assis : les mains se posent sur les cuisses, comme celles du modèle d'origine (les bras n'ont pas la même longueur)."""
    at, src = names.index, world(T, Q, par)[1]; inv = lambda q: q * [-1, -1, -1, 1]
    for c in 'lr':
        h, lo, up, knee = (at(f'{n}_{c}') for n in ('hand', 'lowerarm', 'upperarm', 'calf')); G, P = world(U, Q, par); goal = P[:, knee] + src[:, h] - src[:, knee] + [0, 0.02, 0]; keep = G[:, h].copy()
        for _ in range(12):
            for b in (lo, up):
                a, d = P[:, h] - P[:, b], goal - P[:, b]; a /= np.linalg.norm(a, axis=1, keepdims=True); d /= np.linalg.norm(d, axis=1, keepdims=True)
                q = np.concatenate([np.cross(a, d), 1 + (a * d).sum(1, keepdims=True)], 1); q /= np.linalg.norm(q, axis=1, keepdims=True); Q[:, b] = qmul(inv(G[:, par[b]]), qmul(q, G[:, b])); G, P = world(U, Q, par)
        Q[:, h] = qmul(inv(G[:, lo]), keep)
        for b in (lo, up, h):      # même signe d'une image à l'autre
            for i in range(1, len(Q)):
                if Q[i, b] @ Q[i - 1, b] < 0: Q[i, b] *= -1
        print('   mains', c, 'écart', round(float(np.abs(P[:, h] - goal).max()), 4))


def thin(t, k, err):
    """Enlève les clés que l'interpolation retrouve toute seule."""
    keep, stack = {0, len(t) - 1}, [(0, len(t) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2: continue
        x = ((t[a + 1:b] - t[a]) / (t[b] - t[a]))[:, None]; m = k[a] * (1 - x) + k[b] * x
        if k.shape[1] == 4: m /= np.linalg.norm(m, axis=1, keepdims=True)
        e = np.abs(m - k[a + 1:b]).max(1); w = int(e.argmax())
        if e[w] > err: keep.add(a + 1 + w); stack += [(a, a + 1 + w), (a + 1 + w, b)]
    s = sorted(keep)
    if len(s) == 2 and np.abs(k[0] - k[-1]).max() < err: s = [0]
    return t[s], k[s]


def animations(A, B):
    """Les clips d'A sur le squelette de B : mêmes os, mêmes axes ; seule la hauteur du bassin est adaptée."""
    (ta, qa), (tb, qb), par, N = A.rest(), B.rest(), A.parents(), A.names
    assert N == B.names and par == B.parents()
    ratio, pel, out = tb[1, 2] / ta[1, 2], N.index('pelvis'), []
    js = A.j['skins'][0]['joints']; by = {a['name']: a for a in A.j['animations']}
    for name, src in CLIPS.items():
        a = by[src]; tracks = {(js.index(c['target']['node']), c['target']['path']): a['samplers'][c['sampler']] for c in a['channels'] if c['target']['node'] in js}
        time = max((A.acc(s['input'])[:, 0] for s in tracks.values()), key=len).astype(float); n = len(time)
        def curve(b, path, base):
            s = tracks.get((b, path))
            if not s: return np.repeat(base[None], n, 0)
            x, k = A.acc(s['input'])[:, 0], A.acc(s['output']).astype(float)
            if path == 'rotation':
                k = k.copy()
                for i in range(1, len(k)):
                    if k[i] @ k[i - 1] < 0: k[i] = -k[i]
            k = np.stack([np.interp(time, x, k[:, c]) for c in range(k.shape[1])], 1)
            return k / np.linalg.norm(k, axis=1, keepdims=True) if path == 'rotation' else k
        Q = np.stack([curve(b, 'rotation', qa[b]) for b in range(len(N))], 1); T = np.repeat(ta[None], n, 0); T[:, pel] = curve(pel, 'translation', ta[pel])
        U = np.repeat(tb[None], n, 0); U[:, pel] = tb[pel] + (T[:, pel] - ta[pel]) * ratio
        # Les pieds doivent toucher le sol comme dans le clip d'origine
        U[:, pel, 2] += np.mean(feet(T, Q, par, N, (ta, qa)).min(1) * ratio - feet(U, Q, par, N, (tb, qb)).min(1))
        if name == 'Sit': hands(T, U, Q := Q.copy(), par, N)
        ch = []
        for b, bone in enumerate(N):
            if 'leaf' in bone or bone == 'root': continue
            ch.append((b, 'rotation', *thin(time, Q[:, b], 0.0022)))
        ch.append((pel, 'translation', *thin(time, U[:, pel], 0.0015))); out.append((name, ch))
    return out


def weld(v):
    _, inv = np.unique(np.round(v, 4), axis=0, return_inverse=True); return inv.reshape(-1)


def normals(v, tri, w):
    f = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]]); g = np.zeros((w.max() + 1, 3))
    for c in range(3): np.add.at(g, w[tri[:, c]], f)
    return (g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12))[w]


def dress(G, B):
    """Habille le corps : tissu lissé et écarté de la peau, chaussures ajoutées. Rend la géométrie et la carte des tissus."""
    N = G.names; ib = G.acc(G.j['skins'][0]['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float); P = np.linalg.inv(ib)[:, :3, 3]; at = lambda n: P[N.index(n)]
    neck, hem, ankle = at('neck_01'), at('pelvis')[1] + 0.035, 0.085
    sleeve = at('upperarm_l')[0] + 0.52 * (at('lowerarm_l')[0] - at('upperarm_l')[0])
    def zones(v):
        x, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]
        col = np.sqrt((x / 0.082) ** 2 + ((y - neck[1] - 0.012) / 0.062) ** 2 + ((z - neck[2] - 0.012) / 0.092) ** 2) - 1      # < 0 : peau du cou
        col = np.minimum(col * 0.07, np.where(x < 0.11, neck[1] + 0.03 - y, 1))
        return np.minimum.reduce([col, sleeve - x, y - hem]), np.where(x < 0.45, np.minimum(hem - y, y - ankle), -1)      # distance au bord du t-shirt, du pantalon (m)
    v, tri = B['v'].copy(), B['i']; w = weld(v); nw = w.max() + 1; first = np.unique(w, return_index=True)[1]; p = v[first]
    s, t = zones(p); cs, ct = step(-0.004, 0.012, s), step(-0.004, 0.012, t); cloth = np.maximum(cs, ct)
    e = np.unique(np.sort(np.concatenate([w[tri[:, [0, 1]]], w[tri[:, [1, 2]]], w[tri[:, [2, 0]]]]), 1), axis=0); e = e[e[:, 0] != e[:, 1]]; deg = np.bincount(e.ravel(), minlength=nw)[:, None]
    for k in range(26):      # le tissu ne suit pas chaque muscle
        m = np.zeros_like(p); np.add.at(m, e[:, 0], p[e[:, 1]]); np.add.at(m, e[:, 1], p[e[:, 0]]); m /= deg
        f = cs * 0.5 if k < 26 else 0; f = np.where(ct > cs, ct * (0.5 if k < 8 else 0), f); p = p + (m - p) * f[:, None]
    nn = normals(p[w], tri, w)[first]; y = p[:, 1]
    p = p + nn * (cs * (0.011 + 0.003 * step(at('spine_03')[1], hem, y)) + ct * (0.006 + 0.012 * step(at('calf_l')[1] + 0.05, ankle, y)))[:, None]
    v = p[w]; n = normals(v, tri, w); B = {**B, 'v': v, 'n': n}
    B['i'] = tri[(B['v'][tri][:, :, 1] > 0.062).any(1)]      # les pieds sont dans les chaussures
    return B, zones, [shoe(G, B0, side, at) for B0 in [{'v': B_raw(B, tri, G)}] for side in (1, -1)]


def B_raw(B, tri, G): return G.part('Human_Body')['v']


def shoe(G, B, side, at):
    """Une chaussure : tranches du talon à la pointe, autour du vrai pied."""
    f = B['v'][(B['v'][:, 1] < 0.11) & (B['v'][:, 0] * side > 0)]; cx = (f[:, 0].min() + f[:, 0].max()) / 2; z0, z1 = f[:, 2].min() - 0.012, f[:, 2].max() + 0.014; L = z1 - z0
    zs = z0 + L * (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, 25))); half = (f[:, 0].max() - f[:, 0].min()) / 2 + 0.007; M = 24; up, sole = [], []
    ak = at('foot_l')[2]
    for z in zs:
        u = (z - z0) / L; end = np.sqrt(max(0, 1 - abs(2 * u - 1) ** 3.2)); wd = half * max(end, 0.02) * (0.80 + 0.20 * step(0.25, 0.7, u)); shift = side * 0.004 * np.sin(u * np.pi)
        top = 0.052 + 0.062 * (1 - step(0.34, 0.66, u)); top = 0.03 + (top - 0.03) * end ** 0.7
        a = np.linspace(0, np.pi, M); c, sn = np.cos(a), np.sin(a); pw = 0.72
        x = cx + shift + wd * np.sign(c) * np.abs(c) ** pw * (1 - 0.18 * sn ** 2 * (1 - u)); y = 0.018 + (top - 0.018) * sn ** 0.8
        up.append(np.stack([x, y, np.full(M, z)], 1))
        ws = wd + 0.003 * end; sole.append(np.array([[cx + shift + ws, 0.022, z], [cx + shift + ws, 0.002, z], [cx + shift, 0, z], [cx + shift - ws, 0.002, z], [cx + shift - ws, 0.022, z]]))
    def sheet(rows):
        v = np.concatenate(rows); m = len(rows[0]); q = [(r * m + c, r * m + c + 1, (r + 1) * m + c + 1, (r + 1) * m + c) for r in range(len(rows) - 1) for c in range(m - 1)]
        t = np.array([x for a, b, c, d in q for x in ((a, b, c), (a, c, d))]); fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); mid = np.array([cx, 0.03, (z0 + z1) / 2])
        if (fn * (v[t].mean(1) - mid)).sum() < 0: t = t[:, ::-1]
        ball = G.names.index('ball_l' if side > 0 else 'ball_r'); foot = G.names.index('foot_l' if side > 0 else 'foot_r'); k = step(at('ball_l')[2] - 0.03, at('ball_l')[2] + 0.03, v[:, 2])
        j = np.zeros((len(v), 4), int); j[:, 0], j[:, 1] = foot, ball; w = np.zeros((len(v), 4)); w[:, 0], w[:, 1] = 1 - k, k
        return {'v': v, 'n': normals(v, t, weld(v)), 'uv': np.full((len(v), 2), 0.5), 'j': j, 'w': w, 'i': t}
    return sheet(up), sheet(sole)


def calm(p):
    """Sourcils : le côté du nez remonte, le visage a l'air tranquille."""
    v = p['v'].copy(); v[:, 1] += 0.0075 * (1 - np.clip(np.abs(v[:, 0]) / 0.05, 0, 1)) - 0.001; return {**p, 'v': v}


def join(parts):
    o, base = {k: np.concatenate([p[k] for p in parts]) for k in ('v', 'n', 'uv', 'j', 'w')}, 0; i = []
    for p in parts: i.append(p['i'] + base); base += len(p['v'])
    o['i'] = np.concatenate(i); return o


def raster(raw, tri, uv, zones):
    """Pour chaque point de la texture : distance aux bords des vêtements (le corps est lu dans sa pose d'origine)."""
    S = np.full((TEX, TEX), -1.0); T = S.copy(); H = np.zeros((TEX, TEX, 3))
    for a, b, c in tri:
        q = uv[[a, b, c]] * TEX - 0.5; lo, hi = np.floor(q.min(0) - 1.5).astype(int), np.ceil(q.max(0) + 1.5).astype(int); lo, hi = np.maximum(lo, 0), np.minimum(hi, TEX - 1)
        d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
        if abs(d) < 1e-9 or (hi < lo).any(): continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); u = ((X - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (Y - q[0, 1])) / d; v = ((q[1, 0] - q[0, 0]) * (Y - q[0, 1]) - (X - q[0, 0]) * (q[1, 1] - q[0, 1])) / d
        r = 1.6 / np.sqrt(abs(d)); inside = (u > -r) & (v > -r) & (u + v < 1 + r)
        if not inside.any(): continue
        u, v = u[inside], v[inside]; H[Y[inside], X[inside]] = raw[a] * (1 - u - v)[:, None] + raw[b] * u[:, None] + raw[c] * v[:, None]
    done = np.abs(H).sum(2) > 0
    for _ in range(8):      # déborde un peu hors du patron, pour que les coutures ne laissent pas voir la peau
        for ax, k in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near, ok = np.roll(H, k, ax), np.roll(done, k, ax) & ~done; H[ok] = near[ok]; done = done | ok
    s, t = zones(H[done]); S[done], T[done] = s, t
    return S, T, H


def paint(base, normal, rough, S, T, H, skin, shirt, trousers):
    a = base.astype(float); cs, ct = step(-0.0006, 0.0006, S)[..., None], step(-0.0006, 0.0006, T)[..., None] * (S < 0)[..., None]
    ref = np.array([196, 137, 104.]); lum = a * (np.array(skin) / ref); lum = np.where(lum > 235, 235 + (lum - 235) * 0.3, lum)
    fold = 1 + 0.035 * np.sin(H[..., 1] * 46 + 3 * np.sin(H[..., 0] * 17)) * np.sin(H[..., 0] * 23 + H[..., 2] * 19); weave = 1 + 0.02 * ((np.indices((TEX, TEX)).sum(0) % 4) / 3 - 0.5)
    cloth = lambda c, d, w: np.array(c, float) * (fold * weave * (1 - 0.16 * np.exp(-((d - w) / 0.0016) ** 2)) * (0.86 + 0.14 * step(0, 0.006, d)))[..., None]
    belt = ((T > 0) & (T < 0.03))[..., None]; pants = cloth(trousers, T, 0.045); pants = np.where(belt, np.array([44, 33, 27.]) * (0.9 + 0.1 * weave)[..., None], pants)
    o = lum * (1 - cs) * (1 - ct) + cloth(shirt, S, 0.016) * cs + pants * ct; m = np.maximum(cs, ct)
    return np.clip(o, 0, 255).astype(np.uint8), np.clip(normal * (1 - m) + np.array([128, 128, 255.]) * m, 0, 255).astype(np.uint8), np.clip(rough * (1 - m) + np.array([255, 222, 0.]) * m, 0, 255).astype(np.uint8)


def jpg(a, q):
    b = io.BytesIO(); Image.fromarray(a).save(b, 'JPEG', quality=q, optimize=True, subsampling=0 if q > 88 else 2); return b.getvalue()


lin = lambda c: [round((x / 255 / 12.92) if x <= 10 else ((x / 255 + 0.055) / 1.055) ** 2.4, 4) for x in c]


class Out:
    def __init__(s): s.b, s.v, s.a = bytearray(), [], []

    def view(s, data, target=None):
        while len(s.b) % 4: s.b += b'\0'
        s.v.append({'buffer': 0, 'byteOffset': len(s.b), 'byteLength': len(data), **({'target': target} if target else {})}); s.b += data; return len(s.v) - 1

    def acc(s, x, kind, target=None, norm=False, bounds=False):
        x = np.ascontiguousarray(x); ct = next(k for k, t in CT.items() if t == x.dtype)
        s.a.append({'bufferView': s.view(x.tobytes(), target), 'componentType': ct, 'count': len(x), 'type': kind, **({'normalized': True} if norm else {}), **({'min': x.reshape(len(x), -1).min(0).tolist(), 'max': x.reshape(len(x), -1).max(0).tolist()} if bounds else {})}); return len(s.a) - 1


def byte_weights(w):
    w = w / np.maximum(w.sum(1, keepdims=True), 1e-9); q = np.floor(w * 255).astype(int); q[np.arange(len(w)), w.argmax(1)] += 255 - q.sum(1); return q.astype(np.uint8)


def export(G, parts, mats, images, anims, name):
    o = Out(); tex = []
    for im in images: tex.append({'bufferView': o.view(im), 'mimeType': 'image/jpeg'})
    prims = []
    for p, m in parts:
        prims.append({'material': m, 'indices': o.acc(p['i'].reshape(-1).astype(np.uint16), 'SCALAR', 34963), 'attributes': {'POSITION': o.acc(p['v'].astype(np.float32), 'VEC3', 34962, bounds=True), 'NORMAL': o.acc(p['n'].astype(np.float32), 'VEC3', 34962),
                      'TEXCOORD_0': o.acc(p['uv'].astype(np.float32), 'VEC2', 34962), 'JOINTS_0': o.acc(p['j'].astype(np.uint8), 'VEC4', 34962), 'WEIGHTS_0': o.acc(byte_weights(p['w']), 'VEC4', 34962, norm=True)}})
    js = G.j['skins'][0]['joints']; t, q = G.rest(); par = G.parents(); nodes = []
    for i, n in enumerate(G.names): nodes.append({'name': n, 'translation': [round(float(x), 6) for x in t[i]], 'rotation': [float(x) for x in q[i]], **({'children': [k for k, p in enumerate(par) if p == i]} if i in par else {})})
    b = len(nodes); nodes += [{'name': name, 'mesh': 0, 'skin': 0}, {'name': 'Humain', 'children': [0, b]}]; an = []
    for clip, ch in anims:
        S, C = [], []
        for bone, path, tt, kk in ch:
            val = o.acc(np.clip(np.round(kk * 32767), -32767, 32767).astype(np.int16), 'VEC4', norm=True) if path == 'rotation' else o.acc(kk.astype(np.float32), 'VEC3')
            C.append({'sampler': len(S), 'target': {'node': bone, 'path': path}}); S.append({'input': o.acc(tt.astype(np.float32)[:, None], 'SCALAR', bounds=True), 'output': val, 'interpolation': 'LINEAR'})
        an.append({'name': clip, 'samplers': S, 'channels': C})
    ib = o.acc(G.acc(G.j['skins'][0]['inverseBindMatrices']).astype(np.float32), 'MAT4')
    j = {'asset': {'version': '2.0', 'generator': 'MaxyEngine build-humains', 'copyright': 'CC0 1.0, Quaternius (quaternius.com), habits et couleurs : MaxyEngine'}, 'scene': 0, 'scenes': [{'nodes': [b + 1]}], 'nodes': nodes, 'meshes': [{'name': name, 'primitives': prims}],
         'skins': [{'joints': list(range(b)), 'inverseBindMatrices': ib, 'skeleton': 0}], 'materials': mats, 'textures': [{'source': k, 'sampler': 0} for k in range(len(tex))], 'images': tex, 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
         'animations': an, 'accessors': o.a, 'bufferViews': o.v, 'buffers': [{'byteLength': len(o.b)}]}
    while len(o.b) % 4: o.b += b'\0'
    j['buffers'][0]['byteLength'] = len(o.b); h = json.dumps(j, ensure_ascii=False, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    return struct.pack('<4sII', b'glTF', 2, 28 + len(h) + len(o.b)) + struct.pack('<I4s', len(h), b'JSON') + h + struct.pack('<I4s', len(o.b), b'BIN\0') + bytes(o.b)


def main():
    cz, az, lib = zipfile.ZipFile(sys.argv[1]), zipfile.ZipFile(sys.argv[2]), Path(sys.argv[3]); out = lib / 'modeles/humains'; out.mkdir(parents=True, exist_ok=True)
    A = Glb(az.read(next(n for n in az.namelist() if n.endswith('Unreal-Godot/UAL1_Standard.glb')))); img = lambda n, s: np.asarray(Image.open(io.BytesIO(cz.read(f'Exports/Textures/{n}.png'))).convert('RGB').resize((s, s), Image.LANCZOS)); cache = {}
    for f, title, sex, skin, hair, shirt, trousers, shoes in GENS:
        if sex not in cache:
            G = Glb(cz.read(f'Exports/Godot - UE/{sex}.glb')); raw = G.part('Human_Body'); body, zones, feet2 = dress(G, raw); dressed = body['v']; h = 1 if sex == 'Male' else 2
            rg = np.asarray(Image.open(io.BytesIO(cz.read(f'Exports/Textures/T_Human_{sex}_Roughness.png'))).convert('L').resize((TEX, TEX), Image.LANCZOS)); rough = np.stack([np.full_like(rg, 255), rg, np.zeros_like(rg)], 2)
            cache[sex] = dict(G=G, body=body, map=raster(dressed, raw['i'], raw['uv'], zones), base=img(f'T_Human_{sex}_BaseColor', TEX), normal=img(f'T_Human_{sex}_Normal', TEX), rough=rough, hair=img(f'T_Hair_{h}_BaseColor', 512), hairn=img(f'T_Hair_{h}_Normal', 512), eye=img('T_Eye_Brown', 256),
                              hairs=join([G.part('Hair_'), calm(G.part('Eyebrows')), G.part('Eyelashes')]), eyes=G.part('_Eyes'), up=join([x[0] for x in feet2]), sole=join([x[1] for x in feet2]), anims=animations(A, G))
        c = cache[sex]; b, n, r = paint(c['base'], c['normal'], c['rough'], *c['map'], skin, shirt, trousers)
        hh = np.clip(c['hair'].astype(float) * (np.array(hair) / np.array([58, 44, 40.])), 0, 255).astype(np.uint8)
        images = [jpg(b, 86), jpg(n, 84), jpg(r, 70), jpg(hh, 84), jpg(c['hairn'], 84), jpg(c['eye'], 86)]; T = lambda i: {'index': i}
        mats = [{'name': 'Corps', 'pbrMetallicRoughness': {'baseColorTexture': T(0), 'metallicRoughnessTexture': T(2), 'metallicFactor': 0}, 'normalTexture': T(1)}, {'name': 'Yeux', 'pbrMetallicRoughness': {'baseColorTexture': T(5), 'metallicFactor': 0, 'roughnessFactor': 0.25}},
                {'name': 'Cheveux', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': T(3), 'metallicFactor': 0, 'roughnessFactor': 0.62}, 'normalTexture': T(4)},
                {'name': 'Chaussures', 'pbrMetallicRoughness': {'baseColorFactor': lin(shoes) + [1], 'metallicFactor': 0, 'roughnessFactor': 0.7}}, {'name': 'Semelles', 'pbrMetallicRoughness': {'baseColorFactor': lin((205, 203, 198) if sum(shoes) < 560 else (150, 150, 150)) + [1], 'metallicFactor': 0, 'roughnessFactor': 0.85}}]
        g = export(c['G'], [(c['body'], 0), (c['eyes'], 1), (c['hairs'], 2), (c['up'], 3), (c['sole'], 4)], mats, images, c['anims'], f); (out / f'{f}.glb').write_bytes(g)
        print(f, len(g) // 1024, 'Ko, images', sum(map(len, images)) // 1024, 'Ko')
    (lib / 'licences/humains.txt').write_text('Humains : corps et animations de Quaternius (https://quaternius.com)\nUniversal Base Characters [Standard] et Universal Animation Library [Standard]\nLicence : CC0 1.0 Universal (domaine public)\nhttps://creativecommons.org/publicdomain/zero/1.0/\n\nHabits, chaussures, couleurs et version allégée : MaxyEngine, sous la même licence CC0.\n', encoding='utf-8')
    # Inscription dans la bibliothèque (refaire ce script ne crée pas de doublon)
    f = lib / 'library.json'; d = json.loads(f.read_text(encoding='utf-8')); d['packs'] = [p for p in d['packs'] if p['id'] != 'humains']; d['items'] = [i for i in d['items'] if i['pack'] != 'humains']
    d['packs'].append({'id': 'humains', 'name': 'Humains', 'count': len(GENS), 'source': 'Quaternius (quaternius.com)'}); d['packs'].sort(key=lambda p: p['id'])
    d['items'] = [{'type': 'modele', 'pack': 'humains', 'packName': 'Humains', 'name': t, 'file': f'modeles/humains/{n}.glb', 'thumb': f'apercus/humains/{n}.png'} for n, t, *_ in GENS] + d['items']
    f.write_text(json.dumps(d, ensure_ascii=False), encoding='utf-8')


main()
