"""Tải ảnh gốc cho máy mới (tools/fetch_images.py). Không gọi ra mạng."""
import os
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import fetch_images  # noqa: E402


class FetchImagesTest(unittest.TestCase):
    def test_source_site_by_folder(self):
        self.assertEqual(fetch_images.source("comvn/2024/10/a.jpg"), "https://eurogold.com.vn/wp-content/uploads/2024/10/a.jpg")
        self.assertEqual(fetch_images.source("2024/10/a.jpg"), "https://www.eurogold.vn/wp-content/uploads/2024/10/a.jpg")

    def test_downloads_only_missing_files_and_reports_failures(self):
        """File đã có thì giữ nguyên; máy chủ trả trang HTML thì báo lỗi, không ghi thành ảnh hỏng."""
        files = ["comvn/co-san.jpg", "comvn/moi.jpg", "2024/loi.jpg"]
        with tempfile.TemporaryDirectory() as media:
            os.makedirs(os.path.join(media, "comvn"))
            with open(os.path.join(media, files[0]), "wb") as f:
                f.write(b"cu")
            with mock.patch.object(fetch_images, "MEDIA", media), \
                 mock.patch.object(fetch_images, "needed", return_value=files), \
                 mock.patch.object(fetch_images.make_thumbs, "main") as thumbs, \
                 mock.patch.object(fetch_images.import_comvn, "get",
                                   side_effect=lambda u: b"<html>" if "loi" in u else b"\xff\xd8moi") as get, \
                 mock.patch("builtins.print"):
                with self.assertRaises(SystemExit) as stop:
                    fetch_images.main()
            self.assertIn("2024/loi.jpg", str(stop.exception))
            self.assertEqual(get.call_count, 2)
            thumbs.assert_called_once()
            with open(os.path.join(media, files[0]), "rb") as a, open(os.path.join(media, files[1]), "rb") as b:
                self.assertEqual((a.read(), b.read()), (b"cu", b"\xff\xd8moi"))
            self.assertEqual(sorted(os.listdir(os.path.join(media, "comvn"))), ["co-san.jpg", "moi.jpg"])   # không sót file .part
            self.assertFalse(os.path.exists(os.path.join(media, files[2])))

    def test_every_product_image_is_covered(self):
        needed = fetch_images.needed()
        self.assertGreater(len(needed), 600)
        self.assertFalse([r for r in needed if ".." in r.split("/") or r.startswith("/")])


if __name__ == "__main__":
    unittest.main()
