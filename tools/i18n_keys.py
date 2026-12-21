#!/usr/bin/env python3
"""Liệt kê chuỗi giao diện cần dịch và so với data/i18n/ui.json.

Chuỗi được tìm trong: templates (trừ quản trị)  _("…"),  store/**.py  tr("…") và N_("…"),  assets/js  EG.t("…").
Chạy:  python tools/i18n_keys.py            in chuỗi thiếu bản dịch và chuỗi thừa trong ui.json
       python tools/i18n_keys.py --json     in toàn bộ chuỗi đang dùng dạng JSON (gửi đi dịch)
Kiểm thử tests/test_i18n.py dùng keys() và missing() ở đây: thiếu bản dịch là kiểm thử báo lỗi.
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ["en", "zh", "ko", "ja"]
# Chuỗi dịch lúc chạy bằng _(biến), không nằm trong mã dưới dạng chữ: tên thành phố và loại chi nhánh (store/shopinfo.py)
EXTRA = ["Hà Nội", "TP. Hồ Chí Minh", "Văn phòng giao dịch"]
STRING = r'\(\s*(?:"((?:[^"\\]|\\.)*)"|\'((?:[^\'\\]|\\.)*)\')'
SOURCES = [
    ("templates/**/*.html", re.compile(r"\b_" + STRING), lambda f: "/admin/" not in f),
    ("store/**/*.py", re.compile(r"\b(?:tr|N_)" + STRING), lambda f: not f.endswith(("admin.py", "i18n.py"))),
    ("assets/js/**/*.js", re.compile(r"\bEG\.t" + STRING), lambda f: "/admin" not in f),
]


def keys():
    """Mọi chuỗi đang dùng → danh sách file dùng nó."""
    found = {k: ["(chi nhánh)"] for k in EXTRA}
    for pattern, regex, keep in SOURCES:
        for path in sorted(glob.glob(os.path.join(ROOT, pattern), recursive=True)):
            if not keep(path):
                continue
            with open(path, encoding="utf-8") as f:
                text = f.read()
            for m in regex.finditer(text):
                raw = m.group(1) if m.group(1) is not None else m.group(2)
                key = raw.replace('\\"', '"').replace("\\'", "'").replace("\\\\", "\\")
                found.setdefault(key, []).append(os.path.relpath(path, ROOT))
    return found


def catalog():
    with open(os.path.join(ROOT, "data", "i18n", "ui.json"), encoding="utf-8") as f:
        return json.load(f)


def missing(used=None, ui=None):
    """[(chuỗi, ngôn ngữ thiếu)]"""
    used, ui = used or keys(), ui if ui is not None else catalog()
    out = []
    for k in used:
        lack = [code for code in LANGS if not ui.get(k, {}).get(code)]
        if lack:
            out.append((k, lack))
    return out


if __name__ == "__main__":
    used = keys()
    if "--json" in sys.argv:
        print(json.dumps({k: sorted(set(v)) for k, v in used.items()}, ensure_ascii=False, indent=1))
        sys.exit()
    try:
        ui = catalog()
    except FileNotFoundError:
        ui = {}
    lack = missing(used, ui)
    for k, codes in lack:
        print(f"THIẾU {','.join(codes)}: {k}")
    for k in ui:
        if k not in used:
            print(f"THỪA (không còn dùng): {k}")
    print(f"{len(used)} chuỗi đang dùng, {len(lack)} chuỗi thiếu bản dịch.")
