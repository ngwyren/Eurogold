"""Thông tin công ty theo eurogold.com.vn: không trang nào còn số điện thoại, email, địa chỉ, tài khoản của web cũ."""
import json
import os
import re
import sqlite3
import unittest

from store import db as storedb
from store.config import DATA
from store.shopinfo import EMAIL, HOTLINE, fix_contacts, tel_href
from tests.base import StoreTest

OLD = re.compile(r"0936[ .]?996[ .]?226|0948[ .]?469[ .]?190|2432[ .]?008[ .]?846|phukieneurogold|Trần Quang Diệu|"
                 r"Gò Vấp|Hẻm 193|001 Lô B|19033829007017|Thu Trang|Techcombank|Big House|\beurogold\.vn", re.I)


def visible(html):
    """HTML bỏ đường dẫn ảnh (tên file ảnh của web cũ có thể chứa "eurogold.vn", không hiện cho khách)."""
    return re.sub(r'\s(?:src|srcset|data-src)="[^"]*"', "", html)


class FixContactsTest(unittest.TestCase):
    def test_replaces_old_contacts(self):
        old = ('<p>Hotline: <a href="tel:0936 996 226">0936.996.226</a>, Tel 02432 008 846, '
               'Email: <a href="mailto:Phukieneurogold.eu@gmail.com">Phukieneurogold.eu@gmail.com</a></p>'
               '<p><strong>Showroom 1: </strong>Số 9, Ngõ 8, Trần Quang Diệu, P.Đống Đa, TP.Hà Nội</p>'
               '<p><strong>Website:</strong> www.eurogold.vn. Đội ngũ của Eurogold.vn</p>'
               '<a href="https://www.eurogold.vn/pc/gia-bat/">Giá bát</a><img src="/static/media/eurogold.vn-1.jpg">')
        new = fix_contacts(old)
        self.assertIsNone(OLD.search(visible(new)), new)
        self.assertIn('href="tel:19000125"', new)
        self.assertIn(f'href="mailto:{EMAIL}"', new)
        self.assertIn("Chi nhánh Hà Nội: </strong>Số 5 Đường Đông Mỹ, Xã Nam Phù, Hà Nội", new)
        self.assertIn("Website:</strong> eurogold.com.vn. Đội ngũ của Eurogold<", new)
        self.assertIn('<a href="/pc/gia-bat/">', new)                  # link sang web cũ thành link trong web
        self.assertIn('src="/static/media/eurogold.vn-1.jpg"', new)   # đường dẫn ảnh giữ nguyên
        self.assertEqual(fix_contacts(new), new)                        # chạy lại không đổi gì thêm

    def test_tel_href(self):
        self.assertEqual(tel_href("1900 0125"), "tel:19000125")
        self.assertEqual(tel_href("024 6260 3604"), "tel:+842462603604")


class NoOldContactsTest(StoreTest):
    def get(self, path):
        r = self.client.get(path)
        self.assertEqual(r.status_code, 200, path)
        return r.get_data(as_text=True)

    def test_pages_show_company_info(self):
        content = self.app.extensions["content"]
        with open(os.path.join(DATA, "catalog.json"), encoding="utf-8") as f:
            products = [p["slug"] for p in json.load(f)["products"]]
        paths = (["/", "/lien-he", "/tin-tuc"] + ["/trang/" + s for s in content.pages]
                 + ["/tin-tuc/" + p["slug"] for p in content.posts] + ["/sp/" + s for s in products])
        self.assertGreater(len(products), 200)
        for path in paths:
            html = self.get(path)
            self.assertIsNone(OLD.search(visible(html)), f"{path}: {OLD.search(visible(html))}")
        home, contact = self.get("/"), self.get("/lien-he")
        for html in (home, contact):
            self.assertIn(HOTLINE, html)
            self.assertIn('href="tel:19000125"', html)
            self.assertIn("Công ty Cổ phần Đầu tư Eurogold", html)
        self.assertIn("Số 5 Đường Đông Mỹ", contact)
        self.assertIn("Số 50 Dân Chủ", contact)
        self.assertIn("Được thành lập từ năm 2013", self.get("/trang/gioi-thieu"))

    def test_no_bank_account_by_default(self):
        """Tài khoản của bên bán cũ không còn là mặc định; chưa đặt BANK_ACCOUNT thì không hiện số nào."""
        self.assertEqual(self.app.config["BANK_ACCOUNT"], "")

    def test_startup_fix_rewrites_old_descriptions(self):
        pid = self.simple_product()["id"]
        with sqlite3.connect(self.db_path) as conn:
            conn.execute("UPDATE products SET short_description=? WHERE id=?",
                         ("<p>Liên hệ để được giá tốt nhất: 0936.996.226</p>", pid))
            storedb.fix_old_contacts(conn)
        row = self.sql("SELECT short_description FROM products WHERE id=?", (pid,))[0]
        self.assertEqual(row[0], f"<p>Liên hệ để được giá tốt nhất: {HOTLINE}</p>")
