"""Trang quản trị: đăng nhập, quyền, lưu sản phẩm."""
from .base import StoreTest


class AdminTest(StoreTest):
    def test_every_admin_page_needs_login(self):
        for url in ["/quan-tri/", "/quan-tri/san-pham", "/quan-tri/san-pham/1", "/quan-tri/don/EG1"]:
            r = self.client.get(url)
            self.assertEqual(r.status_code, 302, url)
            self.assertIn("/quan-tri/dang-nhap", r.headers["Location"])

    def test_login_keeps_customer_cart(self):
        p = self.simple_product()
        self.post("/gio-hang/them", {"product_id": p["id"]}, json=True)
        self.login_admin()
        self.assertEqual(self.cart(), {str(p["id"]): 1})
        self.assertEqual(self.client.get("/quan-tri/").status_code, 200)

    def test_password_change_ends_old_sessions(self):
        self.login_admin()
        old = self.app.config["ADMIN_PASSWORD"]
        self.app.config["ADMIN_PASSWORD"] = old + "-moi"
        try:
            self.assertEqual(self.client.get("/quan-tri/").status_code, 302)
        finally:
            self.app.config["ADMIN_PASSWORD"] = old

    def test_saving_product_keeps_variant_codes_searchable(self):
        v = self.variable_product()
        self.login_admin()
        p = self.sql("SELECT * FROM products WHERE id=?", (v["pid"],))[0]
        form = {"name": p["name"], "sku": p["sku"], "price": p["price"], "regular_price": p["regular_price"],
                "in_stock": "1", "visible": "1"}
        self.post(f"/quan-tri/san-pham/{v['pid']}", form)
        d = self.client.get("/api/goi-y", query_string={"q": v["vsku"]}).get_json()
        self.assertIn(v["pid"], [x for x in [self.sql("SELECT id FROM products WHERE slug=?", (i["url"][4:],))[0]["id"]
                                             for i in d["items"]]])

    def test_huge_numbers_do_not_crash(self):
        self.login_admin()
        self.assertEqual(self.client.get("/quan-tri/?trang=99999999999999999999999").status_code, 200)
        order = self.sql("SELECT code FROM orders ORDER BY id LIMIT 1")
        if order:
            r = self.post(f"/quan-tri/don/{order[0]['code']}", {"status": "moi", "shipping": "9" * 30})
            self.assertEqual(r.status_code, 302)

    def test_wrong_password_is_limited(self):
        for _ in range(8):
            self.post("/quan-tri/dang-nhap", {"password": "sai"}, environ_base={"REMOTE_ADDR": "10.9.9.9"})
        r = self.post("/quan-tri/dang-nhap", {"password": self.app.config["ADMIN_PASSWORD"]},
                      environ_base={"REMOTE_ADDR": "10.9.9.9"})
        self.assertIn("quá nhiều lần", self.text(r))
