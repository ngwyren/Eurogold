"""Nội dung tĩnh lấy từ web cũ: trang chính sách, hướng dẫn (data/pages.json) và tin tức (data/posts.json).

Nạp một lần khi khởi động. Sửa file JSON thì khởi động lại máy chủ. Số điện thoại, email, địa chỉ của web cũ
trong nội dung được thay bằng thông tin công ty lúc nạp (store/shopinfo.py).
"""
import json
import os

from flask import current_app

from .shopinfo import fix_contacts


def _load(path, default):
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


class Content:
    def __init__(self, data_dir):
        pages = _load(os.path.join(data_dir, "pages.json"), {})
        self.pages = pages.get("pages", {})            # slug → {title, html, …}
        self.catalogues = pages.get("catalogues", [])  # file PDF catalogue
        self.posts = _load(os.path.join(data_dir, "posts.json"), [])  # mới nhất trước
        for item in list(self.pages.values()) + self.posts:
            for key in ("title", "html", "excerpt"):
                if isinstance(item.get(key), str):
                    item[key] = fix_contacts(item[key])
        self.post_by_slug = {p["slug"]: p for p in self.posts}

    def page(self, slug):
        return self.pages.get(slug)

    def post(self, slug):
        return self.post_by_slug.get(slug)

    def around(self, post, more=3):
        """Bài mới hơn, bài cũ hơn và vài bài khác để đọc tiếp."""
        i = self.posts.index(post)
        newer = self.posts[i - 1] if i > 0 else None
        older = self.posts[i + 1] if i + 1 < len(self.posts) else None
        return newer, older, [p for p in self.posts if p is not post][:more]


def get():
    return current_app.extensions["content"]


def init_app(app):
    content = Content(app.config["DATA_DIR"])
    app.extensions["content"] = content
    app.jinja_env.globals["PAGE_LINKS"] = [(slug, p["title"]) for slug, p in content.pages.items()]
