"""Paints the owl's feathers: eight kinds on one 1024 px sheet, each 256 × 504, tip up, plus a
solid strip along the bottom for what is not a feather (skin, bill, claws).

The pattern is drawn in the barbs' own coordinate (they leave the shaft at a slant), so every bar
and streak has the ragged edge a real one has, and the vane splits along them.
"""
import numpy as np

W, H, SHEET, STRIP = 256, 504, 1024, 16
KINDS = ('breast', 'belly', 'back', 'covert', 'primary', 'tail', 'face', 'tuft')

# sRGB, from the plumage of an eagle owl
BUFF, OCHRE, DARK, PALE = (.80, .65, .46), (.66, .46, .27), (.13, .095, .07), (.90, .82, .69)


def uv_of(kind):
    """(left, bottom, width, height) on the sheet, 0…1, v up"""
    i = KINDS.index(kind)
    return i % 4 * W / SHEET, (STRIP + (i // 4) * H) / SHEET, W / SHEET, H / SHEET


SOLID = (.5, STRIP * .4 / SHEET)


def _noise(rng, x, y, sx, sy):
    """smooth value noise with sx × sy cells"""
    g = rng.random((sy + 2, sx + 2))
    x, y = np.clip(x, 0, .9999) * sx, np.clip(y, 0, .9999) * sy
    i, j = x.astype(int), y.astype(int)
    u, v = x - i, y - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    return (g[j, i] * (1 - u) + g[j, i + 1] * u) * (1 - v) + (g[j + 1, i] * (1 - u) + g[j + 1, i + 1] * u) * v


def _step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _feather(kind, rng):
    t, s = np.meshgrid((np.arange(H) + .5) / H, (np.arange(W) + .5) / W * 2 - 1, indexing='ij')
    shaft = {'primary': -.42, 'tail': -.12}.get(kind, 0.)
    s = s - shaft * _step(t, 0, .12)
    side = (s > 0).astype(float)
    a = np.abs(s)
    # the vane's half width
    if kind in ('primary', 'tail'):
        tip = .9 if kind == 'primary' else .93
        half = _step(t, .0, .10) * np.sqrt(np.clip(1 - np.clip((t - tip) / (.985 - tip), 0, 1) ** 2, 0, 1))
        half = half * np.where(side > 0, .95 - shaft, .95 + shaft)
    elif kind == 'tuft':
        half = .88 * _step(t, 0, .25) * (1 - np.clip((t - .3) / .69, 0, 1) ** 2.2)    # wide on the sheet, narrow on the bird: thin ones melt away when scaled down
    elif kind == 'face':
        half = .8 * _step(t, 0, .3) * np.sqrt(np.clip(1 - np.clip((t - .55) / .43, 0, 1) ** 2, 0, 1))
    else:
        half = .9 * _step(t, -.05, .4) * np.sqrt(np.clip(1 - np.clip((t - .6) / .385, 0, 1) ** 2, 0, 1))
    slant = .1 if kind in ('primary', 'tail') else .2
    b = np.clip(t - slant * a + .1, 0, 1)                         # along the shaft, where the barb starts
    b01 = b * .9
    k = a / np.maximum(half, 1e-3)
    fine = _noise(rng, side * .5 + .2, b01, 2, 150)               # barb by barb
    lock = _noise(rng, side * .5 + .2, b01, 2, 26)                # and in bundles
    loose = {'face': .5, 'tuft': .3, 'primary': .05, 'tail': .07}.get(kind, .22)
    edge = 1 - loose * (.55 * fine + .45 * lock) - (.4 if loose > .1 else .1) * _step(lock, .8, .95)
    alpha = 1 - _step(k / np.maximum(edge, .05), .93, 1.07)
    # past the hooks the barbs stand apart
    combs = .5 + .5 * np.sin(b * np.pi * 2 * (62 if kind == 'face' else 88))
    open_ = _step(k, .35 if kind == 'face' else .72, 1.) * loose * 2.6
    alpha *= 1 - np.clip(open_, 0, 1) * _step(combs, .45, .75)
    alpha = np.maximum(alpha, (a < .02 + .012 * (1 - t)) * (t < .97))

    u = np.clip(s * .5 + .5, 0, 1)
    mott = _noise(rng, u, b01, 7, 20) * .6 + _noise(rng, u, b01, 16, 60) * .4
    ragged = (fine - .5) * .12 + (lock - .5) * .1
    mix = lambda c, d, m: np.asarray(c) * (1 - m[..., None]) + np.asarray(d) * m[..., None]
    base = np.broadcast_to(np.asarray(BUFF), (*t.shape, 3))
    if kind == 'breast':
        col = mix(mix(base, OCHRE, _step(mott, .4, .7) * .6), PALE, _step(k, .6, 1) * .4)
        col = mix(col, DARK, _step(np.sin(b * 38 + mott * 4), .72, .95) * .35)
        col = mix(col, DARK, 1 - _step(a + ragged, .10 + .13 * t, .18 + .17 * t))
    elif kind == 'belly':
        col = mix(base, PALE, _step(mott, .35, .7) * .7)
        col = mix(col, (.3, .21, .14), _step(np.sin(b * 46 + ragged * 14 + mott * 2.5), .5, .85) * .75)
        col = mix(col, DARK, 1 - _step(a + ragged * .7, .05, .11))
    elif kind in ('back', 'covert'):
        col = mix(np.broadcast_to(np.asarray(OCHRE), base.shape), BUFF, _step(mott, .5, .8))
        if kind == 'back':
            dark = 1 - _step(a + ragged + (mott - .5) * .5, .14 + .2 * t, .34 + .24 * t)
        else:
            dark = np.maximum(1 - _step(a + ragged, .1, .22), _step(np.sin(b * 24 + mott * 5), .15, .6) * .8)
            col = mix(col, PALE, _step(side * k, .35, .6) * _step(t, .6, .75) * (1 - _step(t, .85, .95)) * .9)
        col = mix(col, DARK, dark)
    elif kind in ('primary', 'tail'):
        col = mix(np.broadcast_to(np.asarray(OCHRE), base.shape), BUFF, _step(s, .1, .8) * .7)
        bars = np.sin((b * (5.4 if kind == 'primary' else 6.2) + ragged * .16 + (mott - .5) * .12) * np.pi * 2)
        col = mix(col, DARK, _step(bars, -.12, .2))
        col = mix(col, DARK, _step(mott, .45, .75) * .4)
        col = mix(col, DARK, _step(t, .84, .96) * .75)
    elif kind == 'face':
        col = mix(np.broadcast_to(np.asarray((.70, .63, .53)), base.shape), (.42, .34, .26), _step(np.sin(b * 34 + mott * 2), .3, .9) * .5)
    else:
        col = mix(np.broadcast_to(np.asarray(DARK), base.shape), OCHRE, _step(k + ragged, .55, .85) * .8 * side)
    col = mix(col, np.minimum(1, np.asarray(col) * 1.25), (combs > .6) * .3)          # each barb catches the light
    col = mix(col, DARK if kind not in ('belly', 'face') else (.45, .36, .27), (a < .017) * .7)      # the shaft
    col = col * (.62 + .38 * _step(t, .0, .45))[..., None]                            # the hidden root is grey down
    return np.concatenate([np.clip(col, 0, 1), np.clip(alpha, 0, 1)[..., None]], 2)


def sheet():
    """RGBA, row 0 at the bottom (Blender's order), colours sRGB"""
    out = np.ones((SHEET, SHEET, 4), np.float32)
    for i, kind in enumerate(KINDS):
        y, x = STRIP + i // 4 * H, i % 4 * W
        out[y:y + H, x:x + W] = _feather(kind, np.random.default_rng(11 + i))
    return out
