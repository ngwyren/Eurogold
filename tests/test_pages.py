"""Mọi trang mở được; đầu vào lạ không làm sập máy chủ."""
import os
import re
import struct
import tempfile
import unittest

from .base import StoreTest


class PagesTest(StoreTest):
    def test_every_sitemap_url_opens(self):
        xml = self.client.get("/sitemap.xml").get_data(as_text=True)
        urls = [re.sub(r"^https?://[^/]+", "", u) for u in re.findall(r"<loc>([^<]+)</loc>", xml)]
        self.assertGreater(len(urls), 240)   # 220 sản phẩm, 26 danh mục, trang, bài viết
        failed = [u for u in urls if self.client.get(u).status_code != 200]
        self.assertEqual(failed, [])

    def test_missing_things_are_404(self):
        for url in ["/sp/khong-co", "/danh-muc/khong-co", "/tin-tuc/khong-co", "/trang/khong-co", "/khong-co/"]:
            self.assertEqual(self.client.get(url).status_code, 404, url)

    def test_odd_page_numbers(self):
        self.assertEqual(self.client.get("/khuyen-mai?trang=abc").status_code, 200)   # không phải số: trang 1
        self.assertEqual(self.client.get("/khuyen-mai?trang=-5").status_code, 200)    # số âm: trang 1
        self.assertEqual(self.client.get("/khuyen-mai?trang=9999").status_code, 404)  # quá số trang
        for url in ["/khuyen-mai", "/tim-kiem?q=gia", "/danh-muc/phu-kien-tu-bep"]:
            r = self.client.get(url + ("&" if "?" in url else "?") + "trang=99999999999999999999999")
            self.assertEqual(r.status_code, 404, url)  # trước đây: lỗi 500 (số quá lớn với SQLite)

    def test_sort_choice_survives_paging(self):
        r = self.client.get("/danh-muc/phu-kien-tu-bep?sap-xep=moi")
        self.assertIn("sap-xep=moi&amp;trang=2", r.get_data(as_text=True))

    def count(self, url):
        return int(re.search(r'class="count"[^>]*>(\d+) sản phẩm', self.text(self.client.get(url))).group(1))

    def test_search_wildcards_are_literal(self):
        self.assertGreater(self.count("/tim-kiem?q=gia"), 0)
        self.assertEqual(self.count("/tim-kiem?q=%25"), 0)  # "%" không còn khớp mọi sản phẩm
        self.assertEqual(self.count("/tim-kiem?q=_"), 0)

    def test_suggest(self):
        self.assertEqual(self.client.get("/api/goi-y?q=g").get_json(), {"total": 0, "items": []})
        d = self.client.get("/api/goi-y?q=gia bat").get_json()
        self.assertGreater(d["total"], 0)
        self.assertTrue(d["items"][0]["url"].startswith("/sp/"))
        for it in d["items"]:                                   # ảnh gợi ý 48px: dùng bản nhỏ 216px nếu có
            self.assertTrue(it["light"] in ("", it["image"] + ".xs.avif"), it)

    def test_legacy_links_redirect(self):
        self.assertEqual(self.client.get("/pc/thung-rac").status_code, 301)
        self.assertEqual(self.client.get("/chinh-sach-doi-tra/").headers["Location"], "/trang/chinh-sach-doi-tra")
        # Link của eurogold.com.vn: sản phẩm, danh mục, phân trang, giới thiệu (khi tên miền đó trỏ về web này)
        for url, to in [("/chau-rua-bat-chong-xuoc-euc18050ea", "/sp/chau-rua-bat-chong-xuoc-euc18050ea"),
                        ("/thung-rac", "/danh-muc/thung-rac"), ("/phu-kien-tu-bep/page/3", "/danh-muc/phu-kien-tu-bep?trang=3"),
                        ("/voi-rua-bat-evf118dr-eurogold", "/sp/voi-rua-bat-evf118dr"),
                        ("/gioi-thieu-chung-ve-cong-ty-co-phan-dau-tu-hoang-gia-chau-au-euroking", "/trang/gioi-thieu")]:
            r = self.client.get(url)
            self.assertEqual((r.status_code, r.headers.get("Location")), (301, to), url)

    def test_trailing_slash_redirects(self):
        for url, to in [("/tin-tuc/", "/tin-tuc"), ("/khuyen-mai/?trang=2", "/khuyen-mai?trang=2"),
                        ("/pc/bep-dien-tu/page/2/", "/danh-muc/bep-dien-tu?trang=2")]:
            r = self.client.get(url)
            self.assertEqual((r.status_code, r.headers.get("Location")), (301, to), url)

    def test_product_descriptions_are_unique(self):
        from store.catalog import product_row
        from store.templating import product_description
        rows = self.sql("SELECT * FROM products WHERE visible=1")
        with self.app.test_request_context():
            descs = [product_description(product_row(r)) for r in rows]
        self.assertEqual(len(set(descs)), len(descs))
        self.assertTrue(all(0 < len(d) <= 158 for d in descs))

    def test_duplicate_products_are_merged(self):
        """eurogold.com.vn đăng vài sản phẩm hai lần: web giữ một bản, link bản kia chuyển về bản giữ."""
        import json
        import os
        from store.config import ROOT
        with open(os.path.join(ROOT, "data", "catalog.json"), encoding="utf-8") as f:
            aliases = json.load(f)["aliases"]
        self.assertGreater(len(aliases), 0)
        sitemap = self.client.get("/sitemap.xml").get_data(as_text=True)
        for old, kept in aliases.items():
            r = self.client.get(f"/sp/{old}")
            self.assertEqual((r.status_code, r.headers.get("Location")), (301, f"/sp/{kept}"), old)
            self.assertEqual(self.client.get(f"/sp/{kept}").status_code, 200, kept)
            self.assertNotIn(f"/sp/{old}<", sitemap)
        names = [r["name"].lower() for r in self.sql("SELECT name FROM products WHERE visible=1")]
        self.assertEqual(len(names), len(set(names)))

    def test_every_product_sits_in_a_menu_category(self):
        with self.app.test_request_context():
            from store import catalog
            homeless = [r["slug"] for r in self.sql("SELECT slug FROM products WHERE visible=1")
                        if not catalog.breadcrumb_for(catalog.get_product(r["slug"]))]
            groups = {g["slug"]: [k["slug"] for k in g["children"]] for g in catalog.menu()}
        self.assertEqual(homeless, [])
        self.assertEqual(list(groups), [s for s, _ in catalog.MENU])           # đủ 5 nhóm, đúng thứ tự menu
        self.assertEqual(groups, {s: kids for s, kids in catalog.MENU})       # mục con nào cũng có hàng
        # Đường dẫn danh mục dùng tên gọn như menu, không phải tên gốc ("Giá dao thớt – Gia vị")
        # (đường dẫn hiện trên trang đã bỏ 21/12, chỉ còn dữ liệu cấu trúc cho máy tìm kiếm)
        page = self.text(self.client.get("/sp/gia-gia-vi-hop-eurogold"))
        self.assertNotIn('class="crumbs"', page)
        import json
        names = json.dumps([json.loads(b) for b in re.findall(r'<script type="application/ld\+json">(.*?)</script>', page, re.S)], ensure_ascii=False)
        self.assertIn('"name": "Giá dao thớt, gia vị"', names)

    def test_seed_marks_best_sellers(self):
        import json
        import os
        from store.config import ROOT
        from store.db import seed
        path = os.path.join(ROOT, "data", "catalog.json")
        with open(path, encoding="utf-8") as f:
            best = sorted(p["slug"] for p in json.load(f)["products"] if p.get("featured"))
        with self.app.app_context():
            from store.db import get_db
            seed(get_db(), path)
        self.assertEqual(len(best), 10)   # mục "Sản phẩm bán chạy" của eurogold.com.vn
        self.assertEqual(sorted(r["slug"] for r in self.sql("SELECT slug FROM products WHERE featured=1")), best)

    def test_kitchen_zones_lead_to_categories_with_products(self):
        """Mỗi món trong gian bếp 3D có trên trang chủ, dẫn tới danh mục còn sản phẩm, và có khối 3D trong kitchen3d.js."""
        import os
        from store.config import ROOT
        from store.views.shop import KITCHEN
        home = self.text(self.client.get("/"))
        with open(os.path.join(ROOT, "assets", "js", "kitchen3d.js"), encoding="utf-8") as f:
            js = f.read()
        self.assertGreaterEqual(len(KITCHEN), 10)
        for key, label, slug in KITCHEN:
            self.assertIn(f'data-k="{key}" href="/danh-muc/{slug}"', home, label)
            self.assertIn(f"zone('{key}'", js, label)
            page = self.text(self.client.get(f"/danh-muc/{slug}"))
            self.assertRegex(page, r"[1-9]\d* sản phẩm", f"{label} → {slug}")

    def test_gallery_fills_the_frame(self):
        """Ảnh gần vuông phủ kín khung; ảnh lệch hẳn hiện trọn, có nền mờ (đọc kích thước từ đầu file)."""
        import os
        from store.config import ROOT
        from store.templating import image_size
        media = os.path.join(ROOT, "static", "media")
        self.assertEqual(image_size(os.path.join(media, "comvn", "2026", "10", "ban-le-kinh-cong-3-4-ewg103-eurogold.jpg")),
                         (600, 600))
        self.assertIsNone(image_size(os.path.join(media, "khong-co.jpg")))
        near = self.text(self.client.get("/sp/ban-le-kinh-cong-3-4-eurogold"))
        self.assertNotIn('class="loose"', near)
        wide = self.text(self.client.get("/sp/gia-bat-di-dong-nan-oval"))   # ảnh dọc 3:4
        self.assertEqual(wide.count('class="loose"'), wide.count('class="g-bg"'))
        self.assertGreater(wide.count('class="loose"'), 0)
        main = re.search(r'<figure class="loose"><button[^>]*>(?:<picture><source[^>]*>)?<img ([^>]*)>', wide).group(1)
        self.assertNotIn("g-bg", main)                       # ảnh chính đứng trước: gallery.js lấy ảnh đầu tiên

    def test_grids_fill_whole_rows(self):
        """Lưới thẻ 5 / 4 / 2 cột: 40 thẻ mỗi trang, lưới trang chủ và liên quan 10 thẻ, 5 ô danh mục (điện thoại: ô đầu
        trải cả hàng, home.css); bài viết 3 cột đủ hàng."""
        page = self.text(self.client.get("/danh-muc/phu-kien-tu-bep"))
        grid = re.search(r'<div class="grid hold">(.*?)</div>\s*(?:<nav class="pager"|</div>)', page, re.S).group(1)
        self.assertEqual(grid.count('<article class="card'), 40)
        self.assertEqual(grid.count('class="card-code"'), 40)            # dòng mã luôn giữ chỗ: giá thẳng hàng
        home = self.text(self.client.get("/"))
        sale = re.search(r'<div class="grid rows">(.*?)</div>\s*</section>', home, re.S)
        self.assertEqual(sale.group(1).count('<article class="card'), 10)
        self.assertEqual(home.count('class="cat-tile'), 5)
        news = self.text(self.client.get("/tin-tuc"))
        groups = re.findall(r'<div class="(posts(?: duo)?)">(.*?)</div>', news, re.S)
        sizes = {cls: body.count('class="post-card') for cls, body in groups}
        self.assertEqual(sizes["posts"] % 3, 0)
        self.assertIn(sizes.get("posts duo", 0), (0, 2, 4))
        # Ảnh bài nổi bật: khung lấy đúng tỉ lệ của ảnh (--ar), nên ảnh hiện trọn, không bị cắt
        self.assertRegex(news, r'<span class="post-im" style="--ar:[0-9.]+">')

    def test_category_crumbs_use_menu_names(self):
        page = self.text(self.client.get("/danh-muc/bep-dien-tu"))
        self.assertNotIn('class="crumbs"', page)                            # chủ shop bỏ đường dẫn trên trang (21/12)
        import json
        ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', page, re.S).group(1))
        self.assertEqual(ld["itemListElement"][1]["name"], "Bếp từ, hút mùi")   # dữ liệu cấu trúc cũng dùng tên gọn

    def test_category_tabs_have_sliding_pill(self):
        page = self.text(self.client.get("/danh-muc/bep-tu-hut-mui-bep"))
        self.assertIn('<span class="chip-pill" aria-hidden="true"></span>', page)
        self.assertRegex(page, r'class="chip on" href="/danh-muc/bep-tu-hut-mui-bep" aria-current="page">Tất cả')
        tabs = re.search(r'<nav class="chips.*?</nav>', page, re.S).group(0)
        self.assertEqual(tabs.count('aria-current="page"'), 1)            # đúng một tab đang chọn


class UnpricedTest(StoreTest):
    """Dữ liệu đúng như eurogold.com.vn: chưa sản phẩm nào có giá."""
    PRICED = False

    def test_contact_for_price(self):
        self.assertEqual(self.sql("SELECT COUNT(*) n FROM products WHERE price>0")[0]["n"], 0)
        page = self.text(self.client.get("/sp/chau-rua-bat-chong-xuoc-euc18050ea"))
        self.assertIn("Liên hệ báo giá", page)
        self.assertIn("Gọi báo giá", page)
        self.assertNotIn('id="addBtn"', page)                       # chưa có giá: không thêm vào giỏ
        self.assertIn('<b class="ask">Liên hệ</b>', self.text(self.client.get("/danh-muc/may-rua-bat")))

    def test_contact_bar_instead_of_buy_bar(self):
        """Không có nút mua thì thanh dính đáy (điện thoại) giữ nút gọi và Zalo, không phải nút "Thêm vào giỏ"."""
        page = self.text(self.client.get("/sp/chau-rua-bat-chong-xuoc-euc18050ea"))
        self.assertIn('id="stickyCall"', page)
        self.assertNotIn('id="stickyBuy"', page)
        self.assertIn('id="callBtn"', page)                         # buy.js theo dõi nút này để hiện thanh
        self.assertEqual(page.count('href="https://zalo.me/0942561256"'), 2)

    def test_no_price_sorts_or_sale_links(self):
        page = self.text(self.client.get("/danh-muc/phu-kien-tu-bep"))
        sorts = re.search(r'<select id="sort".*?</select>', page, re.S).group(0)
        self.assertEqual(re.findall(r'value="([^"]+)"', sorts), ["noi-bat", "moi"])
        home = self.text(self.client.get("/"))
        self.assertNotIn("/khuyen-mai", home)                       # đầu trang, menu, chân trang
        self.assertNotIn("Giảm đến", home)
        self.assertNotIn("/khuyen-mai", self.client.get("/sitemap.xml").get_data(as_text=True))


class ImageSizeTest(unittest.TestCase):
    """image_size (store/templating.py, dùng chung cho ảnh sản phẩm và ảnh tin tức) đọc kích thước từ phần đầu file."""

    def size_of(self, data):
        from store.content import image_size
        with tempfile.NamedTemporaryFile(suffix=".img", delete=False) as f:
            f.write(data)
        self.addCleanup(os.unlink, f.name)
        return image_size(f.name)

    def test_png(self):
        png = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR" + struct.pack(">II", 640, 480) + b"\x08\x02\x00\x00\x00"
        self.assertEqual(tuple(self.size_of(png)), (640, 480))

    def test_jpeg_skips_segments_before_the_frame(self):
        app0 = b"\xff\xe0" + struct.pack(">H", 6) + b"JFIF"
        frame = b"\xff\xc2" + struct.pack(">HBHH", 11, 8, 300, 500) + b"\x03\x01\x11\x00"
        self.assertEqual(tuple(self.size_of(b"\xff\xd8" + app0 + frame)), (500, 300))

    def test_unknown_or_broken_files_give_none(self):
        self.assertIsNone(self.size_of(b"GIF89a" + b"\x00" * 20))
        self.assertIsNone(self.size_of(b"\xff\xd8\xff\xe0"))
        from store.content import image_size
        self.assertIsNone(image_size(os.path.join(tempfile.gettempdir(), "khong-co-file-nay.jpg")))
