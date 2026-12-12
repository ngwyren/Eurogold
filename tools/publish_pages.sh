#!/bin/sh
# Xuất lại bản xem thử tĩnh và đưa lên GitHub Pages: https://ngwyren.github.io/Eurogold-xem-thu/
# Chạy sau mỗi lần sửa web hoặc sửa sản phẩm trong quản trị:  ./tools/publish_pages.sh
# Bản xuất nằm ở thư mục ../Eurogold-xem-thu (kho công khai ngwyren/Eurogold-xem-thu). Đừng sửa tay trong đó.
# Cần macOS (đổi ảnh bằng tools/jpeg.swift) và gh/git đã đăng nhập GitHub.
set -eu
cd "$(dirname "$0")/.."
OUT="${OUT:-../Eurogold-xem-thu}"
.venv/bin/flask --app app assets >/dev/null
.venv/bin/python tools/export_static.py "$OUT" --base /Eurogold-xem-thu --site https://ngwyren.github.io/Eurogold-xem-thu
cd "$OUT"
git add -A
if git diff --cached --quiet; then
  echo "Không có gì thay đổi so với bản đang chạy."
  exit 0
fi
git commit -q -m "Cập nhật bản xem thử $(date '+%d/%m/%Y %H:%M')"
git push -q
echo "Đã đẩy lên. Khoảng 1 phút nữa link https://ngwyren.github.io/Eurogold-xem-thu/ có bản mới."
