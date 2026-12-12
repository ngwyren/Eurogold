"""Lấy sản phẩm và danh mục từ eurogold.com.vn, web chính thức của Eurogold (khách chọn ngày 12/12/2026).

Web đó không ghi giá: mọi sản phẩm nạp vào có giá 0 và web hiện "Liên hệ báo giá". Chủ shop nhập giá ở /quan-tri.

Chạy:  python3 tools/import_comvn.py [--skip-images]
       .venv/bin/flask --app app seed --reset           (nạp vào cơ sở dữ liệu)

Kết quả:
  data/raw/comvn/          trang gốc đã tải; chạy lại dùng bản đã tải, xoá thư mục này để tải mới
  static/media/comvn/...   ảnh, giữ cấu trúc thư mục uploads của web đó
  data/catalog.json        danh mục theo menu "Sản phẩm" của web đó, sản phẩm theo từng trang danh mục;
                           "aliases": đường dẫn sản phẩm bị đăng trùng → đường dẫn bản giữ lại (chuyển hướng 301)
"""
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw", "comvn")
MEDIA = os.path.join(ROOT, "static", "media")
SITE = "https://eurogold.com.vn"
UPLOADS = SITE + "/wp-content/uploads/"
LOCAL = "comvn/"                      # ảnh của web này nằm riêng ở static/media/comvn/, không lẫn ảnh eurogold.vn
UA = "Mozilla/5.0 (catalog-sync)"
FEATURED = "san-pham-ban-chay"        # mục "Sản phẩm bán chạy" của web đó: đánh dấu nổi bật, không thành danh mục
CAT_ID0 = 200001                      # id danh mục: 200001 trở đi, theo thứ tự menu


def get(url, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(urllib.parse.quote(url, safe=":/%?=&"), headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404 or i == tries - 1:
                raise
        except Exception:  # noqa: BLE001
            if i == tries - 1:
                raise
        time.sleep(1.5 * (i + 1))


def page(path):
    """HTML của một trang (đường dẫn sau tên miền), giữ bản tải ở data/raw/comvn."""
    name = re.sub(r"[^a-z0-9-]+", "_", path.strip("/").lower()) or "home"
    cache = os.path.join(RAW, name + ".html")
    if os.path.exists(cache):
        return open(cache, encoding="utf-8").read()
    s = get(SITE + "/" + path.strip("/")).decode("utf-8")
    with open(cache, "w", encoding="utf-8") as f:
        f.write(s)
    return s


def text(h):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h or ""))).strip()


def inner(s, start):
    """Phần bên trong thẻ <div> mở tại vị trí start (đếm thẻ div lồng nhau)."""
    open_end = s.index(">", start) + 1
    depth, i = 1, open_end
    for m in re.finditer(r"<div\b|</div>", s[open_end:]):
        depth += 1 if m.group(0) == "<div" else -1
        if depth == 0:
            return s[open_end:open_end + m.start()]
    return s[open_end:]


def slug_of(url):
    return url.replace(SITE, "").strip("/").split("?")[0]


# ───── Danh mục: menu "Sản phẩm" ─────
def menu():
    """[(slug, tên, slug nhóm cha hoặc None)] theo thứ tự menu."""
    s = page("/")
    i = s.index('<ul id="menu-menu-chinh"')
    m = s[i:s.index("</nav>", i)]
    out, depth, inside = [], 0, False
    parents = {}
    for tok in re.finditer(r'<ul[^>]*>|</ul>|<a[^>]*href="([^"]*)"[^>]*>(.*?)</a>', m, re.S):
        t = tok.group(0)
        if t.startswith("<ul"):
            depth += 1
        elif t == "</ul>":
            depth -= 1
            if depth < 2:
                inside = False
        else:
            name = text(tok.group(2))
            if depth == 1:
                inside = name.lower() == "sản phẩm"
            elif inside:
                slug = slug_of(tok.group(1))
                parents[depth] = slug
                out.append((slug, name, parents.get(depth - 1) if depth > 2 else None))
    return out


def listing(slug):
    """Slug sản phẩm của một trang danh mục, qua mọi trang phân trang, theo thứ tự trên web."""
    out, n, last = [], 1, 1
    while n <= last:
        s = page(f"/{slug}" + (f"/page/{n}" if n > 1 else ""))
        last = max([last] + [int(x) for x in re.findall(rf'{re.escape(SITE)}/{re.escape(slug)}/page/(\d+)', s)])
        i = s.find('class="catListProducts')
        if i < 0:
            break
        end = min(j for j in (s.find('class="sidebar', i), s.find("wp-pagenavi", i), s.find("<footer", i), len(s)) if j > 0)
        for href in re.findall(r'<div class="Box1Image[^"]*">\s*<a\b[^>]*href="([^"]+)"', s[i:end]):
            p = slug_of(href)
            if p not in out:
                out.append(p)
        n += 1
    return out


# ───── Sản phẩm ─────
KEEP = {"EUROGOLD": "Eurogold", "LUMIERE": "Lumiere", "EMA": "EMA", "NEW": "mới"}
TYPOS = {"NA DẸT": "NAN DẸT", "GIẢM CHÂN": "GIẢM CHẤN"}      # lỗi gõ trong tên trên web đó


def nice_name(name):
    """Tên viết hoa toàn bộ trên web đó → chữ thường, viết hoa chữ đầu; giữ nguyên mã sản phẩm (có chữ số)."""
    name = re.sub(r"\s+", " ", name).strip()
    for a, b in TYPOS.items():
        name = name.replace(a, b)
    name = re.sub(r"\s+EUROGOLD$", "", name, flags=re.I)      # tên hãng ở cuối tên: thừa, web đã là của Eurogold
    letters = [c for c in name if c.isalpha()]
    if not letters or sum(c.isupper() for c in letters) < 0.7 * len(letters):
        return name
    words = []
    for w in name.split(" "):
        core = w.strip("()[],.:;\"'/")
        if any(c.isdigit() for c in w) or len(core) == 1:
            words.append(w)                          # mã (EUC18050EA/LA/GA, 3/4), chữ cái đứng riêng (chữ T)
        elif core in KEEP:
            words.append(w.replace(core, KEEP[core]))
        else:
            words.append(w.lower())
    out = " ".join(words)
    return out[:1].upper() + out[1:]


def full_size(src):
    """Ảnh thu nhỏ của WordPress (…-150x150.jpg) → ảnh gốc."""
    return re.sub(r"-\d+x\d+(\.[a-zA-Z]+)$", r"\1", src)


def product(slug):
    try:
        s = page("/" + slug)
    except urllib.error.HTTPError as e:
        print(f"bỏ qua {slug}: {e}", flush=True)   # link còn trong danh mục nhưng trang sản phẩm đã xoá
        return None
    pid = re.search(r"\?p=(\d+)", s)
    main = s.index('class="mainCol')
    h1 = re.search(r"<h1[^>]*>(.*?)</h1>", s[main:], re.S)
    params = {text(k).rstrip(" :"): text(v) for k, v in re.findall(
        r'singleParamsTitle">(.*?)</span>\s*<span class="singleParamsContent">(.*?)</span>', s[main:], re.S)}
    crumbs = [slug_of(u) for u in re.findall(r'href="([^"]+)"', inner(s, s.index('id="breadcrumb"')))][1:]
    imgs = []
    j = s.find('class="singleImages')
    gallery = inner(s, j) if j > 0 else ""
    for src in re.findall(r'<img[^>]*\ssrc="([^"]+)"', gallery):
        src = full_size(src)
        if src.startswith(UPLOADS) and os.path.basename(src) not in {os.path.basename(x) for x in imgs}:
            imgs.append(src)
    j = s.find('<div class="excerpt"')
    short = inner(s, j).strip() if j > 0 else ""
    labels = [text(x) for x in re.findall(r'<div class="nav helperNav">(.*?)</div>', s, re.S)]
    tabs = [inner(s, m.start()).strip() for m in re.finditer(r'<div class="[a-z_]+ helperContent"', s)]
    parts, seen, seen_imgs = [], "", set()
    for k, body in enumerate(tabs):
        if k == 0:   # tab Chi tiết hay mở đầu bằng <h1> nhắc lại tên sản phẩm: trang đã có tên ở trên
            body = re.sub(r"^\s*<h1\b[^>]*>.*?</h1>", "", body, flags=re.S)
        t, pics = text(body), set(re.findall(r'src="([^"]+)"', body))
        if not t and not pics:
            continue
        if k and (t[:150] in seen if t else pics <= seen_imgs):
            continue   # tab Thông số chép lại đúng phần đã có trong tab Chi tiết (gần nửa số sản phẩm)
        if k and not re.match(r"\s*<h[1-3]", body):
            parts.append(f"<h2>{html.escape(labels[k] if k < len(labels) else '')}</h2>")
        parts.append(body)
        seen += " " + t
        seen_imgs |= pics
    return {
        "id": int(pid.group(1)) if pid else None, "slug": slug, "name": nice_name(text(h1.group(1))),
        "sku": params.get("Mã", ""), "brand": params.get("Hãng SX", ""), "crumbs": crumbs, "images": imgs,
        "short": short, "desc": "\n".join(parts),
    }


# ───── Ảnh và link trong mô tả ─────
def local(src):
    """https://eurogold.com.vn/wp-content/uploads/2024/10/a.jpg -> comvn/2024/10/a.jpg (None nếu không phải ảnh của web)."""
    if not src.startswith(UPLOADS):
        return None
    rel = urllib.parse.unquote(src[len(UPLOADS):].split("?")[0])
    return None if any(part in ("", ".", "..") for part in rel.split("/")) else LOCAL + rel   # tên có ".." vẫn được


def download(urls):
    todo = [(u, local(u)) for u in sorted(urls) if local(u) and not os.path.exists(os.path.join(MEDIA, local(u)))]
    print(f"ảnh cần tải: {len(todo)} / {len(urls)}", flush=True)
    failed = []

    def one(item):
        u, rel = item
        dest = os.path.join(MEDIA, rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        try:
            data = get(u)
            with open(dest + ".part", "wb") as f:
                f.write(data)
            os.replace(dest + ".part", dest)
        except Exception as e:  # noqa: BLE001
            failed.append((u, str(e)))

    with ThreadPoolExecutor(6) as ex:
        list(ex.map(one, todo))
    if failed:
        print("ảnh lỗi:", len(failed), failed[:5])


def have(rel):
    return rel and os.path.exists(os.path.join(MEDIA, rel))


def rewrite(h, products, categories):
    """Ảnh → ảnh đã tải; link sang sản phẩm, danh mục của web đó → trang tương ứng ở web này; link khác của web đó bỏ.

    products, categories: slug → tên (link mà chữ là địa chỉ web thì hiện tên thay cho địa chỉ)."""
    if not h:
        return ""
    h = re.sub(r'\s(srcset|sizes)="[^"]*"', "", h)
    h = re.sub(r"<(/?)h1\b", r"<\1h2", h)                     # trang sản phẩm đã có h1 là tên sản phẩm
    videos = set()

    def video(m):   # web này không nhúng khung web ngoài (CSP, richtext): video YouTube thành link, mỗi video một lần
        if m[1] in videos:
            return ""
        videos.add(m[1])
        return f'<p><a href="https://www.youtube.com/watch?v={m[1]}">Xem video sản phẩm trên YouTube</a></p>'
    h = re.sub(r'<iframe\b[^>]*src="https://www\.youtube\.com/embed/([\w-]+)[^"]*"[^>]*>\s*</iframe>', video, h)
    h = re.sub(r'src="([^"]+)"', lambda m: f'src="/static/media/{local(m[1])}"' if have(local(m[1])) else m[0], h)
    h = re.sub(r'<img\b[^>]*src="https?://[^"]*"[^>]*>', "", h)   # ảnh web đó đã xoá (404): bỏ, không để khung vỡ

    def link(m):
        url, body = re.sub(r"^https?://(?:www\.)?eurogold\.com\.vn", SITE, m[1]), m[2]
        if not url.startswith(SITE):
            return m[0]
        slug = slug_of(url)
        bare = text(body).startswith(("http://", "https://", "www."))
        if slug in products:
            return f'<a href="/sp/{slug}">{html.escape(products[slug]) if bare else body}</a>'
        if slug in categories:
            return f'<a href="/danh-muc/{slug}">{html.escape(categories[slug]) if bare else body}</a>'
        return "" if bare else body
    h = re.sub(r'<a\b[^>]*href="([^"]*)"[^>]*>(.*?)</a>', link, h, flags=re.S)
    return re.sub(r"<p[^>]*>(?:\s|&nbsp;|\xa0)*</p>", "", h)            # đoạn trống


def main():
    os.makedirs(RAW, exist_ok=True)
    cats = menu()
    print(f"menu: {len(cats)} danh mục", flush=True)
    with ThreadPoolExecutor(4) as ex:
        lists = dict(zip([c[0] for c in cats] + [FEATURED], ex.map(listing, [c[0] for c in cats] + [FEATURED])))
    order = []
    for slug, _, _ in cats:
        order += [p for p in lists[slug] if p not in order]
    sitemap = page("/hcv_product-sitemap.xml")
    extra = [slug_of(u) for u in re.findall(r"<loc>([^<]+)</loc>", sitemap)]
    extra = [p for p in extra if p and p != "hcv_product" and p not in order]
    if extra:   # web đó không hiện ở menu (mục ẩn "Phụ kiện bếp khác", trang đã gỡ): không lấy
        print("bỏ qua sản phẩm không nằm trong danh mục nào của menu:", extra)
    with ThreadPoolExecutor(4) as ex:
        items = [it for it in ex.map(product, order) if it]
    # Web đó đăng vài sản phẩm hai lần (cùng tên, hai đường dẫn): giữ bản nhiều ảnh, mô tả dài hơn; link bản kia chuyển về đây
    groups = {}
    for it in items:
        groups.setdefault(it["name"].lower(), []).append(it)
    aliases, keep = {}, set()
    for same in groups.values():
        best = max(same, key=lambda it: (len(it["images"]), len(text(it["desc"]))))
        keep.add(best["slug"])
        for it in same:
            if it is not best:
                aliases[it["slug"]] = best["slug"]
                for slug, _, _ in cats + [(FEATURED, "", None)]:   # danh mục, nổi bật của bản bỏ chuyển cho bản giữ
                    if it["slug"] in lists[slug] and best["slug"] not in lists[slug]:
                        lists[slug].append(best["slug"])
    items = [it for it in items if it["slug"] in keep]
    if aliases:
        print("gộp sản phẩm trùng tên:", aliases)

    if "--skip-images" not in sys.argv:
        urls = set()
        for it in items:
            urls |= set(it["images"])
            urls |= set(re.findall(r'src="(https://eurogold\.com\.vn/wp-content/uploads/[^"]+)"', it["short"] + it["desc"]))
        download(urls)

    ids = {slug: CAT_ID0 + k for k, (slug, _, _) in enumerate(cats)}
    categories = [{"id": ids[slug], "parent": ids.get(parent, 0), "slug": slug, "name": name, "count": len(lists[slug]),
                   "description": "", "image": None} for slug, name, parent in cats]
    known = {it["slug"]: it["name"] for it in items}
    names = {slug: name for slug, name, _ in cats}
    products = []
    for it in items:
        in_cats = [ids[slug] for slug, _, _ in cats if it["slug"] in lists[slug]] or \
                  [ids[c] for c in it["crumbs"] if c in ids]      # ngoài danh sách danh mục: theo breadcrumb
        products.append({
            "id": it["id"], "slug": it["slug"], "name": it["name"], "sku": it["sku"], "type": "simple",
            "price": 0, "regular_price": 0,
            "short_description": rewrite(it["short"], known, names),
            "description": rewrite(it["desc"], known, names),
            "images": [{"src": "/static/media/" + local(u), "alt": it["name"]} for u in it["images"] if have(local(u))],
            "category_ids": in_cats, "in_stock": True, "purchasable": False,
            "attributes": [{"name": "Hãng sản xuất", "terms": [it["brand"]]}] if it["brand"] else [],
            "variations": [], "featured": it["slug"] in lists[FEATURED],
        })
    with open(os.path.join(ROOT, "data", "catalog.json"), "w", encoding="utf-8") as f:
        json.dump({"source": SITE, "categories": categories, "products": products, "aliases": aliases}, f,
                  ensure_ascii=False, indent=1)
    no_img = [p["slug"] for p in products if not p["images"]]
    print(f"catalog.json: {len(categories)} danh mục, {len(products)} sản phẩm, "
          f"{sum(p['featured'] for p in products)} nổi bật, {len(no_img)} sản phẩm không có ảnh {no_img[:5]}")


if __name__ == "__main__":
    main()
