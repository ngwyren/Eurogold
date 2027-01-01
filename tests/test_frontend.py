"""Giao diện: gói CSS/JS khớp mã nguồn, template giữ quy ước, lỗi trả JSON cho JS."""
import json
import os
import re
import tempfile

from store.assets import BUNDLES, SRC, Assets
from store.config import ROOT

from .base import StoreTest

TEMPLATES = os.path.join(ROOT, "templates")

# style="" trong template chỉ dùng cho giá trị tính lúc chạy, không dùng để trang trí (trang trí đặt trong assets/css).
ALLOWED_STYLE = re.compile(r"""^(--[ik]:[^;"]+|\{\{ fill\([^)]*\) \}\}|--p:\{\{ free\.pct \}\}%|--ar:\{\{ [a-z]+\.image_ar \}\})$""")


def template_files():
    for folder, _, files in os.walk(TEMPLATES):
        for f in files:
            if f.endswith(".html"):
                path = os.path.join(folder, f)
                with open(path, encoding="utf-8") as fh:
                    yield os.path.relpath(path, TEMPLATES), fh.read()


class AssetsTest(StoreTest):
    def test_every_source_file_is_bundled(self):
        self.assertEqual(Assets(tempfile.mkdtemp()).unlisted(), [])

    def test_built_files_match_sources(self):
        """static/ phải khớp assets/: bản triển khai chỉ có static/ vẫn chạy đúng mã mới nhất."""
        with tempfile.TemporaryDirectory() as out:
            fresh = Assets(out)
            for name in BUNDLES:
                fresh.build(name)
                with open(os.path.join(out, name), encoding="utf-8") as a, \
                     open(os.path.join(self.app.static_folder, name), encoding="utf-8") as b:
                    self.assertEqual(a.read(), b.read(), f"static/{name} cũ hơn mã nguồn: chạy flask --app app assets")

    def test_bundle_order(self):
        """Biến thiết kế nạp trước mọi CSS khác; motion.css nạp cuối để quyết định chuyển động; core.js đứng đầu JS."""
        site = BUNDLES["css/site.css"]
        self.assertEqual(site[:3], ["css/fonts.css", "css/tokens.css", "css/base.css"])
        self.assertEqual(site[-1], "css/motion.css")
        self.assertEqual(BUNDLES["js/site.js"][0], "js/core.js")

    def test_asset_urls_carry_content_version(self):
        html = self.client.get("/").get_data(as_text=True)
        for name in ["css/site.css", "js/site.js", "js/kitchen3d.js"]:
            self.assertRegex(html, re.escape(f"/static/{name}?v=") + r"[0-9a-f]{10}\b", name)

    def test_kitchen_modules_resolve(self):
        """Gian bếp 3D nạp Three.js bằng import tương đối: mọi file được import đều có thật, và
        tools/export_static.py lần theo được (bản tĩnh chép kèm)."""
        import posixpath
        import sys
        sys.path.insert(0, os.path.join(ROOT, "tools"))
        from export_static import JS_IMPORT
        seen, todo = set(), ["/static/js/kitchen3d.js"]
        while todo:
            ref = todo.pop()
            path = os.path.join(ROOT, ref.lstrip("/"))
            self.assertTrue(os.path.isfile(path), ref)
            with open(path, encoding="utf-8") as f:
                for spec in JS_IMPORT.findall(f.read()):
                    dep = posixpath.normpath(posixpath.join(posixpath.dirname(ref), spec))
                    if dep not in seen:
                        seen.add(dep)
                        todo.append(dep)
        self.assertIn("/static/vendor/three/addons/RoundedBoxGeometry.js", seen)

    def test_colours_come_from_tokens(self):
        """Ngoài tokens.css, CSS không viết mã màu hex trực tiếp.
        Bỏ qua mask-image: ở đó #000 chỉ nghĩa là "đục hoàn toàn", không phải màu hiển thị."""
        for folder, _, files in os.walk(os.path.join(SRC, "css")):
            for f in files:
                rel = os.path.relpath(os.path.join(folder, f), SRC)
                if rel == "css/tokens.css":
                    continue
                with open(os.path.join(folder, f), encoding="utf-8") as fh:
                    css = re.sub(r"/\*.*?\*/", "", fh.read(), flags=re.S)
                css = re.sub(r"(-webkit-)?mask(-image)?:[^;}]*", "", css)
                self.assertEqual(re.findall(r"#[0-9a-fA-F]{3,8}\b", css), [], rel)

    def test_suggestions_readable_on_dark_header(self):
        """Hộp gợi ý tìm kiếm nền trắng nằm trong đầu trang; đầu trang đổi sang chữ trắng khi ở trên phần đen
        (.on-dark) thì chữ trong hộp vẫn phải tối (lỗi chữ trắng trên nền trắng ở trang chủ, 01/01/2027)."""
        def rule(name, selector):
            with open(os.path.join(SRC, "css", "components", name), encoding="utf-8") as fh:
                css = re.sub(r"/\*.*?\*/", "", fh.read(), flags=re.S)
            return re.search(r"(?m)^" + re.escape(selector) + r"\{([^}]*)\}", css).group(1)
        self.assertIn(";color:var(--fg);", rule("header.css", ".suggest"))
        self.assertNotIn("--muted:", rule("glass.css", ".hdr.on-dark .hdr-in.glass"))

    def test_hidden_cards_are_never_reverted(self):
        """Phần tử ẩn theo cỡ màn hình không được bật lại bằng display:revert: giá trị đó trả thẻ <article> về
        display:block, thẻ mất lưới bên trong và ảnh hết vuông (lỗi ở lưới 3 cột, 20/12). Chia các khoảng bề rộng
        tách rời nhau và chỉ dùng display:none."""
        for folder, _, files in os.walk(os.path.join(SRC, "css")):
            for f in files:
                rel = os.path.relpath(os.path.join(folder, f), SRC)
                with open(os.path.join(folder, f), encoding="utf-8") as fh:
                    css = re.sub(r"/\*.*?\*/", "", fh.read(), flags=re.S)
                self.assertNotIn("display:revert", css, rel)

    def test_news_images_are_never_cropped(self):
        """Ảnh tin tức hiện trọn trong khung (chủ shop, 20/12: "tránh cắt ảnh"): không dùng object-fit:cover."""
        with open(os.path.join(SRC, "css", "pages", "content.css"), encoding="utf-8") as fh:
            css = re.sub(r"/\*.*?\*/", "", fh.read(), flags=re.S)
        self.assertNotIn("object-fit:cover", css)


class MotionConventionTest(StoreTest):
    def read_tree(self, sub, ext):
        for folder, _, files in os.walk(os.path.join(SRC, sub)):
            for f in files:
                if f.endswith(ext):
                    path = os.path.join(folder, f)
                    with open(path, encoding="utf-8") as fh:
                        yield os.path.relpath(path, SRC), fh.read()

    def test_show_and_hide_go_through_eg_show(self):
        """Hiệu ứng vào thì có hiệu ứng ra: JS không tự đặt el.hidden (ẩn tức thì) mà gọi EG.show(el, on).
        Ngoại lệ: core.js (chính EG.show) và ảnh nhỏ bên trong thông báo (thông báo đã có hiệu ứng riêng)."""
        allowed = {("js/core.js", "el.hidden"), ("js/features/cart.js", "img.hidden")}
        for rel, text in self.read_tree("js", ".js"):
            for target in re.findall(r"([\w.]+\.hidden)\s*=(?!=)", text):
                self.assertIn((rel, target), allowed, f"{rel}: {target} = … (dùng EG.show)")

    def test_scrollbars_hidden_in_one_place(self):
        """Thanh cuộn ẩn trên toàn web bằng một quy tắc trong base.css; file khác không cần nhắc lại."""
        for rel, text in self.read_tree("css", ".css"):
            if rel != "css/base.css":
                self.assertNotIn("scrollbar", text, rel)
        with open(os.path.join(SRC, "css/base.css"), encoding="utf-8") as fh:
            self.assertIn("*{scrollbar-width:none}", fh.read())


class TemplateConventionTest(StoreTest):
    def test_no_inline_style_blocks(self):
        for rel, text in template_files():
            self.assertNotIn("<style", text, rel)

    def test_inline_style_only_for_runtime_values(self):
        for rel, text in template_files():
            for value in re.findall(r'style="([^"]*)"', text):
                self.assertRegex(value, ALLOWED_STYLE, rel)

    def test_no_inline_scripts(self):
        """CSP chỉ cho script từ chính web (script-src 'self'): script nội tuyến sẽ bị chặn."""
        for rel, text in template_files():
            for attrs in re.findall(r"<script([^>]*)>", text):
                # khối dữ liệu (JSON-LD, bảng dịch cho JS) không phải mã chạy được: CSP không chặn
                self.assertTrue("src=" in attrs or "application/ld+json" in attrs or 'type="application/json"' in attrs,
                                f"{rel}: <script{attrs}>")
            self.assertNotRegex(text, r"\son[a-z]+=\"", rel)


class JsonErrorTest(StoreTest):
    """JS (EG.post) luôn nhận JSON {ok: false, error}, kể cả khi lỗi; trình duyệt thường vẫn nhận trang HTML."""

    def test_csrf_failure_as_json(self):
        p = self.simple_product()
        r = self.client.post("/gio-hang/them", data={"product_id": p["id"]}, headers={"Accept": "application/json"})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.mimetype, "application/json")
        body = json.loads(r.data)
        self.assertFalse(body["ok"])
        self.assertTrue(body["error"])

    def test_csrf_failure_as_page(self):
        p = self.simple_product()
        r = self.client.post("/gio-hang/them", data={"product_id": p["id"]})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.mimetype, "text/html")

    def test_not_found_as_json(self):
        r = self.client.get("/khong-co-trang-nay", headers={"Accept": "application/json"})
        self.assertEqual(r.status_code, 404)
        self.assertEqual(json.loads(r.data)["ok"], False)
        self.assertEqual(self.client.get("/khong-co-trang-nay").mimetype, "text/html")

    def test_add_unknown_product_as_json(self):
        r = self.post("/gio-hang/them", {"product_id": 999999999}, json=True)
        self.assertEqual(r.mimetype, "application/json")
        self.assertFalse(json.loads(r.data)["ok"])
