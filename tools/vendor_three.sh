#!/bin/sh
# Gói Three.js cho gian bếp 3D: chỉ giữ thành phần assets/js/kitchen3d.js có dùng (THREE.Tên), rút gọn bằng esbuild.
# Từ hơn 400 KB nén (bản gốc đủ chú thích) còn khoảng 150 KB. Chạy lại khi kitchen3d.js dùng thêm một THREE.Tên mới, hoặc khi nâng
# bản Three.js trong static/vendor/three. Cần Node (npx); máy chủ và người sửa giao diện thì không cần.
#   ./tools/vendor_three.sh            hoặc  ESBUILD=/đường/dẫn/esbuild ./tools/vendor_three.sh
# Tên file có mã băm vì import tương đối không gắn được ?v=…: đổi nội dung là đổi tên, trình duyệt không dùng nhầm bản cũ.
set -eu
cd "$(dirname "$0")/.."
V=static/vendor/three; SRC=assets/js/kitchen3d.js
names=$(grep -oE 'THREE\.[A-Za-z0-9_]+' "$SRC" | sed 's/THREE\.//' | sort -u | paste -sd, -)
entry="$V/.entry.js"; out="$V/.out.js"
trap 'rm -f "$entry" "$out"' EXIT
printf "export { %s } from './three.module.js';\nexport { RoundedBoxGeometry } from './addons/RoundedBoxGeometry.js';\n" "$names" > "$entry"
${ESBUILD:-npx --yes esbuild@0.28.2} "$entry" --bundle --minify --format=esm --target=es2020 --outfile="$out" --log-level=warning
name="three.min.$(shasum "$out" | cut -c1-8).js"
rm -f "$V"/three.min.*.js
mv "$out" "$V/$name"
for f in "$SRC" templates/macros.html; do
  sed -E "s/three\.min\.[0-9a-f]{8}\.js/$name/g" "$f" > "$f.tmp" && cat "$f.tmp" > "$f" && rm "$f.tmp"
done
.venv/bin/python -m flask --app app assets > /dev/null 2>&1 || echo "Chưa gộp lại được static/js: chạy  flask --app app assets"
echo "$V/$name: $(gzip -9c "$V/$name" | wc -c | tr -d ' ') byte nén"
