# Écart de chaque moteur avec la référence de Blender (Cycles), en lumière réelle.
# La référence peut aussi être une image du moteur natif (.bmp) : la même vue au repos, pour juger une image prise en mouvement.
#   blender -b --python natif/banc/lumiere/ecart.py -- reference.exr  nom=image=courbe ...     courbe : aces (moteur natif) ou lin0.5 (Godot, exposition 0,5)
import bpy, sys, numpy as np
a = sys.argv[sys.argv.index('--') + 1:]
def lis(f):
    i = bpy.data.images.load(f); i.colorspace_settings.name = 'Non-Color' if not f.endswith('.exr') else i.colorspace_settings.name; w, h = i.size; p = np.empty(w * h * i.channels, np.float32); i.pixels.foreach_get(p); p = p.reshape(h, w, i.channels); lis.alpha = p[:, :, 3] if i.channels == 4 else None; return p[:, :, :3].astype(np.float64)
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
t = np.linspace(0, 16, 400000); aces = np.clip((t * (2.51 * t + .03)) / (t * (2.43 * t + .59) + .14), 0, 1)
L = np.array([.2126, .7152, .0722]); ref = lis(a[0]); ref = ref if a[0].endswith('.exr') else np.interp(lin(ref), aces, t); h, w = ref.shape[:2]; lr = ref @ L
alpha = lis.alpha; ciel = alpha < .999 if alpha is not None and alpha.min() < .5 else np.abs(ref - ref[int(h * .75), int(w * .97)]).max(axis=2) < 1e-3; soleil = lr > .8; ombre = ~ciel & ~soleil      # le ciel ne se juge pas ; la tache de soleil sature à l'écran
print('ZONES ciel %.1f %% soleil %.1f %% indirect %.1f %%' % tuple(100 * z.mean() for z in (ciel, soleil, ombre)))
for x in a[1:]:
    nom, f, courbe = x.split('='); v = lin(lis(f)); v = np.interp(v, aces, t) if courbe == 'aces' else v / float(courbe[3:]); r, m = ref[ombre], v[ombre]
    if a[0].endswith('.exr'): print('SOLEIL %-14s %.3f (référence %.3f)' % (nom, np.median((v @ L)[soleil]), np.median(lr[soleil])))
    rel = np.abs(m - r).mean() / r.mean(); biais = (m @ L).mean() / (r @ L).mean() - 1; e = np.abs(m @ L - r @ L) / (r @ L + .02)
    print('ECART %-14s moyen %5.1f %%   luminosité %+6.1f %%   pixels à moins de 10 %% de la référence : %4.1f %%   pire 5 %% : %5.1f %%' % (nom, 100 * rel, 100 * biais, 100 * (e < .1).mean(), 100 * np.percentile(e, 95)))
