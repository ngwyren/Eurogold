#!/bin/sh
# Cho khách xem thử qua đường hầm Cloudflare: in ra link tạm https://….trycloudflare.com, mở được ở mọi nơi.
#   Chạy:  ./tools/share.sh            Dừng: Ctrl+C (tắt cả web lẫn đường hầm)
# - Web chạy như khi chạy thật (gunicorn), chỉ nghe 127.0.0.1; đường hầm là lối vào duy nhất từ bên ngoài.
# - Dữ liệu: bản sao riêng instance/preview.db, tạo từ instance/store.db ở lần chạy đầu. Đơn đặt thử của khách
#   nằm trong bản sao này, không lẫn vào dữ liệu thật. Muốn bản sao mới: xoá instance/preview.db rồi chạy lại.
# - Link đổi mỗi lần chạy. Máy phải bật và có mạng; lệnh giữ máy không tự ngủ khi đang chia sẻ
#   (gập máy khi chạy pin thì máy vẫn ngủ).
# - Cần cloudflared (tải từ github.com/cloudflare/cloudflared/releases). Đường dẫn khác: CLOUDFLARED=… ./tools/share.sh
set -eu
cd "$(dirname "$0")/.."
CLOUDFLARED="${CLOUDFLARED:-$HOME/.local/opt/cloudflared-2026.12.0/cloudflared}"
PORT="${PORT:-5051}"
[ -x "$CLOUDFLARED" ] || { echo "Chưa có cloudflared ở $CLOUDFLARED"; exit 1; }

if [ ! -f instance/preview.db ]; then
  .venv/bin/python - <<'EOF'
import sqlite3
src, dst = sqlite3.connect("instance/store.db"), sqlite3.connect("instance/preview.db")
src.backup(dst)          # chép an toàn kể cả khi web trên máy đang mở file
dst.close(); src.close()
EOF
  echo "Đã tạo bản sao dữ liệu instance/preview.db"
fi
.venv/bin/flask --app app assets >/dev/null

DATABASE="$PWD/instance/preview.db" TRUST_PROXY=1 .venv/bin/gunicorn -w 3 -b "127.0.0.1:$PORT" --access-logfile - app:app &
WEB=$!
caffeinate -ims -w "$WEB" &
cleanup() { kill "$WEB" 2>/dev/null || true; }
trap cleanup EXIT
trap 'exit 130' INT TERM

echo "Đang mở đường hầm… link cho khách là dòng https://….trycloudflare.com bên dưới."
"$CLOUDFLARED" tunnel --no-autoupdate --url "http://127.0.0.1:$PORT"
