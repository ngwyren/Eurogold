"""Đồ trong gian bếp 3D (assets/js/kitchen3d.js) dựng trong Blender rồi xuất ra static/models/bep.bin:
ấm đun, chậu cây, nồi, chảo, vòi rửa, lọ, chai, bình xịt, chai vòi nhấn, cốc có quai, hộp đựng, thớt.

Chạy từ thư mục dự án:
    /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/kitchen.py -- static/models/bep.bin [blender/bep.blend]

Mọi kích thước là mét, viết theo trục của three.js (y lên trên, z ra phía người xem), đáy món ở y = 0. Nồi, lọ, chai… là hình
mẫu cỡ chuẩn (ghi ở từng món), kitchen3d.js co giãn về cỡ cần dùng và tô màu."""
import bpy, bmesh, math, os, random, sys
from mathutils import Vector as V, Matrix
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from egm import B, T, tris, write

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = ARGS[0] if ARGS else 'static/models/bep.bin'
BLEND = ARGS[1] if len(ARGS) > 1 else None

bpy.ops.wm.read_homefile(use_empty=True)
S = bpy.context.scene
PI = math.pi


def obj(name, verts, faces, closed=True):
    me = bpy.data.meshes.new('SM_' + name)
    me.from_pydata([B(v) for v in verts], [], faces)
    me.update()
    o = bpy.data.objects.new('SM_' + name, me)
    S.collection.objects.link(o)
    if closed:
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    return o


def join(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    objs[0].name = objs[0].data.name = 'SM_' + name
    return objs[0]


def place(o, x=0, y=0, z=0, rx=0, ry=0, rz=0):
    """Dời / xoay lưới theo trục three.js rồi ghi thẳng vào đỉnh."""
    m = Matrix.Translation(V(B((x, y, z)))) @ Matrix.Rotation(ry, 4, 'Z') @ Matrix.Rotation(-rz, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X')
    o.data.transform(m); o.data.update()
    return o


def fillet(pts):
    """Đường gãy khúc [(a, b[, bán kính bo[, số nấc]])]: bo các góc có ghi bán kính."""
    out = []
    for i, p in enumerate(pts):
        r = p[2] if len(p) > 2 else 0
        if not r or i in (0, len(pts) - 1): out.append((p[0], p[1])); continue
        n = p[3] if len(p) > 3 else 3
        c, a, b = V(p[:2]), V(pts[i - 1][:2]), V(pts[i + 1][:2])
        u, v = (a - c).normalized(), (b - c).normalized()
        half = u.angle(v) / 2
        d = min(r / math.tan(half), (a - c).length * 0.49, (b - c).length * 0.49)
        p0, p1 = c + u * d, c + v * d
        for k in range(n + 1):
            t = k / n
            q = p0 * (1 - t) ** 2 + c * 2 * t * (1 - t) + p1 * t * t
            out.append((q.x, q.y))
    return out


def lathe(name, prof, seg=24, sx=1, sz=1, closed=True, e=2.0, inward=False):
    """Tiện tròn quanh trục y. prof: [(bán kính, y, bo?, nấc?)] từ dưới lên. e > 2: thân vuông bo tròn (siêu ellipse)."""
    prof = fillet(prof)
    verts, faces, rows = [], [], []
    for r, y in prof:
        if r < 1e-6: rows.append([len(verts)]); verts.append((0, y, 0)); continue
        row = []
        for k in range(seg):
            a = 2 * PI * k / seg
            c, s = math.cos(a), math.sin(a)
            f = (abs(c) ** e + abs(s) ** e) ** (-1 / e)
            row.append(len(verts)); verts.append((r * f * c * sx, y, r * f * s * sz))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for k in range(seg):
            j = (k + 1) % seg
            if len(a) == 1 and len(b) == 1: continue
            if len(a) == 1: faces.append((a[0], b[k], b[j]))
            elif len(b) == 1: faces.append((a[k], b[0], a[j]))
            else: faces.append((a[k], b[k], b[j], a[j]))
    o = obj(name, verts, faces, closed)
    if not closed:                                       # mặt hở: quay pháp tuyến ra xa trục
        n = sum(p.normal.dot(V((p.center.x, p.center.y, 0))) * p.area for p in o.data.polygons)
        if (n < 0) != inward: o.data.flip_normals()
    return o


def spline(pts, n):
    """Catmull-Rom đi qua các điểm, chia n đoạn đều theo tham số."""
    P = [V(p) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    out, m = [], len(pts) - 1
    for i in range(n + 1):
        u = i / n * m; k = min(int(u), m - 1); t = u - k
        a, b, c, d = P[k:k + 4]
        out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


def sweep(name, pts, rad, n=12, sides=8, up=(0, 1, 0), cap=True):
    """Ống chạy theo đường cong; rad: bán kính, (ngang, dọc), hoặc hàm t -> (ngang, dọc). cap: đầu ống bo tròn."""
    C = spline(pts, n)
    fn = rad if callable(rad) else (lambda t: rad if isinstance(rad, tuple) else (rad, rad))
    rings, U = [], V(up)
    for i, c in enumerate(C):
        t = (C[min(i + 1, n)] - C[max(i - 1, 0)]).normalized()
        x = t.cross(U)
        if x.length < 1e-4: x = t.cross(V((0, 0, 1)))
        x.normalize(); y = x.cross(t).normalized(); U = y            # khung xoay theo đường, không xoắn
        rings.append((c, t, x, y, fn(i / n)))
    rows = []
    def ring(c, x, y, a, b): return [c + x * (a * math.cos(2 * PI * k / sides)) + y * (b * math.sin(2 * PI * k / sides)) for k in range(sides)]
    if cap:
        c, t, x, y, (a, b) = rings[0]; m = min(a, b)
        rows += [[c - t * m * 0.75], ring(c - t * m * 0.5, x, y, a * 0.72, b * 0.72)]
    for c, t, x, y, (a, b) in rings: rows.append(ring(c, x, y, a, b))
    if cap:
        c, t, x, y, (a, b) = rings[-1]; m = min(a, b)
        rows += [ring(c + t * m * 0.5, x, y, a * 0.72, b * 0.72), [c + t * m * 0.75]]
    verts, faces, ids = [], [], []
    for r in rows: ids.append(list(range(len(verts), len(verts) + len(r)))); verts += [tuple(p) for p in r]
    for a, b in zip(ids, ids[1:]):
        for k in range(sides):
            j = (k + 1) % sides
            if len(a) == 1: faces.append((a[0], b[k], b[j]))
            elif len(b) == 1: faces.append((a[k], b[0], a[j]))
            else: faces.append((a[k], b[k], b[j], a[j]))
    o = obj(name, verts, faces)
    if not cap: o.data.update()
    return o


def outline(name, loops, depth, bevel, res=1):
    """Tấm dày theo z từ các đường viền kín [(x, y)] (đường trong là lỗ), mép vát: đường cong 2D của Blender."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    cu.extrude = depth / 2 - bevel; cu.bevel_depth = bevel; cu.bevel_resolution = res; cu.offset = -bevel
    for lp in loops:
        sp = cu.splines.new('POLY'); sp.points.add(len(lp) - 1); sp.use_cyclic_u = True
        for q, p in zip(sp.points, lp): q.co = (p[0], p[1], 0, 1)
    c = bpy.data.objects.new(name, cu); S.collection.objects.link(c)
    me = bpy.data.meshes.new_from_object(c.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(c)
    me.transform(Matrix.Rotation(PI / 2, 4, 'X'))                    # mặt phẳng XY của đường cong = XY của three.js
    o = bpy.data.objects.new('SM_' + name, me); me.name = 'SM_' + name; S.collection.objects.link(o)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    return o


def rrect(w, h, r, n=4, x=0, y=0):
    """Chữ nhật bo góc, tâm (x, y)."""
    out = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, PI / 2), (-w / 2 + r, -h / 2 + r, PI), (w / 2 - r, -h / 2 + r, 1.5 * PI)):
        out += [(x + cx + r * math.cos(a0 + PI / 2 * k / n), y + cy + r * math.sin(a0 + PI / 2 * k / n)) for k in range(n + 1)]
    return out


parts = {}
def out(name, o, sharp=38):
    parts[name] = tris(o, sharp, weighted=True)
    return o


# ── Ấm cổ ngỗng: đế điện đen, thân thép thuôn, vòi cong, quai đen, nắp thép có núm. Vòi hướng +x, quai −x; cao 0.22 ──
body = lathe('k_body', [(0.070, 0.021), (0.078, 0.021, 0.006, 2), (0.0785, 0.05, 0.03, 2), (0.0605, 0.158, 0.02, 3), (0.050, 0.172, 0.004, 1), (0.0490, 0.176)], 32)
lid = lathe('k_lid', [(0.0478, 0.1755), (0.0478, 0.181, 0.003, 2), (0.030, 0.1885, 0.02, 2), (0, 0.1905)], 32)
spout = sweep('k_spout', [(0.066, 0.046, 0), (0.096, 0.050, 0), (0.116, 0.078, 0), (0.119, 0.118, 0), (0.127, 0.154, 0), (0.150, 0.177, 0), (0.172, 0.179, 0)],
              lambda t: (0.0125 - 0.0066 * min(1, t * 1.25), 0.0125 - 0.0066 * min(1, t * 1.25)), 18, 9, up=(0, 0, 1))
collar = lathe('k_collar', [(0.0185, 0), (0.0185, 0.004, 0.002, 1), (0.0115, 0.0075)], 16)
place(collar, 0.0725, 0.0468, 0, rz=-PI / 2 + 0.13)
out('kettle_steel', join('kettle_steel', [body, lid, spout, collar]))
base = lathe('k_base', [(0.0795, 0), (0.082, 0.014, 0.003, 2), (0.076, 0.0185), (0.060, 0.0185)], 32)
knob = lathe('k_knob', [(0.0062, 0.1895), (0.0055, 0.1995), (0.0145, 0.203, 0.003, 1), (0.0145, 0.2115, 0.004, 2), (0, 0.2135)], 16)
grip = sweep('k_grip', [(-0.0565, 0.160, 0), (-0.088, 0.171, 0), (-0.1165, 0.158, 0), (-0.1235, 0.122, 0), (-0.1165, 0.080, 0), (-0.101, 0.052, 0)],
             lambda t: (0.0098 - 0.002 * t, 0.0058 + 0.0016 * math.sin(PI * t)), 15, 8)
out('kettle_black', join('kettle_black', [base, knob, grip]))

# ── Vòi rửa cổ ngỗng: chân đế, thân dày, cổ cong, đầu phun; cần gạt bên phải. Miệng nước ở (0, 0.262, 0.19) ──
flange = lathe('f_base', [(0.027, 0), (0.027, 0.005, 0.002, 1), (0.0225, 0.0065), (0.0215, 0.078, 0.004, 2), (0.0125, 0.086)], 22)
neck = sweep('f_neck', [(0, 0.082, 0), (0, 0.16, 0), (0, 0.238, 0), (0, 0.302, 0.016), (0, 0.346, 0.062), (0, 0.351, 0.112), (0, 0.332, 0.158), (0, 0.306, 0.186), (0, 0.290, 0.19)], 0.0125, 26, 11, up=(1, 0, 0))
head = lathe('f_head', [(0, 0), (0.0120, 0), (0.0155, 0.002), (0.0155, 0.034, 0.003, 2), (0.0125, 0.0385)], 18); place(head, 0, 0.262, 0.19)
hub = lathe('f_hub', [(0.0135, 0), (0.0135, 0.022, 0.003, 2), (0, 0.023)], 14); place(hub, 0.012, 0.046, 0, rz=-PI / 2)
lever = sweep('f_lever', [(0.030, 0.050, 0), (0.046, 0.066, 0), (0.066, 0.090, 0), (0.080, 0.108, 0)], lambda t: (0.0052 + 0.0022 * t, 0.0042 - 0.0012 * t), 5, 7, up=(0, 0, 1))
out('faucet', join('faucet', [flange, neck, head, hub, lever]))

# ── Nồi: r 0.1, cao 0.1 (đáy ba lớp, miệng loe cuộn mép). Quai rời gắn ở thành nồi, chĩa +x. Nắp vòm r 0.1, núm đen ──
out('pot', lathe('pot', [(0.0885, 0), (0.0895, 0.0075), (0.0925, 0.0085), (0.0995, 0.019, 0.006, 2), (0.0995, 0.0925), (0.1042, 0.0990), (0.1034, 0.1002),
                         (0.0972, 0.0985), (0.0962, 0.0915), (0.0962, 0.0165, 0.007, 2), (0.088, 0.0095), (0, 0.0095)], 30), 50)
ear = sweep('pot_ear', [(-0.0012, 0, -0.0235), (0.0115, 0.002, -0.0255), (0.0215, 0.005, -0.0195), (0.0240, 0.006, 0), (0.0215, 0.005, 0.0195), (0.0115, 0.002, 0.0255), (-0.0012, 0, 0.0235)],
            (0.0046, 0.0034), 12, 6)
pads = [place(lathe('pad', [(0.0088, 0), (0.0078, 0.0028), (0, 0.003)], 8), -0.0006, 0, z, rz=-PI / 2) for z in (-0.0235, 0.0235)]
out('pot_ear', join('pot_ear', [ear] + pads))
out('pot_lid', lathe('pot_lid', [(0.0995, 0.0005), (0.1035, 0.0015), (0.1025, 0.0048), (0.0965, 0.0055), (0.080, 0.0150), (0.055, 0.0222), (0.028, 0.0258), (0, 0.0268)], 30))
out('pot_knob', lathe('pot_knob', [(0.0085, 0), (0.0062, 0.005), (0.0155, 0.0105, 0.002, 1), (0.0158, 0.0145, 0.003, 2), (0, 0.0172)], 14))

# ── Chảo: r 0.1, cao 0.045, thành xoè, lòng chống dính tô riêng; cán chĩa −z, gốc ở thành chảo ──
out('pan', lathe('pan', [(0.066, 0), (0.074, 0, 0.004, 1), (0.092, 0.029, 0.02, 2), (0.1005, 0.0440), (0.1018, 0.0458), (0.0978, 0.0462), (0.0950, 0.0410)], 30), 60)
out('pan_in', lathe('pan_in', [(0, 0.0046), (0.0745, 0.0056, 0.006, 2), (0.0890, 0.0325, 0.02, 2), (0.0978, 0.0458)], 30, closed=False, inward=True))
out('pan_grip', sweep('pan_grip', [(0, 0.0345, -0.022), (0, 0.0395, -0.050), (0, 0.0445, -0.090), (0, 0.0460, -0.125), (0, 0.0430, -0.150)],
                      lambda t: (0.0080 + 0.0032 * math.sin(PI * min(1, t * 0.9 + 0.1)), 0.0052 + 0.0012 * math.sin(PI * t)), 9, 8))
arm = sweep('pan_arm', [(0, 0.0290, 0.0035), (0, 0.0315, -0.010), (0, 0.0348, -0.026)], lambda t: (0.0125 - 0.005 * t, 0.0030), 3, 7)
out('pan_arm', arm)

# ── Lọ: r 0.03, cao 0.1 (chất bên trong tới 0.08, trên đó là vai và cổ thuỷ tinh). Chai: r 0.03, cao 0.236 ──
out('jar_fill', lathe('jar_fill', [(0.0262, 0), (0.0290, 0.0030), (0.0296, 0.006), (0.0296, 0.0800)], 18, closed=False))
out('jar_neck', lathe('jar_neck', [(0.0296, 0.0800), (0.0292, 0.0860, 0.003, 1), (0.0248, 0.0915), (0.0246, 0.0985)], 18, closed=False))
out('jar_lid', lathe('jar_lid', [(0.0262, 0), (0.0274, 0.0004), (0.0274, 0.0160), (0.0262, 0.0178), (0, 0.0178)], 18, closed=False), 30)
out('jar_label', lathe('jar_label', [(0.0303, 0.024), (0.0303, 0.066)], 18, closed=False))
out('jar_line', lathe('jar_line', [(0.0307, 0.056), (0.0307, 0.0605)], 18, closed=False))
out('bottle_fill', lathe('bottle_fill', [(0.0262, 0), (0.0290, 0.0030), (0.0296, 0.006), (0.0296, 0.1380), (0.0284, 0.1500)], 16, closed=False))
out('bottle_neck', lathe('bottle_neck', [(0.0284, 0.1500), (0.0225, 0.1690), (0.0145, 0.1850), (0.0115, 0.2000), (0.0110, 0.2170), (0.0135, 0.2185), (0.0135, 0.2330)], 16, closed=False), 45)
out('bottle_cap', lathe('bottle_cap', [(0.0139, 0), (0.0139, 0.0180), (0.0125, 0.0200), (0, 0.0200)], 12, closed=False))
out('bottle_label', lathe('bottle_label', [(0.0303, 0.040), (0.0303, 0.112)], 16, closed=False))
out('bottle_line', lathe('bottle_line', [(0.0307, 0.094), (0.0307, 0.100)], 16, closed=False))

# ── Bình xịt: cao 0.25, thân dẹt 0.072 × 0.058, đầu xịt có cò, vòi chĩa +z ──
out('spray_body', lathe('spray_body', [(0.0310, 0), (0.0345, 0.0035), (0.0355, 0.1180, 0.02, 1), (0.0300, 0.1480, 0.02, 2), (0.0145, 0.1740, 0.008, 1), (0.0130, 0.1860)], 24, 1, 0.80, closed=False, e=2.5))
out('spray_label', lathe('spray_label', [(0.0361, 0.034), (0.0362, 0.104)], 24, 1, 0.80, closed=False, e=2.5))
s_col = lathe('s_col', [(0.0120, 0.182), (0.0152, 0.182), (0.0152, 0.1955), (0.0135, 0.1972), (0, 0.1975)], 14)
s_head = outline('s_head', [[(0.010, 0.195), (0.010, 0.218), (0.021, 0.231), (0.023, 0.242), (0.015, 0.249), (-0.012, 0.2495), (-0.033, 0.247), (-0.035, 0.241), (-0.035, 0.234), (-0.016, 0.230), (-0.010, 0.220), (-0.009, 0.195)]], 0.0185, 0.0030)
s_trig = outline('s_trig', [[(-0.0125, 0.231), (-0.0205, 0.2315), (-0.0255, 0.214), (-0.0300, 0.196), (-0.0262, 0.1945), (-0.0205, 0.209), (-0.0130, 0.220)]], 0.0100, 0.0016)
for o in (s_head, s_trig): place(o, ry=PI / 2)                        # đường viền vẽ theo (−z, y): xoay cho vòi chĩa +z
s_noz = lathe('s_noz', [(0, 0), (0.0066, 0), (0.0066, 0.0085, 0.0012, 1), (0, 0.009)], 12); place(s_noz, 0, 0.2405, 0.0335, rx=PI / 2)
out('spray_head', join('spray_head', [s_col, s_head, s_trig, s_noz]), 42)

# ── Chai vòi nhấn: r 0.033, cao 0.19 ──
out('pump_body', lathe('pump_body', [(0.0285, 0), (0.0315, 0.0030), (0.0330, 0.1160, 0.008, 2), (0.0140, 0.1330, 0.006, 1), (0.0125, 0.1400)], 20, closed=False))
out('pump_label', lathe('pump_label', [(0.0337, 0.026), (0.0339, 0.088)], 20, closed=False))
p_col = lathe('p_col', [(0.0120, 0.137), (0.0150, 0.137), (0.0150, 0.1485), (0.0132, 0.1502), (0.0045, 0.1520), (0.0045, 0.1740)], 12)
p_top = sweep('p_top', [(0, 0.1775, -0.0095), (0, 0.1795, 0.0060), (0, 0.1790, 0.0240), (0, 0.1720, 0.0390)], lambda t: (0.0088 - 0.0048 * t, 0.0060 - 0.0022 * t), 6, 8)
out('pump_head', join('pump_head', [p_col, p_top]))

# ── Cốc có quai: r 0.0365, cao 0.08, quai +x ──
mug = lathe('mug', [(0, 0.0016), (0.0215, 0.0016), (0.0240, 0), (0.0335, 0.0110, 0.012, 2), (0.0362, 0.0785), (0.0350, 0.0800), (0.0334, 0.0785), (0.0308, 0.0130, 0.010, 1), (0, 0.0070)], 22)
mug_h = sweep('mug_h', [(0.0335, 0.0620, 0), (0.0470, 0.0640, 0), (0.0575, 0.0540, 0), (0.0580, 0.0380, 0), (0.0490, 0.0235, 0), (0.0320, 0.0180, 0)], (0.0052, 0.0034), 9, 6)
out('cup', join('cup', [mug, mug_h]), 50)

# ── Ly rượu: cao 0.2, bầu cong miệng thu, hở miệng; cốc thuỷ tinh: cao 0.1, đáy dày. Một lớp vỏ (vật liệu hai mặt) ──
out('wine', lathe('wine', [(0, 0.0032), (0.014, 0.0030), (0.0335, 0.0006), (0.0342, 0.0012), (0.0150, 0.0048), (0.0052, 0.0100), (0.0036, 0.0240), (0.0035, 0.0700), (0.0060, 0.0850), (0.0180, 0.0935),
                           (0.0320, 0.1060), (0.0405, 0.1260), (0.0418, 0.1460), (0.0390, 0.1720), (0.0345, 0.2000)], 28, closed=False), 75)
out('tumbler', lathe('tumbler', [(0, 0.0120), (0.0285, 0.0130), (0.0300, 0.0100), (0.0290, 0.0008), (0.0296, 0.0004), (0.0310, 0.0040), (0.0335, 0.1000)], 24, closed=False), 60)

# ── Hộp thép đựng khô: r 0.045, cao 0.18 ──
out('canister', lathe('canister', [(0.0435, 0), (0.0450, 0.0020), (0.0450, 0.1390), (0.0435, 0.1400), (0.0435, 0.1420), (0.0458, 0.1430), (0.0458, 0.1620, 0.004, 2), (0.0100, 0.1655),
                                   (0.0060, 0.1700), (0.0115, 0.1750), (0.0100, 0.1795), (0, 0.1805)], 26))

# ── Thớt: tấm bo góc có lỗ treo, mặt trước có rãnh hứng nước; gốc ở giữa tấm ──
def board(name, w, h, d, r, slot):
    return out(name, outline(name, [rrect(w, h, r, 4), rrect(slot, 0.020, 0.0099, 4, 0, h / 2 - 0.034)], d, 0.0035, 1), 40)
board('board_a', 0.32, 0.42, 0.022, 0.030, 0.085)
board('board_b', 0.24, 0.32, 0.020, 0.026, 0.060)

# ── Chậu cây đa búp đỏ (ficus): chậu sứ thuôn, đất, ba thân nghiêng, lá dày bầu dục mọc xoắn ──
out('plant_pot', lathe('plant_pot', [(0.0465, 0), (0.0655, 0.1160), (0.0682, 0.1190), (0.0685, 0.1240), (0.0665, 0.1262), (0.0630, 0.1240), (0.0605, 0.1040)], 30, closed=False), 50)
soil = lathe('plant_soil', [(0.0608, 0.1085), (0.040, 0.1125), (0.018, 0.1110), (0, 0.1130)], 18, closed=False)
for p in soil.data.polygons:
    if p.normal.z < 0: soil.data.flip_normals(); break
out('plant_soil', soil)

rnd = random.Random(11)
ROWS, COLS = [0, 0.05, 0.17, 0.34, 0.53, 0.72, 0.88, 1.0], [-1, -0.52, 0, 0.52, 1]


def leaf_points(base, yaw, pitch, L, W, droop, roll):
    """Lá đi từ cuống: ngẩng góc pitch, cong xuống dần droop; gập nhẹ theo gân giữa, mép hơi lượn."""
    side = V((-math.sin(yaw), 0, math.cos(yaw)))
    p, rows, ang = V(base), [], pitch
    for i, t in enumerate(ROWS):
        if i:
            dt = (t - ROWS[i - 1]) * L
            ang = pitch - droop * (t ** 1.3)
            p = p + V((math.cos(yaw) * math.cos(ang), math.sin(ang), math.sin(yaw) * math.cos(ang))) * dt
        up = V((-math.cos(yaw) * math.sin(ang), math.cos(ang), -math.sin(yaw) * math.sin(ang)))
        s = (side * math.cos(roll) + up * math.sin(roll)); u = (up * math.cos(roll) - side * math.sin(roll))
        w = W / 2 * (max(0.0, math.sin(PI * min(1, t * 0.98 + 0.01) ** 0.86)) ** 0.72) * (1 if t < 0.85 else 1 - (t - 0.85) * 1.6)
        w = max(w, 0.0011)
        rows.append([p + s * (w * c) + u * (w * 0.26 * abs(c) ** 1.3 + 0.0016 * math.sin(t * 9 + c * 2) * abs(c)) for c in COLS])
    return rows


leaves, woods, trees = {'a': [], 'b': []}, [], []
def try_leaf(base, yaw, pitch, L, W, droop, roll, young):
    rows = leaf_points(base, yaw, pitch, L, W, droop, roll)
    vs = [v for r in rows for v in r]; n = len(COLS)
    fs = [(i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k) for i in range(len(ROWS) - 1) for k in range(n - 1)]
    if any(v.y < 0.131 and math.hypot(v.x, v.z) < 0.075 for v in vs[n * 2:]) or any(v.y < 0.10 for v in vs): return False   # không cắm vào chậu, không rũ quá thấp
    if any(v.z < -0.145 or abs(v.x) > 0.15 for v in vs): return False                                                          # sau lưng là ốp tường
    tree = BVHTree.FromPolygons(vs, fs)
    if any(tree.overlap(t) for t in trees): return False
    trees.append(tree)
    leaves['b' if young else 'a'].append((vs, fs))
    return True


stems = [(0.000, 0.004, 0.10, 0.35, 11), (-0.020, -0.010, 2.35, 0.285, 9), (0.018, 0.016, 1.05, 0.235, 7)]      # gốc x, z, hướng nghiêng, chiều cao, số lá
for si, (sx, sz, lean, H, count) in enumerate(stems):
    dx, dz = math.cos(lean), math.sin(lean)
    tilt = 0.030 if si == 0 else 0.052
    path = [(sx, 0.106, sz), (sx + dx * tilt * 0.35, 0.106 + (H - 0.106) * 0.38, sz + dz * tilt * 0.35),
            (sx + dx * tilt * 0.8, 0.106 + (H - 0.106) * 0.75, sz + dz * tilt * 0.8), (sx + dx * tilt, H, sz + dz * tilt)]
    woods.append(sweep('stem', path, lambda t: (0.0042 - 0.0020 * t,) * 2, 6, 5))
    C = spline(path, 40)
    made, yaw = 0, rnd.uniform(0, 6.28)
    for i in range(count):
        t = 0.22 + 0.78 * i / (count - 1)
        at = C[int(t * 40)]
        young = i >= count - 2
        for k in range(60):
            a = yaw + i * 2.39996 + rnd.uniform(-1, 1) * (0.15 + k * 0.05)
            pitch = (0.35 + 0.75 * t ** 2) + rnd.uniform(-0.18, 0.18)
            L = (0.074 if young else 0.112 - 0.018 * t) * rnd.uniform(0.92, 1.1) * (1 - 0.004 * k)
            b = at + V((math.cos(a) * math.cos(pitch), math.sin(pitch), math.sin(a) * math.cos(pitch))) * (0.008 if i == count - 1 else 0.017)
            if try_leaf(b, a, pitch, L, L * rnd.uniform(0.50, 0.58), rnd.uniform(0.75, 1.15) * (0.6 if young else 1), rnd.uniform(-0.25, 0.25), young):
                woods.append(sweep('petiole', [tuple(at), tuple((at + b) / 2 + V((0, -0.0008, 0))), tuple(b)], lambda t: (0.0014,) * 2, 1, 3, cap=False))
                made += 1
                break
    print('thân', si, 'lá', made, '/', count)
out('plant_stem', join('plant_stem', woods))
for k, ls in leaves.items():
    vs, fs = [], []
    for v, f in ls: fs += [tuple(i + len(vs) for i in q) for q in f]; vs += [tuple(p) for p in v]
    o = obj('plant_leaf_' + k, vs, fs, closed=False)
    parts['plant_leaf_' + k] = tris(o, None)

write(OUT, parts, 32, 3)
print('tổng', sum(len(p[2]) // 3 for p in parts.values()), 'tam giác,', len(parts), 'món')

if BLEND:
    """Xếp các món thành hàng cho dễ xem khi mở file .blend (đã xuất xong, không ảnh hưởng file mẫu)."""
    groups = {}
    for o in S.objects: groups.setdefault(o.name[3:].split('_')[0], []).append(o)
    x = 0
    for g, os_ in groups.items():
        r = max(max(abs(v.co.x) for v in o.data.vertices) for o in os_)
        for o in os_: o.location.x = x + r; o['nhom'] = g
        x += 2 * r + 0.06
    os.makedirs(os.path.dirname(os.path.abspath(BLEND)), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(BLEND))
