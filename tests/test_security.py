"""CSRF, header bảo mật, cache."""
from .base import StoreTest


class SecurityTest(StoreTest):
    def test_post_without_csrf_is_refused(self):
        p = self.simple_product()
        r = self.client.post("/gio-hang/them", data={"product_id": p["id"]})
        self.assertEqual(r.status_code, 400)

    def test_security_headers(self):
        h = self.client.get("/").headers
        self.assertIn("script-src 'self'", h["Content-Security-Policy"])
        self.assertNotIn("googleapis", h["Content-Security-Policy"])
        self.assertEqual(h["X-Frame-Options"], "DENY")
        self.assertEqual(self.client.get("/gio-hang").headers["Cache-Control"], "no-store")

    def test_static_cache(self):
        for url in ["/static/css/site.css?v=1", "/static/fonts/inter-v21-latin.woff2"]:
            with self.client.get(url) as r:
                self.assertIn("immutable", r.headers["Cache-Control"], url)

    def test_rich_text_keeps_only_safe_html(self):
        from store.richtext import clean
        for bad in ['<img/src=x/onerror=alert(1)>', '<meta http-equiv=refresh content="0;url=https://x.vn">',
                    '<a href="javajavascript:script:alert(1)">x</a>', '<form action=//x.vn><input></form>',
                    '<p>a<script>alert(1)', '<a href="//x.vn">x</a>', '<svg onload=alert(1)>']:
            out = clean(bad)
            for word in ("onerror", "javascript", "<meta", "<form", "<script", "//x.vn", "<svg", "onload"):
                self.assertNotIn(word, out, bad)
        # Dữ liệu cũ: link trần quanh ảnh bị bỏ, h1 thành h2, ảnh tải chậm, thẻ không đóng được đóng như trình duyệt
        self.assertEqual(clean('<a href="/a.jpg"><img src="/a.jpg"></a>'), '<img src="/a.jpg" alt="" loading="lazy" decoding="async">')
        self.assertEqual(clean("<h1>T</h1><ul><li>a<li>b</ul>"), "<h2>T</h2><ul><li>a</li><li>b</li></ul>")

    def test_logout_revokes_copied_session(self):
        self.login_admin()
        with self.client.session_transaction() as s:
            stolen = s["admin"]
        self.post("/quan-tri/dang-xuat")
        with self.client.session_transaction() as s:
            s["admin"] = stolen                    # cookie chép trước khi đăng xuất
        self.assertEqual(self.client.get("/quan-tri/").status_code, 302)

    def test_public_html_is_not_shared_by_caches(self):
        self.assertEqual(self.client.get("/").headers["Cache-Control"], "private, no-cache")
