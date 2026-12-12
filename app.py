"""Điểm chạy ứng dụng.

Chạy thử:     .venv/bin/flask --app app run --port 5050
Nạp dữ liệu:  .venv/bin/flask --app app seed
Chạy thật:    .venv/bin/gunicorn -w 3 -b 127.0.0.1:8000 app:app   (chỉ nghe nội bộ, Nginx đứng trước)
"""
from store import create_app

app = create_app()

if __name__ == "__main__":
    app.run(port=5050, debug=True)
