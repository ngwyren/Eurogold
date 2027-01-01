"""Tải ảnh gốc web đang dùng vào static/media/, rồi tạo ảnh thu nhỏ. Dùng khi vừa lấy mã về máy mới: ảnh không nằm trong Git.

Chạy:  python3 tools/fetch_images.py

Chỉ tải file mà data/catalog.json, posts.json, pages.json nhắc tới và máy chưa có (khoảng 170 MB, 1 phút). Không sửa
danh mục, sản phẩm: muốn lấy sản phẩm mới thì dùng tools/import_comvn.py. Muốn tải lại một ảnh thì xoá file đó trước.
"""
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor

import import_catalog
import import_comvn
import make_thumbs

DATA = os.path.join(import_comvn.ROOT, "data")
MEDIA = import_comvn.MEDIA
REF = re.compile(r'/static/media/([^"\'\\\s<>)]+\.\w+)')


def needed():
    """Đường dẫn (tính từ static/media/) của mọi ảnh và catalogue PDF mà dữ liệu nhắc tới."""
    out = set()
    for name in ("catalog.json", "posts.json", "pages.json"):
        with open(os.path.join(DATA, name), encoding="utf-8") as f:
            out.update(REF.findall(f.read()))
    return sorted(out)


def source(rel):
    """comvn/2024/10/a.jpg -> ảnh trên eurogold.com.vn; 2024/10/a.jpg -> ảnh trên eurogold.vn."""
    if rel.startswith(import_comvn.LOCAL):
        return import_comvn.UPLOADS + rel[len(import_comvn.LOCAL):]
    return import_catalog.UPLOADS + rel


def fetch(rel):
    """Tải một file. Trả về None nếu xong, hoặc lý do lỗi."""
    dest = os.path.join(MEDIA, rel)
    try:
        data = import_comvn.get(source(rel))
        if data.lstrip()[:1] == b"<":      # trang báo lỗi HTML trả về với mã 200
            raise ValueError("nhận được trang HTML, không phải ảnh")
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest + ".part", "wb") as f:
            f.write(data)
        os.replace(dest + ".part", dest)
    except Exception as e:  # noqa: BLE001
        return f"{source(rel)}: {e}"
    return None


def main():
    files = needed()
    todo = [rel for rel in files if not os.path.exists(os.path.join(MEDIA, rel))]
    print(f"ảnh cần tải: {len(todo)} / {len(files)}", flush=True)
    with ThreadPoolExecutor(6) as ex:
        failed = [e for e in ex.map(fetch, todo) if e]
    make_thumbs.main()
    if failed:
        sys.exit("\n".join([f"Không tải được {len(failed)} file, chạy lại để thử tiếp:"] + failed))


if __name__ == "__main__":
    main()
