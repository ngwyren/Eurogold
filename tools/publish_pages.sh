#!/bin/sh
# Xuất lại bản web tĩnh và đưa lên GitHub Pages: https://ngwyren.github.io/Eurogold/
# Chạy sau mỗi lần sửa web hoặc sửa sản phẩm trong quản trị:  ./tools/publish_pages.sh
# Bản xuất nằm ở thư mục Eurogold-pages (trong thư mục mã), là nhánh gh-pages của kho ngwyren/Eurogold (nhánh main là mã nguồn).
# Đừng sửa tay trong đó.
# Cần macOS (đổi ảnh bằng tools/jpeg.swift) và gh/git đã đăng nhập GitHub.
set -eu
cd "$(dirname "$0")/.."
OUT="${OUT:-Eurogold-pages}"
.venv/bin/python -m flask --app app assets >/dev/null
.venv/bin/python tools/export_static.py "$OUT" --base /Eurogold --site https://ngwyren.github.io/Eurogold
cd "$OUT"
git add -A
if git diff --cached --quiet; then
  echo "Không có gì thay đổi so với bản đang chạy."
  exit 0
fi
git commit -q -m "Cập nhật $(date '+%d/%m/%Y %H:%M')"
git push -q
echo "Đã đẩy lên. Khoảng 1 phút nữa link https://ngwyren.github.io/Eurogold/ có bản mới."
