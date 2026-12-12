"""Thông tin công ty Eurogold, theo eurogold.com.vn (chân trang và trang Liên hệ, xem ngày 12/12/2026).

Sản phẩm, bài viết và trang chính sách nhập từ web cũ eurogold.vn còn số điện thoại, email, địa chỉ của bên bán cũ.
fix_contacts() thay chúng bằng thông tin ở đây:
  - db.py chạy cho mô tả sản phẩm, danh mục (khi nạp dữ liệu và mỗi lần khởi động);
  - content.py chạy cho trang chính sách và bài viết (khi nạp).
Đổi thông tin công ty: sửa các hằng số dưới đây; store/config.py đưa chúng vào cfg cho template.
"""
import re

COMPANY = "Công ty Cổ phần Đầu tư Eurogold"
HOTLINE = "1900 0125"                                   # tổng đài
EMAIL = "hotro.eurogold@gmail.com"
BRANCHES = [
    {"city": "Hà Nội", "kind": "Văn phòng giao dịch", "address": "Số 5 Đường Đông Mỹ, Xã Nam Phù",
     "phone": "024 6260 3604"},
    {"city": "TP. Hồ Chí Minh", "kind": "", "address": "Số 50 Dân Chủ, Phường Hiệp Phú", "phone": "028 6689 3636"},
]
ZALO = "0942 561 256"
FACEBOOK = "https://www.facebook.com/eurogold.official.fanpage/"
WEBSITE = "eurogold.com.vn"

HN = f"{BRANCHES[0]['address']}, {BRANCHES[0]['city']}"
HCM = f"{BRANCHES[1]['address']}, {BRANCHES[1]['city']}"

# Chuỗi cũ (không phân biệt hoa thường) để db.py lọc nhanh những dòng cần sửa
OLD_MARKERS = ("0936", "0948", "2432", "phukieneurogold", "Trần Quang Diệu", "001 Lô B", "eurogold.vn", "showroom")

# Sửa trên cả chuỗi HTML: "Website:" và tên miền có thể nằm ở hai thẻ khác nhau
_WHOLE = [
    (re.compile(r"(Website\s*:\s*(?:<[^>]+>\s*)*)(?:https?://)?(?:www\.)?eurogold\.vn\b", re.I), r"\g<1>" + WEBSITE),
]
# Sửa trong phần chữ (ngoài thẻ), theo thứ tự
_TEXT = [
    (re.compile(r"0936[ .]?996[ .]?226"), HOTLINE),
    (re.compile(r"0948[ .]?469[ .]?190"), HOTLINE),
    (re.compile(r"0?2432[ .]?008[ .]?846"), BRANCHES[0]["phone"]),
    (re.compile(r"phukieneurogold\.eu@gmail\.com", re.I), EMAIL),
    (re.compile(r"Trụ sở chính\s*:(\s*)(?=Số 9)"), r"Chi nhánh Hà Nội:\1"),
    (re.compile(r"Show\s?room 1\s*:", re.I), "Chi nhánh Hà Nội:"),
    (re.compile(r"Show\s?room 2\s*:", re.I), f"Chi nhánh {BRANCHES[1]['city']}:"),
    (re.compile(r"Số 9,?\s*[Nn]gõ 8,?\s*Trần Quang Diệu,?\s*(?:P\.\s?)?Đống Đa"
                r"(?:\s*,?\s*(?:TP\.?\s?)?(?:Hà Nội|HN))?(?:\s*\(có chỗ để ô tô\))?"), HN),
    (re.compile(r"001 Lô B,?\s*(?:Hẻm 193|Chung cư Hà Kiều),?\s*[Đđ]ường [Ss]ố 20,?\s*Phường [^,<]+,?\s*"
                r"(?:Quận Gò Vấp,?\s*)?TP\.?\s?HCM"), HCM),
    (re.compile(r"(?:https?://)?www\.eurogold\.vn\b", re.I), WEBSITE),
    (re.compile(r"\beurogold\.vn\b", re.I), "Eurogold"),
]
_TAG = re.compile(r"(<[^>]*>)")
_HREF = re.compile(r"""href=(["'])(tel:|mailto:)([^"']*)\1""", re.I)
_OLDSITE = re.compile(r"""href=(["'])https?://(?:www\.)?eurogold\.vn(/[^"']*)?\1""", re.I)   # link sang web cũ
_TEL = {"0936996226": HOTLINE, "0948469190": HOTLINE, "02432008846": BRANCHES[0]["phone"]}


def tel_href(number):
    """'1900 0125' -> 'tel:19000125'; '024 6260 3604' -> 'tel:+842462603604'."""
    digits = re.sub(r"\D", "", number or "")
    return "tel:" + ("+84" + digits[1:] if digits.startswith("0") else digits)


def _href(m):
    quote, scheme, target = m.groups()
    if scheme.lower() == "tel:":
        new = _TEL.get(re.sub(r"\D", "", target))
        target = tel_href(new)[4:] if new else target
    elif "phukieneurogold" in target.lower():
        target = EMAIL
    return f"href={quote}{scheme}{target}{quote}"


def fix_contacts(html):
    """Thay số điện thoại, email, địa chỉ, tên miền của web cũ bằng thông tin công ty. Chạy lại không đổi gì thêm."""
    if not html:
        return html
    for pattern, repl in _WHOLE:
        html = pattern.sub(repl, html)
    parts = _TAG.split(html)
    for i, part in enumerate(parts):
        if i % 2:                      # thẻ: chỉ sửa link gọi điện, gửi thư, link sang web cũ (thành link trong web)
            parts[i] = _OLDSITE.sub(lambda m: f"href={m[1]}{m[2] or '/'}{m[1]}", _HREF.sub(_href, part))
        else:
            for pattern, repl in _TEXT:
                part = pattern.sub(repl, part)
            parts[i] = part
    return "".join(parts)
