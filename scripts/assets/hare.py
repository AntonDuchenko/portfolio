"""The hare by the track (src/scene/hare.ts): a brown hare, life size.

    blender --background --factory-startup --python scripts/assets/hare.py

Bones and muscles from a real one's proportions (femur 12 cm, shin 14.5, hind foot 14, ears 12),
posed joint by joint: it sits up, looks round, crouches and runs. Everything
leaves as one mesh with morph targets in assets-src/animals/hare.glb; its fur is grown in the
scene's shader (src/scene/hare.ts) from what is stored per vertex: colour, length, kind.
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from flesh import Bone, Carrier, Mass, V, ball, limb, normals, skin, turn, two_bones, unit, write_glb

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
OUT = os.path.join(ROOT, 'assets-src/animals/hare.glb')

FEMUR, SHIN, HUMERUS, FOREARM = .118, .145, .1, .115
EAR, EYE = .15, .0136

# Each pose, (y, z) in the side plane: the spine from the pelvis to the nose; the hock and the
# toes; the wrist and the toes in front; how far the ears lie back (rad from upright).
# `knee`: which way the knee points, up to down.
POSES = {
    'stand':   dict(spine=[(.225, -.155), (.27, -.06), (.26, .065), (.282, .138), (.338, .192), (.305, .297)],
                    hind=[(.095, -.215), (.012, -.105)], fore=[(.066, .10), (.01, .145)], ears=.25),
    'sit':     dict(spine=[(.128, -.13), (.226, -.105), (.283, .0), (.334, .048), (.402, .083), (.374, .188)],
                    hind=[(.03, -.155), (.012, -.017)], fore=[(.066, .05), (.01, .085)], ears=.12, wide=.012),
    'crouch':  dict(spine=[(.14, -.13), (.222, -.062), (.205, .06), (.228, .134), (.288, .19), (.252, .292)],
                    hind=[(.03, -.16), (.012, -.022)], fore=[(.05, .115), (.01, .16)], ears=.95, wide=.01),
}

# The run: a hare's half-bound, timed and posed from footage of a brown hare at an easy lope
# (Wikimedia Commons, "2022-04-19 ŠTARANCAN … Lepus Europaeus"). Both hind feet land together,
# ahead of where the forefeet stood, and push the body out long and low; it floats a moment,
# lands on one forefoot and then the other, and the back folds to bring the hind feet through.
# The keys stand 1 m / 8 apart along the track, and a foot on the ground moves back by exactly
# that from key to key: the scene moves the body by distance, so no foot ever slides.
SPINE = (.105, .1265, .076, .078, .109)     # m, joint to joint
LEAD = .035                                 # m: half of one forefoot's lead over the other
LOPE = [
    # pelvis, then each spine bone's pitch (deg); hind toes, foot's pitch; fore toes, foot's pitch; the forefoot in the air
    ((.235, -.105), (48, -14, 2, 40, -20), (.012, .100), -27, (.055, -.100), -130, None),    # the hind feet land
    ((.222, -.092), (48, -6, 8, 40, -18), (.012, -.025), -21, (.085, .015), -118, None),
    ((.230, -.112), (36, 0, 13, 40, -18), (.012, -.150), -36, (.105, .165), -80, None),
    ((.250, -.135), (20, 6, 15, 40, -18), (.012, -.275), -62, (.122, .290), -42, None),     # and leave it: full stretch
    ((.272, -.150), (8, 0, 12, 40, -20), (.085, -.420), -118, (.075, .330), -38, None),      # in the air
    ((.285, -.150), (5, -9, 8, 41, -20), (.120, -.400), -132, (.010, .250), -52, 'L'),     # a forefoot lands
    ((.282, -.142), (12, -17, 3, 44, -20), (.080, -.250), -104, (.010, .125), -66, None),    # both down
    ((.262, -.122), (32, -19, 1, 42, -20), (.050, -.060), -62, (.010, .000), -96, 'R'),     # the first leaves
]


def lope_pose(k):
    pelvis, pitch, hind, hind_pitch, fore, fore_pitch, up = LOPE[k]
    along = lambda p, a, d: (p[0] + d * math.sin(math.radians(a)), p[1] + d * math.cos(math.radians(a)))
    spine = [pelvis]
    for a, d in zip(pitch, SPINE):
        spine.append(along(spine[-1], a, d))
    ears = .8 + .12 * math.cos(2 * math.pi * (k - 4) / len(LOPE))       # they lag behind the body's rise and fall
    return dict(spine=spine, hind=[along(hind, hind_pitch, -.14), hind], fore=[along(fore, fore_pitch, -.073), fore],
                ears=ears, up=up, lead=LEAD, knee=.25 if k in (0, 1, 2, 7) else -.6)


POSES.update({f'run{k}': lope_pose(k) for k in range(len(LOPE))})

# Boxing (St Valentine's): up on the hind legs, the forepaws beating in turn. Two keys, one for
# either paw's blow; halfway between them it stands on guard.
REAR = dict(spine=[(.19, -.095), (.291, -.07), (.409, -.03), (.483, -.012), (.556, .016), (.54, .124)],
            hind=[(.036, -.155), (.012, -.017)], fore=[(.405, .125), (.437, .162)], ears=.6, wide=.016)
POSES.update(boxl=dict(REAR, lead=.06, up='L'), boxr=dict(REAR, lead=-.06, up='R'))


def bones_of(pose, yaw=0., tip=0., ear_turn=0.):
    """yaw: the head turned to its left (rad); ear_turn: the left ear alone, swivelled"""
    p = POSES[pose]
    s = [V(0, y, z) for y, z in p['spine']]
    b = {'rump': Bone(s[0], s[1]), 'loin': Bone(s[1], s[2]), 'chest': Bone(s[2], s[3])}
    # turned, the neck takes a third of it
    neck = turn((0, 1, 0), yaw * .35)
    skull = s[3] + neck @ (s[4] - s[3])
    head = turn((0, 1, 0), yaw) @ turn((1, 0, 0), tip)
    b['neck'] = Bone(s[3], skull, neck @ V(1, 0, 0))
    b['head'] = Bone(skull, skull + head @ (s[5] - s[4]), head @ V(1, 0, 0))
    back = b['rump'].R
    b['tail'] = Bone(b['rump'].at(0, .02, -.46), b['rump'].at(0, .062, -.86))
    H = b['head']
    for side, x in (('L', 1), ('R', -1)):
        lie = p['ears'] * (1 if side == 'L' else .9)
        spin = ear_turn if side == 'L' else 0.
        d = H.R @ unit(V(x * (.2 + .1 * math.sin(lie)), math.cos(lie), -math.sin(lie) - .12))
        root = H.at(x * .0185, .027, .0)
        # the hollow (the bone's under side) looks outward and forward
        b['ear' + side] = Bone(root, root + d * EAR, H.R @ turn((0, 1, 0), x * (.85 - .45 * math.sin(lie)) + spin) @ V(1, 0, 0))
        w = p.get('wide', 0.)
        hip = b['rump'].at(x * .036, -.012, .08)
        hock = V(x * (.05 + w), *p['hind'][0]); toe = V(x * (.052 + w * 1.3), *p['hind'][1])
        knee, hock = two_bones(hip, hock, FEMUR, SHIN, (x * (.3 if p.get('knee', 1) > 0 else .12), p.get('knee', .25), 1))
        b['thigh' + side] = Bone(hip, knee); b['shin' + side] = Bone(knee, hock); b['foot' + side] = Bone(hock, toe)
        apart = V(0, .03 if p.get('up') == side else 0., p.get('lead', 0.) * x)
        sh = b['chest'].at(x * .036, -.03, .25)
        wrist = V(x * .032, *p['fore'][0]) + apart; tip_ = V(x * .031, *p['fore'][1]) + apart
        elbow, w2 = two_bones(sh, wrist, HUMERUS, FOREARM, (x * .12, 0, -1))
        b['arm' + side] = Bone(sh, elbow); b['fore' + side] = Bone(elbow, w2); b['paw' + side] = Bone(w2, tip_ + (w2 - wrist))
    return b


def ear_shape(q, bone):
    """a long leaf rolled into a scoop: widest at two fifths, closed to a tube at the root"""
    k = np.clip(q[:, 2] / bone.len, 0, 1)
    half = .0245 * np.sin(np.pi * np.clip(k * .93 + .07, 0, 1) ** .72) ** .8 + .003
    x = q[:, 0]
    roll = 13 * (1 - .55 * k) * x * x          # the edges come forward
    past = np.maximum(np.abs(x) - half, 0)
    over = np.maximum(np.maximum(-q[:, 2], q[:, 2] - bone.len), 0)
    return np.sqrt(past ** 2 + over ** 2 + (q[:, 1] * .8 + .8 * roll - .004) ** 2) - .0028


def masses():
    m = [
        Mass('loin', ball((0, -.022, .5), (.064, .074, .105)), .03),
        Mass('chest', ball((0, -.034, -.12), (.061, .08, .1)), .04),        # ribs
        Mass('chest', ball((0, -.05, .6), (.047, .056, .062)), .035),       # breast
        Mass('rump', ball((0, -.01, .42), (.066, .07, .09)), .035),
        Mass('rump', ball((0, -.018, -.05), (.056, .06, .06)), .035),
        Mass('neck', limb(.055, .0375), .045),
        # the skull: long, arched over the nose, deep in the jaw, blunt
        Mass('head', ball((0, .003, .08), (.0315, .0335, .043)), .024),
        Mass('head', limb(.0285, .0185, .84, .22, .86), .02),
        Mass('head', ball((0, .0115, .5), (.0185, .018, .042)), .016),      # the nose's arch
        Mass('head', ball((0, -.0145, .34), (.0225, .0205, .042)), .018),   # jaw
        Mass('head', ball((0, -.003, .93), (.015, .0135, .0125)), .010),    # muzzle
        Mass('tail', ball((0, .0, .45), (.017, .019, .034)), .014),
    ]
    for s, x in (('L', 1), ('R', -1)):
        m += [
            Mass('head', ball((x * .0125, -.0075, .84), (.0125, .0125, .017)), .010),   # whisker pads
            Mass('head', ball((x * .02, -.006, .24), (.0165, .021, .027)), .014),       # cheek
            Mass('head', ball((x * .0262, .0105, .38), (.0102, .013, .016)), .008),       # the eye's lids
            Mass('ear' + s, ear_shape, .006),
            Mass('ear' + s, ball((0, .002, .0), (.0105, .0105, .02)), .008),
            Mass('thigh' + s, ball((x * .002, .004, .36), (.039, .062, .084)), .035),   # the haunch
            Mass('thigh' + s, limb(.042, .027), .022),
            Mass('shin' + s, limb(.0255, .0115), .018),
            Mass('shin' + s, ball((0, -.009, .25), (.017, .023, .046)), .016),          # calf
            Mass('foot' + s, limb(.0115, .0122), .012),
            Mass('foot' + s, ball((0, -.001, .84), (.017, .012, .028)), .012),          # toes
            Mass('arm' + s, ball((x * .002, .0, .3), (.024, .04, .058)), .028),         # shoulder
            Mass('arm' + s, limb(.026, .0185), .020),
            Mass('fore' + s, limb(.0182, .0112), .014),
            Mass('paw' + s, limb(.0112, .0118), .010),
            Mass('paw' + s, ball((0, -.001, .78), (.0145, .0112, .021)), .010),
        ]
    return m


def eyes(bones):
    """two glossy balls set in the lids; the eye sits on the side of the skull"""
    lon, lat = 14, 9
    v, f = [], []
    H = bones['head']
    for x in (1, -1):
        c = H.at(x * .0268, .0112, .38)
        axis = unit(H.R @ V(x, .13, .3)); side = unit(np.cross((0, 1, 0), axis)); up = np.cross(axis, side)
        i0 = len(v)
        v.append(c + axis * EYE)
        for a in range(1, lat):
            t = math.pi * .62 * a / (lat - 1)
            for b in range(lon):
                u = 2 * math.pi * b / lon
                v.append(c + EYE * (axis * math.cos(t) + (side * math.cos(u) + up * math.sin(u)) * math.sin(t)))
        ring = lambda a, b: i0 + 1 + (a - 1) * lon + b % lon
        for b in range(lon):
            f.append((i0, ring(1, b), ring(1, b + 1)))
            for a in range(1, lat - 1):
                f += [(ring(a, b), ring(a + 1, b), ring(a + 1, b + 1)), (ring(a, b), ring(a + 1, b + 1), ring(a, b + 1))]
    return np.array(v), np.array(f)


# ── coat ────────────────────────────────────────────────────────────
# linear albedo and length (m) of the fur; the brown hare is yellow-brown grizzled with black,
# rusty on the breast and legs, white below, with black ear tips
BACK, FLANK, NAPE = (.155, .108, .066), (.215, .145, .085), (.145, .108, .072)
RUST, WHITE, CHEEK = (.205, .138, .082), (.62, .585, .53), (.225, .17, .115)
RING, INNER, BLACK = (.46, .385, .29), (.3, .22, .17), (.014, .012, .012)
LONGEST = .03                               # m, what a stored length of 1 stands for (hare.ts)


def mix(a, b, k):
    k = np.clip(k, 0, 1)[:, None]
    return np.asarray(a) * (1 - k) + np.asarray(b) * k


def ramp(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def coat(v, f, bones, carrier):
    """colour, fur length and what stays dark in the white winter coat, per vertex"""
    n = normals(v, f)
    part = lambda *names: sum(carrier.w[:, carrier.names.index(k + s)] for k in names for s in ('', 'L', 'R') if k + s in carrier.names)
    torso = part('loin', 'chest', 'rump')
    # back → flank → belly by how far the skin faces down
    c = mix(BACK, FLANK, ramp(-n[:, 1], -.75, .1))
    c = mix(c, WHITE, ramp(-n[:, 1], .55, .92) * torso * (1 - ramp(np.abs(v[:, 0]), .028, .045)))
    ln = .019 + .004 * part('rump') - .001 * part('chest')
    keep = np.zeros(len(v))

    def lay(colour, k, length=None):
        nonlocal c, ln
        c = mix(c, colour, k)
        if length is not None:
            ln = ln * (1 - np.clip(k, 0, 1)) + length * np.clip(k, 0, 1)

    neck = part('neck')
    lay(NAPE, neck * ramp(n[:, 1], -.1, .5), .015)
    lay(RUST, neck * ramp(-n[:, 1], -.1, .4), .018)
    lay(FLANK, part('thigh') * .5, .017)
    lay(RUST, part('arm') * .6, .013)
    lay(RUST, part('shin', 'fore') * .8, .009)
    lay(RUST, part('foot', 'paw') * .75, .006)
    head, H = part('head'), bones['head']
    q = H.local(v); k = q[:, 2] / H.len
    lay(NAPE, head, .0085)
    lay(CHEEK, head * ramp(-q[:, 1], -.004, .012), .0085)
    lay(WHITE, head * ramp(-q[:, 1], .012, .024), .009)
    lay(BACK, head * ramp(q[:, 1], .012, .026) * ramp(k, .2, .5), .005)
    lay(CHEEK, head * ramp(k, .78, .92), .0028)
    for x in (1, -1):
        eye = np.linalg.norm((q - V(x * .0268, .0112, .38 * H.len)) / V(1, .82, 1), axis=1)
        lay(RING, head * (1 - ramp(eye, .016, .0245)), .0035)
        dark = head * (1 - ramp(eye, .0128, .0152))
        lay(BLACK, dark, .0); keep = np.maximum(keep, dark)
    nose = head * ramp(k, 1.0, 1.03) * (1 - ramp(np.abs(q[:, 0]), .003, .0065)) * ramp(q[:, 1], -.005, .0)
    lay((.07, .04, .036), nose, .0); keep = np.maximum(keep, nose)
    for s in 'LR':
        e, b = part('ear' + s), bones['ear' + s]
        q, up = b.local(v), -n @ b.R[:, 1]                         # up: into the hollow
        k = q[:, 2] / b.len
        lay(NAPE, e, .0045)
        hollow = e * ramp(up, .1, .5)
        lay(INNER, hollow, .0018)
        lay(RING, e * (1 - ramp(np.abs(up), .15, .5)) * ramp(k, .1, .3), .006)       # the pale fringe
        tip = e * ramp(k, .74, .84) * (1 - .3 * ramp(up, .2, .6))
        lay(BLACK, tip); keep = np.maximum(keep, tip)
    tail, b = part('tail'), bones['tail']
    lay(WHITE, tail, .026)
    lay(BLACK, tail * ramp(n @ b.R[:, 1], .1, .6), .022)
    return c, np.clip(ln / LONGEST, 0, 1), np.clip(keep, 0, 1)


def eye_colour(v, bones):
    """the pupil faces out along each eye's axis: black, an amber iris round it, a dark rim"""
    H, out = bones['head'], np.zeros((len(v), 3))
    for x in (1, -1):
        c = H.at(x * .0268, .0112, .38); axis = unit(H.R @ V(x, .13, .3))
        d = (v - c) / EYE
        mine = np.linalg.norm(d, axis=1) < 1.05
        a = np.degrees(np.arccos(np.clip(d @ axis, -1, 1)))
        col = mix(mix((.004, .003, .003), (.13, .06, .018), ramp(a, 27, 34)), (.01, .006, .004), ramp(a, 46, 60))
        out[mine] = col[mine]
    return out




def main():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    stand, flesh = bones_of('stand'), masses()
    v, f = skin(stand, flesh, (-.13, -.01, -.36), (.13, .56, .36), .003, TRIS)
    carrier = Carrier(v, f, stand, flesh)
    c, length, keep = coat(v, f, stand, carrier)
    poses = {'look': bones_of('sit', yaw=1.0, tip=.06), 'ear': bones_of('sit', ear_turn=1.1), 'crouch': bones_of('crouch')}
    poses.update({k: bones_of(k) for k in [*(f'run{i}' for i in range(len(LOPE))), 'boxl', 'boxr']})
    sit = bones_of('sit')

    def shaped(name, faces, colour, at, **more):
        with_normal = lambda p: (p, normals(p, faces))
        p, n = with_normal(at(sit))
        return dict(name=name, position=p, normal=n, color=colour, index=faces, targets={k: with_normal(at(b)) for k, b in poses.items()}, **more)

    ev, ef = eyes(sit)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    write_glb(OUT, [shaped('hare', f, c, carrier.to, uv=np.column_stack([length, 1 - keep])),
                    shaped('hare_eyes', ef, eye_colour(ev, sit), lambda b: eyes(b)[0])])
    print(f'hare: {len(v)} vertices, {len(f)} triangles, {os.path.getsize(OUT) / 1e3:.0f} KB')


TRIS = 7000

if __name__ == '__main__':
    main()
