"""Nền chung cho kiểm thử: mỗi lớp kiểm thử chạy trên một bản sao cơ sở dữ liệu, không đụng instance/store.db."""
import os
import re
import shutil
import sqlite3
import tempfile
import unittest

from store import create_app
from store.config import INSTANCE
from store.db import search_text


def price_some(db_path):
    """eurogold.com.vn không ghi giá, nên dữ liệu thật chưa có giá. Bản sao để kiểm thử được gán giá như khi chủ shop nhập
    ở /quan-tri: 60 sản phẩm có giá (12 sản phẩm giảm giá) và 1 sản phẩm có hai phân loại, để thử giỏ hàng, đặt hàng,
    sắp xếp theo giá, khuyến mãi."""
    with sqlite3.connect(db_path) as db:
        ids = [r[0] for r in db.execute("SELECT id FROM products WHERE visible=1 AND in_stock=1 ORDER BY id LIMIT 61")]
        for k, pid in enumerate(ids[:60]):
            price = 900_000 + 50_000 * k
            db.execute("UPDATE products SET price=?, regular_price=? WHERE id=?",
                       (price, price + (300_000 if k % 5 == 0 else 0), pid))
        pid = ids[60]
        variations = [{"id": 990001, "sku": "EGT1170B", "label": "Màu đen", "price": 1_500_000},
                      {"id": 990002, "sku": "EGT1170W", "label": "Màu trắng", "price": 1_650_000}]
        for k, v in enumerate(variations):
            db.execute("INSERT INTO variations(id,product_id,sku,label,price,regular_price,in_stock,position) "
                       "VALUES (?,?,?,?,?,?,1,?)", (v["id"], pid, v["sku"], v["label"], v["price"], v["price"], k))
        name, sku = db.execute("SELECT name, sku FROM products WHERE id=?", (pid,)).fetchone()
        db.execute("UPDATE products SET type='variable', price=1500000, regular_price=1500000, search=? WHERE id=?",
                   (search_text(name, sku, variations), pid))


class StoreTest(unittest.TestCase):
    PRICED = True   # False: dữ liệu đúng như eurogold.com.vn, không sản phẩm nào có giá

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="eurogold-test-")
        cls.db_path = os.path.join(cls.tmp, "store.db")
        shutil.copy(os.path.join(INSTANCE, "store.db"), cls.db_path)
        if cls.PRICED:
            price_some(cls.db_path)
        cls.app = create_app({"TESTING": True, "DATABASE": cls.db_path})

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def setUp(self):
        self.client = self.app.test_client()

    # ───── tiện ích ─────
    def sql(self, query, args=()):
        with sqlite3.connect(self.db_path) as db:
            db.row_factory = sqlite3.Row
            return db.execute(query, args).fetchall()

    def csrf(self):
        self.client.get("/gio-hang")
        with self.client.session_transaction() as s:
            return s["csrf"]

    def post(self, url, data=None, json=False, **kw):
        data = dict(data or {}, csrf=self.csrf())
        headers = {"Accept": "application/json"} if json else {}
        return self.client.post(url, data=data, headers=headers, **kw)

    def simple_product(self):
        """Sản phẩm thường (không phân loại), có giá, còn hàng."""
        return self.sql("""SELECT * FROM products p WHERE visible=1 AND in_stock=1 AND price>0
                           AND NOT EXISTS (SELECT 1 FROM variations v WHERE v.product_id=p.id) ORDER BY id LIMIT 1""")[0]

    def variable_product(self):
        """Sản phẩm có phân loại, kèm một phân loại còn bán."""
        row = self.sql("""SELECT p.id pid, v.id vid, v.sku vsku FROM products p JOIN variations v ON v.product_id=p.id
                          WHERE p.visible=1 AND p.in_stock=1 AND v.in_stock=1 AND v.price>0 AND v.sku<>''
                          ORDER BY p.id LIMIT 1""")[0]
        return row

    def login_admin(self):
        password = self.app.config["ADMIN_PASSWORD"]
        r = self.post("/quan-tri/dang-nhap", {"password": password})
        self.assertEqual(r.status_code, 302)

    def cart(self):
        with self.client.session_transaction() as s:
            return dict(s.get("cart", {}))

    @staticmethod
    def text(r):
        return re.sub(r"\s+", " ", r.get_data(as_text=True))
