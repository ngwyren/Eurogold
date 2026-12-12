"""Tạo ảnh thu nhỏ 520px cho trang danh sách: static/media/... -> static/thumbs/...

macOS: dùng `sips` có sẵn. Máy khác: cài Pillow (pip install pillow) rồi chạy lại.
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


def main():
    if not Image and not HAS_SIPS:
        sys.exit("Cần Pillow (pip install pillow) hoặc lệnh sips của macOS.")
    files = [os.path.relpath(os.path.join(d, f), SRC) for d, _, fs in os.walk(SRC) for f in fs
             if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp", ".gif"))]
    with ThreadPoolExecutor(os.cpu_count() or 4) as ex:
        ok = sum(ex.map(one, files))
    print(f"ảnh thu nhỏ: {ok}/{len(files)}")


if __name__ == "__main__":
    main()
