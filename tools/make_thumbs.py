"""Tạo ảnh thu nhỏ 520px cho trang danh sách: static/media/... -> static/thumbs/...
Mỗi ảnh có thêm ba bản AVIF, nhẹ bằng nửa JPEG: trang dùng các bản này, trình duyệt cũ dùng JPEG.
  a.jpg.avif     520px, thẻ sản phẩm
  a.jpg.lg.avif  cỡ gốc (tối đa 1200px), ảnh lớn trang sản phẩm và ảnh trong mô tả, bài viết
  a.jpg.xs.avif  216px, hàng ảnh nhỏ và hàng "Cùng dòng sản phẩm"

macOS: dùng `sips` có sẵn. Máy khác: cài Pillow (pip install pillow) rồi chạy lại.
Bản AVIF cần lệnh swift của macOS (tools/jpeg.swift); máy không có thì bỏ qua, trang tự dùng JPEG.
Chạy:  python3 tools/make_thumbs.py
"""
import os
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "static", "media")
DST = os.path.join(ROOT, "static", "thumbs")
SIZE = 520
AVIF_SIZES = {".avif": SIZE, ".lg.avif": 1200, ".xs.avif": 216}   # 1200: bằng MAX_SIDE của tools/export_static.py
AVIF_QUALITY = 0.7   # so 24 ảnh thật: 28 KB thay cho 60 KB, phóng to vẫn giống ảnh gốc; 0.6 thì vân vải bắt đầu bị mịn

try:
    from PIL import Image  # type: ignore
except ImportError:
    Image = None
HAS_SIPS = shutil.which("sips") is not None


def one(rel):
    src, dst = os.path.join(SRC, rel), os.path.join(DST, rel)
    if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
        return True
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    try:
        if Image:
            with Image.open(src) as im:
                im.thumbnail((SIZE, SIZE))
                im.save(dst, optimize=True, quality=82)
        elif HAS_SIPS:
            subprocess.run(["sips", "-Z", str(SIZE), src, "--out", dst], check=True,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            return False
        # Ảnh nhỏ sẵn thì giữ bản gốc nếu bản thu nhỏ không nhẹ hơn
        if os.path.getsize(dst) >= os.path.getsize(src):
            shutil.copyfile(src, dst)
        return True
    except Exception:  # noqa: BLE001
        if os.path.exists(dst):
            os.remove(dst)
        return False


def avif(files):
    """Các bản AVIF cạnh ảnh thu nhỏ, làm từ ảnh gốc. Chỉ giữ bản nhẹ hơn ảnh mà nó thay (ảnh gốc với bản lớn, ảnh thu nhỏ
    với hai bản kia). Trả về số ảnh có đủ ba bản."""
    for ext, side in AVIF_SIZES.items():
        jobs = []
        for rel in files:
            src, small = os.path.join(SRC, rel), os.path.join(DST, rel)
            out = small + ext
            if os.path.exists(small) and not (os.path.exists(out) and os.path.getmtime(out) >= os.path.getmtime(src)):
                jobs.append((src, src if side > SIZE else small, out))
        if jobs and shutil.which("swift"):
            subprocess.run(["swift", os.path.join(ROOT, "tools", "jpeg.swift"), str(side), str(AVIF_QUALITY)], check=True,
                           input="\n".join(f"{src}\t{out}" for src, _, out in jobs), text=True, stdout=subprocess.DEVNULL)
            for _, replaced, out in jobs:
                if os.path.exists(out) and os.path.getsize(out) >= os.path.getsize(replaced):
                    os.remove(out)
    return sum(all(os.path.exists(os.path.join(DST, rel) + ext) for ext in AVIF_SIZES) for rel in files)


def main():
    if not Image and not HAS_SIPS:
        sys.exit("Cần Pillow (pip install pillow) hoặc lệnh sips của macOS.")
    files = [os.path.relpath(os.path.join(d, f), SRC) for d, _, fs in os.walk(SRC) for f in fs
             if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp", ".gif"))]
    with ThreadPoolExecutor(os.cpu_count() or 4) as ex:
        ok = sum(ex.map(one, files))
    print(f"ảnh thu nhỏ: {ok}/{len(files)}, có đủ bản AVIF: {avif(files)}")


if __name__ == "__main__":
    main()
