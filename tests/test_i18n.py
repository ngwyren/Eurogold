"""Đa ngôn ngữ (store/i18n.py): đường dẫn có tiền tố, tên đã dịch, bản dịch đủ cho mọi chuỗi giao diện."""
import importlib.util
import json
import os
import re

from store import catalog, i18n

from .base import StoreTest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLACEHOLDER = re.compile(r"%\((\w+)\)s")


def load_tool():
    spec = importlib.util.spec_from_file_location("i18n_keys", os.path.join(ROOT, "tools", "i18n_keys.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class LanguageTest(StoreTest):
    def html(self, path, status=200):
        r = self.client.get(path)
        self.assertEqual(r.status_code, status, path)
        return r.get_data(as_text=True)

    def test_every_string_is_translated(self):
        """Chuỗi nào dùng trong template, Python, JS cũng phải có đủ bốn bản dịch; tham số %(tên)s giữ nguyên."""
        tool = load_tool()
        used, ui = tool.keys(), tool.catalog()
        self.assertEqual(tool.missing(used, ui), [])
        for key in used:
            want = sorted(PLACEHOLDER.findall(key))
            for code in i18n.OTHERS:
                value = ui[key][code]
                for form in value if isinstance(value, list) else [value]:
                    self.assertEqual(sorted(PLACEHOLDER.findall(form)), want, f"{code}: {key}")
                    self.assertEqual(form.count("%%"), key.count("%%"), f"{code}: {key}")
                    self.assertNotIn("%", PLACEHOLDER.sub("", form).replace("%%", ""), f"{code}: {key}")

    def test_catalog_names_cover_every_product_and_category(self):
        slugs = [r[0] for r in self.sql("SELECT slug FROM products WHERE visible=1")]
        cats = [r[0] for r in self.sql("SELECT slug FROM categories")]
        for code in i18n.OTHERS:
            with open(os.path.join(ROOT, "data", "i18n", f"catalog.{code}.json"), encoding="utf-8") as f:
                names = json.load(f)
            lack = [s for s in slugs if not names["products"].get(s)]
            self.assertLess(len(lack), len(slugs) * 0.05, f"{code}: thiếu tên {lack[:5]}")
            for group, kids in catalog.MENU:
                for s in [group] + kids:
                    if s in cats:
                        self.assertTrue(names["categories"].get(s), f"{code}: thiếu danh mục {s}")

    def test_language_pages(self):
        """Trang ở ngôn ngữ khác: đúng thẻ lang, link nội bộ giữ tiền tố, có hreflang, chữ giao diện đã dịch."""
        vi = self.html("/")
        self.assertIn('<html lang="vi"', vi)
        self.assertNotIn('id="i18n"', vi)
        self.assertEqual(len(re.findall(r'rel="alternate" hreflang=', vi)), len(i18n.LANGS))
        product = re.search(r'href="(/sp/[^"]+)"', vi).group(1)
        for code in i18n.OTHERS:
            home = self.html(f"/{code}/")
            self.assertIn(f'<html lang="{i18n.HTML_LANG[code]}" data-lang="{code}"', home)
            self.assertIn(f'href="/{code}{product}"', home)
            self.assertIn('id="i18n"', home)
            self.assertNotIn("Sản phẩm", home, code)                     # nút menu ở đầu trang đã dịch
            page = self.html(f"/{code}{product}")
            self.assertIn(f'action="/{code}/tim-kiem"', page)
            self.assertIn(f'<link rel="canonical" href="http://localhost/{code}{product}">', page)
            self.html(f"/{code}/khong-co-trang-nay", 404)
        self.html("/vi/", 404)                                              # tiếng Việt không có tiền tố

    def test_names_are_translated_but_orders_keep_vietnamese(self):
        vi = self.html("/")
        slug = re.search(r'href="/sp/([^"]+)"', vi).group(1)
        with open(os.path.join(ROOT, "data", "i18n", "catalog.en.json"), encoding="utf-8") as f:
            name = json.load(f)["products"].get(slug)
        if name:
            self.assertIn(name.replace("&", "&amp;"), self.html(f"/en/sp/{slug}"))
        with self.app.test_request_context("/en/"):
            i18n.g.lang = "en"
            p = catalog.get_product(slug)
            self.assertNotEqual(p["name_vi"], "")
            if name:
                self.assertEqual(p["name"], name)

    def test_search_finds_translated_names(self):
        r = self.client.get("/en/api/goi-y?q=dish rack").get_json()
        self.assertGreater(r["total"], 0)
        self.assertTrue(all(it["url"].startswith("/en/sp/") for it in r["items"]))
        self.assertEqual(self.client.get("/api/goi-y?q=dish rack").get_json()["total"], 0)

    def test_checkout_form_is_translated(self):
        """Nhãn ô nhập ở trang đặt hàng đi qua macro field: phải được dịch như chữ khác."""
        p = self.simple_product()
        self.post("/en/gio-hang/them", {"product_id": p["id"], "qty": 1}, json=True)
        html = self.html("/en/thanh-toan")
        for vi in ("Họ và tên", "Số điện thoại", "Địa chỉ", "Tỉnh, thành phố", "Số nhà"):
            self.assertNotIn(vi, html)
        self.assertIn("Full name", html)

    def test_error_page_language_links_go_home(self):
        """Trang lỗi không có bản ở ngôn ngữ khác: nút đổi ngôn ngữ dẫn về trang chủ, không dẫn tới một trang lỗi nữa."""
        html = self.html("/sp/khong-co-san-pham-nay", 404)
        self.assertIn('href="/en/"', html)
        self.assertNotIn("/en/sp/khong-co-san-pham-nay", html)

    def test_news_intros_are_whole_sentences(self):
        """Web cũ cắt đoạn giới thiệu theo số chữ: ở mọi ngôn ngữ phải là câu trọn vẹn, không dài tới mức bị rút gọn."""
        with open(os.path.join(ROOT, "data", "posts.json"), encoding="utf-8") as f:
            posts = {p["slug"]: p for p in json.load(f)}
        intros = {("vi", slug): p["excerpt"] for slug, p in posts.items()}
        for lang in ("en", "zh", "ko", "ja"):
            with open(os.path.join(ROOT, "data", "i18n", f"catalog.{lang}.json"), encoding="utf-8") as f:
                translated = json.load(f)["posts"]
            self.assertEqual(set(translated), set(posts), lang)
            intros.update({(lang, slug): p["excerpt"] for slug, p in translated.items()})
        for key, text in intros.items():
            self.assertRegex(text, r"[.!?。！？]$", key)
            self.assertLessEqual(len(text), 260, key)
        newest = next(iter(posts))                     # bài đầu trang tin tức chỉ hiện 200 chữ cái
        for lang in ("vi", "en", "zh", "ko", "ja"):
            self.assertLessEqual(len(intros[lang, newest]), 200, lang)
