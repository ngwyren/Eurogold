"""Danh mục và sản phẩm: menu, danh sách, tìm kiếm, trang chi tiết, sản phẩm cùng dòng. Chỉ đọc dữ liệu."""
import json
import os
import re
from functools import lru_cache

from flask import current_app, g

from .db import fold, get_db

# Menu chính: thứ tự nhóm lớn và các danh mục con, theo menu của web cũ.
MENU = [
    ("phu-kien-tu-bep-tren", ["gia-bat-dia-nang-ha", "gia-nang-ha-gia-vi", "gia-bat-co-dinh-tu-tren", "gia-nang-ha-dien",
                              "ke-gia-vi-dien", "tay-nang-blum", "gia-treo-ngoai", "den-led-tu"]),
    ("phu-kien-tu-bep-duoi", ["gia-dao-thot", "gia-de-xoong-noi", "gia-gia-vi-chai-lo",
                              "gia-dao-thot-chai-lo-gia-vi-gia-dung-chai-lo-tay-rua", "thung-rac", "thung-gao",
                              "he-gia-goc-mam-xoay-tu-duoi-khay-chia-thia-dia", "ngan-keo-gia-vi-tu-duoi"]),
    ("phu-kien-goc-tu-bep", ["he-gia-goc-mam-xoay-tu-duoi-ke-goc-lien-hoan", "mam-xoay-tu-bep", "ke-goc-tu-bep"]),
    ("tu-do-kho-tu-do-kho-eurogold", []),
    ("phu-kien-tu-ao", ["suot-treo-quan-ao", "cau-la-am-tu", "guong-treo-am-tu", "gia-de-do-gap", "gia-treo-quan-au",
                        "gia-de-do-trang-suc", "gia-treo-caravat-that-lung", "gia-xoay-goc-tu-ao", "gia-de-giay-thong-minh",
                        "gio-de-do-giat", "den-led-tu"]),   # đèn tủ dùng cho cả tủ bếp trên và tủ áo
    ("thiet-bi-bep", ["bep-tu", "hut-mui", "lo-vi-song", "lo-nuong", "may-rua-bat"]),
    ("chau-voi", ["chau-rua-bat", "voi-rua-bat"]),
    ("ray-ban-le", ["ban-le-ray-truot-ngan-keo-ray-truot-ngan-keo-ray-truot-eurogold", "ban-le-tu-bep", "ray-cua-lua",
                    "phu-kien-lap-tu"]),
    ("tay-nam-tu", ["num-dong", "num-tu-hop-kim", "tay-nam-dong", "tay-nam-tu-hop-kim"]),
    ("phu-kien-cua-di", ["khoa-cua-thong-minh", "khoa-cua", "khoa-thong-phong", "khoa-cua-giau-khuon",
                         "tay-nam-tron", "chot-cua", "ban-le-cua"]),
]

# Tên gọn hơn cho menu (tên gốc trên web cũ dài hoặc trùng lặp).
SHORT_NAMES = {
    "tu-do-kho-tu-do-kho-eurogold": "Tủ đồ khô",
    "ray-ban-le": "Ray, bản lề",
    "phu-kien-goc-tu-bep": "Phụ kiện góc tủ bếp",
    "ban-le-ray-truot-ngan-keo-ray-truot-ngan-keo-ray-truot-eurogold": "Ray trượt",
    "khoa-cua-thong-minh": "Khóa điện tử",
    "khoa-cua": "Khóa cửa",
    "gia-dao-thot-chai-lo-gia-vi-gia-dung-chai-lo-tay-rua": "Giá đựng chai lọ tẩy rửa",
    "he-gia-goc-mam-xoay-tu-duoi-khay-chia-thia-dia": "Khay chia thìa dĩa",
    "he-gia-goc-mam-xoay-tu-duoi-ke-goc-lien-hoan": "Kệ góc liên hoàn",
    "gia-gia-vi-chai-lo": "Giá gia vị, chai lọ",
}

# Danh mục trùng của web cũ, đã gộp vào mục chính (quyết định của chủ shop, 11/12/2026):
#   "Khóa cửa vệ sinh" có đúng 17 sản phẩm của "Khóa thông phòng" (đều là khóa cửa đi thông phòng);
#   "Suốt treo quần áo" trong nhóm Ray, bản lề là 35 trên 47 sản phẩm của "Suốt treo quần áo" ở Phụ kiện tủ áo.
# Link mục phụ chuyển 301 sang mục chính; mục phụ không có trong menu, sitemap, và không tính vào trang nhóm.
MERGED = {"khoa-cua-ve-sinh": "khoa-thong-phong", "suot-treo-quan-ao-ray-ban-le": "suot-treo-quan-ao"}

# Hàng web cũ chỉ có nhãn hãng "Phụ kiện Eurogold", không thuộc danh mục nào trên menu (không có đường dẫn danh mục,
# không có hàng liên quan). Xếp theo tên và ảnh sản phẩm, 11/12/2026. db.place_products() áp bảng này khi khởi động
# và sau mỗi lần seed, nên nạp lại dữ liệu web cũ không làm mất.
# Danh mục mới: (id, slug, tên, nhóm cha). id từ 100001 để không trùng id danh mục của web cũ.
NEW_CATEGORIES = [
    (100001, "den-led-tu", "Đèn led tủ", "phu-kien-tu-bep-tren"),   # MENU còn liệt kê ở Phụ kiện tủ áo
    (100002, "ray-cua-lua", "Ray cửa lùa", "ray-ban-le"),
    (100003, "phu-kien-lap-tu", "Phụ kiện lắp tủ", "ray-ban-le"),
]
# Danh mục → slug sản phẩm.
PLACEMENT = {
    "den-led-tu": [   # 13 đèn và 3 bộ nguồn
        "den-led-tu-eud1704-eurogold", "den-led-tu-eud2501-eurogold", "den-led-tu-eud3560-eurogold",
        "den-led-tu-eud3590-eurogold", "den-led-tu-eud6560-eurogold", "den-led-tu-eud6570-eurogold",
        "den-led-tu-eud6580-eurogold", "den-led-tu-eud6590-eurogold", "den-led-tu-eud7550-eurogold",
        "den-led-tu-eud7560-eurogold", "den-led-tu-eud7570-eurogold", "den-led-tu-eud7580-eurogold",
        "den-led-tu-eud7590-eurogold", "nguon-cap-den-led-eud8805-eurogold", "nguon-cap-den-led-eud8818-eurogold",
        "nguon-cap-den-led-eud8830-eurogold"],
    "phu-kien-lap-tu": [   # chân nhựa, diềm chân tủ dưới, nẹp nhôm, bát treo tủ trên
        "chan-nhua-tang-chinh-cn1cn2-eurogold", "diem-chan-n90-eurogold", "diem-chan-n180-eurogold",
        "diem-chan-t2-eurogold", "khoa-nep-t11-eurogold", "nep-bo-canh-t-mau-nhom-eurogold",
        "nep-bo-canh-t-mau-crom-eurogold", "bat-treo-tu-b05-eurogold"],
    "ray-cua-lua": [   # bánh xe và ray cửa lùa tủ áo
        "banh-xe-cua-lua-a331-eurogold", "banh-xe-cua-lua-a332-eurogold", "ray-cua-lua-tu-ao-a333-eurogold"],
    "suot-treo-quan-ao": [   # bát đỡ thanh suốt và thanh suốt
        "bat-treo-hong-eb1-eurogold", "bat-treo-giua-eb2-eurogold", "bat-treo-cao-cap-bs01-eurogold",
        "suot-ao-etube-eurogold"],
    "tay-nam-tu-hop-kim": [   # tay âm rãnh nhôm và nắp che của nó
        "tay-am-ranh-co-nap-che-el1-mau-nhom-eurogold", "nap-che-el11-mau-crom-eurogold"],
    "gia-treo-ngoai": ["gia-treo-da-nang-e0990-eurogold"],   # cùng dòng với E0970 đã có ở đây
    "khoa-cua-thong-minh": ["khoa-cua-the-tu-kitos-kc-a31"],   # khoá thẻ từ Kitos
    "khoa-thong-phong": ["tay-nam-cua-thong-phong-hop-kim-cao-cap-bhbr7-78"],   # tay gạt cửa phòng
}

# Khóa → (nhãn, ORDER BY). Khóa không bao giờ rỗng: lựa chọn của khách luôn nằm trên URL và giữ qua các trang.
SORTS = {
    "noi-bat": ("Nổi bật", "p.featured DESC, p.position"),
    "moi": ("Mới nhất", "p.id DESC"),
    "gia-tang": ("Giá thấp đến cao", "CASE WHEN p.price=0 THEN 1 ELSE 0 END, p.price"),
    "gia-giam": ("Giá cao đến thấp", "p.price DESC"),
    "giam-gia": ("Giảm nhiều nhất", "(p.regular_price - p.price) * 1.0 / MAX(p.regular_price,1) DESC, p.position"),
}

PER_PAGE = 40                 # chia hết cho 5, 4 và 2 cột của lưới thẻ (components/card.css)
MAX_PAGE = 1000  # chặn số trang quá lớn (SQLite chỉ nhận số nguyên 64 bit)


def sort_key(value, default="noi-bat"):
    """Khóa sắp xếp hợp lệ; giá trị lạ hoặc trống thì dùng mặc định của trang."""
    return value if value in SORTS else default


def display_name(cat):
    return SHORT_NAMES.get(cat["slug"], cat["name"])


def thumb(src):
    """Dùng ảnh thu nhỏ (static/thumbs, tạo bằng tools/make_thumbs.py) nếu có, ngược lại dùng ảnh gốc."""
    if src and src.startswith("/static/media/"):
        return _thumb(current_app.static_folder, src)
    return src


@lru_cache(maxsize=8192)
def _thumb(static_folder, src):
    rel = src[len("/static/media/"):]
    return "/static/thumbs/" + rel if os.path.exists(os.path.join(static_folder, "thumbs", rel)) else src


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
        p["stem"] = name_stem(p["name"])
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
    stem = name_stem(p["name"])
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


def all_categories():
    """slug → danh mục. Đọc một lần cho mỗi yêu cầu."""
    if "categories" not in g:
        g.categories = {r["slug"]: dict(r) for r in get_db().execute("SELECT * FROM categories")}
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
    merged = {cats[s]["id"] for s in MERGED if s in cats}
    if ids & merged:
        # Web cũ gắn sản phẩm của mục con vào cả nhóm cha, nên nhãn nhóm cũng kéo theo sản phẩm của mục đã gộp
        # (suốt treo vẫn hiện ở "Ray, bản lề"). Nhóm như vậy chỉ lấy theo các mục con còn lại.
        # Đã kiểm tra trên dữ liệu 11/12/2026: không sản phẩm nào chỉ gắn vào nhóm cha mà thiếu mục con.
        ids.discard(cat["id"])
    return ids - merged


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
        if not words:
            where.append("0")   # chỉ toàn dấu hoặc ký tự bị bỏ khi chuẩn hoá: không khớp gì, không trả cả kho
        for word in words:
            where.append("p.search LIKE ? ESCAPE '\\'")
            args.append(f"%{like_escape(word)}%")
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
    p["categories"] = [dict(c) for c in db.execute(
        "SELECT c.* FROM categories c JOIN product_categories pc ON pc.category_id=c.id WHERE pc.product_id=?", (p["id"],))]
    return p


def related(p, limit=8):
    menu_slugs = {s for s, kids in MENU for s in [s] + kids}
    leaf = [c for c in p["categories"] if c["slug"] in menu_slugs]
    if not leaf:
        return []
    ids = [c["id"] for c in leaf]
    rows = get_db().execute(
        f"""SELECT p.* FROM products p WHERE p.visible=1 AND p.id<>? AND p.id IN
            (SELECT product_id FROM product_categories WHERE category_id IN ({','.join('?' * len(ids))}))
            ORDER BY p.featured DESC, ABS(p.position - ?) LIMIT ?""", [p["id"]] + ids + [p["position"], limit]).fetchall()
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
