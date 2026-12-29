# Met plusieurs images à la même courbe de couleurs pour les comparer à l'œil.  blender -b --python cote-a-cote.py -- dossier nom=image=courbe ...
import bpy, sys, numpy as np
a = sys.argv[sys.argv.index('--') + 1:]
def lis(f):
    i = bpy.data.images.load(f)
    if not f.endswith('.exr'): i.colorspace_settings.name = 'Non-Color'
    w, h = i.size; p = np.empty(w * h * i.channels, np.float32); i.pixels.foreach_get(p); return p.reshape(h, w, i.channels)[:, :, :3].astype(np.float64)
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-9, None) ** (1 / 2.4) - .055)
film = lambda t: np.clip((t * (2.51 * t + .03)) / (t * (2.43 * t + .59) + .14), 0, 1); t = np.linspace(0, 16, 400000)
for x in a[1:]:
    nom, f, c = x.split('='); v = lis(f); v = v if c == 'brut' else np.interp(lin(v), film(t), t) if c == 'aces' else lin(v) / float(c[3:]); v = srgb(film(np.clip(v * 1.6, 0, 16)))
    h, w = v.shape[:2]; o = bpy.data.images.new(nom, w, h); o.colorspace_settings.name = 'Non-Color'; o.pixels.foreach_set(np.dstack([v, np.ones((h, w))]).astype(np.float32).ravel()); o.filepath_raw = a[0] + '/' + nom + '.png'; o.file_format = 'PNG'; o.save()
