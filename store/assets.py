"""Gộp mã nguồn giao diện (thư mục assets/) thành file trình duyệt tải (thư mục static/).

Mỗi phần giao diện là một file nhỏ trong assets/, dễ tìm và dễ sửa; trình duyệt vẫn chỉ tải một file
cho mỗi gói. Thứ tự gộp ghi trong BUNDLES: CSS sau đè CSS trước, nên token đứng đầu, ngoại lệ đứng cuối.

Cách làm việc:
  - Sửa file trong assets/, tải lại trang: máy chủ thấy file nguồn đổi thì gộp lại ngay.
  - Không sửa static/css/site.css, static/js/*.js: đó là file tự sinh, sẽ bị ghi đè.
  - Thêm file mới: thêm tên vào BUNDLES. Lệnh `flask --app app assets` báo file nào chưa có trong gói.
"""
import hashlib
import logging
import os
import re

from flask import url_for

from .config import ROOT

SRC = os.path.join(ROOT, "assets")

BUNDLES = {
    # Cửa hàng: mọi trang tải một file CSS này.
    "css/site.css": [
        # Nền tảng: font, biến thiết kế, mặc định của trình duyệt
        "css/fonts.css",
        "css/tokens.css",
        "css/base.css",
        # Thành phần dùng lại ở nhiều trang
        "css/components/button.css",       # nút, link, nhãn, chip
        "css/components/header.css",       # đầu trang, ô tìm kiếm, gợi ý
        "css/components/mega.css",         # menu sản phẩm (máy tính)
        "css/components/drawer.css",       # ngăn kéo menu (điện thoại)
        "css/components/toast.css",        # thông báo
        "css/components/card.css",         # thẻ sản phẩm, lưới thẻ
        "css/components/scroller.css",     # hàng cuộn ngang
        "css/components/form.css",         # ô nhập, chọn, tăng giảm số lượng
        "css/components/navigation.css",   # đường dẫn, thanh sắp xếp, phân trang, trạng thái trống
        "css/components/prose.css",        # văn bản dài từ web cũ
        "css/components/footer.css",
        "css/components/mark.css",         # chữ lớn tô chuyển xanh (con số, từ ngắn)
        # Từng trang
        "css/pages/home.css",
        "css/pages/kitchen.css",      # gian bếp 3D ở đầu trang chủ
        "css/pages/listing.css",
        "css/pages/product.css",
        "css/pages/cart.css",
        "css/pages/order.css",
        "css/pages/content.css",
        "css/components/glass.css",        # kính lỏng: đè nền, bóng của các khối nổi ở trên
        # Chuyển động: đứng cuối để trạng thái ẩn/hiện đè được kiểu của thành phần
        "css/motion.css",
    ],
    # Quản trị: tải thêm sau site.css, chỉ ở các trang /quan-tri.
    "css/admin.css": [
        "css/admin.css",
    ],
    # JS mọi trang. core.js đứng đầu: tạo window.EG mà các tính năng sau dùng.
    "js/site.js": [
        "js/core.js",
        "js/features/image-hold.js",       # ảnh bên dưới chờ thứ thấy trước (ảnh đầu, bếp 3D)
        "js/features/menu.js",             # menu sản phẩm (máy tính)
        "js/features/drawer.js",           # ngăn kéo menu (điện thoại)
        "js/features/search.js",           # gợi ý tìm kiếm
        "js/features/cart.js",             # thêm vào giỏ, huy hiệu, thông báo
        "js/features/cart-page.js",        # sửa số lượng trên trang giỏ hàng
        "js/features/forms.js",            # tăng giảm số lượng, sao chép, sắp xếp, đặt hàng
        "js/features/scrollers.js",        # hàng cuộn ngang
        "js/features/reveal.js",           # hiện dần khi cuộn tới
        "js/features/page-transition.js",  # ảnh bay giữa các trang
        "js/features/prefetch.js",         # tải trước trang khi rê chuột, chạm (bản tĩnh)
        "js/features/glass.js",            # kính lỏng: mép kính bẻ cong ánh sáng
        "js/features/lang.js",             # nút đổi ngôn ngữ: đóng khi bấm ra ngoài
        "js/features/tone.js",             # đầu trang đổi sang kính tối khi nằm trên phần nền đen
        "js/features/kitchen-wait.js",     # gian bếp 3D không dựng được: hiện lưới ô món
    ],
    # Chỉ trang sản phẩm (templates/shop/product.html), nạp sau site.js.
    "js/product.js": [
        "js/product/gallery.js",
        "js/product/buy.js",
        "js/product/description.js",
    ],
    # Chỉ trang chủ: gian bếp 3D (ES module, nạp Three.js từ static/vendor/three).
    "js/kitchen3d.js": [
        "js/kitchen3d.js",
    ],
}

COMMENT = {".css": ("/* ", " */"), ".js": ("/* ", " */")}
# Chuỗi trong nháy đứng trước để "/*" nằm trong chuỗi không bị coi là chú thích
CSS_NOTE = re.compile(r'''("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|/\*.*?\*/''', re.S)
log = logging.getLogger(__name__)


def _read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def slim_css(text):
    """Bỏ chú thích và dòng trống trong CSS. CSS chặn trang hiện lên, mà gần nửa dung lượng nén là chú thích cho người sửa."""
    text = CSS_NOTE.sub(lambda m: m.group(1) or " ", text)
    return re.sub(r"[ \t]*\n\s*", "\n", text).strip()


class Assets:
    def __init__(self, static_folder):
        self.static = static_folder
        self.enabled = os.path.isdir(SRC)  # bản triển khai chỉ có static/ thì phục vụ nguyên trạng
        self._signature, self._version = {}, {}

    def build(self, name):
        """Gộp một gói nếu file nguồn đã đổi; trả về mã phiên bản (băm nội dung) để chống cache cũ."""
        paths = [os.path.join(SRC, p) for p in BUNDLES[name]]
        signature = tuple(os.stat(p).st_mtime_ns for p in paths)
        if self._signature.get(name) == signature:
            return self._version[name]
        open_c, close_c = COMMENT[os.path.splitext(name)[1]]
        sources = "/".join(sorted({os.path.dirname(p) for p in BUNDLES[name]}))
        text = f"{open_c}FILE TỰ SINH từ assets/{sources}. Đừng sửa file này: sửa file nguồn, tải lại trang.{close_c}\n"
        slim = slim_css if name.endswith(".css") else str.rstrip
        for rel, path in zip(BUNDLES[name], paths):
            text += f"\n{open_c}── assets/{rel} ──{close_c}\n" + slim(_read(path)) + "\n"
        out = os.path.join(self.static, name)
        if not os.path.exists(out) or _read(out) != text:
            try:
                os.makedirs(os.path.dirname(out), exist_ok=True)
                tmp = f"{out}.{os.getpid()}.tmp"
                with open(tmp, "w", encoding="utf-8") as f:
                    f.write(text)
                os.replace(tmp, out)  # thay cả file một lần: trình duyệt không bao giờ nhận file ghi dở
            except OSError as e:  # thư mục chỉ đọc khi chạy thật: dùng bản đã gộp sẵn
                log.warning("Không ghi được %s: %s", out, e)
        self._signature[name] = signature
        self._version[name] = hashlib.sha1(text.encode("utf-8")).hexdigest()[:10]
        return self._version[name]

    def build_all(self):
        return {name: self.build(name) for name in BUNDLES}

    def unlisted(self):
        """File nguồn chưa nằm trong gói nào (thường do quên thêm vào BUNDLES)."""
        listed = {p for parts in BUNDLES.values() for p in parts}
        found = set()
        for folder, _, files in os.walk(SRC):
            for f in files:
                if f.endswith((".css", ".js")):
                    found.add(os.path.relpath(os.path.join(folder, f), SRC))
        return sorted(found - listed)

    def url(self, filename):
        """Đường dẫn file tĩnh kèm ?v=… để trình duyệt tải lại khi nội dung đổi (và giữ cache lâu khi không đổi)."""
        v = None
        if self.enabled and filename in BUNDLES:
            try:
                v = self.build(filename)
            except OSError as e:  # thiếu hoặc không đọc được file nguồn: báo rõ, vẫn phục vụ bản gộp gần nhất
                log.error("Không gộp được %s: %s", filename, e)
        if v is None:
            try:
                v = int(os.path.getmtime(os.path.join(self.static, filename)))
            except OSError:
                v = 0
        return url_for("static", filename=filename, v=v)


def init_app(app):
    assets = Assets(app.static_folder)
    app.extensions["assets"] = assets
    app.jinja_env.globals["asset"] = assets.url
    if assets.enabled:
        assets.build_all()

    @app.cli.command("assets")
    def assets_cmd():
        """Gộp lại toàn bộ CSS/JS từ assets/ ra static/."""
        for name, v in assets.build_all().items():
            print(f"  static/{name}  (phiên bản {v})")
        for rel in assets.unlisted():
            print(f"  Chú ý: assets/{rel} chưa có trong BUNDLES (store/assets.py), sẽ không được tải.")
