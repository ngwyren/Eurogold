"""Đơn hàng: kiểm tra thông tin đặt hàng, tạo đơn, tìm đơn."""
import re
import secrets
import sqlite3
from datetime import datetime

from flask import current_app

from .db import get_db
from .format import vnd
from .i18n import N_, gettext as tr

ORDER_STATUS = {
    "moi": N_("Mới"),
    "xac-nhan": N_("Đã xác nhận"),
    "dang-giao": N_("Đang giao"),
    "hoan-thanh": N_("Hoàn thành"),
    "huy": N_("Đã hủy"),
}
FLOW = ["moi", "xac-nhan", "dang-giao", "hoan-thanh"]  # các bước hiện cho khách (không gồm "huy")
PAYMENTS = {"cod": N_("Thanh toán khi nhận hàng (COD)"), "chuyen-khoan": N_("Chuyển khoản ngân hàng")}

PROVINCES = [
    "Hà Nội", "TP. Hồ Chí Minh", "Hải Phòng", "Đà Nẵng", "Cần Thơ", "Huế", "An Giang", "Bắc Ninh", "Cà Mau",
    "Cao Bằng", "Đắk Lắk", "Điện Biên", "Đồng Nai", "Đồng Tháp", "Gia Lai", "Hà Tĩnh", "Hưng Yên", "Khánh Hòa",
    "Lai Châu", "Lâm Đồng", "Lạng Sơn", "Lào Cai", "Nghệ An", "Ninh Bình", "Phú Thọ", "Quảng Ngãi", "Quảng Ninh",
    "Quảng Trị", "Sơn La", "Tây Ninh", "Thái Nguyên", "Thanh Hóa", "Tuyên Quang", "Vĩnh Long",
]

FIELDS = ("name", "phone", "email", "province", "address", "note", "payment")
LIMITS = {"name": 120, "email": 120, "province": 60, "address": 300, "note": 1000}
PHONE_RE = re.compile(r"^0\d{9,10}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"  # bỏ I, O để không nhầm với 1, 0


def normalize_phone(raw):
    """'+84 936.996-226' → '0936996226'. Lưu và so sánh cùng một dạng, tra cứu đơn mới không trượt."""
    p = re.sub(r"[\s.\-()]", "", raw or "")
    if p.startswith("+84"):
        p = "0" + p[3:]
    elif p.startswith("0084"):
        p = "0" + p[4:]
    return p


def validate(data):
    """Làm sạch và kiểm tra form đặt hàng. Trả về (form, lỗi theo từng trường)."""
    form = {k: (data.get(k) or "").strip() for k in FIELDS}
    form["phone"] = normalize_phone(form["phone"])
    errors = {}
    if len(form["name"]) < 2:
        errors["name"] = tr("Nhập họ tên người nhận.")
    if not PHONE_RE.match(form["phone"]):
        errors["phone"] = tr("Số điện thoại chưa đúng. Ví dụ: 0912345678.")
    if form["email"] and not EMAIL_RE.match(form["email"]):
        errors["email"] = tr("Email chưa đúng định dạng.")
    if form["province"] not in PROVINCES:
        errors["province"] = tr("Chọn tỉnh, thành phố.")
    if len(form["address"]) < 6:
        errors["address"] = tr("Nhập địa chỉ giao hàng: số nhà, đường, phường/xã.")
    if form["payment"] not in PAYMENTS:
        form["payment"] = "cod"
    for k, n in LIMITS.items():
        form[k] = form[k][:n]
    return form, errors


def _new_code(db):
    """Mã đơn dạng EG + ngày + 2 chữ + 4 số, ví dụ EG261210KR4827 (khó đoán, vẫn dễ đọc qua điện thoại)."""
    for _ in range(20):
        code = "EG" + datetime.now().strftime("%y%m%d") + "".join(secrets.choice(CODE_LETTERS) for _ in range(2)) + \
               "".join(secrets.choice("0123456789") for _ in range(4))
        if not db.execute("SELECT 1 FROM orders WHERE code=?", (code,)).fetchone():
            return code
    raise RuntimeError("Không tạo được mã đơn mới")


def create(form, summary, token):
    """Tạo đơn từ giỏ hàng. token là mã một lần của form: gửi lại cùng form thì trả về đơn đã tạo, không tạo đơn thứ hai."""
    db = get_db()
    if token:
        existing = code_for_token(token)
        if existing:
            return existing
    shipping = summary.shipping
    code = _new_code(db)
    try:
        cur = db.execute(
            """INSERT INTO orders(code,name,phone,email,province,address,note,payment,subtotal,shipping,shipping_quoted,
                                  total,form_token) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (code, form["name"], form["phone"], form["email"], form["province"], form["address"], form["note"],
             form["payment"], summary.subtotal, shipping or 0, int(shipping is not None),
             summary.subtotal + (shipping or 0), token or None))
    except sqlite3.IntegrityError:  # hai yêu cầu cùng token đến cùng lúc: yêu cầu kia đã tạo đơn
        db.rollback()
        existing = code_for_token(token)
        if existing:
            return existing
        raise
    for line in summary.lines:
        db.execute("""INSERT INTO order_items(order_id,product_id,variation_id,name,variant,sku,price,qty,image)
                      VALUES (?,?,?,?,?,?,?,?,?)""",
                   (cur.lastrowid, line["product_id"], line["variation_id"], line.get("name_vi") or line["name"], line["variant"],
                    line["sku"], line["price"], line["qty"], line["image"]))
    db.commit()
    return code


def code_for_token(token):
    row = get_db().execute("SELECT code FROM orders WHERE form_token=?", (token,)).fetchone()
    return row[0] if row else None


def find(code):
    """(đơn, các dòng hàng) hoặc (None, [])."""
    db = get_db()
    o = db.execute("SELECT * FROM orders WHERE code=?", (code,)).fetchone()
    if not o:
        return None, []
    return dict(o), [dict(i) for i in db.execute("SELECT * FROM order_items WHERE order_id=? ORDER BY id", (o["id"],))]


def phone_matches(order, phone):
    return normalize_phone(order["phone"]) == normalize_phone(phone)


def shipping_text(o):
    """Dòng 'Vận chuyển' của một đơn: số tiền, 'Miễn phí', hoặc 'Báo sau' khi nhân viên chưa báo phí."""
    if o["shipping"]:
        return vnd(o["shipping"])
    if o["shipping_quoted"] or o["subtotal"] >= current_app.config["FREE_SHIPPING_FROM"]:
        return tr("Miễn phí")
    return tr("Báo sau")
