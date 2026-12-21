"""Giỏ hàng: lưu trong session (cookie đã ký), dạng {khóa dòng: số lượng}.

Khóa dòng: "<product_id>" cho sản phẩm thường, "<product_id>:<variation_id>" cho sản phẩm có phân loại.
Giá luôn đọc lại từ cơ sở dữ liệu, không tin giá trong cookie.
"""
import re
from collections import namedtuple

from flask import current_app, flash, session

from .catalog import product_row
from .i18n import gettext as tr
from .db import get_db

MAX_QTY = 99
ID_RE = re.compile(r"[0-9]{1,9}")  # chỉ chữ số ASCII: "²" hay "٣" không lọt vào int()

Summary = namedtuple("Summary", "lines subtotal shipping")


def make_key(product_id, variation_id=""):
    """Khóa dòng chuẩn: '04250' và '4250' là cùng một dòng. Trả về None nếu mã không hợp lệ."""
    pid, vid = str(product_id or "").strip(), str(variation_id or "").strip()
    if not ID_RE.fullmatch(pid) or (vid and not ID_RE.fullmatch(vid)):
        return None
    return f"{int(pid)}:{int(vid)}" if vid else str(int(pid))


def clamp_qty(qty):
    try:
        return max(1, min(MAX_QTY, int(qty)))
    except (TypeError, ValueError):
        return 1


def raw():
    return session.get("cart", {})


def save(c):
    session["cart"] = c
    session.modified = True


def resolve(key):
    """Một dòng giỏ hàng với giá hiện tại. None nếu sản phẩm không còn bán online (ẩn, hết hàng, giá 0)."""
    pid, _, vid = (key or "").partition(":")
    if make_key(pid, vid) != key:
        return None
    db = get_db()
    row = db.execute("SELECT * FROM products WHERE id=? AND visible=1", (int(pid),)).fetchone()
    if not row:
        return None
    p = product_row(row)
    line = {"key": key, "product_id": p["id"], "variation_id": None, "slug": p["slug"], "name": p["name"], "name_vi": p["name_vi"],
            "variant": "", "sku": p["sku"], "price": p["price"], "regular_price": p["regular_price"],
            "image": p["image"], "in_stock": bool(p["in_stock"])}
    if vid:
        v = db.execute("SELECT * FROM variations WHERE id=? AND product_id=?", (int(vid), p["id"])).fetchone()
        if not v:
            return None
        line.update(variation_id=v["id"], variant=v["label"], sku=v["sku"] or p["sku"], price=v["price"],
                    regular_price=v["regular_price"], image=v["image"] or p["image"],
                    in_stock=bool(v["in_stock"]) and bool(p["in_stock"]))
    elif db.execute("SELECT 1 FROM variations WHERE product_id=? LIMIT 1", (p["id"],)).fetchone():
        return None  # sản phẩm có phân loại phải chọn phân loại
    if line["price"] <= 0 or not line["in_stock"]:
        return None
    return line


def needs_variant(product_id):
    pid = make_key(product_id)
    return bool(pid) and bool(get_db().execute(
        "SELECT 1 FROM variations WHERE product_id=? LIMIT 1", (int(pid),)).fetchone())


def lines():
    """Các dòng còn bán được; dòng nào không còn bán thì tự bỏ khỏi giỏ."""
    c = raw()
    out, changed = [], False
    for key, qty in list(c.items()):
        line = resolve(key)
        if not line:
            c.pop(key)
            changed = True
            continue
        line["qty"] = clamp_qty(qty)
        line["total"] = line["qty"] * line["price"]
        out.append(line)
    if changed:
        save(c)
        flash(tr("Một số sản phẩm không còn bán online nên đã được bỏ khỏi giỏ."))
    return out


def count():
    """Số món trên biểu tượng giỏ: chỉ tính dòng còn bán được (giống trang giỏ hàng và đơn đặt)."""
    return sum(line["qty"] for line in lines()) if raw() else 0


def add(key, qty):
    c = raw()
    c[key] = min(MAX_QTY, int(c.get(key, 0)) + clamp_qty(qty))
    save(c)
    return c[key]


def set_qty(key, qty):
    """Đổi số lượng một dòng; qty < 1 thì bỏ dòng. Trả về số lượng đã lưu (0 nếu đã bỏ)."""
    c = raw()
    if key not in c:
        return 0
    try:
        qty = int(qty)
    except (TypeError, ValueError):
        qty = 0
    if qty < 1:
        c.pop(key)
        save(c)
        return 0
    c[key] = min(MAX_QTY, qty)
    save(c)
    return c[key]


def clear():
    session.pop("cart", None)


def shipping_for(subtotal):
    """Phí vận chuyển. None: chưa có biểu phí, nhân viên báo khi gọi xác nhận đơn."""
    cfg = current_app.config
    if subtotal >= cfg["FREE_SHIPPING_FROM"]:
        return 0
    return cfg["SHIPPING_FEE"]


def summary():
    ls = lines()
    subtotal = sum(line["total"] for line in ls)
    return Summary(ls, subtotal, shipping_for(subtotal))


def free_shipping(subtotal):
    """Còn thiếu bao nhiêu để được miễn phí vận chuyển, và phần trăm thanh tiến độ."""
    goal = current_app.config["FREE_SHIPPING_FROM"]
    left = max(0, goal - subtotal)
    return {"left": left, "pct": min(100, subtotal * 100 // goal)}   # làm tròn xuống: còn thiếu 1₫ thì chưa đầy
