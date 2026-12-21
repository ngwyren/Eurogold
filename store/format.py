"""Định dạng hiển thị dùng chung (Python và template)."""
from .i18n import gettext as tr


def vnd(n):
    """1234000 → '1.234.000₫'."""
    return f"{int(n or 0):,}".replace(",", ".") + "₫"


def vndate(d):
    """'2026-12-10 08:30:00' → '10.12.2026'."""
    return f"{d[8:10]}.{d[5:7]}.{d[:4]}" if d else ""


def shipping_label(shipping):
    """Phí vận chuyển của giỏ hàng: 0 → 'Miễn phí', None → 'Báo sau' (nhân viên báo khi gọi xác nhận)."""
    if shipping == 0:
        return tr("Miễn phí")
    return vnd(shipping) if shipping else tr("Báo sau")
