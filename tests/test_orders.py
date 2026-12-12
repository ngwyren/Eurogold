"""Đặt hàng, xem đơn, tra cứu đơn."""
import re

from store.orders import normalize_phone

from .base import StoreTest

FORM = {"name": "Nguyễn Văn Thử", "phone": "+84 936 996 226", "email": "", "province": "Hà Nội",
        "address": "Số 1 phố Thử, phường Thử", "note": "", "payment": "cod"}


class OrdersTest(StoreTest):
    def place(self, token="t-" + "1" * 20, **over):
        p = self.simple_product()
        self.post("/gio-hang/them", {"product_id": p["id"]}, json=True)
        r = self.post("/thanh-toan", dict(FORM, token=token, sig=self.sig(), **over))
        self.assertEqual(r.status_code, 302, self.text(r)[:300])
        return r.headers["Location"].rsplit("/", 1)[1]

    def sig(self):
        return re.search(r'name="sig" value="([^"]+)"', self.text(self.client.get("/thanh-toan"))).group(1)

    def test_changed_cart_is_not_ordered(self):
        p = self.simple_product()
        self.post("/gio-hang/them", {"product_id": p["id"]}, json=True)
        seen = self.sig()
        self.post("/gio-hang/them", {"product_id": p["id"]}, json=True)   # tab khác thêm một món
        before = self.sql("SELECT COUNT(*) n FROM orders")[0]["n"]
        r = self.post("/thanh-toan", dict(FORM, token="changed-token-0000001", sig=seen))
        self.assertEqual(r.status_code, 200)
        self.assertIn("Giỏ hàng vừa thay đổi", self.text(r))
        self.assertEqual(self.sql("SELECT COUNT(*) n FROM orders")[0]["n"], before)

    def test_phone_forms(self):
        self.assertEqual(normalize_phone("+84 936.996-226"), "0936996226")
        self.assertEqual(normalize_phone("0084936996226"), "0936996226")
        self.assertEqual(normalize_phone("0936 996 226"), "0936996226")

    def test_lookup_accepts_any_phone_format(self):
        code = self.place(token="lookup-token-000000001")
        self.client = self.app.test_client()  # khách khác, chưa có đơn trong phiên
        self.assertEqual(self.client.get(f"/don-hang/{code}").status_code, 302)
        r = self.post("/tra-cuu-don", {"ma": code.lower(), "phone": "0936996226"})
        self.assertEqual(r.headers["Location"], f"/don-hang/{code}")
        self.assertEqual(self.client.get(f"/don-hang/{code}").status_code, 200)

    def test_wrong_phone_is_refused(self):
        code = self.place(token="lookup-token-000000002")
        self.client = self.app.test_client()
        r = self.post("/tra-cuu-don", {"ma": code, "phone": "0911111111"})
        self.assertIn("Không tìm thấy đơn hàng", self.text(r))

    def test_double_submit_creates_one_order(self):
        token = "double-token-00000001"
        first = self.place(token=token)
        r = self.post("/thanh-toan", dict(FORM, token=token))  # giỏ đã trống, cùng token
        self.assertEqual(r.headers["Location"], f"/don-hang/{first}")
        self.assertEqual(len(self.sql("SELECT 1 FROM orders WHERE form_token=?", (token,))), 1)

    def test_validation_messages(self):
        p = self.simple_product()
        self.post("/gio-hang/them", {"product_id": p["id"]}, json=True)
        r = self.post("/thanh-toan", dict(FORM, phone="123", province="Sao Hỏa", token="v" * 22, sig=self.sig()))
        body = self.text(r)
        self.assertIn("Số điện thoại chưa đúng", body)
        self.assertIn("Chọn tỉnh, thành phố", body)

    def test_shipping_text(self):
        code = self.place(token="ship-token-0000000001")
        o = self.sql("SELECT * FROM orders WHERE code=?", (code,))[0]
        page = self.text(self.client.get(f"/don-hang/{code}"))
        if o["subtotal"] < self.app.config["FREE_SHIPPING_FROM"] and self.app.config["SHIPPING_FEE"] is None:
            self.assertIn("Báo sau", page)
        # Quản trị chốt phí 0₫: khách thấy "Miễn phí", không còn "Báo sau"
        self.login_admin()
        self.post(f"/quan-tri/don/{code}", {"status": "xac-nhan", "shipping": "0", "admin_note": ""})
        page = self.text(self.client.get(f"/don-hang/{code}"))
        self.assertNotIn("Báo sau", page)
        self.assertRegex(page, re.compile(r"Vận chuyển</span> ?<span>Miễn phí"))
