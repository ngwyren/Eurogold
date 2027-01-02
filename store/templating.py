"""Bộ lọc và hàm dùng trong template (Jinja).

Trong template:  {{ p.price|vnd }}  {{ o.created_at|vndate }}  {{ html|rich }}  {{ thumb(src) }}  {{ avif(src) }}  {{ fill(src) }}  {{ loose(src) }}
                 {{ abs_url(path) }}  {{ qs(trang=2) }}  {{ asset('css/site.css') }}
"""
import html
import json
import os
import re
from datetime import datetime
from urllib.parse import quote, urlencode

from flask import current_app, request, url_for
from markupsafe import Markup

from . import cart, catalog, i18n, orders, richtext, shopinfo
from .i18n import gettext as tr
from .format import shipping_label, vnd, vndate


def qs(**over):
    """Chuỗi truy vấn hiện tại, thay vài tham số (phân trang, sắp xếp). qs(trang=2) → 'q=gia&trang=2'.

    Tên tham số viết gạch dưới trong Python, gạch ngang trên URL: sap_xep → sap-xep. Trang 1 thì bỏ hẳn tham số.
    """
    args = {k: v for k, v in request.args.items() if v}
    for k, v in over.items():
        k = k.replace("_", "-")
        if v in (None, "") or (k == "trang" and v == 1):
            args.pop(k, None)
        else:
            args[k] = v
    return urlencode(args)


def abs_url(path):
    """Địa chỉ đầy đủ cho canonical, sitemap, dữ liệu cấu trúc. Chạy thật nên đặt SITE_URL (xem README)."""
    base = current_app.config["SITE_URL"] or request.url_root.rstrip("/")
    return base + quote(path, safe="/:?=&%#~+,;@!$'()*")   # "Bát-treo.jpg" → "B%C3%A1t-treo.jpg"


def plain(h):
    """Chữ thuần từ HTML, gộp khoảng trắng. Hết đoạn, hết dòng thì thêm dấu chấm (nếu chưa có) để câu không dính nhau."""
    h = re.sub(r"(?i)</(p|li|h\d|div|tr|td)>|<br\s*/?>", "\x00", h or "")
    parts = [re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x))).strip() for x in h.split("\x00")]
    return " ".join(x if x[-1] in ".:;!?…" else x + "." for x in parts if x)


def product_description(p, limit=158):
    """Thẻ mô tả của trang sản phẩm: tên, giá, rồi phần đầu mô tả.

    Mô tả ngắn của web cũ hay trùng nhau ("Liên hệ để được giá tốt nhất…") hoặc trống: khi đó lấy mô tả dài.
    Có tên sản phẩm ở đầu nên không trang nào trùng trang nào.
    """
    lead = plain(p.get("short_description"))
    if len(lead) < 40 or lead.lower().startswith("liên hệ"):
        lead = plain(p.get("description")) or lead
    priced = [v["price"] for v in p.get("variations") or [] if v.get("price")]
    if priced and len(set(priced)) > 1:
        price = tr(", giá từ %(price)s", price=vnd(min(priced)))
    else:
        price = tr(", giá %(price)s", price=vnd(p["price"])) if p.get("price") else ""
    if i18n.current() != i18n.DEFAULT:      # mô tả chưa dịch: thẻ mô tả chỉ gồm tên và giá
        lead = ""
    text = f"{p['name']}{price}. {lead}".strip()
    if len(text) > limit:
        text = text[:limit - 1].rsplit(" ", 1)[0].rstrip(",.;:") + "…"
    return text


def breadcrumb_ld(cats, last_name):
    """Dữ liệu cấu trúc BreadcrumbList (schema.org) cho Google."""
    items = [(tr("Trang chủ"), url_for("shop.home"))] + [(c["name"], url_for("shop.category", slug=c["slug"])) for c in cats] + \
            [(last_name, request.path)]
    return {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, "item": abs_url(u)} for i, (n, u) in enumerate(items)]}


class ImageFill:
    """Ảnh có viền sẵn (xám, hoặc khung trắng quanh ảnh chụp), đo bằng tools/measure_bars.py.

    fill(src) trả về style phóng ảnh để viền ra khỏi khung vuông, nhưng KHÔNG cắt vào nội dung ảnh (20/12, chủ shop:
    "tránh cắt ảnh"): chỉ phóng theo cạnh có viền mỏng hơn. Ảnh chỉ có viền trên dưới (món hàng dài) thì giữ nguyên,
    phần trắng hòa vào nền trắng của khung. Gốc phóng đặt theo tỉ lệ viền hai bên.
    """

    def __init__(self, path):
        self.bars = {}
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                self.bars = json.load(f)

    def __call__(self, src):
        b = self.bars.get(src)
        if not b:
            return ""
        top, right, bottom, left = b
        scale_v = 1 / max(1 - top - bottom, .7)
        scale_h = 1 / max(1 - left - right, .7)
        oy = top / (top + bottom) * 100 if top + bottom else 50
        ox = left / (left + right) * 100 if left + right else 50
        scale = min(scale_v, scale_h)
        if scale < 1.01:
            return ""
        return f"scale:{scale:.3f};transform-origin:{ox:.1f}% {oy:.1f}%"


def image_size(path):
    """(rộng, cao) đọc từ đầu file PNG/JPEG/WebP/GIF, không cần thư viện ảnh. Không đọc được, hoặc file hỏng
    (rộng hay cao bằng 0): None."""
    size = _read_size(path)
    return size if size and size[0] and size[1] else None


def _read_size(path):
    try:
        with open(path, "rb") as f:
            head = f.read(30)
            if head[:8] == b"\x89PNG\r\n\x1a\n":
                return int.from_bytes(head[16:20], "big"), int.from_bytes(head[20:24], "big")
            if head[:3] == b"GIF":
                return int.from_bytes(head[6:8], "little"), int.from_bytes(head[8:10], "little")
            if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
                kind = head[12:16]
                if kind == b"VP8X":
                    return int.from_bytes(head[24:27], "little") + 1, int.from_bytes(head[27:30], "little") + 1
                if kind == b"VP8 ":
                    return int.from_bytes(head[26:28], "little") & 0x3FFF, int.from_bytes(head[28:30], "little") & 0x3FFF
                if kind == b"VP8L":
                    bits = int.from_bytes(head[21:25], "little")
                    return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
                return None
            if head[:2] != b"\xff\xd8":
                return None
            f.seek(2)
            while True:                                   # JPEG: đi qua từng đoạn tới khung SOF
                marker = f.read(2)
                if len(marker) < 2 or marker[0] != 0xFF:
                    return None
                if marker[1] in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                    b = f.read(7)
                    return int.from_bytes(b[5:7], "big"), int.from_bytes(b[3:5], "big")
                size = f.read(2)
                if len(size) < 2 or size < b"\x00\x02":        # file cụt: dừng, không lùi lại mà lặp mãi
                    return None
                f.seek(int.from_bytes(size, "big") - 2, 1)
    except (OSError, ValueError):
        return None


class ImageShape:
    """loose(src): ảnh lệch hẳn khỏi khung vuông (dọc hoặc ngang dài hơn 1,25 lần).

    Khung ảnh trang sản phẩm phủ kín ảnh (cắt tối đa ~10% mỗi bên với ảnh gần vuông), như thẻ sản phẩm.
    Ảnh lệch hẳn thì cắt sẽ mất món hàng: hiện trọn ảnh, nền sau là chính ảnh đó làm mờ (.loose, product.css).
    Kích thước đọc một lần cho mỗi ảnh rồi nhớ lại.
    """
    LIMIT = 1.25

    def __init__(self, static_dir):
        self.static_dir = static_dir
        self.cache = {}

    def __call__(self, src):
        if src not in self.cache:
            size = None
            if src.startswith("/static/"):
                size = image_size(os.path.join(self.static_dir, src[len("/static/"):]))
            ratio = size[0] / size[1] if size and size[1] else 1
            self.cache[src] = not (1 / self.LIMIT <= ratio <= self.LIMIT)
        return self.cache[src]


def init_app(app):
    env = app.jinja_env
    # |rich: in HTML của mô tả, trang, bài viết sau khi lọc (không dùng |safe cho nội dung)
    env.filters.update(vnd=vnd, vndate=vndate, abs_url=abs_url, rich=lambda s: Markup(catalog.light_images(richtext.clean(s))),
                       tel=shopinfo.tel_href)   # |tel: '1900 0125' -> 'tel:19000125'
    env.globals.update(
        qs=qs, abs_url=abs_url, breadcrumb_ld=breadcrumb_ld, product_description=product_description,
        thumb=catalog.thumb, avif=catalog.avif, fill=ImageFill(os.path.join(app.config["DATA_DIR"], "img_bars.json")),
        loose=ImageShape(app.static_folder),
        ORDER_STATUS=orders.ORDER_STATUS, PAYMENTS=orders.PAYMENTS, ORDER_FLOW=orders.FLOW,
        shipping_text=orders.shipping_text, shipping_label=shipping_label,
    )

    @app.context_processor
    def shared():
        """Biến có sẵn trong mọi template."""
        return {"MENU": catalog.menu(), "cart_count": cart.count(), "cfg": app.config, "year": datetime.now().year,
                "has_sale": catalog.pricing()[1]}
