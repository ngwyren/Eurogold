"""Eurogold Store: ứng dụng Flask bán phụ kiện tủ bếp.

Bản đồ mã nguồn (sửa gì thì mở file nào):
  config.py      cấu hình, thông tin cửa hàng (hotline, showroom, ngân hàng)
  db.py          lược đồ SQLite, nâng cấp cơ sở dữ liệu, nạp data/catalog.json
  catalog.py     danh mục, sản phẩm, tìm kiếm, sắp xếp (chỉ đọc)
  cart.py        giỏ hàng trong phiên
  orders.py      kiểm tra form đặt hàng, tạo đơn, tìm đơn, trạng thái đơn
  content.py     trang chính sách và tin tức (data/pages.json, data/posts.json)
  security.py    CSRF, header bảo mật, cache, giới hạn số lần thử
  format.py      định dạng tiền, ngày
  templating.py  bộ lọc và hàm dùng trong template
  i18n.py        đa ngôn ngữ: /en, /zh, /ko, /ja; chữ giao diện _(), tên đã dịch (data/i18n/)
  assets.py      gộp CSS/JS từ assets/ ra static/
  views/         các trang, chia theo nhóm (xem views/__init__.py)
  admin.py       trang quản trị /quan-tri
"""
import logging
import mimetypes

import click

from flask import Flask

from . import assets, config, content, i18n, security, templating, views
from .config import ROOT
from .db import get_db, init_app as init_db, seed

log = logging.getLogger(__name__)
mimetypes.add_type("image/avif", ".avif")   # Python cũ chưa biết đuôi này, sẽ gửi ảnh như file tải về


def create_app(overrides=None):
    """Tạo ứng dụng. overrides: cấu hình thay thế (dùng khi kiểm thử, ví dụ cơ sở dữ liệu tạm)."""
    app = Flask(__name__, static_folder=f"{ROOT}/static", template_folder=f"{ROOT}/templates")
    app.config.update(config.load())
    app.config.update(overrides or {})

    if app.config["TRUST_PROXY"]:
        # Chạy sau Nginx: lấy IP thật của khách từ X-Forwarded-For (cần cho giới hạn số lần thử)
        from werkzeug.middleware.proxy_fix import ProxyFix
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)
    if not app.config["SITE_URL"] and not app.debug and not app.testing:
        log.warning("Chưa đặt SITE_URL: canonical và sitemap lấy tên miền theo yêu cầu. Nên đặt khi chạy thật.")

    init_db(app)
    i18n.init_app(app)
    security.init_app(app)
    content.init_app(app)
    templating.init_app(app)
    assets.init_app(app)
    views.init_app(app)

    from .admin import bp as admin_bp
    app.register_blueprint(admin_bp)
    i18n.add_routes(app)

    @app.cli.command("seed")
    @click.option("--reset", is_flag=True, help="Xoá danh mục, sản phẩm đang có trước khi nạp (đổi nguồn dữ liệu).")
    def seed_cmd(reset):
        """Nạp data/catalog.json vào cơ sở dữ liệu."""
        with app.app_context():
            n = seed(get_db(), f"{ROOT}/data/catalog.json", reset=reset)
        print(f"Đã nạp {n[0]} danh mục, {n[1]} sản phẩm.")

    return app
