"""Tiện ích dùng chung cho các trang."""
from flask import request

from ..catalog import MAX_PAGE


def page_arg(name="trang"):
    """Số trang từ URL, luôn nằm trong 1…MAX_PAGE (số lạ, số âm, số khổng lồ đều không gây lỗi)."""
    return max(1, min(request.args.get(name, 1, type=int) or 1, MAX_PAGE))


def wants_json():
    """Yêu cầu từ fetch() của trang (JS gửi Accept: application/json) chứ không phải form thường."""
    return request.headers.get("Accept", "").startswith("application/json")
