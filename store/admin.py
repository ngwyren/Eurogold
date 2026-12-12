"""Trang quản trị /quan-tri: đơn hàng và sản phẩm."""
import hashlib
import hmac
import math
import secrets
from functools import wraps

from flask import Blueprint, abort, current_app, flash, g, redirect, render_template, request, session, url_for

from . import catalog as cat, richtext
from .db import fold, get_db, search_text
from .orders import ORDER_STATUS
from .security import RateLimiter, client_ip, safe_equal
from .views.common import page_arg

bp = Blueprint("admin", __name__, url_prefix="/quan-tri")
login_fails = RateLimiter(8, 600)  # sai mật khẩu 8 lần / 10 phút / IP thì khóa tạm
MAX_MONEY = 10 ** 12               # chặn số tiền khổng lồ (SQLite chỉ nhận số nguyên 64 bit)
ORDERS_PER_PAGE, PRODUCTS_PER_PAGE = 30, 50


def password_mark():
    """Dấu của mật khẩu hiện tại: đổi ADMIN_PASSWORD là mọi phiên đăng nhập cũ hết hiệu lực.

    Ký bằng SECRET_KEY (HMAC): cookie phiên đọc được nhưng không dùng để dò ngược mật khẩu được.
    """
    key = current_app.config["SECRET_KEY"].encode("utf-8")
    msg = ("eurogold-admin:" + current_app.config["ADMIN_PASSWORD"]).encode("utf-8")
    return hmac.new(key, msg, hashlib.sha256).hexdigest()[:32]


def _lifetime():
    v = current_app.config["PERMANENT_SESSION_LIFETIME"]
    return int(v.total_seconds()) if hasattr(v, "total_seconds") else int(v)


def is_admin():
    """Phiên có dấu mật khẩu đúng và mã phiên còn trong bảng admin_sessions (đăng xuất là xoá mã)."""
    if "is_admin" not in g:
        mark, _, nonce = str(session.get("admin", "")).partition(":")
        g.is_admin = bool(nonce) and safe_equal(mark, password_mark()) and bool(get_db().execute(
            "SELECT 1 FROM admin_sessions WHERE nonce=? AND created_at > datetime('now', ?)",
            (nonce, f"-{_lifetime()} seconds")).fetchone())
    return g.is_admin


def money(name, default=0):
    """Số tiền từ form: số nguyên, không âm, không vượt MAX_MONEY. Ô trống hoặc sai thì dùng default."""
    v = request.form.get(name, type=int)
    return default if v is None else max(0, min(v, MAX_MONEY))


def login_required(view):
    @wraps(view)
    def wrapped(*a, **kw):
        if not is_admin():
            return redirect(url_for("admin.login", next=request.path))
        return view(*a, **kw)
    return wrapped


@bp.app_context_processor
def admin_flag():
    return {"is_admin": is_admin}


@bp.route("/dang-nhap", methods=["GET", "POST"])
def login():
    error = None
    if request.method == "POST":
        ip = client_ip()
        if login_fails.blocked(ip):
            error = "Sai mật khẩu quá nhiều lần. Thử lại sau 10 phút."
        elif safe_equal(request.form.get("password", ""), current_app.config["ADMIN_PASSWORD"]):
            # Giữ nguyên phiên (giỏ hàng, mã CSRF của các tab cửa hàng đang mở), chỉ thêm dấu đăng nhập.
            # Mã phiên lưu ở máy chủ: cookie bị lộ thì đăng xuất là vô hiệu, không dùng lại được.
            nonce = secrets.token_urlsafe(18)
            db = get_db()
            db.execute("DELETE FROM admin_sessions WHERE created_at <= datetime('now', ?)", (f"-{_lifetime()} seconds",))
            db.execute("INSERT INTO admin_sessions(nonce) VALUES (?)", (nonce,))
            db.commit()
            session["admin"] = f"{password_mark()}:{nonce}"
            session.permanent = True
            nxt = request.args.get("next", "")
            return redirect(nxt if nxt.startswith("/quan-tri") else url_for("admin.orders"))
        else:
            login_fails.record(ip)
            error = "Mật khẩu không đúng."
    return render_template("admin/login.html", error=error)


@bp.post("/dang-xuat")
def logout():
    _, _, nonce = str(session.pop("admin", "")).partition(":")
    if nonce:
        get_db().execute("DELETE FROM admin_sessions WHERE nonce=?", (nonce,))
        get_db().commit()
    return redirect(url_for("admin.login"))


@bp.route("/")
@login_required
def orders():
    db = get_db()
    status = request.args.get("trang-thai", "")
    q = (request.args.get("q") or "").strip()
    page = page_arg()
    where, args = ["1=1"], []
    if status in ORDER_STATUS:
        where.append("status=?")
        args.append(status)
    if q:
        where.append("(code LIKE ? OR phone LIKE ? OR name LIKE ?)")
        args += [f"%{q.upper()}%", f"%{q}%", f"%{q}%"]
    w = " AND ".join(where)
    total = db.execute(f"SELECT COUNT(*) FROM orders WHERE {w}", args).fetchone()[0]
    rows = db.execute(f"""SELECT o.*, (SELECT SUM(qty) FROM order_items WHERE order_id=o.id) AS items
                          FROM orders o WHERE {w} ORDER BY id DESC LIMIT ? OFFSET ?""",
                      args + [ORDERS_PER_PAGE, (page - 1) * ORDERS_PER_PAGE]).fetchall()
    counts = dict(db.execute("SELECT status, COUNT(*) FROM orders GROUP BY status").fetchall())
    stats = db.execute("""SELECT COUNT(*) n, COALESCE(SUM(total),0) revenue FROM orders
                          WHERE status<>'huy' AND date(created_at)=date('now','localtime')""").fetchone()
    month = db.execute("""SELECT COUNT(*) n, COALESCE(SUM(total),0) revenue FROM orders
                          WHERE status<>'huy' AND strftime('%Y-%m',created_at)=strftime('%Y-%m','now','localtime')""").fetchone()
    return render_template("admin/orders.html", orders=rows, status=status, q=q, counts=counts, stats=stats, month=month,
                           page=page, pages=max(1, math.ceil(total / ORDERS_PER_PAGE)), total=total)


@bp.route("/don/<code>", methods=["GET", "POST"])
@login_required
def order_detail(code):
    db = get_db()
    o = db.execute("SELECT * FROM orders WHERE code=?", (code,)).fetchone()
    if not o:
        abort(404)
    if request.method == "POST":
        status = request.form.get("status")
        if status in ORDER_STATUS:
            # Ô phí vận chuyển có giá trị (kể cả 0) nghĩa là phí đã chốt; để trống thì giữ như cũ
            quoted = request.form.get("shipping", type=int) is not None
            shipping = money("shipping", o["shipping"])
            db.execute("""UPDATE orders SET status=?, admin_note=?, shipping=?, total=subtotal+?,
                          shipping_quoted=MAX(shipping_quoted, ?) WHERE id=?""",
                       (status, (request.form.get("admin_note") or "")[:2000], shipping, shipping, int(quoted), o["id"]))
            db.commit()
            flash("Đã lưu đơn hàng.")
        return redirect(url_for("admin.order_detail", code=code))
    items = db.execute("SELECT * FROM order_items WHERE order_id=?", (o["id"],)).fetchall()
    return render_template("admin/order.html", o=o, items=items)


@bp.route("/san-pham")
@login_required
def products():
    db = get_db()
    q = (request.args.get("q") or "").strip()
    page = page_arg()
    where, args = ["1=1"], []
    for word in fold(q).split():
        where.append("search LIKE ? ESCAPE '\\'")
        args.append(f"%{cat.like_escape(word)}%")
    flt = request.args.get("loc", "")
    if flt == "an":
        where.append("visible=0")
    elif flt == "het-hang":
        where.append("in_stock=0")
    elif flt == "noi-bat":
        where.append("featured=1")
    elif flt == "lien-he":
        where.append("price=0")
    w = " AND ".join(where)
    total = db.execute(f"SELECT COUNT(*) FROM products WHERE {w}", args).fetchone()[0]
    rows = [cat.product_row(r) for r in db.execute(
        f"SELECT * FROM products WHERE {w} ORDER BY position LIMIT ? OFFSET ?",
        args + [PRODUCTS_PER_PAGE, (page - 1) * PRODUCTS_PER_PAGE])]
    return render_template("admin/products.html", products=rows, q=q, loc=flt, page=page,
                           pages=max(1, math.ceil(total / PRODUCTS_PER_PAGE)), total=total)


@bp.route("/san-pham/<int:pid>", methods=["GET", "POST"])
@login_required
def product_edit(pid):
    db = get_db()
    r = db.execute("SELECT * FROM products WHERE id=?", (pid,)).fetchone()
    if not r:
        abort(404)
    if request.method == "POST":
        f = request.form
        name = (f.get("name") or r["name"]).strip()[:250]
        sku = (f.get("sku") or "").strip()[:80]
        price = money("price")
        regular = max(price, money("regular_price"))
        variations = db.execute("SELECT id, sku, label FROM variations WHERE product_id=?", (pid,)).fetchall()
        db.execute("""UPDATE products SET name=?, sku=?, price=?, regular_price=?, in_stock=?, visible=?, featured=?,
                      short_description=?, search=? WHERE id=?""",
                   (name, sku, price, regular, int(bool(f.get("in_stock"))),
                    int(bool(f.get("visible"))), int(bool(f.get("featured"))), richtext.clean(f.get("short_description") or ""),
                    search_text(name, sku, variations), pid))
        for v in variations:
            vp = money(f"v{v['id']}_price")
            vr = max(vp, money(f"v{v['id']}_regular"))
            db.execute("UPDATE variations SET price=?, regular_price=?, in_stock=? WHERE id=?",
                       (vp, vr, int(bool(f.get(f"v{v['id']}_stock"))), v["id"]))
        vs = db.execute("""SELECT price, regular_price FROM variations WHERE product_id=? AND price>0
                           ORDER BY in_stock DESC, price LIMIT 1""", (pid,)).fetchone()   # ưu tiên phân loại còn hàng
        if vs:
            db.execute("UPDATE products SET price=?, regular_price=? WHERE id=?", (vs[0], vs[1], pid))
        db.commit()
        flash("Đã lưu sản phẩm.")
        return redirect(url_for("admin.product_edit", pid=pid))
    p = cat.product_row(r)
    p["variations"] = [dict(v) for v in db.execute("SELECT * FROM variations WHERE product_id=? ORDER BY position", (pid,))]
    return render_template("admin/product.html", p=p)
