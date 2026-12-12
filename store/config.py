"""Cấu hình ứng dụng: đọc từ biến môi trường, có giá trị mặc định để chạy thử ngay trên máy.

Thông tin cửa hàng (hotline, showroom, tài khoản ngân hàng…) cũng nằm ở đây:
sửa một chỗ, mọi trang dùng giá trị mới.
"""
import os
import secrets

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INSTANCE = os.path.join(ROOT, "instance")
DATA = os.path.join(ROOT, "data")


def _instance_secret(name, make):
    """Đọc bí mật trong instance/<name>, lần đầu chạy thì tạo.

    Ghi ra file tạm rồi os.link: nhiều tiến trình gunicorn khởi động cùng lúc vẫn dùng chung một giá trị,
    và không tiến trình nào đọc phải file đang ghi dở.
    """
    os.makedirs(INSTANCE, exist_ok=True)
    path = os.path.join(INSTANCE, name)
    if not os.path.exists(path):
        tmp = f"{path}.{os.getpid()}.tmp"
        with open(tmp, "w") as f:
            f.write(make())
        os.chmod(tmp, 0o600)
        try:
            os.link(tmp, path)
        except FileExistsError:
            pass
        finally:
            os.unlink(tmp)
    try:
        os.chmod(path, 0o600)   # file chép từ máy khác có thể mở quyền đọc cho mọi người
    except OSError:
        pass
    with open(path) as f:
        return f.read().strip()


def load(env=os.environ):
    fee = env.get("SHIPPING_FEE")
    site_url = env.get("SITE_URL", "").rstrip("/")
    secure = env.get("SESSION_COOKIE_SECURE")
    return {
        # Bí mật: ưu tiên biến môi trường, không có thì tạo ngẫu nhiên và lưu trong instance/
        "SECRET_KEY": env.get("SECRET_KEY") or _instance_secret("secret_key", lambda: secrets.token_hex(32)),
        "ADMIN_PASSWORD": env.get("ADMIN_PASSWORD") or _instance_secret("admin_password", lambda: secrets.token_urlsafe(12)),

        # Dữ liệu
        "DATABASE": env.get("DATABASE", os.path.join(INSTANCE, "store.db")),
        "DATA_DIR": DATA,

        # Phiên đăng nhập và cookie
        "SESSION_COOKIE_HTTPONLY": True,
        "SESSION_COOKIE_SAMESITE": "Lax",
        # Mặc định bật khi SITE_URL là https (kèm header HSTS); đặt SESSION_COOKIE_SECURE=0 để tắt hẳn
        "SESSION_COOKIE_SECURE": secure == "1" if secure not in (None, "") else site_url.startswith("https://"),
        "PERMANENT_SESSION_LIFETIME": 60 * 60 * 24 * 3,  # chỉ phiên quản trị là "permanent": tự đăng xuất sau 3 ngày

        # Triển khai
        "SITE_URL": site_url,  # nên đặt khi chạy thật, xem README
        "TRUST_PROXY": env.get("TRUST_PROXY") == "1",
        # Bản xem thử tĩnh (tools/export_static.py): ẩn giỏ hàng, tra cứu đơn; tìm kiếm chạy trên trình duyệt.
        # STATIC_BASE: thư mục con của trang trên GitHub Pages, ví dụ "/Eurogold-xem-thu".
        "STATIC_SITE": env.get("STATIC_SITE") == "1",
        "STATIC_BASE": env.get("STATIC_BASE", "").rstrip("/"),

        # Bán hàng. Ngưỡng miễn phí vận chuyển tối thiểu 1₫ để thanh tiến độ không chia cho 0.
        "FREE_SHIPPING_FROM": max(1, int(env.get("FREE_SHIPPING_FROM", 5_000_000))),
        "SHIPPING_FEE": int(fee) if fee not in (None, "") else None,  # None: nhân viên báo phí khi gọi xác nhận

        # Thông tin cửa hàng
        "HOTLINE": "0936 996 226",
        "TEL": "02432 008 846",
        "EMAIL": "phukieneurogold.eu@gmail.com",
        "SHOWROOMS": [("Hà Nội", "Số 9, Ngõ 8, Trần Quang Diệu, Đống Đa"),
                      ("TP. Hồ Chí Minh", "001 Lô B, Hẻm 193, Đường Số 20, Phường 5, Gò Vấp")],
        # Mặc định lấy từ trang "Hướng dẫn thanh toán" của web cũ. Xác nhận lại với khách trước khi mở bán.
        "BANK_NAME": env.get("BANK_NAME", "Techcombank"),
        "BANK_ACCOUNT": env.get("BANK_ACCOUNT", "19033829007017"),
        "BANK_HOLDER": env.get("BANK_HOLDER", "Hoàng Thị Thu Trang"),
    }
