"""Bản xem thử tĩnh (STATIC_SITE, tools/export_static.py): không còn phần cần máy chủ, phân trang thành file riêng."""
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from urllib.parse import unquote

from store import create_app

from .base import StoreTest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SERVER_ONLY = re.compile(r'(href|action)="/(gio-hang|thanh-toan|tra-cuu-don|don-hang|quan-tri|api/)')


class StaticSiteTest(StoreTest):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.static = create_app({"TESTING": True, "DATABASE": cls.db_path, "STATIC_SITE": True, "STATIC_BASE": "/x"})

    def get(self, path):
        r = self.static.test_client().get(path)
        self.assertEqual(r.status_code, 200, path)
        return r.get_data(as_text=True)

    def test_language_links_keep_the_page_number(self):
        """Bản tĩnh không đọc ?trang=: link sang ngôn ngữ khác ở trang 2 phải trỏ tới file "-trang-2" của ngôn ngữ đó."""
        html = self.get("/danh-muc/phu-kien-tu-bep?trang=2")
        self.assertRegex(html, r'href="[^"]*/en/danh-muc/phu-kien-tu-bep-trang-2"')
        self.assertNotRegex(html, r'href="[^"]*/en/danh-muc/phu-kien-tu-bep\?trang=2"')

    def test_no_server_features(self):
        p = self.simple_product()
        for path in ("/", "/danh-muc/phu-kien-tu-bep", f"/sp/{p['slug']}", "/lien-he", "/tim-kiem"):
            html = self.get(path)
            self.assertIsNone(SERVER_ONLY.search(html), path)
            self.assertNotIn('name="csrf"', html, path)
            self.assertNotIn("data-add=", html, path)
            self.assertIn('<html lang="vi" data-lang="vi" data-static data-base="/x">', html, path)
            self.assertIn('<meta name="robots" content="noindex">', html, path)
            self.assertEqual(html.count('name="robots"'), 1, path)
            self.assertEqual(html.count('property="og:image"'), 1, path)
        self.assertIn("Nhắn Zalo nhận catalogue", self.get("/lien-he"))
        product = self.get(f"/sp/{p['slug']}")
        self.assertNotIn('id="addBtn"', product)
        self.assertIn('id="stickyCall"', product)                 # có giá nhưng không mua được: thanh gọi, Zalo
        self.assertNotIn('id="sort"', self.get("/danh-muc/phu-kien-tu-bep"))
        self.assertIn('id="srGrid"', self.get("/tim-kiem"))

    def test_search_page_loads_list_early_and_keeps_footer_still(self):
        """Trang tìm kiếm tĩnh: danh sách sản phẩm nạp trước từ <head>, khung giữ sẵn một màn hình để chân trang không nhảy."""
        for path, url in (("/tim-kiem", "/search.json"), ("/en/tim-kiem", "/en/search.json")):
            html = self.get(path)
            self.assertIn(f'<link rel="preload" as="fetch" crossorigin href="{url}">', html)
            self.assertIn('class="wrap sr-page"', html)
        for html in (self.get("/danh-muc/phu-kien-tu-bep"), self.client.get("/tim-kiem?q=gia").get_data(as_text=True)):
            self.assertNotIn("search.json", html)
            self.assertNotIn("sr-page", html)

    def test_pager_links_to_separate_files(self):
        html = self.get("/danh-muc/phu-kien-tu-bep?trang=2")
        pager = re.search(r'<nav class="pager[^"]*".*?</nav>', html, re.S).group(0)
        self.assertIn('href="/danh-muc/phu-kien-tu-bep"', pager)            # trang 1: không có đuôi
        self.assertIn('href="/danh-muc/phu-kien-tu-bep-trang-3"', pager)
        self.assertNotIn("?trang=", pager)

    def test_normal_site_unchanged(self):
        html = self.client.get("/danh-muc/phu-kien-tu-bep").get_data(as_text=True)
        self.assertIn('name="csrf"', html)
        self.assertIn("?trang=2", html)
        self.assertNotIn("data-static", html)


class SlimJsTest(unittest.TestCase):
    """slim_js: bản đưa lên link bỏ chú thích đứng riêng dòng, không được đụng tới mã."""

    def setUp(self):
        sys.path.insert(0, os.path.join(ROOT, "tools"))

    def test_keeps_code_and_license(self):
        from export_static import slim_js
        src = ("/**\n * @license\n * MIT\n */\nimport { a } from './a.js';\n/* mô tả */\n  // ghi chú\n"
               "/* x */ const u = 'https://a.vn'; // cuối dòng\nconst t = `/* glsl */ b`;\n/** tài liệu\n * dài */\nf();\n")
        self.assertEqual(slim_js(src), "/**\n * @license\n * MIT\n */\nimport { a } from './a.js';\n"
                         "/* x */ const u = 'https://a.vn'; // cuối dòng\nconst t = `/* glsl */ b`;\nf();\n")

    def test_three_is_much_lighter(self):
        from export_static import JS_IMPORT, slim_js
        with open(os.path.join(ROOT, "static", "vendor", "three", "three.core.js"), encoding="utf-8") as f:
            src = f.read()
        out = slim_js(src)
        self.assertLess(len(out), len(src) * 0.6)
        self.assertIn("@license", out)
        self.assertEqual(JS_IMPORT.findall(src), JS_IMPORT.findall(out))


class AvifTest(unittest.TestCase):
    def test_tiled_avif_has_even_sides(self):
        """macOS chia ảnh AVIF lớn thành nhiều ô; ảnh chia ô mà cạnh lẻ thì Chrome chỉ vẽ ra ô trắng."""
        blank = []
        for folder, _, names in os.walk(os.path.join(ROOT, "static", "thumbs")):
            for name in names:
                if not name.endswith(".avif"):
                    continue
                with open(os.path.join(folder, name), "rb") as f:
                    head = f.read(4096)
                sizes = [(int.from_bytes(head[m.end() + 4:m.end() + 8], "big"), int.from_bytes(head[m.end() + 8:m.end() + 12], "big"))
                         for m in re.finditer(b"ispe", head)]
                if b"grid" in head and any(side % 2 for side in max(sizes)):
                    blank.append(name)
        self.assertEqual(blank, [])


class ExportTest(unittest.TestCase):
    """Chạy tools/export_static.py thật trên một thư mục tạm (mất khoảng 15 giây, cần sips/swift của macOS)."""

    @unittest.skipUnless(sys.platform == "darwin", "cần swift của macOS để đổi ảnh")
    def test_export(self):
        with tempfile.TemporaryDirectory(prefix="eurogold-static-") as out:
            run = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "export_static.py"), out,
                                  "--base", "/x", "--site", "https://example.test/x"],
                                 capture_output=True, text=True, cwd=ROOT)
            self.assertEqual(run.returncode, 0, run.stderr[-2000:])
            self.assertNotIn("Link hỏng", run.stdout)
            self.assertNotIn("Thiếu file", run.stdout)
            self.assertNotIn("Không đổi được", run.stdout)
            for name in ("index.html", "404.html", "tim-kiem.html", "tin-tuc.html", "tin-tuc/index.html", ".nojekyll", "static/og-cover.jpg"):
                self.assertTrue(os.path.isfile(os.path.join(out, name)), name)
            with open(os.path.join(out, "index.html"), encoding="utf-8") as f:
                home = f.read()
            # mọi đường dẫn tuyệt đối đều nằm trong thư mục con /x
            self.assertEqual(re.findall(r'=["\']/(?!/|x["\'/])[^"\']*', home), [])
            with open(os.path.join(out, "search.json"), encoding="utf-8") as f:
                index = json.load(f)
            self.assertTrue(index and all(it["u"].startswith("/x/sp/") for it in index))
            self.assertFalse(any(it.get("i", "").endswith(".png") for it in index))
            for it in index[:50]:
                if "i" in it:
                    self.assertTrue(os.path.isfile(os.path.join(out, it["i"][len("/x/"):])), it["i"])
            # bản AVIF mà search.js tự ghép tên (thẻ kết quả, ảnh gợi ý) phải có thật
            light = [it["i"] + ext for it in index if it.get("a") for ext in (".avif", ".xs.avif")]
            self.assertEqual([p for p in light if not os.path.isfile(os.path.join(out, unquote(p[len("/x/"):])))], [])
            if os.path.isdir(os.path.join(ROOT, "static", "thumbs")):
                self.assertTrue(light)
