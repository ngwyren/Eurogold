"""Lọc HTML của mô tả sản phẩm, trang chính sách, bài viết (lấy từ web cũ hoặc gõ trong quản trị).

Chỉ giữ thẻ và thuộc tính nằm trong danh sách cho phép; mọi thứ khác bị bỏ, nên không có cách "lách"
như với bộ lọc chặn từng mẫu xấu. Đồng thời sửa vài lỗi của dữ liệu cũ:
  - <a href="ảnh.jpg"><img></a>: link không có tên cho trình đọc màn hình, bỏ thẻ a, giữ ảnh;
  - <h1> trong nội dung: trang đã có h1 (tên sản phẩm, tiêu đề bài), hạ thành h2;
  - <img>: thêm loading="lazy" decoding="async" để ảnh mô tả không tranh tải với ảnh chính.

Dùng: bộ lọc Jinja |rich (store/templating.py) và sanitize() khi nạp dữ liệu (store/db.py).
"""
import html
import re
from functools import lru_cache
from html.parser import HTMLParser

ALLOWED = {
    "p", "br", "hr", "strong", "b", "em", "i", "u", "s", "sub", "sup", "small", "mark", "span", "div",
    "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "pre", "code",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "figure", "figcaption", "img", "a",
}
VOID = {"br", "hr", "img"}
DROP_WITH_CONTENT = {"script", "style", "iframe", "object", "embed", "noscript", "template", "svg", "math",
                     "textarea", "select", "button", "form", "head", "title"}
ATTRS = {"a": {"href", "title"}, "img": {"src", "alt", "width", "height", "title"},
         "td": {"colspan", "rowspan"}, "th": {"colspan", "rowspan", "scope"}, "ol": {"start"}}
RENAME = {"h1": "h2"}
BLOCK = {"p", "div", "ul", "ol", "table", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "figure", "hr"}
INLINE = {"b", "i", "strong", "em", "span", "a", "a!", "u", "s", "small", "mark", "sub", "sup", "code"}
SAFE_URL = re.compile(r"^(https?://|/(?!/)|#|mailto:|tel:)", re.I)
IMAGE_URL = re.compile(r"\.(jpe?g|png|gif|webp|avif)(\?.*)?$", re.I)
NUMBER = re.compile(r"^\d{1,5}$")
CONTROL = re.compile(r"[\x00-\x20\x7f]+")


class _Cleaner(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.stack, self.skip = [], [], []   # skip: các thẻ bị bỏ kèm nội dung đang mở

    def handle_starttag(self, tag, attrs):
        if self.skip:
            if tag not in VOID:
                self.skip.append(tag)
            return
        if tag in DROP_WITH_CONTENT:
            self.skip.append(tag)
            return
        tag = RENAME.get(tag, tag)
        if tag not in ALLOWED:
            return
        kept = {}
        for name, value in attrs:
            if name not in ATTRS.get(tag, ()) or value is None:
                continue
            if name in ("href", "src"):
                value = CONTROL.sub("", value)
                if not SAFE_URL.match(value):
                    continue
            elif name in ("width", "height", "colspan", "rowspan", "start") and not NUMBER.match(value):
                continue
            kept[name] = value
        if tag == "a":
            if "href" not in kept or IMAGE_URL.search(kept["href"]):
                self.stack.append("a!")          # thẻ a bị bỏ: nhớ để bỏ luôn thẻ đóng của nó
                return
        if tag == "img":
            if "src" not in kept:
                return
            kept.setdefault("alt", "")
            kept.update(loading="lazy", decoding="async")
        self._implied_close(tag)
        attr_text = "".join(f' {k}="{html.escape(v, quote=True)}"' for k, v in kept.items())
        self.out.append(f"<{tag}{attr_text}>")
        if tag not in VOID:
            self.stack.append(tag)

    def _close_to(self, i):
        """Đóng mọi thẻ từ vị trí i của ngăn xếp trở lên."""
        while len(self.stack) > i:
            top = self.stack.pop()
            if top != "a!":
                self.out.append(f"</{top}>")

    def _nearest(self, names):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i] in names:
                return i, self.stack[i]
        return -1, None

    def _implied_close(self, tag):
        """Thẻ không đóng mà trình duyệt tự đóng (<li>a<li>b, <td>x<td>y, <p>chữ<ul>): đóng y như trình duyệt,
        để HTML đã lọc hiển thị giống hệt HTML gốc."""
        if tag == "li":
            i, t = self._nearest({"li", "ul", "ol"})
            if t == "li":
                self._close_to(i)
        elif tag in ("td", "th"):
            i, t = self._nearest({"td", "th", "tr", "table"})
            if t in ("td", "th"):
                self._close_to(i)
        elif tag in ("tr", "thead", "tbody", "tfoot"):
            i, t = self._nearest({"tr", "thead", "tbody", "tfoot", "table"} if tag == "tr" else {"thead", "tbody", "tfoot", "table"})
            if t in ("tr", "thead", "tbody", "tfoot") and (tag != "tr" or t == "tr"):
                self._close_to(i)
        if tag in BLOCK:
            i, t = self._nearest({"p"})
            if t and all(x in INLINE for x in self.stack[i + 1:]):
                self._close_to(i)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID and not self.skip and self.stack and self.stack[-1] in (RENAME.get(tag, tag), "a!"):
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if self.skip:
            if tag == self.skip[-1]:
                self.skip.pop()
            return
        tag = RENAME.get(tag, tag)
        want = "a!" if tag == "a" and "a!" in self.stack and (
            "a" not in self.stack or self.stack[::-1].index("a!") < self.stack[::-1].index("a")) else tag
        if want not in self.stack:
            return                               # thẻ đóng lạc: bỏ
        while self.stack:                        # đóng luôn các thẻ con còn mở để HTML luôn cân
            top = self.stack.pop()
            if top != "a!":
                self.out.append(f"</{top}>")
            if top == want:
                break

    def handle_data(self, data):
        if not self.skip:
            self.out.append(html.escape(data, quote=False))

    def result(self):
        self.close()
        self.out.extend(f"</{t}>" for t in reversed(self.stack) if t != "a!")
        return "".join(self.out).strip()


@lru_cache(maxsize=1024)
def clean(text):
    """HTML an toàn để in thẳng ra trang."""
    if not text:
        return ""
    c = _Cleaner()
    c.feed(text)
    return c.result()
