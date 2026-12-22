"""
Headless Blender 4.0 parametric sculpting, QuadriFlow retopology, X-ray anatomy,
14-bone rigging, and glTF 2.0 export pipeline for `inhale`.

Upgraded v2:
- Smooth natural trapezius -> deltoid shoulder slope (zero shoulder humps)
- Distinct separated contrapposto legs with crisp thigh/calf contours
- Open forward-facing sculpted palms & 5 razor-sharp individually splayed fingers
  built as structured vertex grids so zero voxel webbing can ever occur
- Semantic exported mesh names: OuterBody, Spine, Ribcage, Lungs, Brain
- Consistent glTF Y-up (+Z forward, -X character RIGHT arm)

Usage:
  blender --background --python blender/generate_models.py
"""

import math
import os
import sys
import bmesh
import bpy
from mathutils import Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
OUT_DIR = os.path.join(REPO_ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


ARCHETYPES = {
    "seraph": {
        "height_scale": 1.0,
        "shoulder_half": 0.214,
        "chest_w": 0.172,
        "chest_d_front": 0.118,
        "chest_d_back": 0.095,
        "bust_bump": 0.015,
        "waist_w": 0.120,
        "waist_d": 0.090,
        "hip_w": 0.168,
        "hip_d_front": 0.094,
        "hip_d_back": 0.118,
        "neck_r": 0.050,
        "head_scale": (0.088, 0.105, 0.123),
        "arm_scale": 1.0,
        "thigh_w": 0.078,
        "calf_w": 0.050,
        "target_faces": 9600,
        "voxel_size": 0.010,
        "style": "seraph",
    },
    "muse": {
        "height_scale": 0.99,
        "shoulder_half": 0.186,
        "chest_w": 0.156,
        "chest_d_front": 0.126,
        "chest_d_back": 0.088,
        "bust_bump": 0.036,
        "waist_w": 0.102,
        "waist_d": 0.080,
        "hip_w": 0.186,
        "hip_d_front": 0.096,
        "hip_d_back": 0.130,
        "neck_r": 0.044,
        "head_scale": (0.082, 0.099, 0.118),
        "arm_scale": 0.88,
        "thigh_w": 0.080,
        "calf_w": 0.047,
        "target_faces": 9600,
        "voxel_size": 0.010,
        "style": "muse",
    },
    "adonis": {
        "height_scale": 1.02,
        "shoulder_half": 0.240,
        "chest_w": 0.198,
        "chest_d_front": 0.134,
        "chest_d_back": 0.108,
        "bust_bump": 0.024,
        "waist_w": 0.136,
        "waist_d": 0.102,
        "hip_w": 0.168,
        "hip_d_front": 0.096,
        "hip_d_back": 0.116,
        "neck_r": 0.060,
        "head_scale": (0.092, 0.108, 0.124),
        "arm_scale": 1.12,
        "thigh_w": 0.082,
        "calf_w": 0.053,
        "target_faces": 10000,
        "voxel_size": 0.010,
        "style": "adonis",
    },
    "automaton": {
        "height_scale": 1.01,
        "shoulder_half": 0.222,
        "chest_w": 0.182,
        "chest_d_front": 0.128,
        "chest_d_back": 0.102,
        "bust_bump": 0.018,
        "waist_w": 0.118,
        "waist_d": 0.090,
        "hip_w": 0.166,
        "hip_d_front": 0.094,
        "hip_d_back": 0.118,
        "neck_r": 0.049,
        "head_scale": (0.088, 0.106, 0.122),
        "arm_scale": 0.96,
        "thigh_w": 0.076,
        "calf_w": 0.048,
        "target_faces": 9400,
        "voxel_size": 0.010,
        "style": "automaton",
    },
    "prism": {
        "height_scale": 1.03,
        "shoulder_half": 0.208,
        "chest_w": 0.166,
        "chest_d_front": 0.116,
        "chest_d_back": 0.092,
        "bust_bump": 0.012,
        "waist_w": 0.112,
        "waist_d": 0.086,
        "hip_w": 0.168,
        "hip_d_front": 0.092,
        "hip_d_back": 0.114,
        "neck_r": 0.045,
        "head_scale": (0.084, 0.102, 0.122),
        "arm_scale": 0.92,
        "thigh_w": 0.074,
        "calf_w": 0.046,
        "target_faces": 9200,
        "voxel_size": 0.010,
        "style": "prism",
    },
}


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def smoothstep(edge0, edge1, x):
    if edge1 == edge0:
        return 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def catmull_interp(points, t):
    if t <= points[0][0]:
        return points[0][1]
    if t >= points[-1][0]:
        return points[-1][1]
    for i in range(len(points) - 1):
        z0, v0 = points[i]
        z1, v1 = points[i + 1]
        if z0 <= t <= z1:
            u = (t - z0) / max(1e-6, z1 - z0)
            p_prev = points[max(0, i - 1)][1]
            p_next = points[min(len(points) - 1, i + 2)][1]
            u2 = u * u
            u3 = u2 * u
            return 0.5 * (
                (2.0 * v0)
                + (-p_prev + v1) * u
                + (2.0 * p_prev - 5.0 * v0 + 4.0 * v1 - p_next) * u2
                + (-p_prev + 3.0 * v0 - 3.0 * v1 + p_next) * u3
            )
    return points[-1][1]


def create_loft_mesh(name, rings, close_bottom=True, close_top=True):
    bm = bmesh.new()
    vert_rings = [[bm.verts.new(pt) for pt in ring] for ring in rings]
    n_seg = len(rings[0])
    for r in range(len(vert_rings) - 1):
        r0 = vert_rings[r]
        r1 = vert_rings[r + 1]
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
    if close_bottom:
        c = sum((Vector(p) for p in rings[0]), Vector()) / n_seg
        cv = bm.verts.new(c)
        r0 = vert_rings[0]
        for s in range(n_seg):
            bm.faces.new((r0[(s + 1) % n_seg], r0[s], cv))
    if close_top:
        c = sum((Vector(p) for p in rings[-1]), Vector()) / n_seg
        cv = bm.verts.new(c)
        rl = vert_rings[-1]
        for s in range(n_seg):
            bm.faces.new((rl[s], rl[(s + 1) % n_seg], cv))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def build_tube_along_curve(name, center_pts, radii_x, radii_y, segs=22, close_ends=True):
    rings = []
    n_pts = len(center_pts)
    prev_t = None
    ref_n = Vector((1.0, 0.0, 0.0))
    for i in range(n_pts):
        p = center_pts[i]
        if i == 0:
            tangent = (center_pts[1] - p).normalized()
        elif i == n_pts - 1:
            tangent = (p - center_pts[i - 1]).normalized()
        else:
            tangent = (center_pts[i + 1] - center_pts[i - 1]).normalized()
        if prev_t is None:
            up = Vector((0.0, -1.0, 0.0)) if abs(tangent.y) < 0.9 else Vector((1.0, 0.0, 0.0))
            side = tangent.cross(up).normalized()
            fwd = side.cross(tangent).normalized()
        else:
            rot = prev_t.rotation_difference(tangent)
            side = (rot @ ref_n).normalized()
            fwd = side.cross(tangent).normalized()
        prev_t = tangent
        ref_n = side
        rx = radii_x[i]
        ry = radii_y[i]
        ring = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            ring.append(p + side * (math.cos(ang) * rx) + fwd * (math.sin(ang) * ry))
        rings.append(ring)
    return create_loft_mesh(name, rings, close_bottom=close_ends, close_top=close_ends)


def add_sphere_part(name, loc, scale=(1, 1, 1), rot=(0, 0, 0), segs=20, rings=14):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return obj


# ---------------------------------------------------------------------------
# Torso, Neck, Head & Natural Trapezius Slope
# ---------------------------------------------------------------------------
def build_torso_and_neck(cfg):
    hs = cfg["height_scale"]
    cw = cfg["chest_w"]
    cdf = cfg["chest_d_front"]
    cdb = cfg["chest_d_back"]
    bust = cfg["bust_bump"]
    ww = cfg["waist_w"]
    wd = cfg["waist_d"]
    hw = cfg["hip_w"]
    hdf = cfg["hip_d_front"]
    hdb = cfg["hip_d_back"]
    nr = cfg["neck_r"]
    sh = cfg["shoulder_half"]

    # Raise pelvis bottom cleanly to z=0.83 so thighs separate naturally with crisp gap!
    wx_pts = [
        (0.83, hw * 0.84),
        (0.89, hw * 0.95),
        (0.95, hw * 0.98),
        (1.02, hw * 0.84),
        (1.10, ww * 1.00),
        (1.19, ww * 1.14),
        (1.28, cw * 0.96),
        (1.36, cw * 1.06),
        (1.425, sh * 0.92),  # smooth deltoid-shoulder bridge!
        (1.465, nr * 2.25),  # graceful sloping trapezius
        (1.505, nr * 1.24),
        (1.555, nr * 0.96),
        (1.62, nr * 1.00),
        (1.65, nr * 0.92),
    ]
    df_pts = [
        (0.83, hdf * 0.68),
        (0.89, hdf * 0.96),
        (0.95, hdf * 1.02),
        (1.02, hdf * 0.96),
        (1.10, wd * 0.94),
        (1.19, wd * 1.06),
        (1.28, cdf * 0.96),
        (1.36, cdf * 1.06),
        (1.425, cdf * 0.72),
        (1.465, nr * 1.38),
        (1.505, nr * 1.08),
        (1.555, nr * 0.98),
        (1.62, nr * 1.04),
        (1.65, nr * 0.92),
    ]
    db_pts = [
        (0.83, hdb * 0.66),
        (0.89, hdb * 1.00),
        (0.95, hdb * 1.06),
        (1.02, hdb * 0.88),
        (1.10, wd * 0.92),
        (1.19, wd * 0.98),
        (1.28, cdb * 1.02),
        (1.36, cdb * 1.08),
        (1.425, cdb * 0.84),
        (1.465, nr * 1.46),
        (1.505, nr * 1.12),
        (1.555, nr * 1.02),
        (1.62, nr * 1.06),
        (1.65, nr * 0.95),
    ]
    y_pts = [
        (0.83, 0.008),
        (0.92, 0.014),
        (1.09, -0.006),
        (1.27, 0.014),
        (1.42, 0.020),
        (1.52, 0.006),
        (1.65, -0.004),
    ]
    x_pts = [
        (0.83, -0.008),
        (0.94, -0.012),
        (1.10, -0.003),
        (1.34, 0.006),
        (1.46, 0.003),
        (1.65, 0.000),
    ]

    rings = []
    n_z = 42
    n_seg = 44
    for iz in range(n_z):
        t = iz / (n_z - 1)
        z = 0.83 + t * (1.65 - 0.83)
        wx = max(0.02, catmull_interp(wx_pts, z))
        df = max(0.02, catmull_interp(df_pts, z))
        db = max(0.02, catmull_interp(db_pts, z))
        yc = catmull_interp(y_pts, z)
        xc = catmull_interp(x_pts, z)

        pec_env = math.exp(-((z - 1.32) / 0.072) ** 2)
        glute_env = math.exp(-((z - 0.91) / 0.075) ** 2)
        clav_env = math.exp(-((z - 1.432) / 0.026) ** 2)

        ring = []
        for s in range(n_seg):
            ang = (2.0 * math.pi * s) / n_seg
            ca = math.cos(ang)
            sa = math.sin(ang)
            px = ca * wx
            py = sa * (df if sa < 0 else db)

            if sa < 0:
                front_w = (-sa) ** 1.35
                lobe = math.exp(-((abs(ca) - 0.44) / 0.30) ** 2)
                sternum_dip = math.exp(-(ca / 0.16) ** 2)
                py -= pec_env * front_w * (bust * 1.42 * lobe - 0.008 * sternum_dip)
                py -= clav_env * front_w * (0.009 * math.exp(-((abs(ca) - 0.54) / 0.24) ** 2))
                if 1.02 < z < 1.25:
                    py += 0.004 * math.exp(-(ca / 0.12) ** 2) * math.sin(((z - 1.02) / 0.23) * math.pi)
            else:
                back_w = sa ** 1.3
                glute_lobe = math.exp(-((abs(ca) - 0.42) / 0.29) ** 2)
                cleft = math.exp(-(ca / 0.14) ** 2)
                py += glute_env * back_w * (0.022 * glute_lobe - 0.012 * cleft)
                if 1.05 < z < 1.43:
                    py -= 0.007 * back_w * math.exp(-(ca / 0.13) ** 2)

            if 0.88 < z < 1.41:
                px *= 1.0 + 0.045 * (ca * ca * sa * sa * 4.0)

            ring.append((xc + px, yc + py, z * hs))
        rings.append(ring)

    return create_loft_mesh("Torso", rings, close_bottom=True, close_top=True)


def build_head(cfg):
    hs = cfg["height_scale"]
    hx, hy, hz = cfg["head_scale"]
    style = cfg["style"]
    head_center = Vector((0.0, -0.010, 1.698 * hs))

    bm = bmesh.new()
    rings = []
    n_u = 34
    n_v = 26
    for iv in range(1, n_v):
        phi = (math.pi * iv) / n_v
        sp = math.sin(phi)
        cp = math.cos(phi)
        ring = []
        for iu in range(n_u):
            theta = (2.0 * math.pi * iu) / n_u
            ct = math.cos(theta)
            st = math.sin(theta)
            x = ct * sp * hx
            y = st * sp * hy
            z = cp * hz

            if cp < 0.0:
                jaw_t = (-cp) ** 1.15
                x *= 1.0 - jaw_t * 0.28
                if st < 0:
                    y -= jaw_t * 0.016 * (-st) ** 1.5
                    if cp < -0.68:
                        y -= ((-cp - 0.68) / 0.32) * 0.012 * (-st) ** 2
                else:
                    y *= 1.0 - jaw_t * 0.26

            if st < 0:
                face_f = -st
                brow = math.exp(-((cp - 0.26) / 0.14) ** 2) * math.exp(-(ct / 0.72) ** 2)
                y -= 0.010 * brow * face_f
                eye_env = math.exp(-((cp - 0.08) / 0.11) ** 2) * math.exp(-((abs(ct) - 0.34) / 0.18) ** 2)
                y += 0.008 * eye_env * face_f
                nose_env = math.exp(-((cp + 0.10) / 0.18) ** 2) * math.exp(-(ct / 0.14) ** 2)
                if -0.34 < cp < 0.22:
                    y -= 0.021 * nose_env * (0.35 + 0.65 * smoothstep(0.22, -0.22, cp)) * face_f
                lip_env = math.exp(-((cp + 0.44) / 0.08) ** 2) * math.exp(-(ct / 0.28) ** 2)
                y -= 0.007 * lip_env * face_f
                cheek_env = math.exp(-((cp + 0.12) / 0.14) ** 2) * math.exp(-((abs(ct) - 0.56) / 0.20) ** 2)
                x += math.copysign(0.006 * cheek_env * face_f, x)
                if style == "automaton":
                    visor_env = math.exp(-((cp - 0.16) / 0.095) ** 2) * smoothstep(0.75, 0.55, abs(ct))
                    y += 0.014 * visor_env * face_f

            if style == "adonis" and (cp > 0.18 or st > 0.1):
                wave = math.sin(theta * 9.0 + cp * 11.0) * math.cos(theta * 5.0 - cp * 7.0)
                r_boost = 1.0 + (0.075 + 0.036 * wave) * smoothstep(0.15, 0.52, max(cp, st * 0.6))
                x *= r_boost
                y *= r_boost
                if cp > 0.15:
                    z *= 1.0 + 0.06 * smoothstep(0.15, 0.85, cp)

            ring.append(head_center + Vector((x, y, z)))
        rings.append(ring)

    vert_rings = [[bm.verts.new(p) for p in r] for r in rings]
    for r in range(len(vert_rings) - 1):
        for s in range(n_u):
            sn = (s + 1) % n_u
            bm.faces.new((vert_rings[r][s], vert_rings[r][sn], vert_rings[r + 1][sn], vert_rings[r + 1][s]))
    top_v = bm.verts.new(head_center + Vector((0, 0, hz * (1.05 if style == "adonis" else 1.0))))
    bot_v = bm.verts.new(head_center + Vector((0, -0.016, -hz * 0.96)))
    for s in range(n_u):
        sn = (s + 1) % n_u
        bm.faces.new((top_v, vert_rings[0][sn], vert_rings[0][s]))
        bm.faces.new((bot_v, vert_rings[-1][s], vert_rings[-1][sn]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Head")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Head", mesh)
    bpy.context.collection.objects.link(obj)
    return obj, head_center


def build_contrapposto_leg(name, side, cfg):
    """Crisp separated contrapposto legs with clear inner-thigh & calf silhouette."""
    hs = cfg["height_scale"]
    hw = cfg["hip_w"]
    tw = cfg["thigh_w"]
    cw = cfg["calf_w"]

    if side == -1:
        # Weight-bearing sculpted right leg
        ctrl = [
            Vector((-hw * 0.54, 0.010, 0.94 * hs)),
            Vector((-hw * 0.58, -0.002, 0.72 * hs)),
            Vector((-hw * 0.56, -0.010, 0.51 * hs)),
            Vector((-hw * 0.54, 0.016, 0.34 * hs)),
            Vector((-hw * 0.52, 0.012, 0.14 * hs)),
            Vector((-hw * 0.52, -0.025, 0.03 * hs)),
        ]
    else:
        # Poised editorial left leg slightly stepping forward & out
        ctrl = [
            Vector((hw * 0.54, 0.010, 0.94 * hs)),
            Vector((hw * 0.58, -0.022, 0.71 * hs)),
            Vector((hw * 0.48, -0.044, 0.50 * hs)),
            Vector((hw * 0.44, -0.014, 0.33 * hs)),
            Vector((hw * 0.41, -0.010, 0.13 * hs)),
            Vector((hw * 0.41, -0.048, 0.02 * hs)),
        ]

    curve_pts, rx_list, ry_list = [], [], []
    n_steps = 26
    r_x_keys = [(0.0, tw * 1.12), (0.28, tw * 0.94), (0.48, tw * 0.66), (0.68, cw * 1.04), (0.88, cw * 0.64), (1.0, cw * 0.56)]
    r_y_keys = [(0.0, tw * 1.22), (0.28, tw * 1.00), (0.48, tw * 0.68), (0.68, cw * 1.12), (0.88, cw * 0.68), (1.0, cw * 0.88)]

    for i in range(n_steps):
        t = i / (n_steps - 1)
        idx_f = t * (len(ctrl) - 1)
        i0 = min(len(ctrl) - 2, int(idx_f))
        u = idx_f - i0
        p_prev, p0, p1, p_next = ctrl[max(0, i0 - 1)], ctrl[i0], ctrl[i0 + 1], ctrl[min(len(ctrl) - 1, i0 + 2)]
        u2, u3 = u * u, u * u * u
        pt = 0.5 * (
            2.0 * p0
            + (-p_prev + p1) * u
            + (2.0 * p_prev - 5.0 * p0 + 4.0 * p1 - p_next) * u2
            + (-p_prev + 3.0 * p0 - 3.0 * p1 + p_next) * u3
        )
        curve_pts.append(pt)
        rx_list.append(catmull_interp(r_x_keys, t))
        ry_list.append(catmull_interp(r_y_keys, t))

    return build_tube_along_curve(name, curve_pts, rx_list, ry_list, segs=22)


def build_arm_shaft(side, cfg):
    """Smooth upper-arm + forearm blended into torso trapezius with zero shoulder bump."""
    hs = cfg["height_scale"]
    sh = cfg["shoulder_half"]
    asc = cfg["arm_scale"]

    p_shoulder = Vector((side * (sh - 0.022), 0.014, 1.388 * hs))
    p_elbow = Vector((side * (sh + 0.132 * hs), 0.018, 1.148 * hs))
    p_wrist = Vector((side * (sh + 0.252 * hs), -0.044, 0.908 * hs))

    # Tucked natural deltoid merging smoothly inside the trapezius slope
    deltoid = add_sphere_part(
        f"Deltoid_{'R' if side == -1 else 'L'}",
        p_shoulder + Vector((-side * 0.012, 0.0, -0.008)),
        scale=(0.058 * asc, 0.056 * asc, 0.062 * asc),
        segs=18,
        rings=12,
    )

    arm_pts, rx_list, ry_list = [], [], []
    n_arm = 22
    for i in range(n_arm):
        t = i / (n_arm - 1)
        if t < 0.5:
            u = t * 2.0
            pt = p_shoulder.lerp(p_elbow, u)
            rx = (0.054 * (1 - u) + 0.039 * u) * asc
            ry = (0.056 * (1 - u) + 0.041 * u) * asc
            pt.y -= math.sin(u * math.pi) * 0.007 * asc
        else:
            u = (t - 0.5) * 2.0
            pt = p_elbow.lerp(p_wrist, u)
            bulge = math.sin(u * math.pi * 0.85) * 0.009 * asc
            rx = (0.038 * (1 - u) + 0.024 * u) * asc + bulge * 0.7
            ry = (0.040 * (1 - u) + 0.026 * u) * asc + bulge
        arm_pts.append(pt)
        rx_list.append(rx)
        ry_list.append(ry)

    arm_obj = build_tube_along_curve(f"Arm_{'R' if side == -1 else 'L'}", arm_pts, rx_list, ry_list, segs=18)
    joints = {
        "shoulder": p_shoulder,
        "elbow": p_elbow,
        "wrist": p_wrist,
    }
    return [deltoid, arm_obj], joints


def build_sculpted_hand_lattice(side, joints, cfg):
    """
    Built AFTER body QuadriFlow as a razor-sharp structured vertex grid!
    Forward-facing open sculpted palms + 5 unmistakably separated splayed fingers
    matching the iconic luminous hands in the starlight reference.
    """
    asc = cfg["arm_scale"]
    p_elbow = joints["elbow"]
    p_wrist = joints["wrist"]

    # Arm axis continues gracefully through hand; palm faces primarily FORWARD (-Y)
    hand_dir = (p_wrist - p_elbow).normalized()
    palm_normal = Vector((-side * 0.24, -0.95, 0.20)).normalized()
    palm_across = hand_dir.cross(palm_normal).normalized()
    palm_normal = palm_across.cross(hand_dir).normalized()

    # Ensure thumb points inward toward body centerline
    if (palm_across.x * -side) < 0:
        palm_across = -palm_across
        palm_normal = palm_across.cross(hand_dir).normalized()

    palm_len = 0.095 * asc
    palm_w = 0.046 * asc
    # Structured sculpted palm loft (7 rows x 16 cols)
    palm_rings = []
    for r in range(8):
        u = r / 7.0
        # Slight wrist taper widening cleanly across knuckles
        w_env = (0.64 + 0.42 * math.sin(u * math.pi * 0.65)) * palm_w
        t_env = (0.020 * (1 - u * 0.32)) * asc
        center = p_wrist + hand_dir * (u * palm_len) - palm_normal * (math.sin(u * math.pi) * 0.004)
        ring = []
        for s in range(18):
            ang = (2.0 * math.pi * s) / 18.0
            ring.append(center + palm_across * (math.cos(ang) * w_env) + palm_normal * (math.sin(ang) * t_env))
        palm_rings.append(ring)

    tag = "R" if side == -1 else "L"
    hand_parts = [create_loft_mesh(f"PalmGrid_{tag}", palm_rings, close_bottom=True, close_top=True)]

    # 5 crisp, widely splayed individual fingers (structured rows & rings!)
    finger_specs = [
        # (name, across_frac, len_frac, splay_deg, curl_deg, length, r_base)
        ("Thumb", 0.98, 0.26, 48.0, 14.0, 0.068 * asc, 0.0110 * asc),
        ("Index", 0.72, 0.95, 22.0, 12.0, 0.090 * asc, 0.0092 * asc),
        ("Middle", 0.24, 1.00, 3.0, 15.0, 0.098 * asc, 0.0094 * asc),
        ("Ring", -0.26, 0.95, -14.0, 18.0, 0.091 * asc, 0.0088 * asc),
        ("Pinky", -0.76, 0.86, -34.0, 22.0, 0.072 * asc, 0.0078 * asc),
    ]

    index_mid = None
    middle_mid = None
    for fname, af, df, splay_deg, curl_deg, flen, r0 in finger_specs:
        base = p_wrist + palm_across * (af * palm_w * 0.95) + hand_dir * (df * palm_len)
        splay = math.radians(splay_deg)
        curl = math.radians(curl_deg)
        f_dir = (hand_dir * math.cos(splay) + palm_across * math.sin(splay)).normalized()

        f_pts, f_rx, f_ry = [], [], []
        for s in range(9):
            u = s / 8.0
            c_ang = curl * u * u
            d_vec = (f_dir * math.cos(c_ang) + palm_normal * math.sin(c_ang)).normalized()
            f_pts.append(base + d_vec * (u * flen))
            taper = 1.0 - 0.42 * u
            f_rx.append(r0 * taper)
            f_ry.append(r0 * 0.88 * taper)

        if fname == "Index":
            index_mid = f_pts[5]
        elif fname == "Middle":
            middle_mid = f_pts[5]

        hand_parts.append(build_tube_along_curve(f"Finger_{fname}_{tag}", f_pts, f_rx, f_ry, segs=8))

    # Join palm + 5 fingers cleanly
    bpy.ops.object.select_all(action="DESELECT")
    for p_obj in hand_parts:
        p_obj.select_set(True)
    bpy.context.view_layer.objects.active = hand_parts[0]
    bpy.ops.object.join()
    hand_mesh = bpy.context.active_object
    hand_mesh.name = f"HandLattice_{tag}"
    bpy.ops.object.shade_smooth()

    joints["hand_tip"] = p_wrist + hand_dir * (palm_len * 1.45)
    joints["prop_socket"] = (index_mid + middle_mid) * 0.5 if (index_mid and middle_mid) else joints["hand_tip"]
    return hand_mesh


def build_outer_body(cfg):
    hs = cfg["height_scale"]
    torso = build_torso_and_neck(cfg)
    head, head_center = build_head(cfg)
    leg_r = build_contrapposto_leg("Leg_R", -1, cfg)
    leg_l = build_contrapposto_leg("Leg_L", 1, cfg)
    arm_r_objs, joints_r = build_arm_shaft(-1, cfg)
    arm_l_objs, joints_l = build_arm_shaft(1, cfg)

    # First fuse body/head/arms/legs cleanly into uniform QuadriFlow lattice
    core_parts = [torso, head, leg_r, leg_l] + arm_r_objs + arm_l_objs
    bpy.ops.object.select_all(action="DESELECT")
    for o in core_parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = torso
    bpy.ops.object.join()

    body = bpy.context.active_object
    body.name = "OuterBody"

    rem = body.modifiers.new("Remesh", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = cfg["voxel_size"]
    rem.use_smooth_shade = False
    bpy.ops.object.modifier_apply(modifier=rem.name)

    sm = body.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.54
    sm.iterations = 10
    bpy.ops.object.modifier_apply(modifier=sm.name)

    # Manifold cleanup so QuadriFlow succeeds cleanly
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.delete_loose()
    bpy.ops.mesh.remove_doubles(threshold=0.0002)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    try:
        bpy.ops.object.quadriflow_remesh(
            use_mesh_symmetry=False,
            use_preserve_sharp=False,
            use_preserve_boundary=False,
            preserve_paint_mask=False,
            smooth_normals=True,
            mode="FACES",
            target_faces=cfg["target_faces"],
            seed=42,
        )
    except Exception as exc:
        print(f"  [warn] quadriflow_remesh fallback for {cfg['style']}: {exc}")

    vcount = len(body.data.vertices)
    if vcount < 3500 or vcount > 14000:
        print(f"  [warn] vert count {vcount} out of range, applying clean uniform voxel remesh")
        rem2 = body.modifiers.new("RemeshFallback", "REMESH")
        rem2.mode = "VOXEL"
        rem2.voxel_size = 0.0165
        rem2.use_smooth_shade = True
        bpy.ops.object.modifier_apply(modifier=rem2.name)
        sm2 = body.modifiers.new("SmoothFallback", "SMOOTH")
        sm2.factor = 0.50
        sm2.iterations = 6
        bpy.ops.object.modifier_apply(modifier=sm2.name)

    # Now append structured high-detail hands + 5 crisp splayed fingers!
    hand_r = build_sculpted_hand_lattice(-1, joints_r, cfg)
    hand_l = build_sculpted_hand_lattice(1, joints_l, cfg)

    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    hand_r.select_set(True)
    hand_l.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()

    bpy.ops.object.shade_smooth()
    body.data.name = "OuterBody"

    # Store HAND_GLOW float attribute (0 body -> 1 radiant violet-pearl fingertips)
    mesh = body.data
    attr = mesh.attributes.new(name="HAND_GLOW", type="FLOAT", domain="POINT")
    wrist_r = joints_r["wrist"]
    wrist_l = joints_l["wrist"]
    for i, v in enumerate(mesh.vertices):
        p = v.co
        dist_r = (p - wrist_r).length
        dist_l = (p - wrist_l).length
        g = 0.0
        if p.x < -cfg["shoulder_half"] - 0.14 * hs and p.z < 1.04 * hs:
            g = max(g, smoothstep(0.24, 0.03, dist_r))
        if p.x > cfg["shoulder_half"] + 0.14 * hs and p.z < 1.04 * hs:
            g = max(g, smoothstep(0.24, 0.03, dist_l))
        attr.data[i].value = g

    print(f"  OuterBody '{cfg['style']}': {len(mesh.vertices)} verts, {len(mesh.polygons)} faces")
    return body, head_center, joints_r, joints_l


# ---------------------------------------------------------------------------
# Internal X-Ray Anatomy Sub-Meshes
# ---------------------------------------------------------------------------
def build_internal_anatomy(cfg, head_center):
    hs = cfg["height_scale"]
    style = cfg["style"]
    cw = cfg["chest_w"]
    cdf = cfg["chest_d_front"]

    def join_group(name, objs):
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        res = bpy.context.active_object
        res.name = name
        res.data.name = name
        bpy.ops.object.shade_smooth()
        return res

    # 1. Spine
    spine_objs = []
    for i in range(16):
        t = i / 15.0
        z = (0.95 + t * (1.60 - 0.95)) * hs
        y = 0.048 - math.sin(t * math.pi * 1.15) * 0.018
        r = 0.022 * (1.08 - t * 0.30)
        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=r, depth=0.020, location=(0.0, y, z))
        spine_objs.append(bpy.context.active_object)
    spine = join_group("Spine", spine_objs)

    # 2. Ribcage / Prism Crown Halo
    rib_objs = []
    if style == "prism":
        for i in range(5):
            t = i / 4.0
            z = (1.17 + t * 0.23) * hs
            r = (0.095 + math.sin(t * math.pi) * 0.042) * (cw / 0.17)
            bpy.ops.mesh.primitive_torus_add(
                major_segments=18, minor_segments=5,
                major_radius=r, minor_radius=0.0045,
                location=(0.0, 0.0, z),
                rotation=(0.0, 0.0, i * 0.22),
            )
            rib = bpy.context.active_object
            rib.scale = (1.0, 0.65, 1.0)
            bpy.ops.object.transform_apply(scale=True)
            rib_objs.append(rib)
        # Radiant dense floating crown halo
        bpy.ops.mesh.primitive_torus_add(
            major_segments=42, minor_segments=6,
            major_radius=0.148, minor_radius=0.0055,
            location=head_center + Vector((0.0, 0.0, 0.155)),
            rotation=(0.24, 0.0, 0.0),
        )
        rib_objs.append(bpy.context.active_object)
    else:
        pairs = 7 if style != "automaton" else 5
        for i in range(pairs):
            t = i / max(1, pairs - 1)
            z = (1.15 + t * 0.26) * hs
            w_scale = 0.72 + math.sin(t * math.pi * 0.85 + 0.25) * 0.34
            rx = cw * 0.72 * w_scale
            ry = cdf * 0.70 * w_scale
            for side in (-1, 1):
                pts = []
                for s in range(9):
                    u = s / 8.0
                    ang = -math.pi * 0.48 + u * math.pi * 0.94
                    px = side * math.cos(ang) * rx
                    py = -math.sin(ang) * ry * 0.90 + 0.015
                    pz = z - u * 0.022 * hs
                    pts.append(Vector((px, py, pz)))
                rib_objs.append(build_tube_along_curve(f"Rib_{i}_{side}", pts, [0.0045] * 9, [0.0045] * 9, segs=6))
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, -cdf * 0.60, 1.29 * hs))
        st = bpy.context.active_object
        st.scale = (0.022, 0.009, 0.15 * hs)
        bpy.ops.object.transform_apply(scale=True)
        rib_objs.append(st)
    ribcage = join_group("Ribcage", rib_objs)

    # 3. Lungs
    lung_objs = []
    if style == "automaton":
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(side * 0.068, -0.012, 1.30 * hs))
            box = bpy.context.active_object
            box.scale = (0.088, 0.072, 0.155 * hs)
            bpy.ops.object.transform_apply(scale=True)
            bev = box.modifiers.new("Bevel", "BEVEL")
            bev.width = 0.016
            bev.segments = 3
            bpy.ops.object.modifier_apply(modifier=bev.name)
            lung_objs.append(box)
    elif style == "prism":
        for side in (-1, 1):
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.060, location=(side * 0.062, -0.010, 1.32 * hs))
            c1 = bpy.context.active_object
            c1.scale = (0.85, 0.72, 1.45)
            bpy.ops.object.transform_apply(scale=True)
            lung_objs.append(c1)
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.042, location=(side * 0.052, -0.008, 1.22 * hs))
            lung_objs.append(bpy.context.active_object)
    else:
        for side in (-1, 1):
            l_obj = add_sphere_part(
                f"Lung_{side}",
                Vector((side * 0.062, -0.010, 1.29 * hs)),
                scale=(0.055 * (cw / 0.172), 0.052 * (cdf / 0.118), 0.105 * hs),
                segs=18,
                rings=14,
            )
            for v in l_obj.data.vertices:
                y_rel = (v.co.z - 1.29 * hs) / (0.105 * hs)
                if y_rel > 0:
                    v.co.x -= side * y_rel * 0.014
                    v.co.x *= 1.0 - y_rel * 0.25
            lung_objs.append(l_obj)
    lungs = join_group("Lungs", lung_objs)

    # 4. Brain / Visor / Prism Gem
    brain_objs = []
    if style == "automaton":
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=head_center + Vector((0.0, -0.088, 0.022)))
        visor = bpy.context.active_object
        visor.scale = (0.118, 0.024, 0.032)
        bpy.ops.object.transform_apply(scale=True)
        bev = visor.modifiers.new("Bevel", "BEVEL")
        bev.width = 0.008
        bev.segments = 2
        bpy.ops.object.modifier_apply(modifier=bev.name)
        brain_objs.append(visor)
        brain_objs.append(add_sphere_part("NeuralCore", head_center + Vector((0.0, 0.0, 0.018)), scale=(0.045, 0.042, 0.036), segs=12, rings=10))
    elif style == "prism":
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.054, location=head_center + Vector((0.0, 0.0, 0.016)))
        gem = bpy.context.active_object
        gem.scale = (0.85, 0.85, 1.25)
        bpy.ops.object.transform_apply(scale=True)
        brain_objs.append(gem)
    else:
        for side in (-1, 1):
            brain_objs.append(
                add_sphere_part(
                    f"BrainHemi_{side}",
                    head_center + Vector((side * 0.024, 0.002, 0.024)),
                    scale=(0.032, 0.052, 0.042),
                    segs=14,
                    rings=12,
                )
            )
    brain = join_group("Brain", brain_objs)

    return spine, ribcage, lungs, brain


# ---------------------------------------------------------------------------
# 14-Bone Armature + Deterministic Skinning
# ---------------------------------------------------------------------------
def build_armature(cfg, head_center, joints_r, joints_l):
    hs = cfg["height_scale"]
    arm_data = bpy.data.armatures.new("SculptureRig")
    arm_obj = bpy.data.objects.new("Armature", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent is not None:
            b.parent = eb[parent]
        return b

    add_bone("Root", (0, 0, 0), (0, 0, 0.12))
    add_bone("Pelvis", (-0.010, 0.010, 0.88 * hs), (-0.004, 0.004, 1.04 * hs), "Root")
    add_bone("Spine", (-0.004, 0.004, 1.04 * hs), (0.006, 0.012, 1.24 * hs), "Pelvis")
    add_bone("Chest", (0.006, 0.012, 1.24 * hs), (0.002, 0.014, 1.46 * hs), "Spine")
    add_bone("Neck", (0.002, 0.014, 1.46 * hs), (0.0, -0.002, 1.60 * hs), "Chest")
    add_bone("Head", (0.0, -0.002, 1.60 * hs), head_center + Vector((0, 0, 0.14)), "Neck")

    sr, er, wr, tr = joints_r["shoulder"], joints_r["elbow"], joints_r["wrist"], joints_r["hand_tip"]
    add_bone("Shoulder_R", (-0.05, 0.014, 1.41 * hs), sr, "Chest")
    add_bone("UpperArm_R", sr, er, "Shoulder_R")
    add_bone("Forearm_R", er, wr, "UpperArm_R")
    add_bone("Hand_R", wr, tr, "Forearm_R")

    sl, el, wl, tl = joints_l["shoulder"], joints_l["elbow"], joints_l["wrist"], joints_l["hand_tip"]
    add_bone("Shoulder_L", (0.05, 0.014, 1.41 * hs), sl, "Chest")
    add_bone("UpperArm_L", sl, el, "Shoulder_L")
    add_bone("Forearm_L", el, wl, "UpperArm_L")
    add_bone("Hand_L", wl, tl, "Forearm_L")

    ps = joints_r["prop_socket"]
    add_bone("PropSocket", ps, ps + Vector((-0.02, -0.06, 0.0)), "Hand_R")
    mouth_pt = head_center + Vector((0.0, -cfg["head_scale"][1] * 0.96, -0.054))
    add_bone("MouthTarget", mouth_pt, mouth_pt + Vector((0, -0.05, 0)), "Head")

    bpy.ops.object.mode_set(mode="OBJECT")
    segments = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in arm_data.bones}
    return arm_obj, segments


def dist_to_segment(p, a, b):
    ab = b - a
    len_sq = ab.length_squared
    if len_sq < 1e-8:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / len_sq))
    return (p - (a + ab * t)).length


def apply_capsule_weights(obj, arm_obj, segments, cfg, is_internal=False):
    hs = cfg["height_scale"]
    sh = cfg["shoulder_half"]

    deform_bones = [
        "Root", "Pelvis", "Spine", "Chest", "Neck", "Head",
        "Shoulder_R", "UpperArm_R", "Forearm_R", "Hand_R",
        "Shoulder_L", "UpperArm_L", "Forearm_L", "Hand_L",
    ]
    vgroups = {name: obj.vertex_groups.new(name=name) for name in deform_bones}
    sr = segments["UpperArm_R"][0]
    sl = segments["UpperArm_L"][0]

    for v in obj.data.vertices:
        p = v.co
        weights = {}

        if is_internal:
            if obj.name == "Brain":
                weights["Head"] = 1.0
            elif obj.name in ("Lungs", "Ribcage"):
                weights["Chest"] = 1.0
            else:
                z = p.z / hs
                if z < 1.04:
                    w = smoothstep(0.96, 1.04, z)
                    weights["Pelvis"], weights["Spine"] = 1.0 - w, w
                elif z < 1.24:
                    w = smoothstep(1.16, 1.24, z)
                    weights["Spine"], weights["Chest"] = 1.0 - w, w
                elif z < 1.46:
                    w = smoothstep(1.40, 1.48, z)
                    weights["Chest"], weights["Neck"] = 1.0 - w, w
                elif z < 1.60:
                    w = smoothstep(1.54, 1.62, z)
                    weights["Neck"], weights["Head"] = 1.0 - w, w
                else:
                    weights["Head"] = 1.0
        else:
            d_up_r = dist_to_segment(p, *segments["UpperArm_R"])
            d_fa_r = dist_to_segment(p, *segments["Forearm_R"])
            d_hd_r = dist_to_segment(p, *segments["Hand_R"])
            d_arm_r = min(d_up_r, d_fa_r, d_hd_r)

            d_up_l = dist_to_segment(p, *segments["UpperArm_L"])
            d_fa_l = dist_to_segment(p, *segments["Forearm_L"])
            d_hd_l = dist_to_segment(p, *segments["Hand_L"])
            d_arm_l = min(d_up_l, d_fa_l, d_hd_l)

            # Strict arm ownership: NEVER touch pelvis/hip/thigh vertices!
            hip_clear = cfg["hip_w"] * 1.18
            in_arm_x_r = (p.x < -hip_clear) or (p.z > 1.06 * hs and p.x < -sh + 0.045)
            in_arm_x_l = (p.x > hip_clear) or (p.z > 1.06 * hs and p.x > sh - 0.045)

            is_right_arm = in_arm_x_r and (0.68 * hs < p.z < 1.47 * hs) and (d_arm_r < 0.098 or (p.z < 1.02 * hs and p.x < -hip_clear - 0.02))
            is_left_arm = in_arm_x_l and (0.68 * hs < p.z < 1.47 * hs) and (d_arm_l < 0.098 or (p.z < 1.02 * hs and p.x > hip_clear + 0.02))

            if is_right_arm:
                d_sh = (p - sr).length
                chest_blend = smoothstep(-sh + 0.01, -sh + 0.08, p.x) * smoothstep(0.09, 0.01, abs(p.z - sr.z))
                raw = [
                    ("UpperArm_R", 1.0 / (d_up_r ** 3.6 + 1e-5)),
                    ("Forearm_R", 1.0 / (d_fa_r ** 3.8 + 1e-5)),
                    ("Hand_R", 1.0 / (d_hd_r ** 4.2 + 1e-5)),
                ]
                if d_sh < 0.095 and p.z > 1.24 * hs:
                    raw.append(("Chest", chest_blend * 18.0))
                raw.sort(key=lambda kv: kv[1], reverse=True)
                for k, val in raw[:3]:
                    weights[k] = val
            elif is_left_arm:
                d_sh = (p - sl).length
                chest_blend = smoothstep(sh - 0.01, sh - 0.08, p.x) * smoothstep(0.09, 0.01, abs(p.z - sl.z))
                raw = [
                    ("UpperArm_L", 1.0 / (d_up_l ** 3.6 + 1e-5)),
                    ("Forearm_L", 1.0 / (d_fa_l ** 3.8 + 1e-5)),
                    ("Hand_L", 1.0 / (d_hd_l ** 4.2 + 1e-5)),
                ]
                if d_sh < 0.095 and p.z > 1.24 * hs:
                    raw.append(("Chest", chest_blend * 18.0))
                raw.sort(key=lambda kv: kv[1], reverse=True)
                for k, val in raw[:3]:
                    weights[k] = val
            else:
                z = p.z / hs
                if z < 0.94:
                    weights["Pelvis"] = 1.0
                elif z < 1.08:
                    w = smoothstep(0.95, 1.08, z)
                    weights["Pelvis"], weights["Spine"] = 1.0 - w, w
                elif z < 1.25:
                    w = smoothstep(1.13, 1.25, z)
                    weights["Spine"], weights["Chest"] = 1.0 - w, w
                elif z < 1.48:
                    w = smoothstep(1.42, 1.50, z)
                    weights["Chest"], weights["Neck"] = 1.0 - w, w
                elif z < 1.60:
                    w = smoothstep(1.53, 1.61, z)
                    weights["Neck"], weights["Head"] = 1.0 - w, w
                else:
                    weights["Head"] = 1.0

        total = sum(weights.values())
        if total > 1e-6:
            for bname, val in weights.items():
                nv = val / total
                if nv > 0.005:
                    vgroups[bname].add([v.index], nv, "REPLACE")

    obj.parent = arm_obj
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj


def build_archetype(name):
    print(f"\n=== Generating archetype: {name} ===")
    clear_scene()
    cfg = ARCHETYPES[name]

    body, head_center, joints_r, joints_l = build_outer_body(cfg)
    spine, ribcage, lungs, brain = build_internal_anatomy(cfg, head_center)
    arm_obj, segments = build_armature(cfg, head_center, joints_r, joints_l)

    apply_capsule_weights(body, arm_obj, segments, cfg, is_internal=False)
    for internal in (spine, ribcage, lungs, brain):
        apply_capsule_weights(internal, arm_obj, segments, cfg, is_internal=True)

    out_path = os.path.join(OUT_DIR, f"{name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_texcoords=False,
        export_normals=True,
        export_skins=True,
        export_all_influences=False,
        export_attributes=True,
        export_materials="NONE",
    )
    print(f"  Exported {out_path} ({os.path.getsize(out_path) / 1024.0:.1f} KB)")


def main():
    argv = sys.argv
    targets = [a for a in argv[argv.index("--") + 1:] if a in ARCHETYPES] if "--" in argv else list(ARCHETYPES.keys())
    for name in (targets or list(ARCHETYPES.keys())):
        build_archetype(name)
    print("\nAll requested archetypes exported cleanly.")


if __name__ == "__main__":
    main()
