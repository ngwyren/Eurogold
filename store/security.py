"""Bảo mật dùng chung: mã chống giả mạo (CSRF), header bảo mật, bộ nhớ đệm, giới hạn số lần thử."""
import ipaddress
import secrets
import time

from flask import abort, request, session

from . import i18n
from .i18n import gettext as tr

CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; "
       "img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; "
       "form-action 'self'; frame-ancestors 'none'")

# Trang có dữ liệu riêng của khách hoặc quản trị: không lưu cache, không cho Google lập chỉ mục
PRIVATE_PATHS = ("/quan-tri", "/gio-hang", "/thanh-toan", "/don-hang", "/tra-cuu-don")

YEAR = 60 * 60 * 24 * 365
WEEK = 60 * 60 * 24 * 7


def safe_equal(a, b):
    """So sánh chuỗi chống dò thời gian; chấp nhận ký tự có dấu (compare_digest với str chỉ nhận ASCII)."""
    return secrets.compare_digest(str(a).encode("utf-8"), str(b).encode("utf-8"))


def client_ip():
    """IP của khách để giới hạn số lần thử. IPv6 tính theo dải /64: một khách có cả dải, đổi địa chỉ không lách được."""
    ip = request.remote_addr or "?"
    if ":" in ip:
        try:
            return str(ipaddress.ip_network(ip + "/64", strict=False))
        except ValueError:
            pass
    return ip


class RateLimiter:
    """Giới hạn số lần thử theo khóa (thường là IP) trong một khoảng thời gian.

    Lưu trong bộ nhớ của từng tiến trình: chạy 3 tiến trình gunicorn thì giới hạn thực tế gấp 3.
    """

    def __init__(self, limit, window):
        self.limit, self.window, self.hits = limit, window, {}

    def _recent(self, key, now):
        return [t for t in self.hits.get(key, []) if now - t < self.window]

    def blocked(self, key):
        """Đã chạm giới hạn chưa (không tính thêm lần nào)."""
        return len(self._recent(key, time.time())) >= self.limit

    def record(self, key):
        """Tính thêm một lần thử."""
        now = time.time()
        self.hits[key] = self._recent(key, now) + [now]
        if len(self.hits) > 5000:  # dọn khóa cũ để không phình bộ nhớ
            self.hits = {k: v for k, v in self.hits.items() if v and now - v[-1] < self.window}

    def hit(self, key):
        """Tính một lần thử; trả về False nếu đã quá giới hạn (lần bị chặn không được tính)."""
        if self.blocked(key):
            return False
        self.record(key)
        return True


def csrf_token():
    if "csrf" not in session:
        session["csrf"] = secrets.token_urlsafe(24)
    return session["csrf"]


def init_app(app):
    app.jinja_env.globals["csrf_token"] = csrf_token

    @app.before_request
    def check_csrf():
        """Mọi POST phải mang mã CSRF của phiên: trong form (trường csrf) hoặc header X-CSRF (fetch)."""
        if request.method == "POST":
            sent = request.form.get("csrf") or request.headers.get("X-CSRF") or ""
            if not sent or not safe_equal(sent, session.get("csrf", "")):
                abort(400, tr("Phiên làm việc đã hết hạn. Vui lòng tải lại trang và thử lại."))

    @app.after_request
    def headers(resp):
        h = resp.headers
        h.setdefault("Content-Security-Policy", CSP)
        h.setdefault("X-Content-Type-Options", "nosniff")
        h.setdefault("X-Frame-Options", "DENY")
        h.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        h.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
        if app.config["SESSION_COOKIE_SECURE"]:
            h.setdefault("Strict-Transport-Security", "max-age=31536000")
        path = request.path
        if i18n.current() != i18n.DEFAULT:      # /en/gio-hang → /gio-hang, để các quy tắc theo đường dẫn bên dưới vẫn đúng
            path = path[len(i18n.current()) + 1:] or "/"
        if resp.mimetype == "text/html" and not path.startswith("/quan-tri"):
            h.setdefault("Speculation-Rules", '"/speculation-rules.json"')
        if path.startswith(PRIVATE_PATHS):
            h["Cache-Control"] = "no-store"
            h.setdefault("X-Robots-Tag", "noindex, nofollow")
        elif resp.mimetype == "text/html":
            h.setdefault("Cache-Control", "private, no-cache")   # mỗi khách một bản: không lưu chung ở proxy, CDN
        elif path.startswith("/static/") and resp.status_code in (200, 304):
            # File có dấu phiên bản (?v= hoặc tên font có số phiên bản) không bao giờ đổi nội dung: giữ 1 năm.
            # Ảnh sản phẩm có thể được thay khi nhập lại dữ liệu: giữ 1 tuần.
            versioned = "v" in request.args or path.startswith("/static/fonts/")
            h["Cache-Control"] = f"public, max-age={YEAR}, immutable" if versioned else f"public, max-age={WEEK}"
        return resp
