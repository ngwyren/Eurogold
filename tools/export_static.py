"""Xuất bản xem thử tĩnh của web cho GitHub Pages: mọi trang thành file HTML, kèm CSS, JS, font, ảnh đã nén.

Chạy:
    .venv/bin/python tools/export_static.py Eurogold-pages \\
        --base /Eurogold --site https://ngwyren.github.io/Eurogold

Bản tĩnh không có máy chủ (cấu hình STATIC_SITE trong store/config.py), nên:
  - không có giỏ hàng, đặt hàng, tra cứu đơn, quản trị: khách gọi hotline để đặt;
  - tìm kiếm đọc search.json và lọc ngay trên trình duyệt (assets/js/features/search.js);
  - mỗi ngôn ngữ (store/i18n.py) là một bộ trang riêng dưới /en, /zh, /ko, /ja, có search.json riêng;
  - không đổi được thứ tự sắp xếp; trang 2 trở đi của danh sách là file "<đường dẫn>-trang-2";
  - không đưa catalogue PDF lên (quá nặng).
Trang "/sp/abc" lưu thành "sp/abc.html": GitHub Pages tự tìm file .html khi link không có đuôi.
Trang nằm trong thư mục con ngwyren.github.io/<tên kho>/, nên mọi đường dẫn bắt đầu bằng "/" được thêm --base.
Ảnh: chỉ chép ảnh trang có dùng, đổi sang JPEG nền trắng và thu nhỏ ảnh lớn (tools/jpeg.swift, cần macOS).
Chỉ đọc dữ liệu (instance/store.db), không ghi gì. Thư mục ra được làm mới, trừ .git (kho GitHub Pages).
"""
import argparse
import json
import os
import posixpath
import re
import shutil
import subprocess
import sys
import unicodedata
from urllib.parse import unquote, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from store import create_app, catalog, i18n  # noqa: E402
from store.format import vnd  # noqa: E402

# Phần web cần máy chủ, hoặc chỉ là đường chuyển hướng từ web cũ: không xuất
SKIP = ("/gio-hang", "/thanh-toan", "/tra-cuu-don", "/don-hang", "/quan-tri", "/api/", "/static/", "/category/",
        "/pc/", "/.well-known", "/sitemap.xml", "/robots.txt", "/speculation-rules.json", "/favicon.ico", "/search.json")
PAGED = re.compile(r"^(/.+)-trang-(\d+)$")          # trang 2 trở đi, xem page_href trong templates/macros.html
HREF = re.compile(r'\shref="(/[^"#]*)')
# Chú thích đứng riêng dòng trong file JS (Three.js gốc có gần nửa là tài liệu): bản đưa lên link bỏ đi, giữ dòng giấy phép
JS_NOTE = re.compile(r"^[ \t]*/\*(?:(?!\*/).)*\*/[ \t]*\n|^[ \t]*//[^\n]*\n", re.S | re.M)
STATIC_REF = re.compile(r'/static/[^"\'\s)?#]+')
# import … from './x.js', import('./x.js'): chỉ đường dẫn tương đối (Three.js đã đổi 'three' thành đường dẫn file)
JS_IMPORT = re.compile(r'''(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.{1,2}/[^'"]+)['"]''')
IMAGE = (".jpg", ".jpeg", ".png")
MAX_SIDE = 1200      # cạnh dài tối đa của ảnh lớn (trang sản phẩm, phóng to)
QUALITY = 80         # chất lượng JPEG khi nén lại


def rebase(text, base):
    """Thêm base vào mọi đường dẫn tuyệt đối trong thuộc tính HTML (="/...") và trong url(/...) của CSS."""
    skip = re.escape(base.lstrip("/"))
    text = re.sub(r'(=\s*["\'])/(?!/)(?!%s["\'/])' % skip, lambda m: m.group(1) + base + "/", text)
    # srcset có nhiều đường dẫn, cách nhau bằng dấu phẩy: dòng trên chỉ thêm base cho cái đầu (21/12: ảnh 1600w trong
    # danh mục bị lỗi trên điện thoại màn nét)
    text = re.sub(r'srcset="([^"]*)"', lambda m: 'srcset="' + re.sub(r'(,\s*)/(?!/)(?!%s/)' % skip, lambda n: n.group(1) + base + "/", m.group(1)) + '"', text)
    return re.sub(r'url\((["\']?)/(?!/)', lambda m: "url(" + m.group(1) + base + "/", text)


LANG_PREFIX = re.compile(r"^/(%s)(?=/|$)" % "|".join(i18n.OTHERS))


def bare(path):
    """Đường dẫn bỏ tiền tố ngôn ngữ: "/en/gio-hang" → "/gio-hang"."""
    return LANG_PREFIX.sub("", path) or "/"


def js_fold(text):
    """Chuẩn hoá chữ giống hàm fold() trong assets/js/features/search.js, để từ khoá gõ vào khớp được."""
    text = unicodedata.normalize("NFD", (text or "").replace("đ", "d").replace("Đ", "d"))
    return re.sub(r"\s+", " ", re.sub("[\u0300-\u036f]", "", text).lower()).strip()


def slim_js(text):
    """Bỏ chú thích đứng riêng dòng trong JS cho nhẹ phần khách tải; giữ chú thích bản quyền, không đụng tới mã."""
    return JS_NOTE.sub(lambda m: m.group(0) if re.search(r"@license|@preserve|copyright", m.group(0), re.I) else "", text)


def out_file(path):
    return "index.html" if path == "/" else path.strip("/") + ".html"


def crawl(client, base):
    """Đi theo mọi link nội bộ từ trang chủ. Trả về {đường dẫn: html}, các link hỏng và link có ?query."""
    pages, broken, queries = {}, [], set()
    seeds = ["/", "/tim-kiem"] + [f"/{code}/tim-kiem" for code in i18n.OTHERS]   # trang tìm kiếm không có link nào dẫn tới
    todo, seen = list(seeds), set(seeds)
    while todo:
        path = todo.pop()
        m = PAGED.match(path)
        r = client.get(f"{m.group(1)}?trang={m.group(2)}" if m else path)
        if r.status_code in (301, 302, 307, 308):
            loc = urlsplit(r.headers["Location"]).path
            pages[path] = (f'<!DOCTYPE html><meta charset="utf-8"><meta name="robots" content="noindex">'
                           f'<meta http-equiv="refresh" content="0;url={base}{loc}"><link rel="canonical" href="{base}{loc}">')
            if loc not in seen:
                seen.add(loc)
                todo.append(loc)
            continue
        if r.status_code != 200:
            broken.append((path, r.status_code))
            continue
        html = r.get_data(as_text=True)
        pages[path] = html
        for link in HREF.findall(html):
            p, _, q = link.partition("?")
            if bare(p).startswith(SKIP):
                continue
            if q:
                queries.add(link)
            if p in seen:
                continue
            seen.add(p)
            todo.append(p)
    return pages, broken, queries


def search_index(app, prefix=""):
    """Danh sách sản phẩm cho tìm kiếm trên trình duyệt, theo thứ tự "nổi bật" như trang /tim-kiem.
    Khoá viết tắt cho nhẹ; ý nghĩa ghi ở assets/js/features/search.js. Đường dẫn chưa có base."""
    fill = app.jinja_env.globals["fill"]
    items, _ = catalog.list_products(sort="noi-bat", per_page=100_000)
    out = []
    for p in items:
        at = p["name"].lower().find(p["code"].lower()) if p["code"] else -1
        code = p["code"] if p["code"] and (at < 0 or at + len(p["code"]) > 40) else ""   # như macro card
        it = {"n": p["name"], "u": prefix + "/sp/" + p["slug"], "s": p["search"]}
        if prefix:                      # ngôn ngữ khác: tìm được theo tên đã dịch, vẫn tìm được theo mã và tên tiếng Việt
            it["s"] = js_fold(p["name"]) + " " + p["search"]
        if p["image"]:
            it["i"] = catalog.thumb(p["image"])
            if catalog.avif(p["image"]) == it["i"] + ".avif" and catalog.avif(p["image"], "xs") == it["i"] + ".xs.avif":
                it["a"] = 1           # có bản AVIF cạnh ảnh JPEG: trình duyệt tự ghép tên
            if fill(p["image"]):
                it["f"] = fill(p["image"])
        if p["price"]:
            it["p"] = vnd(p["price"])
            if p["discount"]:
                it.update(r=vnd(p["regular_price"]), d=p["discount"])
            if p["type"] == "variable":
                it["v"] = 1
        if code:
            it["c"] = code
        if p.get("fam_n", 1) > 1:
            it["m"] = p["fam_n"]
        out.append(it)
    return out


def jpeg_name(ref):
    """Tên file JPEG cho một ảnh: "a.png" -> "a.jpg"; nếu đã có "a.jpg" khác thì "a-png.jpg"."""
    stem, ext = os.path.splitext(ref)
    if ext.lower() in (".jpg", ".jpeg"):
        return ref
    new = stem + ".jpg"
    return stem + "-png.jpg" if os.path.exists(os.path.join(ROOT, unquote(new).lstrip("/"))) else new


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("out", help="thư mục ra (kho GitHub Pages)")
    ap.add_argument("--base", required=True, help='thư mục con trên GitHub Pages, ví dụ "/Eurogold"')
    ap.add_argument("--site", required=True, help="địa chỉ đầy đủ của trang, cho canonical và dữ liệu cấu trúc")
    a = ap.parse_args()
    base, out = "/" + a.base.strip("/"), os.path.abspath(a.out)
    # Thư mục ra bị xoá sạch (trừ .git) trước khi ghi: không bao giờ là mã nguồn. Trong thư mục mã chỉ cho phép một
    # thư mục con ngay cấp đầu có kho git riêng (Eurogold-pages, nhánh gh-pages, đã ghi trong .gitignore).
    inside = out == ROOT or out.startswith(os.path.join(ROOT, ""))
    if inside and not (os.path.dirname(out) == ROOT and os.path.isdir(os.path.join(out, ".git"))):
        sys.exit("Thư mục ra phải nằm ngoài mã nguồn web, hoặc là thư mục con có kho git riêng (như Eurogold-pages).")
    if os.path.isdir(out) and set(os.listdir(out)) - {".git", ".DS_Store"} and \
            not os.path.isfile(os.path.join(out, "search.json")):
        sys.exit("Thư mục ra đã có file khác: chỉ làm mới thư mục rỗng hoặc bản xuất trước đó (có search.json).")

    app = create_app({"STATIC_SITE": True, "STATIC_BASE": base, "SITE_URL": a.site.rstrip("/")})
    client = app.test_client()
    pages, broken, queries = crawl(client, base)
    not_found = client.get("/sp/trang-khong-co-that")
    assert not_found.status_code == 404, not_found.status_code
    pages["/404"] = not_found.get_data(as_text=True)
    with app.test_request_context():
        index = search_index(app)
    # Mỗi ngôn ngữ một file tìm kiếm riêng (/en/search.json…): tên sản phẩm và link theo ngôn ngữ đó
    lang_index = {}
    for code in i18n.OTHERS:
        with app.test_request_context(f"/{code}/"):
            i18n.g.lang = code
            lang_index[code] = search_index(app, "/" + code)

    # File tĩnh trang có dùng: CSS (kèm font trong CSS), JS, ảnh; thêm ảnh của search.json
    refs = {r for html in pages.values() for r in STATIC_REF.findall(html)}
    refs.update(it["i"] for it in index if "i" in it)
    refs.update(it["i"] + ext for it in index if "a" in it for ext in (".avif", ".xs.avif"))
    css = {}
    for ref in sorted(r for r in refs if r.endswith(".css")):
        with open(os.path.join(ROOT, ref.lstrip("/")), encoding="utf-8") as f:
            css[ref] = f.read()
        refs.update(STATIC_REF.findall(css[ref]))
    # Mô-đun JS (gian bếp 3D, Three.js) nạp thêm file khác bằng import tương đối: lần theo để chép kèm
    todo = [r for r in refs if r.endswith(".js")]
    while todo:
        path = os.path.join(ROOT, unquote(todo.pop()).lstrip("/"))
        if not os.path.isfile(path):
            continue
        ref = "/" + os.path.relpath(path, ROOT).replace(os.sep, "/")
        with open(path, encoding="utf-8") as f:
            for spec in JS_IMPORT.findall(f.read()):
                dep = posixpath.normpath(posixpath.join(posixpath.dirname(ref), spec))
                if dep not in refs:
                    refs.add(dep)
                    todo.append(dep)
    missing = sorted(r for r in refs if not os.path.isfile(os.path.join(ROOT, unquote(r).lstrip("/"))))
    refs -= set(missing) | set(css)
    # Ảnh nào cũng thành JPEG (nhẹ hơn PNG nhiều lần), trừ ảnh thu nhỏ vốn đã là JPEG thì chép nguyên
    images = {r for r in refs if r.lower().endswith(IMAGE)
              and not (r.startswith("/static/thumbs/") and r.lower().endswith((".jpg", ".jpeg")))}
    rename = {r: jpeg_name(r) for r in images}
    renamed = lambda text: STATIC_REF.sub(lambda m: rename.get(m.group(0), m.group(0)), text)  # noqa: E731

    # Làm mới thư mục ra, giữ .git
    os.makedirs(out, exist_ok=True)
    for name in os.listdir(out):
        if name != ".git":
            p = os.path.join(out, name)
            shutil.rmtree(p) if os.path.isdir(p) and not os.path.islink(p) else os.remove(p)

    # "/tin-tuc" vừa là trang vừa là thư mục của "/tin-tuc/<bài>": ghi thêm tin-tuc/index.html, vì gặp thư mục
    # trùng tên, GitHub Pages có thể chuyển sang "/tin-tuc/" thay vì mở tin-tuc.html
    dirs = {os.path.dirname(out_file(p)) for p in pages}
    for path, html in pages.items():
        html = rebase(renamed(html), base)
        write(os.path.join(out, "404.html" if path == "/404" else out_file(path)), html)
        if path.strip("/") in dirs:
            write(os.path.join(out, path.strip("/"), "index.html"), html)
    for ref, text in css.items():
        write(os.path.join(out, ref.lstrip("/")), rebase(renamed(text), base))
    for name, items in [("search.json", index)] + [(f"{code}/search.json", lang_index[code]) for code in i18n.OTHERS]:
        for it in items:
            it["u"] = base + it["u"]
            if "i" in it:
                it["i"] = base + rename.get(it["i"], it["i"])
        write(os.path.join(out, name), json.dumps(items, ensure_ascii=False, separators=(",", ":")))

    for ref in refs - images:
        rel = unquote(ref).lstrip("/")
        os.makedirs(os.path.dirname(os.path.join(out, rel)), exist_ok=True)
        if rel.endswith(".js"):
            with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
                write(os.path.join(out, rel), slim_js(f.read()))
        else:
            shutil.copyfile(os.path.join(ROOT, rel), os.path.join(out, rel))
    jobs = [(os.path.join(ROOT, unquote(r).lstrip("/")), os.path.join(out, unquote(rename[r]).lstrip("/")))
            for r in sorted(images)]
    run = subprocess.run(["swift", os.path.join(ROOT, "tools", "jpeg.swift"), str(MAX_SIDE), str(QUALITY / 100)],
                         input="\n".join(f"{s}\t{d}" for s, d in jobs), text=True, capture_output=True)
    failed = set(run.stdout.split("\n")) - {""}
    if run.returncode:
        sys.exit("Không đổi được ảnh sang JPEG:\n" + run.stderr[-2000:])
    for src, dst in jobs:
        # Ảnh JPEG nén lại mà không nhẹ hơn: giữ ảnh gốc
        if src in failed or (src.lower().endswith((".jpg", ".jpeg")) and os.path.getsize(dst) >= os.path.getsize(src)):
            shutil.copyfile(src, dst)
    open(os.path.join(out, ".nojekyll"), "w").close()   # GitHub Pages: chép nguyên, không chạy Jekyll

    size = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(out) if ".git" not in d for f in fs)
    print(f"{len(pages)} trang, {len(index)} sản phẩm trong search.json, {len(refs)} file tĩnh "
          f"({len(images)} ảnh đổi sang JPEG), tổng {size / 1048576:.0f} MB -> {out}")
    for path, code in broken:
        print(f"  Link hỏng: {path} (HTTP {code})")
    for r in missing:
        print(f"  Thiếu file: {r}")
    for f in sorted(failed):
        print(f"  Không đổi được sang JPEG (chép nguyên): {f}")
    for q in sorted(queries):
        print(f"  Link có ?query (bản tĩnh bỏ qua phần sau dấu ?): {q}")


if __name__ == "__main__":
    main()
