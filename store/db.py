"""SQLite: lược đồ, kết nối và nạp dữ liệu từ data/catalog.json."""
import json
import os
import re
import sqlite3
import unicodedata

from flask import current_app, g

from . import richtext

SCHEMA = """
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY, parent INTEGER NOT NULL DEFAULT 0, slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', image TEXT
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, sku TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'simple', price INTEGER NOT NULL DEFAULT 0, regular_price INTEGER NOT NULL DEFAULT 0,
  short_description TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
  images TEXT NOT NULL DEFAULT '[]', in_stock INTEGER NOT NULL DEFAULT 1, visible INTEGER NOT NULL DEFAULT 1,
  featured INTEGER NOT NULL DEFAULT 0, search TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS product_categories (
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, category_id)
);
CREATE INDEX IF NOT EXISTS pc_cat ON product_categories(category_id);
CREATE TABLE IF NOT EXISTS variations (
  id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL DEFAULT '', label TEXT NOT NULL, price INTEGER NOT NULL DEFAULT 0,
  regular_price INTEGER NOT NULL DEFAULT 0, image TEXT, in_stock INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS var_product ON variations(product_id);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), status TEXT NOT NULL DEFAULT 'moi',
  name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', province TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', payment TEXT NOT NULL DEFAULT 'cod',
  subtotal INTEGER NOT NULL, shipping INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL,
  admin_note TEXT NOT NULL DEFAULT '',
  shipping_quoted INTEGER NOT NULL DEFAULT 0,  -- 1: phí vận chuyển đã chốt (kể cả 0₫); 0: nhân viên chưa báo phí
  form_token TEXT                              -- mã một lần của form đặt hàng, chống tạo đơn trùng khi bấm hai lần
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER, variation_id INTEGER, name TEXT NOT NULL, variant TEXT NOT NULL DEFAULT '',
  sku TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL, qty INTEGER NOT NULL, image TEXT
);
CREATE INDEX IF NOT EXISTS oi_order ON order_items(order_id);
CREATE TABLE IF NOT EXISTS admin_sessions (   -- phiên quản trị đang đăng nhập; đăng xuất là xoá dòng
  nonce TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
"""


# Nâng cấp cơ sở dữ liệu đã có: (bảng, cột, lệnh thêm cột, lệnh điền dữ liệu cho đơn cũ).
# CREATE TABLE IF NOT EXISTS không thêm cột vào bảng cũ, nên cột mới phải có ở cả SCHEMA và ở đây.
MIGRATIONS = [
    ("orders", "shipping_quoted", "ALTER TABLE orders ADD COLUMN shipping_quoted INTEGER NOT NULL DEFAULT 0",
     "UPDATE orders SET shipping_quoted=1 WHERE shipping>0"),
    ("orders", "form_token", "ALTER TABLE orders ADD COLUMN form_token TEXT", None),
]
AFTER_MIGRATIONS = """
CREATE UNIQUE INDEX IF NOT EXISTS orders_form_token ON orders(form_token) WHERE form_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_created ON orders(created_at);
"""


def migrate(db):
    for table, column, add, backfill in MIGRATIONS:
        if column not in {r[1] for r in db.execute(f"PRAGMA table_info({table})")}:
            db.execute(add)
            if backfill:
                db.execute(backfill)
    db.executescript(AFTER_MIGRATIONS)
    db.commit()


def fold(s):
    """Bỏ dấu tiếng Việt để tìm kiếm: 'Giá bát đĩa' -> 'gia bat dia'."""
    s = (s or "").replace("đ", "d").replace("Đ", "D")
    s = unicodedata.normalize("NFD", s)
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", s.lower()).strip()


def search_text(name, sku, variations=()):
    """Chuỗi tìm kiếm của một sản phẩm: tên, mã, mã và nhãn từng phân loại, đều bỏ dấu.

    variations: các dòng có khóa "sku" và "label". Dùng chung khi nạp dữ liệu và khi sửa trong quản trị.
    """
    codes = [sku or ""] + [v["sku"] or "" for v in variations] + [v["label"] or "" for v in variations]
    return fold(name + " " + " ".join(codes))


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(current_app.config["DATABASE"])
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


def close_db(_=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def clean_name(name):
    return re.sub(r"\s*[–-]\s*Eurogold\s*$", "", name).strip()


def sanitize(html_text):
    """Mô tả lấy từ web cũ: chỉ giữ thẻ và thuộc tính an toàn (store/richtext.py)."""
    return richtext.clean(html_text or "")


# Sản phẩm được web cũ đặt ở mục "Bán chạy" và "Combo khuyến mãi" trên trang chủ.
FEATURED_CODES = ["EVI160G", "EVI170G", "EVI180G", "EVI190G", "EUI304190", "EPV2040F", "EPV2035F",
                  "ERO30440", "EP40F", "EKL23560", "EKL23260", "EP80460", "EPL80460", "EKM25560"]


def seed(db, catalog_path, reset=False):
    with open(catalog_path, encoding="utf-8") as f:
        data = json.load(f)
    if reset:
        db.executescript("DELETE FROM variations; DELETE FROM product_categories; DELETE FROM products; DELETE FROM categories;")
    for c in data["categories"]:
        db.execute("INSERT OR REPLACE INTO categories(id,parent,slug,name,description,image) VALUES (?,?,?,?,?,?)",
                   (c["id"], c["parent"], c["slug"], c["name"], sanitize(c["description"]), c["image"]))
    known = {c["id"] for c in data["categories"]}
    for pos, p in enumerate(data["products"]):
        name = clean_name(p["name"])
        featured = int(any(code in p["name"] for code in FEATURED_CODES))
        db.execute(
            """INSERT OR REPLACE INTO products(id,slug,name,sku,type,price,regular_price,short_description,description,
               images,in_stock,visible,featured,search,position) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (p["id"], p["slug"], name, p["sku"], p["type"], p["price"], max(p["regular_price"], p["price"]),
             sanitize(p["short_description"]), sanitize(p["description"]), json.dumps(p["images"], ensure_ascii=False),
             int(p["in_stock"]), 1, featured, search_text(name, p["sku"], p["variations"]), pos))
        db.execute("DELETE FROM product_categories WHERE product_id=?", (p["id"],))
        for cid in p["category_ids"]:
            if cid in known:
                db.execute("INSERT OR IGNORE INTO product_categories VALUES (?,?)", (p["id"], cid))
        db.execute("DELETE FROM variations WHERE product_id=?", (p["id"],))
        for vpos, v in enumerate(p["variations"]):
            db.execute("""INSERT INTO variations(id,product_id,sku,label,price,regular_price,image,in_stock,position)
                          VALUES (?,?,?,?,?,?,?,?,?)""",
                       (v["id"], p["id"], v["sku"], v["label"], v["price"], max(v["regular_price"], v["price"]),
                        v["image"], int(v["in_stock"]), vpos))
    place_products(db)   # gắn lại hàng mà web cũ để ngoài menu (seed vừa xoá rồi ghi lại danh mục của từng sản phẩm)
    return len(data["categories"]), len(data["products"])


def place_products(db):
    """Thêm danh mục mới và xếp hàng chưa có danh mục (catalog.NEW_CATEGORIES, catalog.PLACEMENT).

    Chạy lại bao nhiêu lần cũng cho cùng kết quả. CSDL còn trống (chưa seed) thì chỉ tạo danh mục.
    """
    from .catalog import NEW_CATEGORIES, PLACEMENT   # catalog dùng db, nên nhập lúc gọi
    for cid, slug, name, parent in NEW_CATEGORIES:
        row = db.execute("SELECT id FROM categories WHERE slug=?", (parent,)).fetchone() if parent else None
        db.execute("""INSERT INTO categories(id,parent,slug,name) VALUES (?,?,?,?)
                      ON CONFLICT(id) DO UPDATE SET parent=excluded.parent, slug=excluded.slug, name=excluded.name""",
                   (cid, row[0] if row else 0, slug, name))
    for cat, slugs in PLACEMENT.items():
        db.execute(f"""INSERT OR IGNORE INTO product_categories(product_id, category_id)
                       SELECT p.id, c.id FROM products p, categories c
                       WHERE c.slug=? AND p.slug IN ({','.join('?' * len(slugs))})""", [cat] + slugs)
    db.commit()


def init_app(app):
    app.teardown_appcontext(close_db)
    os.makedirs(os.path.dirname(app.config["DATABASE"]), exist_ok=True)
    db = sqlite3.connect(app.config["DATABASE"])
    try:
        db.executescript(SCHEMA)
        migrate(db)
        place_products(db)
    finally:
        db.close()
    try:
        os.chmod(app.config["DATABASE"], 0o600)
    except OSError:
        pass
