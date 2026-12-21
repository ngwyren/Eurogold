"""Giỏ hàng: xem, thêm, đổi số lượng. Thêm và đổi số lượng trả JSON khi gọi từ JS, chuyển trang khi gửi form thường."""
from flask import Blueprint, current_app, flash, jsonify, redirect, render_template, request, url_for

from .. import cart
from ..i18n import gettext as tr
from ..catalog import thumb
from ..format import shipping_label, vnd
from .common import wants_json

bp = Blueprint("cart", __name__)


def totals_json(summary):
    """Tổng tiền đã định dạng, để JS cập nhật trang giỏ hàng tại chỗ."""
    free = cart.free_shipping(summary.subtotal)
    return {"count": cart.count(), "empty": not summary.lines,
            "subtotal": vnd(summary.subtotal), "shipping": shipping_label(summary.shipping),
            "total": vnd(summary.subtotal + (summary.shipping or 0)),
            "free_left": free["left"], "free_left_text": vnd(free["left"]), "free_pct": free["pct"]}


@bp.route("/gio-hang")
def view():
    s = cart.summary()
    return render_template("cart/cart.html", lines=s.lines, subtotal=s.subtotal, shipping=s.shipping,
                           free=cart.free_shipping(s.subtotal))


@bp.post("/gio-hang/them")
def add():
    key = cart.make_key(request.form.get("product_id"), request.form.get("variation_id"))
    line = cart.resolve(key) if key else None
    if not line:
        msg = (tr("Vui lòng chọn phân loại sản phẩm.") if cart.needs_variant(request.form.get("product_id")) and
               not request.form.get("variation_id") else
               tr("Sản phẩm này chưa đặt online được. Gọi %(phone)s để được báo giá.", phone=current_app.config["HOTLINE"]))
        if wants_json():
            return jsonify({"ok": False, "error": msg}), 400
        flash(msg)
        return redirect(request.referrer or url_for("shop.home"))
    cart.add(key, request.form.get("qty", 1, type=int) or 1)
    if wants_json():
        return jsonify({"ok": True, "count": cart.count(), "name": line["name"], "variant": line["variant"],
                        "image": thumb(line["image"])})
    return redirect(url_for("cart.view"))


@bp.post("/gio-hang/cap-nhat")
def update():
    key = request.form.get("key", "")
    qty = 0 if request.form.get("remove") else request.form.get("qty", 0, type=int)
    cart.set_qty(key, qty)
    if not wants_json():
        return redirect(url_for("cart.view"))
    s = cart.summary()
    line = next((x for x in s.lines if x["key"] == key), None)
    return jsonify(dict(totals_json(s), ok=True, qty=line["qty"] if line else 0,
                        line_total=vnd(line["total"]) if line else None, keys=[x["key"] for x in s.lines]))

