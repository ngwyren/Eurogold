"""Đa ngôn ngữ: tiếng Việt (mặc định) và Anh, Trung giản thể, Hàn, Nhật.

Đường dẫn: tiếng Việt giữ nguyên (/san-pham/…), ngôn ngữ khác thêm tiền tố (/en/san-pham/…). Slug không dịch.
Mọi trang công khai được đăng ký thêm một đường có tiền tố (add_routes); g.lang lấy từ tiền tố, và url_for tự gắn
tiền tố của ngôn ngữ đang xem, nên template và view không phải biết mình đang ở ngôn ngữ nào.

Chữ giao diện: viết tiếng Việt ngay trong mã, bọc bằng _():  {{ _("Giỏ hàng") }},  _("Còn %(n)s mục", n=3).
Bản dịch nằm ở data/i18n/ui.json:  { "Giỏ hàng": {"en": "Cart", "zh": "…", "ko": "…", "ja": "…"} }.
Giá trị là danh sách [một, nhiều] thì chọn theo tham số n (số ít, số nhiều của tiếng Anh). Thiếu bản dịch thì hiện
tiếng Việt. Chuỗi đặt ở mức mô-đun (nhãn sắp xếp, trạng thái đơn) đánh dấu bằng N_() và dịch lúc hiển thị.
Trong JS: EG.t("…"), bản dịch đi kèm trang trong <script type="application/json" id="i18n"> (js_strings).

Tên danh mục, sản phẩm, bài viết, trang: data/i18n/catalog.<ngôn ngữ>.json, tra theo slug (tname). Mô tả sản phẩm,
nội dung bài viết và trang chính sách chưa dịch: hiện tiếng Việt, đánh dấu lang="vi".

Thêm chuỗi mới: viết _("…") rồi chạy  python tools/i18n_keys.py  để xem chuỗi nào chưa có bản dịch.
"""
import json
import os
import re

from flask import current_app, g, has_app_context, request, url_for
from werkzeug.routing import BaseConverter

from .config import ROOT

DEFAULT = "vi"
LANGS = {"vi": "Tiếng Việt", "en": "English", "zh": "中文", "ko": "한국어", "ja": "日本語"}
OTHERS = [code for code in LANGS if code != DEFAULT]
HTML_LANG = {"vi": "vi", "en": "en", "zh": "zh-Hans", "ko": "ko", "ja": "ja"}
OG_LOCALE = {"vi": "vi_VN", "en": "en_US", "zh": "zh_CN", "ko": "ko_KR", "ja": "ja_JP"}
DIR = os.path.join(ROOT, "data", "i18n")
SKIP_ENDPOINTS = ("static", "admin.", "seo.")     # không có bản theo ngôn ngữ


class LangConverter(BaseConverter):
    regex = "|".join(OTHERS)
    weight = 50          # xét trước <slug> của trang bắt-tất-cả, để /en/ không bị coi là một slug


def _read(name):
    try:
        with open(os.path.join(DIR, name), encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


UI = _read("ui.json")
CATALOG = {code: _read(f"catalog.{code}.json") for code in OTHERS}


def current():
    return g.get("lang", DEFAULT) if has_app_context() else DEFAULT


def gettext(text, **kw):
    """Bản dịch của một chuỗi giao diện theo ngôn ngữ đang xem; kw điền vào %(tên)s."""
    lang = current()
    if lang != DEFAULT:
        t = UI.get(text, {}).get(lang)
        if isinstance(t, list):
            t = t[0] if kw.get("n") == 1 else t[-1]
        text = t or text
    return text % kw if kw else text


def N_(text):
    """Đánh dấu chuỗi cần dịch mà chưa dịch ngay (hằng số ở mức mô-đun)."""
    return text


def tname(kind, key, fallback=""):
    """Tên đã dịch của danh mục, sản phẩm, món bếp, trang: kind là một mục của catalog.<ngôn ngữ>.json."""
    lang = current()
    if lang == DEFAULT:
        return fallback
    return CATALOG[lang].get(kind, {}).get(key) or fallback


def post(p):
    """Bài viết với tiêu đề, tóm tắt đã dịch (nội dung bài vẫn là tiếng Việt)."""
    lang = current()
    if not p or lang == DEFAULT:
        return p
    t = CATALOG[lang].get("posts", {}).get(p["slug"]) or {}
    return dict(p, title=t.get("title") or p["title"], excerpt=t.get("excerpt") or p["excerpt"])


def search_slugs(q):
    """Slug các sản phẩm có tên (đã dịch) chứa mọi từ của q. Tiếng Việt: rỗng, vì đã tìm trong cơ sở dữ liệu."""
    lang = current()
    words = (q or "").casefold().split()
    if lang == DEFAULT or not words:
        return []
    cache = g.setdefault("_names", {})
    if lang not in cache:
        cache[lang] = {s: n.casefold() for s, n in CATALOG[lang].get("products", {}).items()}
    return [s for s, n in cache[lang].items() if all(w in n for w in words)]


_JS_KEYS = None


def js_strings():
    """Bản dịch các chuỗi mà JS dùng qua EG.t("…"), để nhúng vào trang. Tiếng Việt: rỗng."""
    global _JS_KEYS
    lang = current()
    if lang == DEFAULT:
        return {}
    if _JS_KEYS is None:
        keys = set()
        for folder, _dirs, files in os.walk(os.path.join(ROOT, "assets", "js")):
            for name in files:
                if name.endswith(".js"):
                    with open(os.path.join(folder, name), encoding="utf-8") as f:
                        keys.update(m.group(1).replace('\\"', '"') for m in re.finditer(r'EG\.t\(\s*"((?:[^"\\]|\\.)*)"', f.read()))
        _JS_KEYS = sorted(keys)
    out = {}
    for k in _JS_KEYS:
        t = UI.get(k, {}).get(lang)
        if t:
            out[k] = t
    return out


def links():
    """Trang đang xem ở từng ngôn ngữ: cho nút đổi ngôn ngữ và thẻ hreflang."""
    here = current()
    endpoint, args = request.endpoint, dict(request.view_args or {})
    # Trang lỗi (g.error_page, đặt ở store/views/__init__.py) không có bản ở ngôn ngữ khác: dẫn về trang chủ ngôn ngữ đó
    ok = (endpoint and current_app.url_map.is_endpoint_expecting(endpoint, "lang") and request.method == "GET"
          and not g.get("error_page"))
    qs = request.query_string.decode()
    if current_app.config.get("STATIC_SITE"):       # bản tĩnh không đọc ?query: trang 2 trở đi là file "<đường dẫn>-trang-2"
        page = request.args.get("trang", "")
        qs = f"-trang-{page}" if page.isdigit() and int(page) > 1 else ""
    elif qs:
        qs = "?" + qs
    out = []
    for code, label in LANGS.items():
        url = url_for(endpoint, **args, lang=code) + qs if ok else url_for("shop.home", lang=code)
        out.append({"code": code, "label": label, "url": url, "on": code == here, "html": HTML_LANG[code]})
    return out


def add_routes(app):
    """Đăng ký thêm cho mỗi trang công khai một đường có tiền tố ngôn ngữ, cùng endpoint. Gọi sau khi mọi blueprint đã nạp."""
    for rule in list(app.url_map.iter_rules()):
        if rule.endpoint.startswith(SKIP_ENDPOINTS) or "lang" in rule.arguments:
            continue
        app.add_url_rule("/<lang:lang>" + rule.rule, endpoint=rule.endpoint, view_func=app.view_functions[rule.endpoint],
                         methods=sorted(rule.methods - {"HEAD", "OPTIONS"}), defaults=rule.defaults,
                         strict_slashes=rule.strict_slashes)


def init_app(app):
    app.url_map.converters["lang"] = LangConverter
    app.jinja_env.globals.update(_=gettext, tname=tname)

    @app.url_value_preprocessor
    def pull_lang(endpoint, values):
        lang = values.pop("lang", None) if values else None
        if lang is None and endpoint is None:          # 404: không có endpoint, đoán theo tiền tố đường dẫn
            first = request.path.strip("/").split("/")[0]
            lang = first if first in OTHERS else None
        g.lang = lang or DEFAULT

    @app.url_defaults
    def push_lang(endpoint, values):
        if "lang" in values:
            if values["lang"] == DEFAULT:
                values.pop("lang")
            return
        lang = current()
        if lang != DEFAULT and app.url_map.is_endpoint_expecting(endpoint, "lang"):
            values["lang"] = lang

    @app.context_processor
    def inject():
        lang = current()
        return {"lang": lang, "html_lang": HTML_LANG[lang], "og_locale": OG_LOCALE[lang], "lang_links": links,
                "js_strings": js_strings, "LANGS": LANGS}
