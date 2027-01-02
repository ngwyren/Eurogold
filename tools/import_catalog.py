"""Lấy dữ liệu từ eurogold.vn, web của một đại lý (WooCommerce Store API công khai).

Từ 12/12/2026 sản phẩm lấy theo eurogold.com.vn (tools/import_comvn.py). Công cụ này chỉ còn lấy trang chính sách,
hướng dẫn và tin tức; sản phẩm của eurogold.vn chỉ lấy khi thêm --products (ghi đè data/catalog.json).
Chú ý: chạy lại thì data/pages.json bị ghi đè, mất trang Giới thiệu, Hướng dẫn thanh toán (viết lại theo
eurogold.com.vn, 12/12/2026) và Hướng dẫn mua hàng (viết lại theo cách hỏi giá qua điện thoại, Zalo, 13/12/2026).

Chạy:  python3 tools/import_catalog.py [--skip-images] [--products]

Kết quả:
  data/raw/products-*.json, categories.json, variations.json  (dữ liệu gốc)
  static/media/...                                            (ảnh, giữ cấu trúc thư mục uploads)
  data/catalog.json                                           (dữ liệu đã chuẩn hoá để nạp vào DB)
"""
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
MEDIA = os.path.join(ROOT, "static", "media")
BASE = "https://www.eurogold.vn"
API = BASE + "/wp-json/wc/store"
UPLOADS = BASE + "/wp-content/uploads/"
UA = "Mozilla/5.0 (catalog-sync)"


def get(url, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                raise
            time.sleep(1.5 * (i + 1))


def get_json(url):
    return json.loads(get(url).decode("utf-8"))


def fetch_products():
    out, page = [], 1
    while True:
        path = os.path.join(RAW, f"products-{page}.json")
        if os.path.exists(path):
            batch = json.load(open(path, encoding="utf-8"))
        else:
            batch = get_json(f"{API}/products?per_page=100&page={page}")
            json.dump(batch, open(path, "w", encoding="utf-8"), ensure_ascii=False)
        if not batch:
            break
        out += batch
        if len(batch) < 100:
            break
        page += 1
    return out


def fetch_categories():
    path = os.path.join(RAW, "categories.json")
    if not os.path.exists(path):
        json.dump(get_json(f"{API}/products/categories?per_page=100"), open(path, "w", encoding="utf-8"), ensure_ascii=False)
    return json.load(open(path, encoding="utf-8"))


def fetch_variations(products):
    path = os.path.join(RAW, "variations.json")
    have = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {}
    ids = [v["id"] for p in products for v in p["variations"] if str(v["id"]) not in have]

    def one(vid):
        try:
            return vid, get_json(f"{API}/products/{vid}")
        except Exception as e:  # noqa: BLE001
            print("  variation lỗi", vid, e, file=sys.stderr)
            return vid, None

    with ThreadPoolExecutor(6) as ex:
        for vid, data in ex.map(one, ids):
            if data:
                have[str(vid)] = data
    json.dump(have, open(path, "w", encoding="utf-8"), ensure_ascii=False)
    print(f"biến thể: {len(have)}")
    return have


def local_path(url):
    """https://www.eurogold.vn/wp-content/uploads/2025/12/a.jpg -> /static/media/2025/12/a.jpg"""
    if not url or not url.startswith(UPLOADS):
        return None
    rel = urllib.parse.unquote(url[len(UPLOADS):].split("?")[0])
    if ".." in rel or rel.startswith("/"):
        return None
    return rel


def download_images(urls):
    todo = []
    for u in sorted(urls):
        rel = local_path(u)
        if rel and not os.path.exists(os.path.join(MEDIA, rel)):
            todo.append((u, rel))
    print(f"ảnh cần tải: {len(todo)} / {len(urls)}")
    done = [0]
    failed = []

    def one(item):
        u, rel = item
        dest = os.path.join(MEDIA, rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        try:
            data = get(urllib.parse.quote(u, safe=":/%?=&"))
            tmp = dest + ".part"
            open(tmp, "wb").write(data)
            os.replace(tmp, dest)
        except Exception as e:  # noqa: BLE001
            failed.append((u, str(e)))
        done[0] += 1
        if done[0] % 100 == 0:
            print(f"  ...{done[0]}/{len(todo)}", flush=True)

    with ThreadPoolExecutor(6) as ex:
        list(ex.map(one, todo))
    if failed:
        json.dump(failed, open(os.path.join(RAW, "image-failures.json"), "w"), ensure_ascii=False, indent=1)
    print(f"tải xong, lỗi: {len(failed)}")


IMG_RE = re.compile(r'(https://www\.eurogold\.vn/wp-content/uploads/[^"\'\s)]+)')


def rewrite_html(s):
    """Đổi link ảnh trong mô tả sang ảnh đã tải về, bỏ srcset trỏ về web cũ."""
    if not s:
        return ""
    s = re.sub(r'\s(srcset|sizes)="[^"]*"', "", s)

    def sub(m):
        rel = local_path(m.group(1))
        return "/static/media/" + rel if rel and os.path.exists(os.path.join(MEDIA, rel)) else m.group(1)

    s = IMG_RE.sub(sub, s)
    # Link nội bộ của web cũ -> trang tương ứng ở web mới
    s = re.sub(r'https://www\.eurogold\.vn/sp/([^/"]+)/?', r"/sp/\1", s)
    s = re.sub(r'https://www\.eurogold\.vn/pc/([^/"]+)/?', r"/danh-muc/\1", s)
    return s


def to_int(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return 0


def img_list(images):
    out = []
    for im in images or []:
        rel = local_path(im.get("src"))
        if rel and os.path.exists(os.path.join(MEDIA, rel)):
            out.append({"src": "/static/media/" + rel, "alt": html.unescape(im.get("alt") or "")})
        elif im.get("src"):
            out.append({"src": im["src"], "alt": html.unescape(im.get("alt") or "")})
    return out


def slug_of(permalink):
    return permalink.rstrip("/").split("/")[-1]


def build(products, categories, variations):
    cats = []
    for c in categories:
        cats.append({
            "id": c["id"], "parent": c["parent"], "slug": c["slug"],
            "name": html.unescape(c["name"]).strip(), "count": c["count"],
            "description": rewrite_html(c.get("description") or ""),
            "image": (img_list([c["image"]]) or [{}])[0].get("src") if c.get("image") else None,
        })
    out = []
    for p in products:
        pr = p["prices"]
        item = {
            "id": p["id"], "slug": slug_of(p["permalink"]), "name": html.unescape(p["name"]).strip(),
            "sku": p.get("sku") or "", "type": p["type"],
            "price": to_int(pr.get("price")), "regular_price": to_int(pr.get("regular_price")),
            "short_description": rewrite_html(p.get("short_description")),
            "description": rewrite_html(p.get("description")),
            "images": img_list(p.get("images")),
            "category_ids": [c["id"] for c in p.get("categories", [])],
            "in_stock": bool(p.get("is_in_stock")), "purchasable": bool(p.get("is_purchasable")),
            "attributes": [{"name": html.unescape(a["name"]), "terms": [html.unescape(t["name"]) for t in a.get("terms", [])]}
                           for a in p.get("attributes", [])],
            "variations": [],
        }
        for v in p["variations"]:
            vd = variations.get(str(v["id"]))
            if not vd:
                continue
            vp = vd["prices"]
            label_parts = []
            for va in v["attributes"]:
                term = next((t["name"] for a in p.get("attributes", []) for t in a.get("terms", [])
                             if t["slug"] == va["value"]), va["value"])
                if term:
                    label_parts.append(html.unescape(term))
            label = " / ".join(label_parts)
            if not label:
                # Thuộc tính "bất kỳ": dùng mô tả biến thể hoặc mã SKU
                label = re.sub(r"^[^:]+:\s*", "", html.unescape(vd.get("variation") or "")) or html.unescape(vd.get("sku") or "")
            item["variations"].append({
                "id": v["id"], "sku": html.unescape(vd.get("sku") or ""), "label": label,
                "price": to_int(vp.get("price")), "regular_price": to_int(vp.get("regular_price")),
                "image": (img_list(vd.get("images")) or [{}])[0].get("src"),
                "in_stock": bool(vd.get("is_in_stock")),
            })
        if item["variations"]:
            priced = [v for v in item["variations"] if v["price"]]
            if priced:
                cheapest = min(priced, key=lambda v: v["price"])
                item["price"], item["regular_price"] = cheapest["price"], cheapest["regular_price"]
        out.append(item)
    json.dump({"categories": cats, "products": out}, open(os.path.join(ROOT, "data", "catalog.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    print(f"catalog.json: {len(cats)} danh mục, {len(out)} sản phẩm")


PAGES = {
    "gioi-thieu": "Giới thiệu", "huong-dan-mua-hang": "Hướng dẫn mua hàng", "huong-dan-thanh-toan": "Hướng dẫn thanh toán",
    "chinh-sach-van-chuyen": "Chính sách vận chuyển", "chinh-sach-bao-hanh": "Chính sách bảo hành",
    "chinh-sach-doi-tra": "Chính sách đổi trả", "chinh-sach-bao-mat": "Chính sách bảo mật",
}
CATALOGUES = [
    ("Catalogue phụ kiện Eurogold 2026", UPLOADS + "2026/01/CATALOGUE-PHU-KIEN-EUROGOLD-2026.pdf"),
    ("Catalogue thiết bị Eurogold 2026", UPLOADS + "2026/01/CATALOG-THIET-BI-EUROGOLD-2026.pdf"),
]


def fetch_pages():
    """Các trang chính sách, hướng dẫn và file catalogue PDF."""
    path = os.path.join(RAW, "pages.json")
    if not os.path.exists(path):
        open(path, "wb").write(get(f"{BASE}/wp-json/wp/v2/pages?per_page=100&_fields=id,slug,title,content"))
    raw = {p["slug"]: p for p in json.load(open(path, encoding="utf-8"))}
    pages = {}
    for slug, title in PAGES.items():
        if slug in raw:
            body = raw[slug]["content"]["rendered"]
            body = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", "", body)
            body = re.sub(r"\s(class|style|id|data-[\w-]+)=\"[^\"]*\"", "", body)
            body = re.sub(r"<p>(\s|&nbsp;)*</p>", "", body)
            pages[slug] = {"title": title, "html": rewrite_html(body).strip()}
    cats = []
    for title, url in CATALOGUES:
        rel = local_path(url)
        dest = os.path.join(MEDIA, rel)
        if not os.path.exists(dest):
            try:
                os.makedirs(os.path.dirname(dest), exist_ok=True)
                open(dest, "wb").write(get(url))
            except Exception as e:  # noqa: BLE001
                print("  catalogue lỗi", url, e, file=sys.stderr)
                continue
        cats.append({"title": title, "url": "/static/media/" + rel, "size": os.path.getsize(dest)})
    json.dump({"pages": pages, "catalogues": cats}, open(os.path.join(ROOT, "data", "pages.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    print(f"trang: {len(pages)}, catalogue: {len(cats)}")


def fetch_posts(skip_images=False):
    """Bài tin tức: nội dung, ảnh đại diện, ảnh trong bài -> data/posts.json."""
    path = os.path.join(RAW, "posts.json")
    if not os.path.exists(path):
        open(path, "wb").write(get(f"{BASE}/wp-json/wp/v2/posts?per_page=100&_embed=wp:featuredmedia"))
    raw = json.load(open(path, encoding="utf-8"))
    if not skip_images:
        urls = set()
        for p in raw:
            urls |= set(IMG_RE.findall(p["content"]["rendered"]))
            fm = (p.get("_embedded", {}).get("wp:featuredmedia") or [{}])[0].get("source_url")
            if fm:
                urls.add(fm)
        download_images(urls)
    posts = []
    for p in raw:
        body = p["content"]["rendered"]
        body = re.sub(r"(?is)<(script|style|iframe)[^>]*>.*?</\1>", "", body)
        body = re.sub(r"\s(class|style|id|data-[\w-]+|width|height|srcset|sizes)=\"[^\"]*\"", "", body)
        body = re.sub(r"<p>(\s|&nbsp;)*</p>", "", body)
        fm = (p.get("_embedded", {}).get("wp:featuredmedia") or [{}])[0].get("source_url")
        rel = local_path(fm) if fm else None
        excerpt = html.unescape(re.sub(r"<[^>]+>", "", p["excerpt"]["rendered"])).strip()
        excerpt = re.sub(r"\s*(\[(…|&hellip;|\.\.\.)\]|\[…\])\s*$", "", excerpt).strip()
        excerpt = re.sub(r"(?s)(.*[.!?])\s.*", r"\1", excerpt)        # web cũ cắt theo số chữ: bỏ câu cuối dở dang
        posts.append({
            "slug": p["slug"], "title": html.unescape(p["title"]["rendered"]).strip(),
            "date": p["date"][:10], "modified": p["modified"][:10], "excerpt": excerpt,
            "image": "/static/media/" + rel if rel and os.path.exists(os.path.join(MEDIA, rel)) else None,
            "html": rewrite_html(body).strip(),
        })
    posts.sort(key=lambda x: x["date"], reverse=True)
    json.dump(posts, open(os.path.join(ROOT, "data", "posts.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"tin tức: {len(posts)} bài")


def main():
    os.makedirs(RAW, exist_ok=True)
    fetch_pages()
    fetch_posts(skip_images="--skip-images" in sys.argv)
    if "--products" not in sys.argv:
        return
    products = fetch_products()
    categories = fetch_categories()
    print(f"sản phẩm: {len(products)}, danh mục: {len(categories)}")
    variations = fetch_variations(products)
    if "--skip-images" not in sys.argv:
        urls = set()
        for p in products:
            urls |= {i["src"] for i in p.get("images", [])}
            urls |= set(IMG_RE.findall((p.get("description") or "") + (p.get("short_description") or "")))
        for v in variations.values():
            urls |= {i["src"] for i in v.get("images", [])}
        for c in categories:
            if c.get("image"):
                urls.add(c["image"]["src"])
        download_images(urls)
    build(products, categories, variations)


if __name__ == "__main__":
    main()
