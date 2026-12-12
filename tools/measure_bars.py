"""Tìm ảnh sản phẩm có viền xám sẵn trong ảnh (letterbox) để trang web phóng ảnh vừa đủ cho viền ra khỏi khung.

Ghi kết quả vào data/img_bars.json: { "/static/media/...jpg": [trên, phải, dưới, trái] } theo tỉ lệ 0–1.
Viền xám/màu: luôn ghi. Viền trắng: chỉ ghi khi phần ảnh ngay bên trong viền KHÔNG trắng (ảnh chụp có nền
xám/tường bị bọc khung trắng, nhìn như một khung trắng trong thẻ). Ảnh sản phẩm nền trắng thì giữ nguyên,
để món hàng không bị phóng sát mép. Bỏ qua ảnh có mảng đồng màu quá lớn (đó là nền ảnh, không phải viền).

macOS: dùng `sips` có sẵn, không cần cài thêm. Chạy lại khi thêm ảnh mới:
    python3 tools/measure_bars.py
"""
import json
import os
import sqlite3
import struct
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "img_bars.json")
TOL = 24          # chênh lệch màu tối đa trong một hàng để coi là "đồng màu"
MAX_BAR = 0.12    # viền mỗi cạnh tối đa 12% chiều ảnh; lớn hơn là nền ảnh, không phải viền
WHITE = 240       # sáng hơn mức này coi như trắng
INNER_WHITE = .35 # viền trắng chỉ tính là khung khi hàng ảnh ngay bên trong có ít hơn 35% điểm trắng


def load(path, tmp):
    subprocess.run(["sips", "-s", "format", "bmp", path, "--out", tmp], capture_output=True, check=True)
    b = open(tmp, "rb").read()
    off = struct.unpack_from("<I", b, 10)[0]
    w, h = struct.unpack_from("<ii", b, 18)
    bp = struct.unpack_from("<H", b, 28)[0] // 8
    bottom_up, h = h > 0, abs(h)
    row = (w * bp + 3) & ~3

    def px(x, y):
        i = off + ((h - 1 - y) if bottom_up else y) * row + x * bp
        return b[i + 2], b[i + 1], b[i]
    return w, h, px


def flat(vals):
    a = vals[0]
    if max(abs(a[0] - v[0]) + abs(a[1] - v[1]) + abs(a[2] - v[2]) for v in vals) >= TOL:
        return None
    return a


def has_alpha(path):
    out = subprocess.run(["sips", "-g", "hasAlpha", path], capture_output=True, text=True).stdout
    return "hasAlpha: yes" in out


def bars(path):
    # Ảnh PNG trong suốt: phần trong suốt hiện nền trắng của thẻ, không phải viền
    if path.lower().endswith(".png") and has_alpha(path):
        return None
    with tempfile.NamedTemporaryFile(suffix=".bmp") as t:
        w, h, px = load(path, t.name)

    def run(n, line):
        k, color = 0, None
        while k < n // 3:
            c = flat(line(k))
            if not c:
                break
            color, k = c, k + 1
        return k, color

    top, ct = run(h, lambda k: [px(x, k) for x in range(0, w, 3)])
    bot, cb = run(h, lambda k: [px(x, h - 1 - k) for x in range(0, w, 3)])
    lef, cl = run(w, lambda k: [px(k, y) for y in range(0, h, 3)])
    rig, cr = run(w, lambda k: [px(w - 1 - k, y) for y in range(0, h, 3)])

    def white_share(vals):
        return sum(1 for v in vals if min(v) >= WHITE) / len(vals)

    def keep(n, size, color, inner):
        if not n or n / size > MAX_BAR:
            return 0
        if min(color) < WHITE:
            return n
        # Viền trắng: là khung nếu bên trong là ảnh chụp (ít điểm trắng), không phải nền trắng của ảnh sản phẩm
        return n if white_share(inner(min(n + 2, size - 1))) < INNER_WHITE else 0
    t = keep(top, h, ct, lambda k: [px(x, k) for x in range(0, w, 3)])
    b = keep(bot, h, cb, lambda k: [px(x, h - 1 - k) for x in range(0, w, 3)])
    l = keep(lef, w, cl, lambda k: [px(k, y) for y in range(0, h, 3)])
    r = keep(rig, w, cr, lambda k: [px(w - 1 - k, y) for y in range(0, h, 3)])
    # Ảnh vuông có viền trên/dưới (hoặc trái/phải) không cân xứng vẫn xử lý được, miễn là ≥ 2px
    res = [round(t / h, 4), round(r / w, 4), round(b / h, 4), round(l / w, 4)]
    return res if max(t, b, l, r) >= 2 else None


def local(src):
    rel = src[len("/static/media/"):]
    th = os.path.join(ROOT, "static", "thumbs", rel)
    return th if os.path.exists(th) else os.path.join(ROOT, "static", "media", rel)


def main():
    db = sqlite3.connect(os.path.join(ROOT, "instance", "store.db"))
    srcs = set()
    for (imgs,) in db.execute("select images from products"):
        for im in json.loads(imgs or "[]"):
            if im.get("src", "").startswith("/static/media/"):
                srcs.add(im["src"])
    srcs = sorted(s for s in srcs if os.path.exists(local(s)))

    def one(s):
        try:
            return s, bars(local(s))
        except Exception:
            return s, None
    with ThreadPoolExecutor(8) as ex:
        found = {s: r for s, r in ex.map(one, srcs) if r}
    json.dump(found, open(OUT, "w"), indent=0)
    print(f"Đã đo {len(srcs)} ảnh, {len(found)} ảnh có viền -> {os.path.relpath(OUT, ROOT)}")


if __name__ == "__main__":
    main()
