"""Giao diện: gói CSS/JS khớp mã nguồn, template giữ quy ước, lỗi trả JSON cho JS."""
import json
import os
import re
import tempfile
from unittest import mock

from store import catalog
from store.assets import BUNDLES, SRC, Assets, slim_css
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
        self.assertEqual(len([s for s in seen if s.startswith("/static/vendor/three/three.min.")]), 1, seen)

    def test_three_bundle_has_every_name_used(self):
        """Three.js gói riêng (tools/vendor_three.sh) phải có đủ mọi THREE.Tên mà kitchen3d.js dùng, thiếu là 3D hỏng."""
        with open(os.path.join(SRC, "js", "kitchen3d.js"), encoding="utf-8") as fh:
            js = fh.read()
        with open(os.path.join(self.app.static_folder, "js", re.search(r"from '(\S+three\.min\.\w+\.js)'", js).group(1)), encoding="utf-8") as fh:
            exported = set(re.findall(r" as (\w+)", re.findall(r"export\{([^}]*)\}", fh.read())[-1]))
        self.assertEqual(set(re.findall(r"THREE\.(\w+)", js)) - exported, set(), "chạy tools/vendor_three.sh")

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

    def test_css_bundle_drops_comments(self):
        """CSS chặn trang hiện lên: gói gửi cho khách chỉ giữ dòng ghi tên file nguồn. Dấu /* trong chuỗi không phải chú thích."""
        self.assertEqual(slim_css('/* đầu\n dài */\na{content:"/* x */";color:red}  /* cuối */\n\n\n.b{margin:0/* y */auto}\n'),
                         'a{content:"/* x */";color:red}\n.b{margin:0 auto}')
        with open(os.path.join(self.app.static_folder, "css", "site.css"), encoding="utf-8") as fh:
            notes = re.findall(r"/\*.*?\*/", fh.read(), flags=re.S)
        self.assertEqual(len(notes), len(BUNDLES["css/site.css"]) + 1, notes[:3])

    def test_3d_library_yields_to_css(self):
        """Nạp trước Three.js và file mẫu ở mức ưu tiên thấp, để CSS và font về trước và chữ đầu trang hiện sớm.
        File mẫu phải trùng đường dẫn với data-models, không thì trình duyệt tải hai lần."""
        for url in ["/", "/danh-muc/phu-kien-tu-ao"]:
            html = self.client.get(url).get_data(as_text=True)
            links = re.findall(r'<link rel="(?:modulepreload|preload" as="fetch)"[^>]*>', html)
            self.assertEqual(len(links), 3, url)
            model = re.search(r'data-models="([^"]+)"', html).group(1)
            self.assertIn(f'href="{model}"', links[2])
            for link in links:
                self.assertIn('fetchpriority="low"', link)

    def test_listing_first_images_load_first(self):
        """Danh mục: bốn ảnh đầu tải ngay (điện thoại thấy cả 2 hàng), ảnh sau là lazy và chờ bốn ảnh này (image-hold.js).
        Chỉ tải ngay 2 ảnh thì ảnh 3 và 4 về sau hơn 5 giây trên 4G chậm (đo trên link chính 02/01/2027)."""
        html = self.client.get("/danh-muc/phu-kien-tu-bep").get_data(as_text=True)
        cards = re.findall(r'<img src="[^"]+"([^>]*)>', html[html.index('<div class="grid hold">'):])
        self.assertEqual(['loading="lazy"' in rest for rest in cards[:6]], [False] * 4 + [True] * 2)
        with open(os.path.join(self.app.static_folder, "css", "site.css"), encoding="utf-8") as fh:
            css = fh.read()
        self.assertIn(".hold{animation:hold 3s}", css)   # có hạn: JS hỏng thì ảnh vẫn hiện
        self.assertIn('.hold img[loading="lazy"]{display:var(--lazy,block)}', css)

    def test_cards_offer_avif_with_jpeg_fallback(self):
        """Ảnh có bản AVIF thì nằm trong <picture>, <img> JPEG giữ nguyên bên trong; không có bản AVIF thì chỉ còn <img>."""
        with mock.patch.object(catalog, "_avif", return_value="/static/thumbs/a.jpg.avif"):
            html = self.client.get("/danh-muc/phu-kien-tu-bep").get_data(as_text=True)
        grid = html[html.index('<div class="grid hold">'):]
        pictures = re.findall(r'<picture><source type="image/avif" srcset="/static/thumbs/a\.jpg\.avif"><img src="[^"]+"[^>]*></picture>', grid)
        self.assertEqual(len(pictures), grid.count('<article class="card'))
        with mock.patch.object(catalog, "_avif", return_value=""):
            self.assertNotIn("<picture>", self.client.get("/danh-muc/phu-kien-tu-bep").get_data(as_text=True))

    def test_avif_only_when_file_exists(self):
        with tempfile.TemporaryDirectory() as static:
            os.makedirs(os.path.join(static, "thumbs", "x"))
            open(os.path.join(static, "thumbs", "x", "co.png.avif"), "w").close()
            self.assertEqual(catalog._avif(static, "/static/media/x/co.png"), "/static/thumbs/x/co.png.avif")
            self.assertEqual(catalog._avif(static, "/static/media/x/khong.png"), "")
            self.assertEqual(catalog._avif(static, "/static/media/x/co.png", "lg"), "")   # mỗi cỡ một file riêng

    def test_product_page_images_offer_avif(self):
        """Trang sản phẩm: ảnh lớn dùng bản .lg, hàng ảnh nhỏ và hàng cùng dòng dùng bản .xs (không tải ảnh 520px cho ô 44px).
        <img> bên trong giữ nguyên src: chọn phân loại tìm ảnh theo src (gallery.js, buy.js)."""
        fake = lambda static, src, size="": f"/static/thumbs/{size or 'the'}.avif"   # noqa: E731
        with mock.patch.object(catalog, "_avif", side_effect=fake):
            html = self.client.get("/sp/may-hut-mui-euh05070wb").get_data(as_text=True)
        source = '<picture><source type="image/avif" srcset="/static/thumbs/%s.avif"><img '
        part = lambda a, b: html[html.index(a):html.index(b, html.index(a))]   # noqa: E731
        track, thumbs, family = part('id="gTrack"', "</figure>"), part('id="gThumbs"', "</div>"), part('class="scroller-list fam-list"', "</nav>")
        self.assertIn(source % "lg" + 'src="/static/media/', track)
        self.assertIn('fetchpriority="high"', track)
        self.assertEqual(thumbs.count(source % "xs"), thumbs.count("<button"))
        self.assertEqual(family.count(source % "xs"), family.count('class="fam '))
        for box in (track, thumbs, family):
            self.assertEqual(box.count("<picture>"), box.count("<img "))
        with open(os.path.join(self.app.static_folder, "css", "site.css"), encoding="utf-8") as fh:
            self.assertIn("picture source{display:none}", fh.read())   # <source> không được chiếm ô trong lưới .fam

    def test_description_images_offer_avif(self):
        """Ảnh trong mô tả: bọc <picture> khi có bản AVIF, giữ nguyên <img>; ảnh ngoài web và ảnh không có bản AVIF thì để yên."""
        inside, outside = '<img alt="a" src="/static/media/x/a.jpg" loading="lazy">', '<img src="https://vi.du/b.jpg" alt="">'
        with self.app.app_context():
            with mock.patch.object(catalog, "_avif", return_value="/static/thumbs/x/a.jpg.lg.avif"):
                self.assertEqual(catalog.light_images(f"<p>{inside}{outside}</p>"),
                                 f'<p><picture><source type="image/avif" srcset="/static/thumbs/x/a.jpg.lg.avif">{inside}</picture>{outside}</p>')
            with mock.patch.object(catalog, "_avif", return_value=""):
                self.assertEqual(catalog.light_images(inside), inside)

    def test_article_images_reserve_space(self):
        """Ảnh trong bài có sẵn width, height theo cỡ thật (tối đa 1200) để chữ không bị đẩy; ảnh đã ghi cỡ thì giữ nguyên."""
        img = '<img src="/static/media/x/a.jpg" alt="">'
        with self.app.app_context(), mock.patch.object(catalog, "_avif", return_value=""):
            for size, attrs in (((800, 606), ' width="800" height="606"'), ((2400, 1200), ' width="1200" height="600"'), (None, "")):
                catalog._img_size.cache_clear()
                with mock.patch("store.templating.image_size", return_value=size):
                    self.assertEqual(catalog.light_images(img), f'<img src="/static/media/x/a.jpg" alt=""{attrs}>')
            sized = '<img width="300" src="/static/media/x/a.jpg" alt="">'
            self.assertEqual(catalog.light_images(sized), sized)
        catalog._img_size.cache_clear()

    def test_news_images_offer_avif(self):
        """Trang tin tức và bài viết: ảnh bài đầu, ảnh bìa dùng bản lớn, thẻ bài dùng bản 520px; JPEG vẫn nằm bên trong."""
        with mock.patch.object(catalog, "_avif", side_effect=lambda folder, src, size="": f"/static/thumbs/k.{size or 'sm'}.avif"):
            news = self.client.get("/tin-tuc").get_data(as_text=True)
            hero = next(p for p in (self.client.get(u).get_data(as_text=True) for u in
                                    re.findall(r'class="post-card[^"]*" href="(/tin-tuc/[^"]+)"', news)) if "post-hero" in p)
        pic = r'<picture><source type="image/avif" srcset="/static/thumbs/k\.%s\.avif"><img src="/static/[^"]+" alt="" %s'
        self.assertRegex(news, r'class="post-lead[^>]*>\s*<span class="post-im"[^>]*>' + pic % ("lg", 'fetchpriority="high"'))
        self.assertRegex(hero, r'<figure class="post-hero"[^>]*>' + pic % ("lg", 'fetchpriority="high"'))
        cards = re.compile(r'<span class="post-im">' + pic % ("sm", 'loading="lazy"'))
        wide = re.compile(cards.pattern.replace(r"k\.sm", r"k\.lg"))        # hàng đôi bài lớn: bản nét hơn
        duo = re.search(r'<div class="posts duo">(.*?)</div>', news, re.S).group(1)
        self.assertEqual(len(wide.findall(duo)), duo.count('class="post-card'))
        self.assertGreater(len(wide.findall(duo)), 0)
        rest = news.replace(duo, "")
        for page in (rest, hero):
            self.assertEqual(len(cards.findall(page)), page.count('class="post-card'))

    def test_home_images_wait_for_kitchen(self):
        """Trang chủ: ảnh danh mục và hàng bán chạy (dưới màn hình đầu) chờ mã bếp 3D; kitchen3d.js chạy thì báo bằng data-k3."""
        html = self.client.get("/").get_data(as_text=True)
        self.assertEqual(re.findall(r'class="([^"]*\bhold)"', html), ["cats hold", "grid rows hold"])
        with open(os.path.join(SRC, "js", "kitchen3d.js"), encoding="utf-8") as fh:
            self.assertIn("root.dataset.k3 =", fh.read())

    def test_kitchen_buttons_keep_size(self):
        """Điện thoại: nút món được chọn không đổi cỡ (không đẩy các nút sau), và mờ sẵn lúc chờ tải nên không loé lên."""
        with open(os.path.join(SRC, "css", "pages", "kitchen.css"), encoding="utf-8") as fh:
            css = re.sub(r"/\*.*?\*/", "", fh.read(), flags=re.S)
        selected = re.findall(r"\.k3-zones a\.on\{([^}]*)\}", css)
        self.assertEqual(len(selected), 1)
        self.assertNotRegex(selected[0], r"grid|padding|width|font|border(?!-)|margin|display")
        self.assertRegex(css, r"\.k3-zones a\.on::after\{[^}]*position:absolute")
        self.assertRegex(css, r"\.k3:not\(\.k3-on,\.k3-off\) \.k3-zones\{position:relative[^}]*opacity:0\}")

    def test_header_buttons_keep_size(self):
        """Nút đầu trang không bị ô tìm kiếm ép hẹp: ở trang kết quả trên điện thoại, nút menu từng chỉ còn 20px (02/01/2027)."""
        with open(os.path.join(SRC, "css", "components", "header.css"), encoding="utf-8") as fh:
            self.assertRegex(fh.read(), r"\.hdr \.icon-btn\{[^}]*flex:none")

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
