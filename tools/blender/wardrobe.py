"""Áo sơ mi, áo khoác và giày cho tủ áo 3D (assets/js/kitchen3d.js), dựng trong Blender rồi xuất ra static/models/tu-ao.bin.

Chạy (Blender 5.3, chạy nền, không đụng tới Blender đang mở):
    /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/wardrobe.py -- static/models/tu-ao.bin [blender/tu-ao.blend]

Áo không nặn bằng tay: thân và tay áo là ống vải có dáng người, ghim ở vai trên móc, để mô phỏng vải (Cloth) cho trọng
lực làm áo xẹp xuống và tự gợn nếp như áo treo thật. Giày nặn từ đường bao bàn chân: vòm vải phủ lên, khoét cổ giày, có
lót trong, đế và dây buộc.

Toạ độ trong file này là toạ độ three.js (y lên trên, mặt trước áo / mũi giày quay về +z), mét. Hàm B() đổi sang Blender.

File .bin: "EGM1", uint32 độ dài đầu, đầu JSON {parts: {tên: {v, i, min, max, pos, nor, idx}}}, rồi từng khối:
vị trí Int16 (chuẩn hoá theo hộp min..max), pháp tuyến Int8 x4, chỉ số tam giác Uint16. Mọi khối căn theo 4 byte.
"""
import bpy, bmesh, json, math, os, struct, sys
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = ARGS[0] if ARGS else 'static/models/tu-ao.bin'
BLEND = ARGS[1] if len(ARGS) > 1 else None

bpy.ops.wm.read_homefile(use_empty=True)
S = bpy.context.scene
S.gravity = (0, 0, -9.81)


def B(p): return (p[0], -p[2], p[1])                 # three.js -> Blender
def T(p): return (p[0], p[2], -p[1])                 # Blender -> three.js


def obj(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([B(v) for v in verts], [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    S.collection.objects.link(o)
    return o


def smooth(o):
    for p in o.data.polygons: p.use_smooth = True


def tube(rings, closed_top=False):
    """Các vòng điểm cùng số đỉnh (vòng chạy thuận chiều kim đồng hồ nhìn từ trên), nối thành ống, mặt quay ra ngoài."""
    verts, faces, n = [], [], len(rings[0])
    for r in rings: verts += r
    for j in range(len(rings) - 1):
        for k in range(n):
            a, b = j * n + k, j * n + (k + 1) % n
            faces.append((a, a + n, b + n, b))
    return verts, faces


def weld(o, dist=1e-5):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bm.to_mesh(o.data); bm.free(); o.data.update()


def cloth_sim(o, pins, frames, bend=0.6, mass=0.15, self_dist=0.004, collide=False):
    g = o.vertex_groups.new(name='pin')
    for i, w in pins.items(): g.add([i], w, 'REPLACE')
    md = o.modifiers.new('Cloth', 'CLOTH'); s = md.settings
    s.quality = 10; s.mass = mass; s.air_damping = 2
    s.tension_stiffness = s.compression_stiffness = 20; s.shear_stiffness = 8; s.bending_stiffness = bend
    s.vertex_group_mass = 'pin'; s.pin_stiffness = 1
    c = md.collision_settings; c.use_collision = collide; c.distance_min = 0.003; c.use_self_collision = True
    c.self_distance_min = self_dist; c.self_friction = 6
    md.point_cache.frame_start, md.point_cache.frame_end = 1, frames + 2
    S.frame_start, S.frame_end = 1, frames + 2
    for f in range(1, frames + 1): S.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear(); o.data = me
    S.frame_set(1)
    return o


# ───────────────────────────────── áo ─────────────────────────────────
NECK = 0.062
def ztop(x): return -0.061 - 0.229 * min(abs(x), 0.2)          # mặt trên tay móc gỗ (như kitchen3d.js: T, SH, NECK)
def smoothstep(t): t = max(0.0, min(1.0, t)); return t * t * (3 - 2 * t)
HW, HH, HD = 0.16, 0.016, 0.014                                 # tay móc gỗ: dài, cao, dày (kitchen3d.js: rbox(0.16, 0.016, 0.014))
HA = math.atan2(-0.04, 0.138) * 0.8                             # độ dốc vai móc, như kitchen3d.js
HY = (-0.078 - 0.118) / 2 + 0.010                               # tâm tay móc theo chiều cao


def hanger_collider():
    """Hai tay móc gỗ đúng chỗ của kitchen3d.js, làm vật cản cho vải (không xuất ra): vai áo nằm vắt lên móc."""
    out = []
    for sd in (-1, 1):
        a, cx = sd * HA, sd * HW / 2
        vs = []
        for x in (-HW / 2, HW / 2):
            for y in (-HH / 2, HH / 2):
                for z in (-HD / 2, HD / 2):
                    vs.append((cx + x * math.cos(a) - y * math.sin(a), HY + x * math.sin(a) + y * math.cos(a), z))
        f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        o = obj('UCX_hanger', vs, f)
        b = o.modifiers.new('Bevel', 'BEVEL'); b.width = 0.005; b.segments = 3
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='Bevel')
        m = o.modifiers.new('Collision', 'COLLISION'); o.collision.thickness_outer = 0.003; o.collision.cloth_friction = 20
        out.append(o)
    return out


def superellipse(n, a, b, e=2.6):
    out = []
    for k in range(n):
        t = 2 * math.pi * k / n; c, s = math.cos(t), math.sin(t)
        out.append((a * math.copysign(abs(c) ** (2 / e), c), b * math.copysign(abs(s) ** (2 / e), s)))
    return out


def garment(name, L, W, D, tail, sleeve_len, frames, bend=0.6):
    """Thân: ống dáng người từ gấu lên vai, trên cùng khép lại theo tay móc (trừ lỗ cổ). Tay áo: ống dẹt treo hai bên."""
    N, R = 72, int(L / 0.014)
    hem = -0.07 - L
    ring0 = superellipse(N, 1, 1)
    rings = []
    for j in range(R + 1):
        v = j / R; r = []
        for ux, uz in ring0:
            x = W * ux
            top = ztop(x)
            y = hem + tail * (ux * ux) + v * (top - hem - tail * ux * ux)
            b = smoothstep(1 - (top - y) / 0.07)                    # gần vai: thân dẹt lại ôm tay móc
            dtop = 0.045 * math.sqrt(max(0, 1 - (x / NECK) ** 2)) if abs(x) < NECK else 0.0
            d = D + (dtop - D) * b
            if j < R and NECK * 0.8 < abs(x) < HW + 0.008:
                d = max(d, HD / 2 + 0.005)                          # bọc kín tay móc: không mỏng hơn bề dày gỗ
            if j == R: y += 0.0075                                  # đường vai nằm trên mặt gỗ, không cắt qua
            r.append((x, y, d * uz))
        rings.append(r)
    verts, faces = tube(rings)
    body = obj(name, verts, faces)
    weld(body)
    pins = {}                                                       # ghim vai giảm dần (cloth-sim: ghim cứng một nấc làm gãy nếp)
    for i, p in enumerate(body.data.vertices):
        q = T(p.co); gap = ztop(q[0]) + 0.0075 - q[1]
        w = 1.0 if gap < 0.004 else 0.75 if gap < 0.016 else 0.35 if gap < 0.034 else 0
        if w: pins[i] = w
    smooth(body)
    cols = hanger_collider()
    cloth_sim(body, pins, frames, bend=bend, collide=True)
    for o in cols: bpy.data.objects.remove(o, do_unlink=True)

    parts = [body]
    for s in (-1, 1):                                               # tay áo: ống elip dẹt treo sát hông, đầu tròn khuất dưới vai
        M, RS = 28, int(sleeve_len / 0.014)
        cap = [(0.2, 0.026), (0.62, 0.018), (0.9, 0.008)]           # đầu tay áo: vòm tròn (tỉ lệ, cao hơn vòng đầu)
        rings, top = [], ztop(W) - 0.034
        for f, dy in cap:
            rings.append([(s * (W + 0.012) + 0.028 * f * ux, top + dy, 0.058 * f * uz) for ux, uz in superellipse(M, 1, 1, 2.2)])
        for j in range(RS + 1):
            v = j / RS; ax, bz = 0.028 - 0.008 * v, 0.058 - 0.016 * v
            cx = s * (W + 0.012 + 0.02 * v)
            rings.append([(cx + ax * ux, top - v * sleeve_len, bz * uz) for ux, uz in superellipse(M, 1, 1, 2.2)])
        verts, faces = tube(rings)
        verts.append((s * (W + 0.012), top + 0.03, 0)); c = len(verts) - 1
        faces += [(c, k, (k + 1) % M) for k in range(M)]
        sl = obj(name + '_sleeve', verts, faces)
        pins = {i: 1.0 for i in range(3 * M)}; pins[c] = 1.0
        pins.update({i: 0.4 for i in range(3 * M, 5 * M)})
        smooth(sl)
        cloth_sim(sl, pins, frames, bend=bend * 0.4)
        parts.append(sl)
    return parts


def collar(name, coat):
    """Cổ áo: chân cổ ôm cổ, sau cao trước thấp (theo độ dốc cổ); lá cổ bẻ xuống, hai đầu nhọn dài ra ở phía trước.
    Áo khoác: lá cổ to, loe thành ve áo."""
    gapa = 0.5 if coat else 0.2                                      # nửa góc hở phía trước (rad)
    # (nới rộng a, nới sâu b, cao so với chân cổ) theo f = 1 ở giữa phía trước, 0 ở sau gáy
    spec = ([lambda f: (0, 0, 0), lambda f: (0.002, 0.002, 0.032 - 0.01 * f), lambda f: (0.012, 0.012, 0.036 - 0.01 * f),
             lambda f: (0.032, 0.03, -0.012 - 0.02 * f), lambda f: (0.05 + 0.02 * f ** 3, 0.045, -0.06 - 0.06 * f ** 3)] if coat else
            [lambda f: (0, 0, 0), lambda f: (0.001, 0.001, 0.029 - 0.008 * f), lambda f: (0.006, 0.006, 0.033 - 0.008 * f),
             lambda f: (0.02 + 0.014 * f ** 6, 0.02, -0.004 - 0.024 * f ** 6)])
    n, rings = 48, []
    for g in spec:
        r = []
        for k in range(n + 1):
            ph = gapa + (2 * math.pi - 2 * gapa) * k / n                 # 0 = giữa phía trước (+z)
            f = (1 + math.cos(ph)) / 2
            da, db, dy = g(f)
            y = ztop(0) + 0.004 - 0.016 * f + dy
            r.append(((0.064 + da) * -math.sin(ph), y, (0.05 + db) * math.cos(ph) - 0.006))
        rings.append(r)
    verts, faces = [], []
    m = n + 1
    for r in rings: verts += r
    for j in range(len(rings) - 1):
        for k in range(n):
            a = j * m + k
            faces.append((a, a + 1, a + m + 1, a + m))
    o = obj(name, verts, faces)
    sd = o.modifiers.new('S', 'SOLIDIFY'); sd.thickness = 0.003
    sb = o.modifiers.new('Sub', 'SUBSURF'); sb.levels = 1
    smooth(o)
    return o


def buttons(name, target, xs_ys):
    dg = bpy.context.evaluated_depsgraph_get()
    tree = BVHTree.FromObject(target, dg)
    out = []
    for x, y in xs_ys:
        hit = tree.ray_cast(V(B((x, y, 0.5))), V(B((0, 0, -1))))
        if hit[0] is None: continue
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.0048, depth=0.0028, location=hit[0] + hit[1] * 0.0016)
        c = bpy.context.object; c.rotation_mode = 'QUATERNION'
        c.rotation_quaternion = V((0, 0, 1)).rotation_difference(hit[1])
        out.append(c)
    j = join(out, name)
    return j


def join(objs, name):
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.object; o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


shirt = garment('shirt', 0.62, 0.17, 0.085, 0.05, 0.48, 110)
shirt_btn = buttons('SM_shirt_btn', shirt[0], [(0, -0.15 - i * 0.092) for i in range(6)])
shirt_c = join(shirt + [collar('shirt_collar', False)], 'SM_shirt_cloth')

coat = garment('coat', 0.88, 0.185, 0.095, 0.012, 0.62, 120, bend=1.4)   # dạ áo khoác cứng hơn vải sơ mi
coat_btn = buttons('SM_coat_btn', coat[0], [(0.016, -0.35 - i * 0.12) for i in range(3)])
coat_c = join(coat + [collar('coat_collar', True)], 'SM_coat_cloth')


# ───────────────────────────────── giày ─────────────────────────────────
FOOT = [(0.125, 0.0), (0.122, 0.016), (0.112, 0.03), (0.096, 0.039), (0.075, 0.0435), (0.05, 0.0445), (0.02, 0.043),
        (-0.02, 0.0405), (-0.06, 0.037), (-0.09, 0.034), (-0.108, 0.03), (-0.119, 0.023), (-0.124, 0.012), (-0.125, 0.0)]
H = [(-0.125, 0.074), (-0.1, 0.071), (-0.07, 0.066), (-0.04, 0.063), (0.0, 0.058), (0.04, 0.047), (0.075, 0.034),
     (0.1, 0.025), (0.118, 0.018), (0.126, 0.012)]


def lerp_table(tab, z):
    tab = sorted(tab)
    if z <= tab[0][0]: return tab[0][1]
    for (z0, a), (z1, b) in zip(tab, tab[1:]):
        if z <= z1: return a + (b - a) * (z - z0) / (z1 - z0)
    return tab[-1][1]


def foot_outline(n=26, grow=0.0):
    """Đường bao bàn chân, ngược chiều kim đồng hồ nhìn từ trên: nửa phải từ gót lên mũi, nửa trái quay về."""
    zs = [-0.125 + 0.25 * (1 - math.cos(math.pi * i / (n - 1))) / 2 for i in range(n)]
    w = lambda z: lerp_table([(a, b) for a, b in FOOT], z)
    right = [(w(z) + grow * (1 if 0 < i < n - 1 else 0), z) for i, z in enumerate(zs)]
    right[0] = (0, -0.125 - grow); right[-1] = (0, 0.125 + grow)
    left = [(-x, z) for x, z in reversed(right[1:-1])]
    return right + left


def shoe():
    ol = foot_outline()
    cols = 12
    rings = []
    for k in range(cols + 1):
        ph = (math.pi / 2) * k / cols
        r = []
        for x0, z0 in ol:
            h = lerp_table(H, z0)
            z = z0
            if z0 > 0.06: z = z0 - (z0 - 0.06) * 0.45 * math.sin(ph) ** 1.5      # mũi tròn
            if z0 < -0.11: z = z0 + (-0.11 - z0) * 0.2 * math.sin(ph)
            h = lerp_table(H, z)
            x = x0 * math.cos(ph) ** 0.55
            y = 0.008 + (h - 0.008) * math.sin(ph) ** 0.8
            r.append((x * 1.0, y, z))
        rings.append(r)
    verts, faces = tube(rings)
    up = obj('SM_shoe_upper', verts, faces)
    weld(up, 1e-4)
    sb = up.modifiers.new('Sub', 'SUBSURF'); sb.levels = 1
    bpy.context.view_layer.objects.active = up; bpy.ops.object.modifier_apply(modifier='Sub')
    bm = bmesh.new(); bm.from_mesh(up.data)                                    # khoét cổ giày
    OZ, OL, OW = -0.075, 0.044, 0.032                                     # tâm, nửa dài, nửa rộng cổ giày
    def opening(z):
        t = (z - OZ) / OL
        return OW * math.sqrt(1 - t * t) if abs(t) < 1 else -1
    kill = [f for f in bm.faces if abs(T(f.calc_center_median())[0]) < opening(T(f.calc_center_median())[2])
            and T(f.calc_center_median())[1] > 0.03]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    w = lambda z: lerp_table([(a, b) for a, b in FOOT], z)
    for v in bm.verts:                                                         # mép răng cưa -> đúng đường elip, đúng mặt vòm
        if v.is_boundary:
            x, y, z = T(v.co)
            if y < 0.02: continue
            a = math.atan2(x / OW, (z - OZ) / OL)
            x, z = OW * math.sin(a), OZ + OL * math.cos(a)
            ph = math.acos(min(1.0, abs(x) / w(z)) ** (1 / 0.55))
            y = 0.008 + (lerp_table(H, z) - 0.008) * math.sin(ph) ** 0.8
            v.co = V(B((x, y, z)))
    bm.to_mesh(up.data); bm.free()
    smooth(up)
    up.data.materials.append(bpy.data.materials.new('upper'))
    up.data.materials.append(bpy.data.materials.new('lining'))
    sd = up.modifiers.new('S', 'SOLIDIFY'); sd.thickness = 0.0028; sd.offset = -1
    sd.material_offset = 1; sd.material_offset_rim = 0; sd.use_rim = True
    bpy.ops.object.modifier_apply(modifier='S')

    # đế: đường bao nở ra 3 mm, đùn 13 mm, vát mép
    ol2 = foot_outline(30, 0.003)
    bm = bmesh.new()
    bot = [bm.verts.new(B((x, 0.0, z))) for x, z in ol2]
    f = bm.faces.new(list(reversed(bot)))
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    top = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=top, vec=V((0, 0, 0.013)))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.0022, segments=2, affect='EDGES')
    me = bpy.data.meshes.new('SM_shoe_sole'); bm.to_mesh(me); bm.free()
    sole = bpy.data.objects.new('shoe_sole', me); S.collection.objects.link(sole)

    # dây giày: năm đoạn vắt ngang mu, nằm trên mặt giày
    dg = bpy.context.evaluated_depsgraph_get(); tree = BVHTree.FromObject(up, dg)
    laces = []
    for z in (-0.026, -0.012, 0.002, 0.016, 0.03):
        pts = []
        for x in (-0.019, 0.019):
            hit = tree.ray_cast(V(B((x, 0.2, z))), V(B((0, -1, 0))))
            pts.append(hit[0] + hit[1] * 0.0018 if hit[0] else V(B((x, lerp_table(H, z), z))))
        a, b = pts; mid = (a + b) / 2 + V(B((0, 0.002, 0)))
        cu = bpy.data.curves.new('lace', 'CURVE'); cu.dimensions = '3D'
        sp = cu.splines.new('BEZIER'); sp.bezier_points.add(2)
        for bp, p in zip(sp.bezier_points, (a, mid, b)):
            bp.co = p; bp.handle_left_type = bp.handle_right_type = 'AUTO'
        cu.bevel_depth = 0.0017; cu.bevel_resolution = 1; cu.resolution_u = 4; cu.use_fill_caps = True
        lo = bpy.data.objects.new('lace', cu); S.collection.objects.link(lo)
        laces.append(lo)
    for lo in laces:
        bpy.context.view_layer.objects.active = lo
        for o in bpy.context.selected_objects: o.select_set(False)
        lo.select_set(True); bpy.ops.object.convert(target='MESH')
    lace = join(laces, 'SM_shoe_lace')
    return up, sole, lace


shoe_up, shoe_sole, shoe_lace = shoe()


# ───────────────────────────────── xuất ─────────────────────────────────
def tris(o, sharp=None, mat=None):
    """Tam giác của o (toạ độ three.js); sharp: góc (độ) tách cạnh cứng; mat: chỉ lấy mặt có vật liệu này."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    bm.transform(o.matrix_world)
    if mat is not None:
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != mat], context='FACES')
    if sharp:
        bmesh.ops.split_edges(bm, edges=[e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > math.radians(sharp)])
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    bm.verts.index_update()
    P = [T(v.co) for v in bm.verts]
    N = [T(v.normal) for v in bm.verts]
    I = [v.index for f in bm.faces for v in f.verts]
    bm.free()
    return P, N, I


parts = {
    'shirt': tris(shirt_c), 'shirt_btn': tris(shirt_btn, 50),
    'coat': tris(coat_c), 'coat_btn': tris(coat_btn, 50),
    'shoe_upper': tris(shoe_up, None, 0), 'shoe_lining': tris(shoe_up, None, 1),
    'shoe_sole': tris(shoe_sole, 50), 'shoe_lace': tris(shoe_lace),
}

head, blocks, off = {'parts': {}}, [], 0
for name, (P, N, I) in parts.items():
    assert len(P) < 65536, name
    lo = [min(p[a] for p in P) for a in range(3)]; hi = [max(p[a] for p in P) for a in range(3)]
    q = b''.join(struct.pack('<3h', *[round(((p[a] - lo[a]) / ((hi[a] - lo[a]) or 1)) * 65534 - 32767) for a in range(3)]) for p in P)
    n = b''.join(struct.pack('<4b', *[max(-127, min(127, round(c * 127))) for c in nn], 0) for nn in N)
    ix = struct.pack('<%dH' % len(I), *I)
    ent = {'v': len(P), 'i': len(I), 'min': [round(c, 6) for c in lo], 'max': [round(c, 6) for c in hi]}
    for key, data in (('pos', q), ('nor', n), ('idx', ix)):
        data += b'\0' * (-len(data) % 4)
        ent[key] = off; blocks.append(data); off += len(data)
    head['parts'][name] = ent

size = len(json.dumps(head, separators=(',', ':'))) + 96                # chừa chỗ: số offset dài thêm khi cộng base
size += -(8 + size) % 4
base = 8 + size
for e in head['parts'].values():
    for key in ('pos', 'nor', 'idx'): e[key] += base
hj = json.dumps(head, separators=(',', ':')).encode()
assert len(hj) <= size
hj += b' ' * (size - len(hj))
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
with open(OUT, 'wb') as f:
    f.write(b'EGM1' + struct.pack('<I', len(hj)) + hj + b''.join(blocks))
print('ghi', OUT, os.path.getsize(OUT), 'byte;', {k: v['v'] for k, v in head['parts'].items()})
if BLEND:
    os.makedirs(os.path.dirname(os.path.abspath(BLEND)), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(BLEND))
