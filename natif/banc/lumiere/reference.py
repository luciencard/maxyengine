# L'image de référence d'un projet, calculée par Cycles : mêmes objets, images, ciel et lampes que `maxy-natif <projet> --rayons`.
#   blender -b --factory-startup --python natif/banc/lumiere/reference.py -- <projet> <soleil.json> <sortie.exr> [largeur hauteur rayons]
# Écrit aussi ciel16.hdr à côté de la sortie : le ciel limité à 16, celui que le moteur natif utilise, à donner à Godot (--ciel=).
# Le ciel est transparent dans la sortie : ecart.py le laisse de côté.
import bpy, sys, os, json, math, numpy as np
from mathutils import Matrix, Euler, Vector
a = sys.argv[sys.argv.index('--') + 1:]; racine, sortie = a[0], os.path.abspath(a[2]); W, H, N = (list(map(int, a[3:6])) + [1280, 720, 256])[:3] if len(a) >= 6 else (1280, 720, 256)
soleil = json.load(open(a[1])); proj = json.load(open(racine + '/project.maxycode', encoding='utf-8')); d = json.load(open(racine + '/' + proj.get('mainScene', 'scenes/Main.scene'), encoding='utf-8')); env = d['environment']
C = Matrix.Rotation(math.pi / 2, 4, 'X'); rad = lambda v: [math.radians(x) for x in v]
def monde(o):      # three.js : ordre XYZ = Rx * Ry * Rz ; puis Y en haut -> Z en haut
    r = rad(o['rotation']); m = Matrix.Translation(o['position']) @ Matrix.Rotation(r[0], 4, 'X') @ Matrix.Rotation(r[1], 4, 'Y') @ Matrix.Rotation(r[2], 4, 'Z') @ Matrix.Diagonal((*o['scale'], 1)); return C @ m
lin = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
hexa = lambda h: [lin(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)]
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
def noeuds(m): m.use_nodes = True; return m.node_tree.nodes, m.node_tree.links
def image(n, l, chemin, srgb):
    t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.abspath(chemin), check_existing=False); t.image.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; return t.outputs['Color']
def matiere(q):
    m = bpy.data.materials.new('m'); n, l = noeuds(m); b = next((x for x in n if x.type == 'BSDF_PRINCIPLED'), None)
    if b is None: n.clear(); b = n.new('ShaderNodeBsdfPrincipled'); s = n.new('ShaderNodeOutputMaterial'); l.new(b.outputs[0], s.inputs[0])
    b.inputs['Base Color'].default_value = (*hexa(q['color']), 1); b.inputs['Metallic'].default_value = float(q.get('metalness', 0)); b.inputs['Roughness'].default_value = float(q.get('roughness', .75)); b.inputs['IOR'].default_value = 1.5
    if q.get('texture'): l.new(image(n, l, racine + '/' + q['texture'], True), b.inputs['Base Color'])
    if q.get('roughnessMap'): s = n.new('ShaderNodeSeparateColor'); l.new(image(n, l, racine + '/' + q['roughnessMap'], False), s.inputs[0]); l.new(s.outputs['Green'], b.inputs['Roughness'])
    if q.get('normalMap'): s = n.new('ShaderNodeNormalMap'); s.inputs['Strength'].default_value = float(q.get('relief', 1)); l.new(image(n, l, racine + '/' + q['normalMap'], False), s.inputs['Color']); l.new(s.outputs[0], b.inputs['Normal'])
    return m
F = [((1,0,0),(0,0,-1),(0,1,0),2,1), ((-1,0,0),(0,0,1),(0,1,0),2,1), ((0,1,0),(1,0,0),(0,0,-1),0,2), ((0,-1,0),(1,0,0),(0,0,1),0,2), ((0,0,1),(1,0,0),(0,1,0),0,1), ((0,0,-1),(-1,0,0),(0,1,0),0,1)]
def cube(o):      # mêmes faces et mêmes coordonnées que coeur/src/formes.rs (ici v monte)
    t = float(o['mesh'].get('tile', 0)); k = [abs(x) / t for x in o['scale']] if t > 0 else [1, 1, 1]; v, uv = [], []
    for n, x, y, i, j in F:
        for p, q in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)): v.append([n[c] * .5 + x[c] * p + y[c] * q for c in range(3)]); uv.append(((p + .5) * k[i], (q + .5) * k[j]))
    m = bpy.data.meshes.new('cube'); m.from_pydata(v, [], [tuple(range(4 * f, 4 * f + 4)) for f in range(6)]); c = m.uv_layers.new(name='uv'); [setattr(c.data[i], 'uv', uv[i]) for i in range(24)]; m.materials.append(matiere(o['mesh'])); return bpy.data.objects.new(o['name'], m)
for o in d['objects']:
    if o.get('active', True) is False: continue
    k = o['kind']
    if k == 'cube': x = cube(o); sc.collection.objects.link(x); x.matrix_world = monde(o)
    elif k == 'model':
        avant = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.abspath(racine + '/' + o['model'])); e = bpy.data.objects.new(o['name'], None); sc.collection.objects.link(e); e.matrix_world = monde(o) @ C.inverted()
        for x in set(bpy.data.objects) - avant - {e}:
            if x.parent is None: x.parent = e; x.matrix_parent_inverse = Matrix()
    elif k == 'light':
        q = o['light']; l = bpy.data.lights.new(o['name'], 'POINT'); c = hexa(q['color']); l.energy = 4 * math.pi * float(q['intensity']); l.color = c; l.shadow_soft_size = 0; ombre = bool(q.get('shadows'))
        if hasattr(l, 'use_shadow'): l.use_shadow = ombre
        n, li = noeuds(l); n.clear(); s = n.new('ShaderNodeOutputLight'); e = n.new('ShaderNodeEmission'); p = n.new('ShaderNodeLightPath'); li.new(e.outputs[0], s.inputs[0])      # portée : (1 - (d / portée)^4)^2
        def calcul(op, x, y): m = n.new('ShaderNodeMath'); m.operation = op; [li.new(v, m.inputs[i]) if hasattr(v, 'links') else setattr(m.inputs[i], 'default_value', v) for i, v in enumerate((x, y))]; return m.outputs[0]
        f = calcul('MAXIMUM', calcul('SUBTRACT', 1.0, calcul('POWER', calcul('DIVIDE', p.outputs['Ray Length'], float(q['range'])), 4.0)), 0.0); li.new(calcul('POWER', f, 2.0), e.inputs['Strength'])
        x = bpy.data.objects.new(o['name'], l); sc.collection.objects.link(x); x.matrix_world = monde(o)
    elif k == 'camera':
        c = bpy.data.cameras.new('c'); c.sensor_fit = 'VERTICAL'; c.angle = math.radians(o['camera']['fov']); c.clip_start = .05; x = bpy.data.objects.new('c', c); sc.collection.objects.link(x); x.matrix_world = monde(o); sc.camera = x
l = bpy.data.lights.new('soleil', 'SUN'); c = soleil['couleur']; l.energy = max(c); l.color = [v / max(c) for v in c]; l.angle = 0; x = bpy.data.objects.new('soleil', l); sc.collection.objects.link(x); x.matrix_world = (C.to_3x3() @ Vector(soleil['direction'])).to_track_quat('-Z', 'Y').to_matrix().to_4x4()
i = bpy.data.images.load(os.path.abspath(racine + '/' + env['hdri'])); w, h = i.size; p = np.empty(w * h * 4, np.float32); i.pixels.foreach_get(p); p = np.minimum(p, 16); g = bpy.data.images.new('ciel16', w, h, float_buffer=True); g.colorspace_settings.name = i.colorspace_settings.name; g.pixels.foreach_set(p); g.pack()
# Radiance écrit à la main : par un .exr, Godot recevait des valeurs déjà passées en sRGB, donc une pièce trop éclairée.
q = p.reshape(h, w, 4)[::-1, :, :3].astype(np.float64); f, e = np.frexp(q.max(axis=2)); k = np.where(q.max(axis=2) > 1e-32, f * 256 / np.maximum(q.max(axis=2), 1e-32), 0); o = np.dstack([np.clip(q * k[:, :, None], 0, 255), np.where(k > 0, e + 128, 0)]).astype(np.uint8)
open(os.path.join(os.path.dirname(sortie), 'ciel16.hdr'), 'wb').write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n' % (h, w) + o.tobytes())
mo = bpy.data.worlds.new('m'); sc.world = mo; n, li = noeuds(mo); n.clear(); s = n.new('ShaderNodeOutputWorld'); b = n.new('ShaderNodeBackground'); t = n.new('ShaderNodeTexEnvironment'); t.image = g; r = n.new('ShaderNodeMapping'); u = n.new('ShaderNodeTexCoord'); li.new(u.outputs['Generated'], r.inputs[0]); li.new(r.outputs[0], t.inputs[0]); li.new(t.outputs[0], b.inputs[0]); li.new(b.outputs[0], s.inputs[0])
b.inputs['Strength'].default_value = float(env.get('hdriIntensity', 1))
# Le centre de la photo est vers +X pour les deux ; Blender tourne dans l'autre sens.
r.inputs['Rotation'].default_value = (0, 0, -math.radians(float(env.get('hdriRotation', 0))))
sc.render.engine = 'CYCLES'; y = sc.cycles; y.samples = N; y.use_denoising = True; y.max_bounces = 12; y.diffuse_bounces = 12; y.sample_clamp_indirect = 20; y.caustics_reflective = y.caustics_refractive = False; sc.render.film_transparent = True
try:
    q = bpy.context.preferences.addons['cycles'].preferences; q.compute_device_type = 'OPTIX'; q.get_devices(); [setattr(v, 'use', v.type == 'OPTIX') for v in q.devices]; y.device = 'GPU'
except Exception as e: print('Sans carte graphique :', e)
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100; sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '32'; sc.render.filepath = sortie
bpy.ops.render.render(write_still=True)
# Aperçu avec le vrai ciel : vérifie d'un coup d'oeil que la photo est bien tournée
sc.render.film_transparent = False; y.samples = 32; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGB'; sc.render.filepath = sortie[:-4] + '.png'; bpy.ops.render.render(write_still=True)
