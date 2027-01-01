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
import array, hashlib, subprocess, tempfile
import bpy, bmesh, json, math, os, struct, sys
from mathutils import Vector as V, noise
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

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


# Mô phỏng vải là phần lâu nhất: kết quả cất trong thư mục tạm theo đúng đầu vào (lưới, ghim, thông số, vật cản), đầu vào
# không đổi thì dùng lại. warm() chạy các món ở nhiều Blender cùng lúc để cất sẵn, rồi bản chính chỉ việc đọc ra.
CACHE = os.path.join(tempfile.gettempdir(), 'eg-cloth'); os.makedirs(CACHE, exist_ok=True)
WARM = os.environ.get('EG_WARM')


def warm(*names):
    if WARM: return
    ps = [subprocess.Popen([bpy.app.binary_path, '-b', '-t', '3', '-P', os.path.abspath(__file__)], env={**os.environ, 'EG_WARM': n},
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) for n in names]
    for q in ps: q.wait()


def warmed(name):
    if WARM == name: os._exit(0)


def co_of(o):
    a = array.array('f', bytes(12 * len(o.data.vertices))); o.data.vertices.foreach_get('co', a)
    return a


def cloth_sim(o, pins, frames, bend=0.6, mass=0.15, self_dist=0.004, collide=False, damp=2):
    cols = [(tuple(round(c, 5) for c in co_of(q)), tuple(round(c, 5) for r in q.matrix_basis for c in r), q.collision.thickness_outer,
             q.collision.cloth_friction) for q in S.objects if any(m.type == 'COLLISION' for m in q.modifiers)] if collide else []
    key = hashlib.sha1(repr(([round(c, 5) for c in co_of(o)], [tuple(f.vertices) for f in o.data.polygons], sorted(pins.items()),
                             frames, bend, mass, self_dist, cols, damp, bpy.app.version)).encode()).hexdigest()
    path = os.path.join(CACHE, key)
    if os.path.exists(path):
        a = array.array('f'); a.frombytes(open(path, 'rb').read())
        o.data.vertices.foreach_set('co', a); o.data.update()
        return o
    g = o.vertex_groups.new(name='pin')
    for i, w in pins.items(): g.add([i], w, 'REPLACE')
    md = o.modifiers.new('Cloth', 'CLOTH'); s = md.settings
    s.quality = 10; s.mass = mass; s.air_damping = damp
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
    with open(path + str(os.getpid()), 'wb') as f: f.write(co_of(o).tobytes())
    os.replace(path + str(os.getpid()), path)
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


def garment(name, L, W, D, tail, sleeve_len, arm, frames, bend=0.6):
    """Thân: ống dáng người từ gấu lên vai, trên cùng khép lại theo tay móc (trừ lỗ cổ). Tay áo may vào nách; arm: nửa chiều cao nách."""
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

    # Tay áo may vào thân: vòng đầu nằm đúng đường nách trên thân đã mô phỏng (ghim cứng), ống tay vòng từ vai xuống rồi buông;
    # thân áo là vật cản nên tay tựa vào hông, không xuyên qua
    tree = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    body.modifiers.new('Collision', 'COLLISION'); body.collision.thickness_outer = 0.002; body.collision.cloth_friction = 12
    sleeves, M, J = [], 32, 10
    cs = [T(v.co) for v in body.data.vertices]
    def side(s, y):                                                 # mép ngoài của thân ở cao độ y
        return max([s * q[0] for q in cs if abs(q[1] - y) < 0.012] or [W])
    for s in (-1, 1):
        top = ztop(W) + 0.005; under = top - 2 * arm; end = ztop(W) - 0.034 - sleeve_len
        th = [2 * math.pi * k / M for k in range(M)]
        if s > 0: th = [-t for t in th]                             # giữ chiều vòng: mặt vải quay ra ngoài ở cả hai bên
        hole = []
        for t in th:
            q = (s * (W + 0.012), top - arm + arm * math.cos(t), 0.05 * math.sin(t))
            loc, nor, *_ = tree.find_nearest(V(B(q)))
            hole.append(V(T(loc + nor * 0.003)))
        for _ in range(2): hole = [(hole[k - 1] + hole[k] * 2 + hole[(k + 1) % M]) / 4 for k in range(M)]
        def ideal(t):
            px = s * max(W + 0.004, side(s, under - 0.08 * t) + 0.009); py = under - 0.08 * t
            dx, dy = s * 0.042 * math.sin(t * math.pi / 2), 2 * arm * math.cos(t * math.pi / 2)
            bz = 0.05 + 0.006 * math.sin(t * math.pi)
            return [V((px + dx / 2 * (1 + math.cos(a)), py + dy / 2 * (1 + math.cos(a)), bz * math.sin(a))) for a in th]
        r0 = ideal(0); rings = [[tuple(q) for q in hole]]
        for j in range(1, J + 1):
            t = j / J; k = smoothstep(min(1, t * 1.6)); r = ideal(t)
            rings.append([tuple((h + (q - q0)) * (1 - k) + q * k) for h, q, q0 in zip(hole, r, r0)])
        y0 = under - 0.08; RS = max(4, int((y0 - end) / 0.014))
        for j in range(1, RS + 1):
            v = j / RS; y = y0 - v * (y0 - end)
            ax, bz = 0.021 - 0.004 * v, 0.05 - 0.01 * v
            cx = s * (max(W + 0.004, side(s, y) + 0.009) + ax)
            rings.append([(cx + s * ax * math.cos(a), y, bz * math.sin(a)) for a in th])
        verts, faces = tube(rings)
        sl = obj(name + '_sleeve', verts, faces); smooth(sl)
        pins = {i: w for j, w in enumerate((1.0, 0.6, 0.25)) for i in range(j * M, j * M + M)}
        cloth_sim(sl, pins, 55, bend=bend * 1.6, collide=True, damp=8)
        sl['rings'], sl['m'] = len(rings), M
        sleeves.append(sl)
    body.modifiers.clear()
    return body, sleeves


def hires(o):
    """Chụp lại bề mặt lưới dày (cây tìm điểm gần nhất, tam giác, pháp tuyến đỉnh) để lưới gọn lấy pháp tuyến và đo độ lệch."""
    me = o.data; me.calc_loop_triangles()
    co = [v.co.copy() for v in me.vertices]; nr = [v.normal.copy() for v in me.vertices]; tr = [tuple(t.vertices) for t in me.loop_triangles]
    return BVHTree.FromPolygons(co, tr), co, nr, tr


def retopo(o, target):
    """Đi lưới gọn (skill retopology, lod-pipeline): vật tĩnh nên dùng tam giác, dồn vào chỗ có nếp và đường viền, còn chừng
    target tam giác. Pháp tuyến mỗi đỉnh lấy từ lưới dày nên nếp vải vẫn mịn. In độ lệch dáng lớn nhất để soát."""
    for m in list(o.modifiers):
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=m.name)
    smooth(o); hi = tree, co, nr, tr = hires(o)
    if len(tr) > target:
        m = o.modifiers.new('Dec', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = target / len(tr)
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='Dec')
        smooth(o)
    at = o.data.attributes.new('nrm', 'FLOAT_VECTOR', 'POINT')
    for v in o.data.vertices:
        best = v.normal
        loc, _, k, _ = tree.find_nearest(v.co)
        if k is not None:
            a, b, c = tr[k]; w = barycentric_transform(loc, co[a], co[b], co[c], V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1)))
            n = (nr[a] * w.x + nr[b] * w.y + nr[c] * w.z).normalized()
            if n.dot(v.normal) > -0.2: best = n                          # mặt bên kia của tấm vải mỏng: giữ pháp tuyến của chính nó
        at.data[v.index].vector = best
    lo = hires(o); dev = sorted((lo[0].find_nearest(q)[3] or 0) for q in co)
    print('luoi %-18s %6d -> %5d tam giac, lech 95%% %.1f mm, lon nhat %.1f mm' % (o.name, len(tr), len(lo[3]), dev[int(len(dev) * .95)] * 1000, dev[-1] * 1000))
    return o


def cuff(sl, n=4, out=0.0028):
    """Măng sét: lớp vải thứ hai ôm ngoài n vòng cuối của tay áo đã mô phỏng, mép trên và mép dưới gập vào."""
    R, M = sl['rings'], sl['m']
    P = [V(T(v.co)) for v in sl.data.vertices]
    def ring(j, d, dy=0.0):
        r = P[j * M:(j + 1) * M]; c = sum(r, V()) / M
        return [tuple(q + (q - c).normalized() * d + V((0, dy, 0))) for q in r]
    rings = [ring(R - 1 - n, -0.0005, -0.001)] + [ring(j, out, -0.001 if j < R - 1 else -0.004) for j in range(R - 1 - n, R)] + [ring(R - 1, -0.002, -0.003)]
    o = obj('cuff', *tube(rings)); smooth(o)
    return o


def patch(name, body, edge, nu, nv, lift, hem=False):
    """Miếng vải may đắp lên thân (nẹp, túi, ve áo): lưới chiếu từ phía trước lên mặt vải đã rủ, nổi lên lift, mép cúp xuống
    sát vải. edge(v) -> (x trái, x phải, y) với v đi từ trên xuống; lift là số hoặc hàm (u, v); hem: dừng đúng gấu áo."""
    tree = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    us = [0.0, 0.0] + [i / nu for i in range(1, nu)] + [1.0, 1.0]; vs = [0.0, 0.0] + [j / nv for j in range(1, nv)] + [1.0, 1.0]
    if hem:
        def inside(v):
            x0, x1, y = edge(v); h = [tree.ray_cast(V(B((x, y, 0.5))), V(B((0, 0, -1)))) for x in (x0, (x0 + x1) / 2, x1)]
            return all(q[0] is not None and T(q[1])[2] > 0.15 for q in h)
        vm = next((k / 400 for k in range(400, 200, -1) if inside(k / 400)), 1.0) - 0.01
        vs = [v * vm for v in vs]
    verts, ok = [], []
    for j, v in enumerate(vs):
        x0, x1, y = edge(v); last = None
        for i, u in enumerate(us):
            hit = tree.ray_cast(V(B((x0 + (x1 - x0) * u, y, 0.5))), V(B((0, 0, -1))))
            rim = i in (0, len(us) - 1) or j in (0, len(vs) - 1)
            good = hit[0] is not None and T(hit[1])[2] > 0.15
            ok.append(good)
            d = -0.0008 if rim else lift(u, v) if callable(lift) else lift
            verts.append(tuple(V(T(hit[0])) + V(T(hit[1])) * d) if good else (0, 0, 0))
    m = len(us); faces = []
    for j in range(len(vs) - 1):
        for i in range(m - 1):
            q = (j * m + i, (j + 1) * m + i, (j + 1) * m + i + 1, j * m + i + 1)
            if all(ok[k] for k in q): faces.append(q)
    o = obj(name, verts, faces)
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data); bm.free(); smooth(o)
    return o


def collar(name, coat):
    """Cổ áo: chân cổ ôm cổ, sau cao trước thấp (theo độ dốc cổ); lá cổ bẻ xuống, hai đầu nhọn dài ra ở phía trước.
    Áo khoác: lá cổ to, loe thành ve áo."""
    gapa = 0.72 if coat else 0.2                                      # nửa góc hở phía trước (rad)
    # (nới rộng a, nới sâu b, cao so với chân cổ) theo f = 1 ở giữa phía trước, 0 ở sau gáy
    spec = ([lambda f: (0, 0, 0), lambda f: (0.002, 0.002, 0.032 - 0.01 * f), lambda f: (0.012, 0.012, 0.036 - 0.01 * f),
             lambda f: (0.026, 0.024, 0.004 - 0.01 * f), lambda f: (0.042, 0.036, -0.034 - 0.03 * f)] if coat else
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


def buttons(name, target, xs_ys, lift=0.0):
    dg = bpy.context.evaluated_depsgraph_get()
    tree = BVHTree.FromObject(target, dg)
    out = []
    for x, y in xs_ys:
        hit = tree.ray_cast(V(B((x, y, 0.5))), V(B((0, 0, -1))))
        if hit[0] is None: continue
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.0048, depth=0.0028, location=hit[0] + hit[1] * (lift + 0.0012))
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


warm('shirt', 'coat', 'trouser_a', 'trouser_b')

if WARM in (None, 'shirt'):
    body, sl = garment('shirt', 0.62, 0.17, 0.085, 0.05, 0.48, 0.095, 110)
    warmed('shirt')
    extra = [retopo(cuff(q), 210) for q in sl]
    retopo(body, 1100)
    for q in sl: retopo(q, 560)
    extra.append(patch('placket', body, lambda v: (-0.016, 0.016, -0.068 - 0.68 * v), 2, 20, 0.0022, True))                     # nẹp cúc
    extra.append(patch('pocket', body, lambda v: (0.034 + 0.032 * max(0, v - 0.8) / 0.2, 0.1 - 0.032 * max(0, v - 0.8) / 0.2,
                                                  -0.215 - 0.092 * v), 4, 10, 0.0026))                                      # túi ngực đáy nhọn
    shirt_btn = buttons('SM_shirt_btn', body, [(0, -0.1 - i * 0.096) for i in range(6)], 0.0022)
    shirt_c = join([body] + sl + extra + [retopo(collar('shirt_collar', False), 680)], 'SM_shirt_cloth')

if WARM in (None, 'coat'):
    body, sl = garment('coat', 0.88, 0.185, 0.095, 0.012, 0.62, 0.11, 120, bend=1.4)   # dạ áo khoác cứng hơn vải sơ mi
    warmed('coat')
    retopo(body, 1300)
    for q in sl: retopo(q, 600)
    extra = [patch('front', body, lambda v: (-0.02, 0.05, -0.3 - 0.66 * v), 3, 20, lambda u, v: max(0.003 * (1 - u), 0.0014), True)]   # vạt trái đè vạt phải
    for sd in (-1, 1):
        def lapel(v, sd=sd):                                                                                            # ve áo: rộng ở ngực, thon về cúc trên
            inner = 0.034 * (1 - v) - 0.002 * v
            outer = 0.082 + 0.02 * min(1, v / 0.22) if v < 0.22 else 0.102 * (1 - ((v - 0.22) / 0.78) ** 1.5) + 0.006
            x = sorted((sd * inner, sd * outer)); return x[0], x[1], -0.115 - 0.2 * v
        extra.append(patch('lapel', body, lapel, 4, 10, 0.005))
        extra.append(patch('flap', body, lambda v, sd=sd: (*sorted((sd * 0.05, sd * 0.148)), -0.6 - 0.05 * v), 4, 2, 0.004))   # nắp túi
    coat_btn = buttons('SM_coat_btn', body, [(0.016, -0.35 - i * 0.12) for i in range(3)], 0.002)
    coat_c = join([body] + sl + extra + [retopo(collar('coat_collar', True), 680)], 'SM_coat_cloth')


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
    bm = bmesh.new(); bm.from_mesh(up.data)                                    # bỏ mặt khuất: lót trong mũi giày, mép úp xuống đế
    def hidden(f):
        c, n = T(f.calc_center_median()), T(f.normal)
        return f.material_index == 1 and c[2] > OZ + OL * 1.25 or c[1] < 0.0095 and n[1] < -0.7
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if hidden(f)], context='FACES')
    bm.to_mesh(up.data); bm.free()
    retopo(up, 760)

    # đế: đường bao nở ra 3 mm, đùn 13 mm, vát mép
    ol2 = foot_outline(18, 0.003)
    bm = bmesh.new()
    bot = [bm.verts.new(B((x, 0.0, z))) for x, z in ol2]
    f = bm.faces.new(list(reversed(bot)))
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    top = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=top, vec=V((0, 0, 0.013)))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.0022, segments=1, affect='EDGES')
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9], context='FACES')   # mặt dưới đế nằm trên khay, không ai thấy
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
        cu.bevel_depth = 0.0017; cu.bevel_resolution = 0; cu.resolution_u = 2; cu.use_fill_caps = True
        lo = bpy.data.objects.new('lace', cu); S.collection.objects.link(lo)
        laces.append(lo)
    for lo in laces:
        bpy.context.view_layer.objects.active = lo
        for o in bpy.context.selected_objects: o.select_set(False)
        lo.select_set(True); bpy.ops.object.convert(target='MESH')
    lace = join(laces, 'SM_shoe_lace')
    return up, sole, lace


shoe_up, shoe_sole, shoe_lace = shoe()


# ───────────────────────────── quần vắt thanh ─────────────────────────────
def rounded_box(name, hx, hy, hz, r, cuts=14, shape=None):
    """Hộp bo tròn đều (đỉnh chia lưới đủ mịn để uốn, khoét rãnh). shape(p, n) -> dịch chuyển thêm (toạ độ three.js)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    h = (hx, hy, hz)
    for v in bm.verts:
        p = T(v.co)
        q = [p[a] * h[a] for a in range(3)]
        inner = [max(-(h[a] - r), min(h[a] - r, q[a])) for a in range(3)]
        d = V([q[a] - inner[a] for a in range(3)])
        n = d.normalized() if d.length > 1e-9 else V((0, 1, 0))
        pos = V(inner) + n * r
        if shape: pos = pos + V(shape(pos, n))
        v.co = V(B(pos))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o); smooth(o)
    return o


def trouser(name, seed):
    """Quần gấp đôi theo đường ly, vắt qua thanh bọc da tại đầu gối: hai nửa buông hai bên, vải tự rủ có nếp."""
    W0, W1, LA, LB, r = 0.30, 0.2, 0.25, 0.2, 0.0115                   # rộng phía cạp / phía gấu, hai bên dài, bán kính vắt
    L = LA + LB; nu, nv = 24, int(L / 0.009)
    verts, faces = [], []
    for j in range(nv + 1):
        sarc = j / nv * L - LA                                          # < 0: bên cạp (x âm), > 0: bên gấu (x dương)
        w = W0 + (W1 - W0) * (j / nv)
        for i in range(nu + 1):
            u = i / nu
            t = sarc / r
            if abs(t) <= math.pi / 2:
                x, y = r * math.sin(t), 0.004 + r * math.cos(t)
            else:
                far = abs(sarc) - r * math.pi / 2; sd = 1 if sarc > 0 else -1
                x, y = sd * (r + far * 0.05), 0.004 - far
                x += 0.004 * noise.noise(V((u * 4, far * 9, seed)))
            verts.append((x, y, (u - 0.5) * w))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    o = obj(name, verts, faces); smooth(o)
    pins = {}
    for j in range(nv + 1):
        sarc = abs(j / nv * L - LA)
        w = 0.5 if sarc < r * 0.8 else 0.2 if sarc < r * 1.6 else 0
        if w:
            for i in range(nu + 1): pins[j * (nu + 1) + i] = w
    bar = rounded_box('UCX_bar', 0.008, 0.008, 0.25, 0.006, 6)
    bar.location = V(B((0, 0.004, 0)))
    bar.modifiers.new('Collision', 'COLLISION'); bar.collision.thickness_outer = 0.002; bar.collision.cloth_friction = 30
    cloth_sim(o, pins, 90, bend=1.2, mass=0.2, collide=True)
    bpy.data.objects.remove(bar, do_unlink=True)
    sd = o.modifiers.new('S', 'SOLIDIFY'); sd.thickness = 0.005; sd.offset = 0
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='S')
    return o


if WARM in (None, 'trouser_a'): trouser_a = trouser('SM_trouser_a', 1.7); warmed('trouser_a')
if WARM in (None, 'trouser_b'): trouser_b = trouser('SM_trouser_b', 5.3); warmed('trouser_b')


# ───────────────────────────── đồ gấp ─────────────────────────────
def folded(name, w, h, d, seed):
    """Áo gấp: mặt trên phồng nhẹ, hai rãnh ngang quanh thành cho thấy các lớp gấp, mép trước tròn như nếp gập."""
    hy = h / 2
    def shape(p, n):
        dy = 0.0
        if n.y > 0.5:                                                     # mặt trên phồng, hơi gợn
            dy += 0.0045 * (1 - (p.x / (w / 2)) ** 2) * (1 - (p.z / (d / 2)) ** 2) + 0.0012 * noise.noise(V((p.x * 14, p.z * 14, seed)))
        side = math.hypot(n.x, n.z)
        g = sum(math.exp(-((p.y - k) / 0.0022) ** 2) for k in (-hy * 0.35, hy * 0.3))
        return (-n.x * side * 0.0032 * g, dy, -n.z * side * 0.0032 * g)
    return rounded_box(name, w / 2, hy, d / 2, 0.014, 10, shape)


fold_a = folded('SM_fold_a', 0.32, 0.05, 0.27, 2.1)
fold_b = folded('SM_fold_b', 0.25, 0.048, 0.3, 7.7)


# ───────────────────────────── túi xách ─────────────────────────────
def handbag():
    """Túi da: đáy 0.3 x 0.14, miệng hẹp hơn, thân hơi phồng; viền chỉ nổi ở miệng và đáy, khoá kéo trên miệng, hai quai
    cong gắn khoen kim loại."""
    def rrect(hw, hd, rr, n=12):
        pts = []
        for cx, cz, a0 in ((hw - rr, hd - rr, 0), (-(hw - rr), hd - rr, 90), (-(hw - rr), -(hd - rr), 180), (hw - rr, -(hd - rr), 270)):
            for k in range(n + 1):
                a = math.radians(a0 + 90 * k / n)
                pts.append((cx + rr * math.cos(a), cz + rr * math.sin(a)))
        return pts
    rings, H = [], 0.22
    for j in range(13):
        v = j / 12
        hw, hd = 0.15 - 0.018 * v, 0.07 - 0.016 * v
        bul = 0.007 * math.sin(math.pi * v)
        rings.append([(x * (1 + bul / hw), H * v, z * (1 + bul / hd)) for x, z in reversed(rrect(hw, hd, 0.03))])
    verts, faces = tube(rings)
    n = len(rings[0])
    verts += [(0, 0, 0), (0, H, 0)]; cb, ct = len(verts) - 2, len(verts) - 1
    faces += [(cb, (k + 1) % n, k) for k in range(n)]
    top0 = 12 * n
    faces += [(ct, top0 + k, top0 + (k + 1) % n) for k in range(n)]
    body = obj('SM_bag_body', verts, faces); smooth(body)
    b = body.modifiers.new('Sub', 'SUBSURF'); b.levels = 1
    bpy.context.view_layer.objects.active = body; bpy.ops.object.modifier_apply(modifier='Sub')

    def pipe(name, pts, rad, closed=True, res=1):
        cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
        sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
        for pt, p in zip(sp.points, pts): pt.co = (*B(p), 1)
        sp.use_cyclic_u = closed
        cu.bevel_depth = rad; cu.bevel_resolution = res; cu.use_fill_caps = True
        o = bpy.data.objects.new(name, cu); S.collection.objects.link(o)
        for q in bpy.context.selected_objects: q.select_set(False)
        o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.convert(target='MESH')
        return bpy.context.object
    trims = [pipe('trim_top', [(x * 1.006, H - 0.002, z * 1.006) for x, z in rrect(0.132, 0.054, 0.03, 5)], 0.0035),
             pipe('trim_bot', [(x * 1.004, 0.003, z * 1.004) for x, z in rrect(0.15, 0.07, 0.03, 5)], 0.0035)]
    trim = join(trims, 'SM_bag_trim')
    handles, metal = [], []
    for zs in (-0.03, 0.03):
        pts = [(0.075 * math.cos(math.pi * k / 16) * -1, H + 0.012 + 0.1 * math.sin(math.pi * k / 16), zs) for k in range(17)]
        handles.append(pipe('handle', pts, 0.0065, False, 2))
        for xe in (-0.075, 0.075):
            bpy.ops.mesh.primitive_torus_add(major_radius=0.011, minor_radius=0.0025, major_segments=14, minor_segments=6,
                                             location=B((xe, H + 0.006, zs)), rotation=(math.pi / 2, 0, 0))
            metal.append(bpy.context.object)
    handle = join(handles, 'SM_bag_handle')
    bpy.ops.mesh.primitive_cube_add(size=1, location=B((0, H + 0.0015, 0)))
    z = bpy.context.object; z.scale = (0.2, 0.012, 0.003)                 # đường khoá kéo (Blender: x, y sâu, z cao)
    bpy.ops.mesh.primitive_cube_add(size=1, location=B((0.1, H + 0.004, 0.006)))
    tab = bpy.context.object; tab.scale = (0.012, 0.004, 0.018); tab.rotation_euler = (0.3, 0, 0)
    metal += [z, tab]
    met = join(metal, 'SM_bag_metal')
    return body, trim, handle, met


bag_body, bag_trim, bag_handle, bag_metal = handbag()


# ───────────────────────────────── xuất ─────────────────────────────────
for o in (trouser_a, trouser_b): retopo(o, 900)
for o in (fold_a, fold_b): retopo(o, 380)
retopo(bag_body, 560)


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
    lay = bm.verts.layers.float_vector.get('nrm')                       # pháp tuyến của lưới dày (retopo); miếng may đắp: của chính nó
    N = [T(v[lay]) if lay and v[lay].length > 0.5 else T(v.normal) for v in bm.verts]
    I = [v.index for f in bm.faces for v in f.verts]
    bm.free()
    return P, N, I


parts = {
    'shirt': tris(shirt_c), 'shirt_btn': tris(shirt_btn, 50),
    'coat': tris(coat_c), 'coat_btn': tris(coat_btn, 50),
    'shoe_upper': tris(shoe_up, None, 0), 'shoe_lining': tris(shoe_up, None, 1),
    'shoe_sole': tris(shoe_sole, 50), 'shoe_lace': tris(shoe_lace),
    'trouser_a': tris(trouser_a), 'trouser_b': tris(trouser_b),
    'fold_a': tris(fold_a), 'fold_b': tris(fold_b),
    'bag_body': tris(bag_body), 'bag_trim': tris(bag_trim), 'bag_handle': tris(bag_handle), 'bag_metal': tris(bag_metal, 50),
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
