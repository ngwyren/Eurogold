"""Nội dung: tin tức, trang chính sách và hướng dẫn, showroom và liên hệ."""
from flask import Blueprint, abort, render_template

from .. import content

bp = Blueprint("content", __name__)


@bp.route("/tin-tuc")
def news():
    return render_template("content/news.html", posts=content.get().posts)


@bp.route("/tin-tuc/<slug>")
def post(slug):
    site = content.get()
    p = site.post(slug)
    if not p:
        abort(404)
    newer, older, more = site.around(p)
    return render_template("content/post.html", p=p, newer=newer, older=older, more=more)


@bp.route("/lien-he")
def contact():
    return render_template("content/contact.html", catalogues=content.get().catalogues)


@bp.route("/trang/<slug>")
def page(slug):
    site = content.get()
    pg = site.page(slug)
    if not pg:
        abort(404)
    return render_template("content/page.html", pg=pg, slug=slug, all_pages=site.pages)
