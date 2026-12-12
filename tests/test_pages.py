"""Mọi trang mở được; đầu vào lạ không làm sập máy chủ."""
import re

from .base import StoreTest


class PagesTest(StoreTest):
    def test_every_sitemap_url_opens(self):
        xml = self.client.get("/sitemap.xml").get_data(as_text=True)
        urls = [re.sub(r"^https?://[^/]+", "", u) for u in re.findall(r"<loc>([^<]+)</loc>", xml)]
        self.assertGreater(len(urls), 800)
        failed = [u for u in urls if self.client.get(u).status_code != 200]
        self.assertEqual(failed, [])

    def test_missing_things_are_404(self):
        for url in ["/sp/khong-co", "/danh-muc/khong-co", "/tin-tuc/khong-co", "/trang/khong-co", "/khong-co/"]:
            self.assertEqual(self.client.get(url).status_code, 404, url)

    def test_odd_page_numbers(self):
        self.assertEqual(self.client.get("/khuyen-mai?trang=abc").status_code, 200)   # không phải số: trang 1
        self.assertEqual(self.client.get("/khuyen-mai?trang=-5").status_code, 200)    # số âm: trang 1
        self.assertEqual(self.client.get("/khuyen-mai?trang=9999").status_code, 404)  # quá số trang
        for url in ["/khuyen-mai", "/tim-kiem?q=gia", "/danh-muc/phu-kien-tu-bep-tren"]:
            r = self.client.get(url + ("&" if "?" in url else "?") + "trang=99999999999999999999999")
            self.assertEqual(r.status_code, 404, url)  # trước đây: lỗi 500 (số quá lớn với SQLite)

    def test_sort_choice_survives_paging(self):
        r = self.client.get("/khuyen-mai?sap-xep=noi-bat")
        self.assertIn("sap-xep=noi-bat&amp;trang=2", r.get_data(as_text=True))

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

    def test_legacy_links_redirect(self):
        self.assertEqual(self.client.get("/pc/thung-rac").status_code, 301)
        self.assertEqual(self.client.get("/chinh-sach-doi-tra/").headers["Location"], "/trang/chinh-sach-doi-tra")

    def test_trailing_slash_redirects(self):
        for url, to in [("/tin-tuc/", "/tin-tuc"), ("/khuyen-mai/?trang=2", "/khuyen-mai?trang=2"),
                        ("/pc/bep-tu/page/2/", "/danh-muc/bep-tu?trang=2")]:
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

    def test_duplicate_categories_are_merged(self):
        for old, main in [("khoa-cua-ve-sinh", "khoa-thong-phong"), ("suot-treo-quan-ao-ray-ban-le", "suot-treo-quan-ao")]:
            for url in [f"/danh-muc/{old}", f"/pc/{old}/", f"/pc/{old}/page/2/"]:
                r = self.client.get(url)
                self.assertEqual((r.status_code, r.headers.get("Location")), (301, f"/danh-muc/{main}"), url)
            self.assertEqual(self.client.get(f"/danh-muc/{main}").status_code, 200)
        sitemap = self.client.get("/sitemap.xml").get_data(as_text=True)
        self.assertNotIn("khoa-cua-ve-sinh", sitemap)
        self.assertNotIn("suot-treo-quan-ao-ray-ban-le", sitemap)
        # Nhóm "Ray, bản lề" không còn liệt kê suốt treo quần áo (web cũ gắn chúng vào cả nhóm cha)
        with self.app.app_context():
            from store import catalog
            group = catalog.all_categories()["ray-ban-le"]
            products, total = catalog.list_products(catalog.category_ids(group), per_page=200)
            cats = catalog.all_categories()
            kids = {cats[s]["id"] for s in dict(catalog.MENU)["ray-ban-le"]}   # ray trượt, bản lề, cửa lùa, lắp tủ
            for p in products:
                full = catalog.get_product(p["slug"])
                self.assertTrue(kids & {c["id"] for c in full["categories"]}, p["name"])
            self.assertEqual(total, len(products))

    def test_every_product_sits_in_a_menu_category(self):
        with self.app.test_request_context():
            from store import catalog
            homeless = [r["slug"] for r in self.sql("SELECT slug FROM products WHERE visible=1")
                        if not catalog.breadcrumb_for(catalog.get_product(r["slug"]))]
        self.assertEqual(homeless, [])
        page = self.text(self.client.get("/danh-muc/den-led-tu"))
        self.assertIn("16 sản phẩm", page)
        self.assertIn("Đèn led tủ EUD1704", page)
        self.assertIn("Ray cửa lùa", self.text(self.client.get("/danh-muc/ray-ban-le")))
        with self.app.test_request_context():
            from store import catalog
            groups = {g["slug"]: [k["slug"] for k in g["children"]] for g in catalog.menu()}
            led = catalog.all_categories()["den-led-tu"]["id"]
            self.assertIn(led, catalog.category_ids(catalog.all_categories()["phu-kien-tu-ao"]))
        self.assertIn("den-led-tu", groups["phu-kien-tu-bep-tren"])   # đèn tủ: cả tủ bếp trên và tủ áo
        self.assertIn("den-led-tu", groups["phu-kien-tu-ao"])
        # Đường dẫn danh mục dùng tên gọn như menu, không phải tên gốc của web cũ
        page = self.text(self.client.get("/sp/diem-chan-t2-eurogold"))
        crumbs = re.search(r'<nav class="crumbs".*?</nav>', page, re.S).group(0)
        self.assertIn("Ray, bản lề", crumbs)
        self.assertNotIn("Suốt treo quần áo", crumbs)

    def test_seed_keeps_placement(self):
        import os
        from store.config import ROOT
        from store.db import seed
        with self.app.app_context():
            from store.db import get_db
            seed(get_db(), os.path.join(ROOT, "data", "catalog.json"))
        rows = self.sql("""SELECT c.slug FROM product_categories pc JOIN categories c ON c.id=pc.category_id
                           JOIN products p ON p.id=pc.product_id WHERE p.slug='den-led-tu-eud1704-eurogold'""")
        self.assertIn("den-led-tu", [r["slug"] for r in rows])

    def test_scene_spots_lead_to_categories_with_products(self):
        import os
        from store.config import ROOT
        with open(os.path.join(ROOT, "assets", "js", "scene.js"), encoding="utf-8") as f:
            js = f.read()
        spots = re.findall(r"\[\d+,\d+,'([^']+)','([^']+)'", js)
        self.assertGreaterEqual(len(spots), 14)
        for label, slug in spots:
            page = self.text(self.client.get(f"/danh-muc/{slug}"))
            self.assertRegex(page, r"[1-9]\d* sản phẩm", f"{label} → {slug}")
        self.assertNotIn("scenePause", self.text(self.client.get("/")))   # chủ shop bỏ nút tạm dừng (12/12)

    def test_gallery_fills_the_frame(self):
        """Ảnh gần vuông phủ kín khung; ảnh lệch hẳn hiện trọn, có nền mờ (đọc kích thước từ đầu file)."""
        import os
        from store.config import ROOT
        from store.templating import image_size
        media = os.path.join(ROOT, "static", "media")
        self.assertEqual(image_size(os.path.join(media, "2021", "02", "Tay-nang.jpg")), (800, 718))
        self.assertEqual(image_size(os.path.join(media, "2024", "04", "DF-DNHS.png")), (800, 800))
        self.assertIsNone(image_size(os.path.join(media, "khong-co.jpg")))
        near = self.text(self.client.get("/sp/tay-nang-blum-hf28"))
        self.assertNotIn('class="loose"', near)
        wide = self.text(self.client.get("/sp/khoa-cua-van-tay-kitos-kt-x6"))
        self.assertEqual(wide.count('class="loose"'), wide.count('class="g-bg"'))
        self.assertGreater(wide.count('class="loose"'), 0)
        main = re.search(r'<figure class="loose"><button[^>]*><img ([^>]*)>', wide).group(1)
        self.assertNotIn("g-bg", main)                       # ảnh chính đứng trước: gallery.js lấy ảnh đầu tiên

    def test_grids_fill_whole_rows(self):
        """Lưới thẻ 5 / 4 / 2 cột: 40 thẻ mỗi trang, lưới trang chủ và liên quan 10 thẻ; bài viết 3 cột đủ hàng."""
        page = self.text(self.client.get("/danh-muc/phu-kien-tu-ao"))
        grid = re.search(r'<div class="grid">(.*?)</div>\s*(?:<nav class="pager"|</div>)', page, re.S).group(1)
        self.assertEqual(grid.count('<article class="card'), 40)
        self.assertEqual(grid.count('class="card-code"'), 40)            # dòng mã luôn giữ chỗ: giá thẳng hàng
        home = self.text(self.client.get("/"))
        sale = re.search(r'<div class="grid rows">(.*?)</div>\s*</section>', home, re.S)
        self.assertEqual(sale.group(1).count('<article class="card'), 10)
        self.assertEqual(home.count('class="cat-tile'), 10)
        news = self.text(self.client.get("/tin-tuc"))
        groups = re.findall(r'<div class="(posts(?: duo)?)">(.*?)</div>', news, re.S)
        sizes = {cls: body.count('class="post-card') for cls, body in groups}
        self.assertEqual(sizes["posts"] % 3, 0)
        self.assertIn(sizes.get("posts duo", 0), (0, 2, 4))

    def test_category_crumbs_use_menu_names(self):
        page = self.text(self.client.get("/danh-muc/ban-le-ray-truot-ngan-keo-ray-truot-ngan-keo-ray-truot-eurogold"))
        crumbs = re.search(r'<nav class="crumbs".*?</nav>', page, re.S).group(0)
        self.assertIn(">Ray, bản lề</a>", crumbs)
        self.assertNotIn("Suốt treo", crumbs)
        import json
        ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', page, re.S).group(1))
        self.assertEqual(ld["itemListElement"][1]["name"], "Ray, bản lề")   # dữ liệu cấu trúc cũng dùng tên gọn

    def test_category_tabs_have_sliding_pill(self):
        page = self.text(self.client.get("/danh-muc/ray-ban-le"))
        self.assertIn('<span class="chip-pill" aria-hidden="true"></span>', page)
        self.assertRegex(page, r'class="chip on" href="/danh-muc/ray-ban-le" aria-current="page">Tất cả')
        tabs = re.search(r'<nav class="chips.*?</nav>', page, re.S).group(0)
        self.assertEqual(tabs.count('aria-current="page"'), 1)            # đúng một tab đang chọn
