"""
Fast zero-dependency GLB vertex lattice previewer using Python stdlib + PIL/zlib.
Projects exported Three.js-space (Y-up, +Z front) GLB vertices onto pure #000000
for front view, 3/4 view, and right-hand close-up so we visually inspect every
Blender sculpt before writing Three.js code.
"""

import json
import math
import os
import struct
import sys
import zlib

OUT_DIR = "/tmp/blender_previews"
os.makedirs(OUT_DIR, exist_ok=True)


def write_png(path, w, h, rgb_buf):
    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw = bytearray()
    stride = w * 3
    for y in range(h):
        raw.append(0)
        raw.extend(rgb_buf[y * stride : (y + 1) * stride])
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 6))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def read_glb_meshes(path):
    with open(path, "rb") as f:
        magic, _version, _length = struct.unpack("<III", f.read(12))
        assert magic == 0x46546C67, f"Not a GLB: {path}"
        chunk_len, chunk_type = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(chunk_len).decode("utf-8"))
        bin_len, bin_type = struct.unpack("<II", f.read(8))
        bin_data = f.read(bin_len)

    def read_accessor(acc_idx):
        acc = gltf["accessors"][acc_idx]
        bv = gltf["bufferViews"][acc["bufferView"]]
        offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        count = acc["count"]
        comp = {"FLOAT": "f", "UNSIGNED_SHORT": "H", "UNSIGNED_BYTE": "B"}
        # Only floats needed for POS/NORMAL/HAND_GLOW
        ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
        fmt = "<" + ("f" * ncomp)
        step = bv.get("byteStride", ncomp * 4)
        out = []
        for i in range(count):
            out.append(struct.unpack_from(fmt, bin_data, offset + i * step))
        return out

    meshes = {}
    for m in gltf.get("meshes", []):
        name = m["name"]
        prim = m["primitives"][0]
        attrs = prim["attributes"]
        pos = read_accessor(attrs["POSITION"])
        nrm = read_accessor(attrs["NORMAL"]) if "NORMAL" in attrs else [(0, 0, 1)] * len(pos)
        hg = read_accessor(attrs["_HAND_GLOW"]) if "_HAND_GLOW" in attrs else None
        meshes[name] = (pos, nrm, hg)
    return meshes


def add_pixel(buf, w, h, x, y, r, g, b):
    if 0 <= x < w and 0 <= y < h:
        idx = (y * w + x) * 3
        buf[idx] = min(255, buf[idx] + int(r))
        buf[idx + 1] = min(255, buf[idx + 1] + int(g))
        buf[idx + 2] = min(255, buf[idx + 2] + int(b))


def render_panel(buf, w, h, ox, pw, meshes, yaw_deg, cam_y, scale, cx_world=0.0):
    cy = h * 0.52
    cx = ox + pw * 0.5
    ang = math.radians(yaw_deg)
    ca = math.cos(ang)
    sa = math.sin(ang)

    palette = {
        "OuterBody": (205, 224, 255, 0.34),
        "Spine": (220, 235, 255, 0.55),
        "Ribcage": (195, 220, 255, 0.40),
        "Lungs": (255, 65, 45, 0.42),
        "Brain": (110, 255, 65, 0.55),
    }

    for name, (pos, nrm, hg) in meshes.items():
        base_r, base_g, base_b, base_a = palette.get(name, (180, 200, 255, 0.3))
        for i, p in enumerate(pos):
            x = p[0] - cx_world
            y = p[1] - cam_y
            z = p[2]
            rx = x * ca + z * sa
            rz = -x * sa + z * ca
            persp = 3.2 / max(1.0, 3.2 - rz)
            sx = int(cx + rx * scale * persp)
            sy = int(cy - y * scale * persp)
            if not (ox <= sx < ox + pw and 0 <= sy < h):
                continue

            nx, ny, nz = nrm[i]
            rnz = -nx * sa + nz * ca
            fresnel = (1.0 - min(1.0, abs(rnz))) ** 1.6
            a = base_a * (0.35 + 1.35 * fresnel)
            r, g, b = base_r, base_g, base_b
            if name == "OuterBody" and hg and hg[i][0] > 0.05:
                hv = hg[i][0]
                r = r * (1 - hv * 0.15) + 215 * hv * 0.25
                g = g * (1 - hv * 0.35) + 125 * hv * 0.20
                b = b * (1 - hv * 0.05) + 255 * hv * 0.25
            add_pixel(buf, w, h, sx, sy, r * a, g * a, b * a)
            if a > 0.42:
                add_pixel(buf, w, h, sx + 1, sy, r * a * 0.35, g * a * 0.35, b * a * 0.35)
                add_pixel(buf, w, h, sx, sy + 1, r * a * 0.35, g * a * 0.35, b * a * 0.35)


def preview_model(glb_path):
    name = os.path.splitext(os.path.basename(glb_path))[0]
    meshes = read_glb_meshes(glb_path)
    counts = {k: len(v[0]) for k, v in meshes.items()}
    print(f"Previewing {name}: {counts}")

    pw = 340
    w = pw * 3
    h = 560
    buf = bytearray(w * h * 3)

    # Panel 1: Front full-body
    render_panel(buf, w, h, 0, pw, meshes, yaw_deg=0, cam_y=0.95, scale=275)
    # Panel 2: 3/4 view full-body
    render_panel(buf, w, h, pw, pw, meshes, yaw_deg=34, cam_y=0.95, scale=275)
    # Panel 3: Close-up right hand & fingers!
    render_panel(buf, w, h, pw * 2, pw, meshes, yaw_deg=12, cam_y=0.86, scale=860, cx_world=-0.45)

    # Crisp divider lines
    for y in range(h):
        add_pixel(buf, w, h, pw, y, 45, 45, 50)
        add_pixel(buf, w, h, pw * 2, y, 45, 45, 50)

    out_path = os.path.join(OUT_DIR, f"{name}.png")
    write_png(out_path, w, h, buf)
    print(f"  Saved {out_path}")


if __name__ == "__main__":
    models_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "models")
    targets = sys.argv[1:] or ["seraph", "muse", "adonis", "automaton", "prism"]
    for t in targets:
        p = os.path.join(models_dir, f"{t}.glb")
        if os.path.exists(p):
            preview_model(p)
