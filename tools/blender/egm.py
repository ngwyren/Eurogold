"""Xuất lưới Blender ra file "EGM2" cho assets/js/kitchen3d.js (hàm models). Dùng chung cho wardrobe.py và kitchen.py.

File: "EGM2", độ dài đầu JSON (uint32), đầu JSON, rồi vị trí Int16 / pháp tuyến Int8 / chỉ số Uint16 của từng món. Vị trí và
chỉ số ghi độ lệch so với đỉnh / chỉ số liền trước (tràn số thì quay vòng 16 bit): nén gzip nhỏ hơn hẳn, không mất gì."""
import array, bmesh, json, math, os, struct
from mathutils import Vector as V


def B(p): return (p[0], -p[2], p[1])                 # three.js -> Blender
def T(p): return (p[0], p[2], -p[1])                 # Blender -> three.js


def tris(o, sharp=None, mat=None, weighted=False):
    """Tam giác của o (toạ độ three.js); sharp: góc (độ) tách cạnh cứng; mat: chỉ lấy mặt có vật liệu này;
    weighted: pháp tuyến theo diện tích mặt (mặt phẳng lớn giữ phẳng, chỉ nấc vát cong: như modifier Weighted Normal)."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    bm.transform(o.matrix_world)
    if mat is not None:
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != mat], context='FACES')
    if sharp:
        bmesh.ops.split_edges(bm, edges=[e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > math.radians(sharp)])
    area = {}
    if weighted:                                                        # tính trên mặt bốn cạnh: chia tam giác rồi mới tính thì lệch sang một bên, hiện vệt bóng chéo
        bm.normal_update()
        for v in bm.verts:
            n = V((0, 0, 0))
            for f in v.link_faces: n += f.normal * f.calc_area()
            if n.length > 1e-12: area[v] = n.normalized()
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    bm.verts.index_update()
    P = [T(v.co) for v in bm.verts]
    lay = bm.verts.layers.float_vector.get('nrm')                       # pháp tuyến của lưới dày (retopo); miếng may đắp: của chính nó
    def nor(v):
        if lay and v[lay].length > 0.5: return v[lay]
        return area.get(v, v.normal)
    N = [T(nor(v)) for v in bm.verts]
    I = [v.index for f in bm.faces for v in f.verts]
    bm.free()
    return P, N, I


def delta(v, k):
    """Độ lệch của từng số so với số đứng trước nó k chỗ, quay vòng trong 16 bit."""
    return array.array('H', [(v[i] - (v[i - k] if i >= k else 0)) & 65535 for i in range(len(v))]).tobytes()


def write(out, parts, step=1, nstep=1):
    """step, nstep: làm tròn vị trí / pháp tuyến theo bậc này cho file nén nhỏ hơn (món 35 cm, step 32: sai 0,1 mm)."""
    rq = lambda v, k, m: max(-m, min(m, round(v / k) * k))
    head, blocks, off = {'parts': {}}, [], 0
    for name, (P, N, I) in parts.items():
        assert len(P) < 65536, name
        lo = [min(p[a] for p in P) for a in range(3)]; hi = [max(p[a] for p in P) for a in range(3)]
        q = delta([rq(((p[a] - lo[a]) / ((hi[a] - lo[a]) or 1)) * 65534 - 32767, step, 32767) for p in P for a in range(3)], 3)
        n = b''.join(struct.pack('<4b', *[rq(c * 127, nstep, 127) for c in nn], 0) for nn in N)
        ix = delta(I, 1)
        ent = {'v': len(P), 'i': len(I), 'min': [round(c, 6) for c in lo], 'max': [round(c, 6) for c in hi]}
        for key, data in (('pos', q), ('nor', n), ('idx', ix)):
            data += b'\0' * (-len(data) % 4)
            ent[key] = off; blocks.append(data); off += len(data)
        head['parts'][name] = ent
    size = len(json.dumps(head, separators=(',', ':'))) + 96            # chừa chỗ: số offset dài thêm khi cộng base
    size += -(8 + size) % 4
    base = 8 + size
    for e in head['parts'].values():
        for key in ('pos', 'nor', 'idx'): e[key] += base
    hj = json.dumps(head, separators=(',', ':')).encode()
    assert len(hj) <= size
    hj += b' ' * (size - len(hj))
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, 'wb') as f:
        f.write(b'EGM2' + struct.pack('<I', len(hj)) + hj + b''.join(blocks))
    print('ghi', out, os.path.getsize(out), 'byte;', {k: v['i'] // 3 for k, v in head['parts'].items()}, 'tam giác')
