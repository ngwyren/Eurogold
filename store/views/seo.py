"""Máy tìm kiếm và link cũ: robots.txt, sitemap.xml, security.txt, quy tắc tải trước trang,
và chuyển hướng 301 từ link của eurogold.vn cũ sang link mới (giữ thứ hạng Google)."""
import json
import time
from datetime import datetime
from xml.sax.saxutils import escape

from flask import Blueprint, abort, current_app, redirect, url_for

from .. import catalog, content, i18n
from ..db import get_db
from ..templating import abs_url

bp = Blueprint("seo", __name__)

PRIVATE = ["/quan-tri", "/gio-hang", "/thanh-toan", "/don-hang", "/tra-cuu-don", "/tim-kiem", "/api/"]


def _text(body, mimetype="text/plain"):
    return current_app.response_class(body, mimetype=mimetype)


@bp.route("/robots.txt")
def robots():
    lines = ["User-agent: *"] + [f"Disallow: {p}" for p in PRIVATE] + [f"Sitemap: {abs_url('/sitemap.xml')}", ""]
    return _text("\n".join(lines))


@bp.route("/sitemap.xml")
def sitemap():
    site = content.get()
    urls = [url_for("shop.home")] + ([url_for("shop.on_sale")] if catalog.pricing()[1] else []) + [url_for("content.contact")]
    urls += [url_for("shop.category", slug=s) for s in sorted({s for g, kids in catalog.MENU for s in [g] + kids})]
    urls += [url_for("content.page", slug=s) for s in site.pages]
    urls += [url_for("content.news")] + [url_for("content.post", slug=p["slug"]) for p in site.posts]
    urls += [url_for("shop.product", slug=r[0])
             for r in get_db().execute("SELECT slug FROM products WHERE visible=1 ORDER BY position")]
    urls += [f"/{code}{u}" for code in i18n.OTHERS for u in urls]      # cùng các trang đó ở từng ngôn ngữ khác
    xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    modified = {url_for("content.post", slug=p["slug"]): (p.get("modified") or p.get("date") or "")[:10] for p in site.posts}
    xml += [f"<url><loc>{escape(abs_url(u))}</loc>" + (f"<lastmod>{modified[u]}</lastmod>" if modified.get(u) else "") + "</url>"
            for u in urls]
    xml.append("</urlset>")
    return _text("\n".join(xml), "application/xml")


@bp.route("/.well-known/security.txt")
def security_txt():
    expires = datetime.fromtimestamp(time.time() + 365 * 86400).strftime("%Y-%m-%dT00:00:00.000Z")
    return _text(f"Contact: mailto:{current_app.config['EMAIL']}\nExpires: {expires}\nPreferred-Languages: vi, en\n")


@bp.route("/speculation-rules.json")
def speculation_rules():
    """Trình duyệt tải trước trang khi khách rê chuột hoặc chạm vào link, để chuyển trang gần như tức thì.
    Chỉ tải trước (không chạy JS), bỏ qua giỏ hàng, đặt hàng, đơn hàng và quản trị."""
    private = ["/gio-hang*", "/thanh-toan*", "/don-hang*", "/tra-cuu-don*"]
    rules = {"prefetch": [{
        "where": {"and": [
            {"href_matches": "/*"},
            {"not": {"href_matches": private + [f"/{code}{p}" for code in i18n.OTHERS for p in private] + ["/quan-tri*", "/static/*"]}},
            {"not": {"selector_matches": "[rel~=nofollow], [download]"}},
        ]},
        "eagerness": "moderate",
    }]}
    resp = _text(json.dumps(rules), "application/speculationrules+json")
    resp.headers["Cache-Control"] = "public, max-age=3600"
    return resp


# ───── Link cũ: eurogold.vn (/sp/, /pc/, /<trang>/) và eurogold.com.vn (/<sản phẩm>, /<danh mục>/page/N) ─────
OLD_PAGES = {"gioi-thieu", "huong-dan-mua-hang", "huong-dan-thanh-toan", "chinh-sach-van-chuyen",
             "chinh-sach-bao-hanh", "chinh-sach-doi-tra", "chinh-sach-bao-mat"}


@bp.route("/sp/<slug>/")
def old_product(slug):
    return redirect(url_for("shop.product", slug=slug), 301)


@bp.route("/pc/<slug>/")
@bp.route("/pc/<slug>")
@bp.route("/pc/<slug>/page/<int:n>/", strict_slashes=False)
def old_category(slug, n=1):
    return redirect(url_for("shop.category", slug=slug, trang=n if n > 1 else None), 301)


@bp.route("/favicon.ico")
def favicon():
    return redirect(url_for("static", filename="favicon.svg"), 301)


@bp.route("/category/tin-tuc/", strict_slashes=False)
@bp.route("/category/tin-tuc/page/<int:n>/", strict_slashes=False)
def old_news(n=1):
    return redirect(url_for("content.news"), 301)


COMVN_PAGES = {"gioi-thieu-chung-ve-cong-ty-co-phan-dau-tu-hoang-gia-chau-au-euroking": "gioi-thieu",
               "huong-dan": "huong-dan-mua-hang"}


@bp.route("/<slug>/page/<int:n>", strict_slashes=False)
def comvn_listing(slug, n):
    if slug in catalog.all_categories():
        return redirect(url_for("shop.category", slug=slug, trang=n if n > 1 else None), 301)
    if slug == "tin-tuc":
        return redirect(url_for("content.news"), 301)
    abort(404)


@bp.route("/<slug>/", strict_slashes=False)
def old_page(slug):
    if slug in OLD_PAGES or slug in COMVN_PAGES:
        return redirect(url_for("content.page", slug=COMVN_PAGES.get(slug, slug)), 301)
    if slug in catalog.all_categories():
        return redirect(url_for("shop.category", slug=slug), 301)
    if catalog.get_product(slug) or slug in catalog.aliases():
        return redirect(url_for("shop.product", slug=catalog.aliases().get(slug, slug)), 301)
    if slug in ("lien-he", "catalogue"):
        return redirect(url_for("content.contact"), 301)
    if slug in ("cart", "gio-hang"):
        return redirect(url_for("cart.view"), 301)
    if content.get().post(slug):
        return redirect(url_for("content.post", slug=slug), 301)
    abort(404)
