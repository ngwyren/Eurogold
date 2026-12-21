"""Các nhóm trang (blueprint). Tên endpoint = <nhóm>.<hàm>, ví dụ url_for("shop.product", slug=…).

  shop      trang chủ, danh mục, khuyến mãi, tìm kiếm, trang sản phẩm      templates/shop/
  cart      giỏ hàng (xem, thêm, sửa số lượng)                             templates/cart/
  orders    đặt hàng, xem đơn, tra cứu đơn                                 templates/orders/
  content   tin tức, trang chính sách, liên hệ                             templates/content/
  seo       robots.txt, sitemap.xml, security.txt, chuyển hướng link cũ    (không có template)
  admin     trang quản trị /quan-tri (store/admin.py)                      templates/admin/
"""
from flask import g, jsonify, redirect, render_template, request
from werkzeug.exceptions import HTTPException

from ..i18n import gettext as tr
from .common import wants_json


def init_app(app):
    from . import cart, content, orders, seo, shop
    for module in (shop, cart, orders, content, seo):
        app.register_blueprint(module.bp)

    hotline = app.config["HOTLINE"]

    def error_page(code, title, message):
        """Trang lỗi; nếu yêu cầu đến từ JS (Accept: application/json) thì trả JSON để JS báo đúng lý do."""
        if wants_json():
            return jsonify({"ok": False, "error": message}), code
        g.error_page = True                         # nút đổi ngôn ngữ dẫn về trang chủ (store/i18n.py: links)
        return render_template("error.html", code=code, title=title, message=message), code

    def without_slash():
        """/tin-tuc/ → /tin-tuc nếu link không có / là một trang có thật."""
        path = request.path
        if request.method not in ("GET", "HEAD") or len(path) < 2 or not path.endswith("/"):
            return None
        target = path.rstrip("/")
        try:
            endpoint, _ = app.url_map.bind("localhost").match(target, method="GET")
        except HTTPException:
            return None
        if endpoint.startswith("seo.old_"):   # route bắt link cũ nhận mọi tên: không chứng minh trang có thật
            return None
        qs = request.query_string.decode("latin-1")
        return redirect(target + ("?" + qs if qs else ""), 301)

    @app.errorhandler(404)
    def not_found(_):
        moved = without_slash()
        if moved:
            return moved
        return error_page(404, tr("Không tìm thấy trang"), tr("Trang không còn, hoặc sản phẩm đã ngừng bán."))

    @app.errorhandler(400)
    def bad_request(e):
        return error_page(400, tr("Không gửi được yêu cầu"), e.description)

    @app.errorhandler(500)
    def server_error(_):
        return error_page(500, tr("Có lỗi xảy ra"), tr("Hệ thống đang gặp sự cố. Vui lòng thử lại, hoặc gọi %(phone)s để đặt hàng.", phone=hotline))
