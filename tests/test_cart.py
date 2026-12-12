"""Giỏ hàng: thêm, đổi số lượng, giới hạn, đầu vào lạ."""
from store.cart import MAX_QTY

from .base import StoreTest


class CartTest(StoreTest):
    def test_add_and_update(self):
        p = self.simple_product()
        d = self.post("/gio-hang/them", {"product_id": p["id"], "qty": 2}, json=True).get_json()
        self.assertTrue(d["ok"])
        self.assertEqual(d["count"], 2)
        d = self.post("/gio-hang/cap-nhat", {"key": str(p["id"]), "qty": 5}, json=True).get_json()
        self.assertEqual((d["count"], d["qty"]), (5, 5))
        d = self.post("/gio-hang/cap-nhat", {"key": str(p["id"]), "remove": 1}, json=True).get_json()
        self.assertTrue(d["empty"])

    def test_quantity_is_capped_and_reported(self):
        p = self.simple_product()
        self.post("/gio-hang/them", {"product_id": p["id"]}, json=True)
        d = self.post("/gio-hang/cap-nhat", {"key": str(p["id"]), "qty": 500}, json=True).get_json()
        self.assertEqual(d["qty"], MAX_QTY)  # JS ghi lại số này vào ô, không để ô hiện 500

    def test_leading_zeros_do_not_bypass_limit(self):
        p = self.simple_product()
        for pid in [str(p["id"]), "0" + str(p["id"]), "00" + str(p["id"])]:
            self.post("/gio-hang/them", {"product_id": pid, "qty": MAX_QTY}, json=True)
        self.assertEqual(self.cart(), {str(p["id"]): MAX_QTY})

    def test_strange_ids_are_rejected_not_crash(self):
        for pid in ["²", "٣", "-1", "1e3", "", "abc", "9" * 40]:
            r = self.post("/gio-hang/them", {"product_id": pid}, json=True)
            self.assertEqual(r.status_code, 400, pid)
            self.assertFalse(r.get_json()["ok"])

    def test_variable_product_needs_variant(self):
        v = self.variable_product()
        d = self.post("/gio-hang/them", {"product_id": v["pid"]}, json=True).get_json()
        self.assertIn("chọn phân loại", d["error"])
        d = self.post("/gio-hang/them", {"product_id": v["pid"], "variation_id": v["vid"]}, json=True).get_json()
        self.assertTrue(d["ok"])

    def test_cart_page_without_js(self):
        p = self.simple_product()
        r = self.post("/gio-hang/them", {"product_id": p["id"]})
        self.assertEqual(r.headers["Location"], "/gio-hang")
        self.assertIn("1 sản phẩm", self.text(self.client.get("/gio-hang")))

    def test_badge_counts_only_sellable_lines(self):
        p = self.simple_product()
        self.post("/gio-hang/them", {"product_id": p["id"], "qty": 2}, json=True)
        with self.client.session_transaction() as s:
            s["cart"] = dict(s["cart"], **{"999999999": 5})   # món đã ngừng bán
        d = self.post("/gio-hang/them", {"product_id": p["id"]}, json=True).get_json()
        self.assertEqual(d["count"], 3)

    def test_free_shipping_bar_is_full_only_when_reached(self):
        from store.cart import free_shipping
        with self.app.app_context():
            goal = self.app.config["FREE_SHIPPING_FROM"]
            self.assertLess(free_shipping(goal - 1)["pct"], 100)
            self.assertEqual(free_shipping(goal)["pct"], 100)
