"""Danh mục và sản phẩm: menu, danh sách, tìm kiếm, trang chi tiết, sản phẩm cùng dòng. Chỉ đọc dữ liệu."""
import html
import json
import os
import re
from functools import lru_cache

from flask import current_app, g

from . import i18n
from .db import fold, get_db
from .i18n import N_

# Menu chính: thứ tự nhóm lớn và các danh mục con, theo menu "Sản phẩm" của eurogold.com.vn (12/12/2026).
MENU = [
    ("phu-kien-tu-bep", ["gia-de-bat-dia", "gia-dao-thot-gia-vi", "gia-treo-ngoai-treo-ly", "gia-xoong-noi-bat-dia",
                         "gia-goc", "gia-dung-chai-lo-tay-rua", "ke-tu-kho", "khay-chia-thia-nia", "ray-truot-ban-le",
                         "thung-gao", "thung-rac"]),
    ("phu-kien-tu-ao", ["gia-mac-quan-ao", "ke-de-do-tu-ao", "gia-vat-quan-au", "gia-de-do-trang-suc", "cau-la-quan-ao",
                        "gio-de-do-quan-ao"]),
    ("chau-voi-bep", ["chau-rua-bat", "voi-rua-bat"]),
    ("bep-tu-hut-mui-bep", ["bep-dien-tu", "may-hut-mui-bep"]),
    ("may-rua-bat", []),
]

# Tên trên menu: viết hoa chữ đầu như mọi tiêu đề khác của web, dấu phẩy thay "&" và gạch ngang.
SHORT_NAMES = {
    "gia-dao-thot-gia-vi": "Giá dao thớt, gia vị",
    "gia-treo-ngoai-treo-ly": "Giá treo ngoài, treo ly",
    "gia-xoong-noi-bat-dia": "Giá xoong nồi, bát đĩa",
    "gia-goc": "Giá góc",
    "ke-tu-kho": "Tủ kho, kệ đồ",
    "ray-truot-ban-le": "Ray trượt, bản lề",
    "chau-voi-bep": "Chậu, vòi bếp",
    "bep-tu-hut-mui-bep": "Bếp từ, hút mùi",
    "bep-dien-tu": "Bếp điện từ",
    "may-hut-mui-bep": "Máy hút mùi",
}

# Khóa → (nhãn, ORDER BY). Khóa không bao giờ rỗng: lựa chọn của khách luôn nằm trên URL và giữ qua các trang.
SORTS = {
    "noi-bat": (N_("Nổi bật"), "p.featured DESC, p.position"),
    "moi": (N_("Mới nhất"), "p.id DESC"),
    "gia-tang": (N_("Giá thấp đến cao"), "CASE WHEN p.price=0 THEN 1 ELSE 0 END, p.price"),
    "gia-giam": (N_("Giá cao đến thấp"), "p.price DESC"),
    "giam-gia": (N_("Giảm nhiều nhất"), "(p.regular_price - p.price) * 1.0 / MAX(p.regular_price,1) DESC, p.position"),
}

PER_PAGE = 40                 # chia hết cho 5, 4 và 2 cột của lưới thẻ (components/card.css)
MAX_PAGE = 1000  # chặn số trang quá lớn (SQLite chỉ nhận số nguyên 64 bit)


def sort_key(value, default="noi-bat"):
    """Khóa sắp xếp hợp lệ; giá trị lạ hoặc trống thì dùng mặc định của trang."""
    return value if value in SORTS else default


def display_name(cat):
    """Tên gọn như trên menu; ở ngôn ngữ khác là tên đã dịch (data/i18n/catalog.<ngôn ngữ>.json)."""
    return i18n.tname("categories", cat["slug"], SHORT_NAMES.get(cat["slug"], cat["name"]))


def thumb(src):
    """Dùng ảnh thu nhỏ (static/thumbs, tạo bằng tools/make_thumbs.py) nếu có, ngược lại dùng ảnh gốc."""
    if src and src.startswith("/static/media/"):
        return _thumb(current_app.static_folder, src)
    return src


@lru_cache(maxsize=8192)
def _thumb(static_folder, src):
    rel = src[len("/static/media/"):]
    return "/static/thumbs/" + rel if os.path.exists(os.path.join(static_folder, "thumbs", rel)) else src


def avif(src, size=""):
    """Bản AVIF của ảnh (tools/make_thumbs.py), nhẹ bằng nửa JPEG. Không có thì trả về chuỗi rỗng.
    size: "" ảnh thẻ 520px, "lg" ảnh lớn đúng cỡ gốc, "xs" ảnh nhỏ 216px (hàng ảnh nhỏ, hàng cùng dòng)."""
    if src and src.startswith("/static/media/"):
        return _avif(current_app.static_folder, src, size)
    return ""


@lru_cache(maxsize=8192)
def _avif(static_folder, src, size=""):
    rel = src[len("/static/media/"):] + (f".{size}.avif" if size else ".avif")
    return "/static/thumbs/" + rel if os.path.exists(os.path.join(static_folder, "thumbs", rel)) else ""


CONTENT_IMG = re.compile(r'<img\b[^>]*? src="(/static/media/[^"]+)"[^>]*>')


@lru_cache(maxsize=8192)
def _img_size(static_folder, src):
    """Thuộc tính width, height cho ảnh trong static/ (cạnh dài tối đa 1200 như bản .lg.avif); không đo được thì rỗng."""
    from .templating import image_size      # templating.py đã import file này
    size = image_size(os.path.join(static_folder, src[len("/static/"):]))
    if not size:
        return ""
    k = min(1, 1200 / max(size))
    return f' width="{round(size[0] * k)}" height="{round(size[1] * k)}"'


def light_images(text):
    """Ảnh trong mô tả, bài viết (HTML đã qua richtext.clean): thêm bản AVIF cỡ lớn, và cỡ ảnh để trình duyệt chừa sẵn chỗ,
    chữ bên dưới không bị đẩy xuống lúc ảnh tải xong."""
    def one(m):
        img, src = m.group(0), html.unescape(m.group(1))
        if not re.search(r' (?:width|height)="', img):
            img = img[:-1].rstrip("/ ") + _img_size(current_app.static_folder, src) + ">"
        light = avif(src, "lg")
        return f'<picture><source type="image/avif" srcset="{html.escape(light)}">{img}</picture>' if light else img
    return CONTENT_IMG.sub(one, text)


CODE_RE = re.compile(r"\b[A-Z]+[A-Z0-9.\-]*\d[A-Z0-9.\-]*\b")


def product_code(name, sku=""):
    """Mã hiển thị: SKU nếu có, không thì mã đầu tiên trong tên (EPV2040F, C300…)."""
    if sku:
        return sku
    m = CODE_RE.search(re.sub(r"\([^)]*\)", " ", name or "")) or CODE_RE.search(name or "")
    return m.group(0) if m else ""


@lru_cache(maxsize=8192)
def name_stem(name):
    """Tên bỏ mã và phần trong ngoặc: các sản phẩm cùng dòng có chung stem."""
    s = re.sub(r"\([^)]*\)", " ", name or "")
    s = CODE_RE.sub(" ", s)
    s = re.sub(r"\bmau\s+\w+", " ", fold(s))  # khác màu (màu cam / màu ghi) vẫn là cùng dòng
    return re.sub(r"\s+", " ", s).strip(" -–")


def product_row(r):
    p = dict(r)
    p["images"] = json.loads(p.get("images") or "[]")
    p["image"] = p["images"][0]["src"] if p["images"] else None
    reg, price = p.get("regular_price") or 0, p.get("price") or 0
    p["discount"] = round((1 - price / reg) * 100) if reg and price and reg > price else 0
    p["code"] = product_code(p.get("name"), p.get("sku"))
    p["name_vi"] = p.get("name")       # tên gốc: gom dòng sản phẩm (name_stem) và lưu vào đơn hàng luôn theo tên này
    p["name"] = i18n.tname("products", p.get("slug"), p.get("name"))
    return p


def stem_counts():
    """Số sản phẩm đang bán theo từng dòng (stem). Tính một lần cho mỗi yêu cầu."""
    if "stem_counts" not in g:
        out = {}
        for (name,) in get_db().execute("SELECT name FROM products WHERE visible=1"):
            st = name_stem(name)
            if st:
                out[st] = out.get(st, 0) + 1
        g.stem_counts = out
    return g.stem_counts


def with_family_counts(products):
    """Gắn fam_n (số mẫu cùng dòng) và stem cho từng sản phẩm."""
    counts = stem_counts() if products else {}
    for p in products:
        p["stem"] = name_stem(p["name_vi"])
        p["fam_n"] = counts.get(p["stem"], 1)
    return products


def one_per_family(products, limit):
    """Mỗi dòng sản phẩm chỉ giữ một đại diện, để băng chuyền không lặp 4 cỡ của cùng một món."""
    seen, out = set(), []
    for p in products:
        key = p.get("stem") or p["id"]
        if key in seen:
            continue
        seen.add(key)
        out.append(p)
        if len(out) >= limit:
            break
    return out


def family(p, limit=16):
    """Các sản phẩm cùng dòng (cùng tên, khác mã/kích thước), kể cả sản phẩm đang xem."""
    stem = name_stem(p["name_vi"])
    if not stem:
        return []
    rows = get_db().execute("SELECT * FROM products WHERE visible=1").fetchall()
    out = [product_row(r) for r in rows if name_stem(r["name"]) == stem]
    if len(out) < 2:
        return []
    out.sort(key=lambda x: (x["price"] == 0, x["price"], x["code"]))
    if len(out) > limit:  # giữ sản phẩm đang xem trong danh sách
        idx = next(i for i, x in enumerate(out) if x["id"] == p["id"])
        start = max(0, min(idx - limit // 2, len(out) - limit))
        out = out[start:start + limit]
    return out


def pricing():
    """(có sản phẩm mang giá, có sản phẩm đang giảm giá). eurogold.com.vn không ghi giá: khi chủ shop chưa nhập giá ở
    /quan-tri thì web ẩn sắp xếp theo giá và link Khuyến mãi. Tính một lần cho mỗi yêu cầu."""
    if "pricing" not in g:
        r = get_db().execute("SELECT MAX(price > 0), MAX(price > 0 AND regular_price > price) FROM products "
                             "WHERE visible=1").fetchone()
        g.pricing = (bool(r[0]), bool(r[1]))
    return g.pricing


def all_categories():
    """slug → danh mục. Đọc một lần cho mỗi yêu cầu."""
    if "categories" not in g:
        g.categories = {r["slug"]: dict(r, name=i18n.tname("categories", r["slug"], r["name"]))
                        for r in get_db().execute("SELECT * FROM categories")}
    return g.categories


def menu():
    """Menu chính: nhóm lớn theo MENU, mỗi nhóm kèm danh mục con còn sản phẩm. Tính một lần cho mỗi yêu cầu."""
    if "menu" in g:
        return g.menu
    cats = all_categories()
    counts = dict(get_db().execute(
        "SELECT pc.category_id, COUNT(*) FROM product_categories pc JOIN products p ON p.id=pc.product_id "
        "WHERE p.visible=1 GROUP BY pc.category_id").fetchall())
    out = []
    for slug, kids in MENU:
        if slug not in cats:
            continue
        c = dict(cats[slug], label=display_name(cats[slug]))
        c["children"] = [dict(cats[k], label=display_name(cats[k]), n=counts.get(cats[k]["id"], 0))
                         for k in kids if k in cats and counts.get(cats[k]["id"], 0)]
        out.append(c)
    g.menu = out
    return out


def category_ids(cat):
    """Danh mục và các danh mục con (theo cây DB và theo MENU)."""
    ids = {cat["id"]}
    db = get_db()
    ids |= {r[0] for r in db.execute("SELECT id FROM categories WHERE parent=?", (cat["id"],))}
    cats = all_categories()
    for slug, kids in MENU:
        if slug == cat["slug"]:
            ids |= {cats[k]["id"] for k in kids if k in cats}
    return ids


@lru_cache(maxsize=1)
def aliases():
    """Sản phẩm eurogold.com.vn đăng hai lần: đường dẫn bản bỏ → bản giữ ("aliases" trong data/catalog.json)."""
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "catalog.json")
    with open(path, encoding="utf-8") as f:
        return json.load(f).get("aliases", {})


def like_escape(word):
    """'50%' tìm đúng chữ '50%', không phải mọi sản phẩm."""
    return word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def list_products(cat_ids=None, q=None, sort="", page=1, per_page=PER_PAGE, featured=False, on_sale=False,
                  min_price=0):
    where, args = ["p.visible=1"], []
    if min_price:
        where.append("p.price >= ?")
        args.append(min_price)
    if cat_ids:
        where.append(f"p.id IN (SELECT product_id FROM product_categories WHERE category_id IN ({','.join('?' * len(cat_ids))}))")
        args += list(cat_ids)
    if q:
        words = fold(q).split()
        # không còn từ nào (chỉ toàn dấu, hoặc chữ bị bỏ khi chuẩn hoá): điều kiện là "0", không khớp gì, không trả cả kho
        likes = " AND ".join(["p.search LIKE ? ESCAPE '\\'"] * len(words)) or "0"
        args += [f"%{like_escape(word)}%" for word in words]
        slugs = i18n.search_slugs(q)        # ngôn ngữ khác: thêm sản phẩm có tên đã dịch khớp từ khoá
        if slugs:
            likes = f"({likes} OR p.slug IN ({','.join('?' * len(slugs))}))"
            args += slugs
        where.append(likes)
    if featured:
        where.append("p.featured=1")
    if on_sale:
        where.append("p.regular_price > p.price AND p.price > 0")
    sql_where = " AND ".join(where)
    db = get_db()
    total = db.execute(f"SELECT COUNT(*) FROM products p WHERE {sql_where}", args).fetchone()[0]
    order = SORTS[sort_key(sort)][1]
    page = max(1, min(int(page), MAX_PAGE))
    rows = db.execute(f"SELECT p.* FROM products p WHERE {sql_where} ORDER BY {order} LIMIT ? OFFSET ?",
                      args + [per_page, (page - 1) * per_page]).fetchall()
    return with_family_counts([product_row(r) for r in rows]), total


def get_product(slug):
    db = get_db()
    r = db.execute("SELECT * FROM products WHERE slug=? AND visible=1", (slug,)).fetchone()
    if not r:
        return None
    p = product_row(r)
    p["variations"] = [dict(v) for v in db.execute(
        "SELECT * FROM variations WHERE product_id=? ORDER BY position", (p["id"],))]
    p["categories"] = [dict(c, name=i18n.tname("categories", c["slug"], c["name"])) for c in db.execute(
        "SELECT c.* FROM categories c JOIN product_categories pc ON pc.category_id=c.id WHERE pc.product_id=?", (p["id"],))]
    return p


def related(p, limit=8):
    """Món cùng nhóm trên menu. Món chung nhiều danh mục hơn đứng trước: trang thùng rác gợi ý thùng rác khác trước,
    rồi mới tới món khác của phụ kiện tủ bếp (28/12)."""
    menu_slugs = {s for s, kids in MENU for s in [s] + kids}
    leaf = [c for c in p["categories"] if c["slug"] in menu_slugs]
    if not leaf:
        return []
    ids = [c["id"] for c in leaf]
    q = ",".join("?" * len(ids))
    rows = get_db().execute(
        f"""SELECT p.* FROM products p WHERE p.visible=1 AND p.id<>? AND p.id IN
            (SELECT product_id FROM product_categories WHERE category_id IN ({q}))
            ORDER BY (SELECT COUNT(*) FROM product_categories pc WHERE pc.product_id=p.id AND pc.category_id IN ({q})) DESC,
                     p.featured DESC, ABS(p.position - ?) LIMIT ?""",
        [p["id"]] + ids + ids + [p["position"], limit]).fetchall()
    return with_family_counts([product_row(r) for r in rows])


def breadcrumb_for(p):
    """Nhóm và danh mục con đầu tiên (theo MENU) chứa sản phẩm, mang tên gọn như trên menu."""
    cats = all_categories()
    named = lambda s: dict(cats[s], name=display_name(cats[s]))
    for slug, kids in MENU:
        for k in kids:
            if any(c["slug"] == k for c in p["categories"]):
                return [named(slug), named(k)]
        if any(c["slug"] == slug for c in p["categories"]):
            return [named(slug)]
    return []
