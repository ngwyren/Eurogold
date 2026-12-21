"""Cửa hàng: trang chủ, danh mục, khuyến mãi, tìm kiếm, gợi ý khi gõ, trang sản phẩm."""
import math

from flask import Blueprint, abort, jsonify, redirect, render_template, request, url_for

from .. import catalog, content, i18n
from ..i18n import gettext as tr
from ..format import vnd
from .common import page_arg

bp = Blueprint("shop", __name__)

# Gian bếp 3D ở đầu trang chủ (assets/js/kitchen3d.js): mỗi món trong bếp dẫn tới một danh mục.
# Khoá (cột 1) là tên khối trong kitchen3d.js; ảnh lấy từ sản phẩm đầu danh mục, hiện ra khi món đó mở.
KITCHEN = [
    ("pantry", "Tủ đồ khô", "ke-tu-kho"),
    ("bowl", "Giá bát nâng hạ", "gia-de-bat-dia"),
    ("hood", "Máy hút mùi", "may-hut-mui-bep"),
    ("spice-up", "Giá gia vị nâng hạ", "gia-dao-thot-gia-vi"),
    ("cutlery", "Khay chia thìa nĩa", "khay-chia-thia-nia"),
    ("pots", "Giá xoong nồi", "gia-xoong-noi-bat-dia"),
    ("spice", "Giá gia vị, chai lọ", "gia-dao-thot-gia-vi"),
    ("hob", "Bếp từ", "bep-dien-tu"),
    ("dish", "Máy rửa bát", "may-rua-bat"),
    ("sink", "Chậu và vòi rửa", "chau-voi-bep"),
    ("bottle", "Giá chai lọ tẩy rửa", "gia-dung-chai-lo-tay-rua"),
    ("hinge", "Bản lề, ray trượt", "ray-truot-ban-le"),
    ("glass", "Giá treo ly", "gia-treo-ngoai-treo-ly"),
    ("bin", "Thùng rác", "thung-rac"),
    ("rice", "Thùng gạo", "thung-gao"),
    ("corner", "Giá góc liên hoàn", "gia-goc"),
]

# Tủ áo 3D ở đầu trang Phụ kiện tủ áo (cùng kitchen3d.js, data-kitchen="tu-ao"): mỗi món dẫn tới một danh mục tủ áo
WARDROBE = [
    ("hang", "Giá treo nâng hạ", "gia-mac-quan-ao"),
    ("shoe", "Giá để giày", "ke-de-do-tu-ao"),
    ("trouser", "Giá vắt quần âu", "gia-vat-quan-au"),
    ("jewel", "Khay trang sức", "gia-de-do-trang-suc"),
    ("basket", "Giỏ đồ gấp", "gio-de-do-quan-ao"),
    ("iron", "Cầu là âm tủ", "cau-la-quan-ao"),
]
WARDROBE_PAGE = "phu-kien-tu-ao"

# Danh mục không có món riêng trong bếp nhưng có món liên quan: ray trượt hiện ở ngăn khay thìa nĩa (ray bi hai bên),
# chậu và vòi ở chậu rửa, nhóm bếp từ hút mùi ở hai món đó; nhóm phụ kiện tủ bếp lấy ảnh toàn cảnh ("all").
SCENES_MORE = {
    "ray-truot-ban-le": ["cutlery"],
    "chau-voi-bep": [], "chau-rua-bat": ["sink"], "voi-rua-bat": ["sink"],
    "bep-tu-hut-mui-bep": ["hob", "hood"],
    "phu-kien-tu-bep": ["all"],
    # Tủ áo 3D (kitchen3d.js, chỉ chạy khi chụp hình: ?render&scene=tu-ao&open=<món>), một hình cho mỗi danh mục tủ áo
    "gia-mac-quan-ao": ["hang"], "ke-de-do-tu-ao": ["shoe"], "gia-vat-quan-au": ["trouser"],
    "gia-de-do-trang-suc": ["jewel"], "cau-la-quan-ao": ["iron"], "gio-de-do-quan-ao": ["basket"],
}
LABELS = dict((k, label) for k, label, _ in KITCHEN) | {
    "all": "Gian bếp Eurogold", "wardrobe": "Tủ áo Eurogold", "hang": "Giá treo nâng hạ", "shoe": "Giá để giày",
    "trouser": "Giá vắt quần âu", "jewel": "Khay trang sức", "iron": "Cầu là âm tủ", "basket": "Giỏ đồ gấp",
}


def kitchen_scenes(slug):
    """Hình render món trong gian bếp 3D (static/kitchen/<khoá>.jpg, chụp từ kitchen3d.js) cho trang danh mục đó.
    Có danh mục ứng với hai món (giá gia vị: nâng hạ và kéo ra), nên trả về danh sách."""
    keys = [key for key, _, s in KITCHEN if s == slug] + SCENES_MORE.get(slug, [])
    return [{"key": key, "label": i18n.tname("kitchen", key, LABELS[key])} for key in keys]


def kitchen_zones(items=KITCHEN):
    cats = catalog.all_categories()
    zones = []
    for key, label, slug in items:
        c = cats.get(slug)
        if not c:
            continue
        top, n = catalog.list_products(catalog.category_ids(c), per_page=1)
        if n:
            zones.append({"key": key, "label": i18n.tname("kitchen", key, label), "slug": slug, "count": n, "image": top[0]["image"]})
    return zones


@bp.route("/")
def home():
    # Mỗi dòng sản phẩm chỉ hiện một lần (không lặp 4 cỡ của cùng một giá bát)
    featured, _ = catalog.list_products(featured=True, per_page=60)
    # Khuyến mãi ở trang chủ: món chính (từ 1 triệu), không phải phụ kiện lẻ vài chục nghìn
    sale, _ = catalog.list_products(on_sale=True, sort="giam-gia", per_page=40, min_price=1_000_000)
    newest, _ = catalog.list_products(sort="moi", per_page=40)
    tiles = []
    for group in catalog.menu():
        top, n = catalog.list_products(catalog.category_ids(group), per_page=1)
        if n:
            tiles.append({"slug": group["slug"], "label": group["label"], "count": n,
                          "image": top[0]["image"] if top else group.get("image")})
    # Ba lưới 10 thẻ (.grid.rows: 5 cột x 2 hàng, 4 cột bớt còn 8, 2 cột x 5 hàng). Thiếu thẻ thì ẩn cả mục
    # thay vì để hàng cuối lửng.
    def ten(items):
        items = catalog.one_per_family(items, 10)
        return items if len(items) == 10 else []
    top10 = ten(featured)
    # Sản phẩm tiêu điểm: món nổi bật kế tiếp, chưa có trong lưới "Bán chạy"
    shown = {p["id"] for p in top10}
    sale10, new10 = ten(sale), ten(newest)
    shown |= {p["id"] for p in sale10 + new10}
    # Ưu tiên dòng nâng hạ điện (món cao cấp nhất, ảnh đẹp); không có thì lấy món kế tiếp chưa hiện ở lưới nào
    rest = [p for p in catalog.one_per_family(featured + newest, 60) if p["id"] not in shown and p["image"]]
    spotlight = next((p for p in rest if "nâng hạ điện" in p["name_vi"].lower()), rest[0] if rest else None)
    return render_template("shop/home.html", tiles=tiles, zones=kitchen_zones(), posts=[i18n.post(p) for p in content.get().posts[:3]],
                           featured=top10, sale=sale10, newest=new10, spotlight=spotlight)


def _listing(title, query, default_sort, **ctx):
    """Trang danh sách dùng chung cho danh mục, khuyến mãi, tìm kiếm."""
    page = page_arg()
    sort = catalog.sort_key(request.args.get("sap-xep"), default_sort)
    products, total = catalog.list_products(sort=sort, page=page, **query) if query is not None else ([], 0)
    pages = max(1, math.ceil(total / catalog.PER_PAGE))
    if page > pages:
        abort(404)  # trang vượt quá số trang: không hiện "24 sản phẩm" cạnh "Danh mục đang cập nhật"
    ctx.setdefault("cat", None)
    ctx.setdefault("parent", None)
    ctx.setdefault("siblings", [])
    ctx.setdefault("scenes", [])
    sorts = catalog.SORTS if catalog.pricing()[0] else {k: catalog.SORTS[k] for k in ("noi-bat", "moi")}
    return render_template("shop/listing.html", title=title, products=products, total=total, page=page, pages=pages,
                           sort=sort, sorts=sorts, **ctx)


@bp.route("/danh-muc/<slug>")
def category(slug):
    cats = catalog.all_categories()
    c = cats.get(slug)
    if not c:
        abort(404)
    parent = next((dict(cats[s], name=catalog.display_name(cats[s]))     # tên gọn như trên menu
                   for s, kids in catalog.MENU if slug in kids and s in cats), None)
    group = next((s for s, kids in catalog.MENU if s == slug or slug in kids), None)
    siblings = next((g["children"] for g in catalog.menu() if g["slug"] == group), []) if group else []
    return _listing(catalog.display_name(c), {"cat_ids": catalog.category_ids(c)}, "noi-bat",
                    cat=c, parent=parent, siblings=siblings, group_slug=group, scenes=kitchen_scenes(slug),
                    ward=kitchen_zones(WARDROBE) if slug == WARDROBE_PAGE else None)


@bp.route("/khuyen-mai")
def on_sale():
    return _listing(tr("Khuyến mãi"), {"on_sale": True}, "giam-gia")


@bp.route("/tim-kiem")
def search():
    q = (request.args.get("q") or "").strip()[:80]
    return _listing(tr("Kết quả cho “%(q)s”", q=q) if q else tr("Tìm kiếm"), {"q": q} if q else None, "noi-bat", q=q)


@bp.route("/api/goi-y")
def suggest():
    """Gợi ý khi gõ ở ô tìm kiếm: 6 sản phẩm đầu và tổng số kết quả."""
    q = (request.args.get("q") or "").strip()[:80]
    if len(q) < 2:
        return jsonify({"total": 0, "items": []})
    items, total = catalog.list_products(q=q, per_page=6)
    return jsonify({"total": total, "items": [
        {"name": p["name"], "url": url_for("shop.product", slug=p["slug"]),
         "price": vnd(p["price"]) if p["price"] else tr("Liên hệ"), "image": catalog.thumb(p["image"])} for p in items]})


@bp.route("/sp/<slug>")
def product(slug):
    p = catalog.get_product(slug)
    if not p:
        if slug in catalog.aliases():   # sản phẩm đăng trùng trên eurogold.com.vn: về bản giữ lại
            return redirect(url_for("shop.product", slug=catalog.aliases()[slug]), 301)
        abort(404)
    family = catalog.family(p)
    family_ids = {x["id"] for x in family}
    related = catalog.one_per_family([r for r in catalog.related(p, limit=40) if r["id"] not in family_ids], 10)
    return render_template("shop/product.html", p=p, family=family, related=related, crumbs=catalog.breadcrumb_for(p))
