"""Đặt hàng, xem đơn, tra cứu đơn.

Ai được xem một đơn: người vừa đặt (mã đơn nằm trong phiên) hoặc người tra cứu đúng mã đơn và số điện thoại.
"""
import hashlib
import secrets

from flask import Blueprint, abort, current_app, redirect, render_template, request, session, url_for

from .. import cart, orders
from ..i18n import gettext as tr
from ..security import RateLimiter, client_ip

bp = Blueprint("orders", __name__)

order_limit = RateLimiter(10, 600)   # tối đa 10 đơn / 10 phút / IP
lookup_limit = RateLimiter(15, 600)  # tối đa 15 lần tra cứu / 10 phút / IP
phone_fails = RateLimiter(10, 3600)  # sai 10 lần / giờ với cùng một số điện thoại thì khoá số đó


def cart_sig(s):
    """Dấu của giỏ đang hiện trên trang đặt hàng. Giá đổi hoặc giỏ đổi ở tab khác thì dấu khác."""
    raw = "|".join(f"{x['key']}:{x['qty']}:{x['price']}" for x in s.lines) + f"|{s.subtotal}|{s.shipping}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:20]


def _remember(key, code):
    """Ghi mã đơn vào phiên (giữ 10 đơn gần nhất) để khách xem lại được."""
    session[key] = [c for c in session.get(key, []) if c != code][-9:] + [code]


@bp.route("/thanh-toan", methods=["GET", "POST"])
def checkout():
    s = cart.summary()
    token = request.form.get("token") or secrets.token_urlsafe(16)
    if request.method == "POST":
        done = orders.code_for_token(token)  # bấm "Đặt hàng" hai lần: đưa về đơn đã tạo
        if done:
            _remember("orders", done)
            return redirect(url_for("orders.view", code=done))
    if not s.lines:
        return redirect(url_for("cart.view"))
    form, errors = {}, {}
    if request.method == "POST":
        form, errors = orders.validate(request.form)
        if request.form.get("sig") != cart_sig(s):
            errors["changed"] = tr("Giỏ hàng vừa thay đổi. Kiểm tra lại giá và số lượng rồi bấm Đặt hàng.")
        if not errors and not order_limit.hit(client_ip()):
            errors["limit"] = tr("Bạn vừa đặt nhiều đơn liên tiếp. Vui lòng thử lại sau ít phút hoặc gọi %(phone)s.",
                                  phone=current_app.config["HOTLINE"])
        if not errors:
            code = orders.create(form, s, token)
            cart.clear()
            _remember("orders", code)
            return redirect(url_for("orders.view", code=code))
    return render_template("orders/checkout.html", lines=s.lines, subtotal=s.subtotal, shipping=s.shipping,
                           form=form, errors=errors, provinces=orders.PROVINCES, token=token, sig=cart_sig(s))


@bp.route("/don-hang/<code>")
def view(code):
    if code not in session.get("orders", []) and code not in session.get("lookup", []):
        return redirect(url_for("orders.lookup", ma=code))
    o, items = orders.find(code)
    if not o:
        abort(404)
    return render_template("orders/order.html", o=o, items=items)


@bp.route("/tra-cuu-don", methods=["GET", "POST"])
def lookup():
    error = None
    code = (request.values.get("ma") or "").strip().upper()[:20]
    if request.method == "POST":
        phone = orders.normalize_phone(request.form.get("phone"))
        if not lookup_limit.hit(client_ip()) or phone_fails.blocked(phone):
            return render_template("orders/lookup.html", code=code,
                                   error=tr("Bạn đã tra cứu quá nhiều lần. Vui lòng thử lại sau 10 phút.")), 429
        o, _ = orders.find(code)
        if o and orders.phone_matches(o, request.form.get("phone")):
            _remember("lookup", code)
            return redirect(url_for("orders.view", code=code))
        phone_fails.record(phone)
        error = tr("Không tìm thấy đơn hàng với mã và số điện thoại này.")
    return render_template("orders/lookup.html", code=code, error=error)
