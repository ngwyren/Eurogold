# Eurogold Store

Web bán hàng mới cho Eurogold Việt Nam. Sản phẩm và danh mục theo eurogold.com.vn, web chính thức của Eurogold
(lấy ngày 12/12/2026): 220 sản phẩm, 5 nhóm và 21 danh mục con theo menu của web đó, khoảng 700 ảnh.
Web đó không ghi giá, nên sản phẩm hiện "Liên hệ báo giá" và nút gọi; chủ shop nhập giá ở `/quan-tri` thì sản phẩm
bán được qua giỏ hàng, sắp xếp theo giá và trang Khuyến mãi tự hiện.
Thông tin công ty (tên, chi nhánh, tổng đài, email, trang Giới thiệu) cũng theo eurogold.com.vn, ở `store/shopinfo.py`.
7 trang chính sách, hướng dẫn, 15 bài tin tức và 2 file catalogue PDF vẫn lấy từ eurogold.vn (web của một đại lý);
số điện thoại, email, địa chỉ của đại lý trong đó được tự thay bằng thông tin công ty khi nạp dữ liệu và khi khởi động.

Viết bằng Python (Flask) với cơ sở dữ liệu SQLite, không cần máy chủ cơ sở dữ liệu riêng.

## Tính năng

**Khách hàng**
- Trang chủ, danh mục theo menu cũ (có danh mục con, sắp xếp theo giá, mức giảm, hàng mới), phân trang
- Tìm kiếm không cần gõ dấu ("gia bat nang ha"), gợi ý ngay khi gõ, tìm được cả mã sản phẩm
- Trang sản phẩm: thư viện ảnh vuốt được, phóng to ảnh, chọn phân loại thì giá và ảnh tự đổi, mô tả chi tiết
- Giỏ hàng: sửa số lượng tại chỗ, thanh tiến độ miễn phí vận chuyển (từ 5.000.000₫)
- Đặt hàng: COD hoặc chuyển khoản, kiểm tra thông tin nhập, trang xác nhận có thông tin chuyển khoản
- Tra cứu đơn bằng mã đơn và số điện thoại
- Sản phẩm giá 0₫ hiện "Liên hệ báo giá" và nút gọi hotline

**Quản trị** (`/quan-tri`)
- Danh sách đơn, lọc theo trạng thái, tìm theo mã, tên hoặc số điện thoại, doanh thu hôm nay và tháng này
- Xử lý đơn: đổi trạng thái (Mới → Đã xác nhận → Đang giao → Hoàn thành, hoặc Đã hủy), nhập phí vận chuyển, ghi chú nội bộ
- Sửa sản phẩm: tên, mã, giá bán, giá gốc, giá từng phân loại, còn hàng, ẩn hoặc hiện, đánh dấu nổi bật

## Chạy trên máy

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
python3 tools/fetch_images.py         # tải ảnh sản phẩm (không có trong Git, khoảng 170 MB) và tạo ảnh thu nhỏ
.venv/bin/flask --app app seed        # nạp data/catalog.json vào instance/store.db (chỉ cần chạy 1 lần)
.venv/bin/flask --app app run --port 5050
```

Mở http://localhost:5050. Trang quản trị: http://localhost:5050/quan-tri.
Lần chạy đầu, mật khẩu quản trị được tạo ngẫu nhiên và lưu ở `instance/admin_password`.

## Cấu hình (biến môi trường)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `ADMIN_PASSWORD` | tạo ngẫu nhiên | Mật khẩu trang quản trị |
| `SECRET_KEY` | tạo ngẫu nhiên | Khóa ký phiên đăng nhập và giỏ hàng |
| `SHIPPING_FEE` | trống | Phí ship cho đơn dưới ngưỡng. Để trống thì hiện "Báo sau", nhân viên báo khi gọi xác nhận |
| `FREE_SHIPPING_FROM` | `5000000` | Ngưỡng miễn phí vận chuyển |
| `BANK_NAME`, `BANK_ACCOUNT`, `BANK_HOLDER` | trống | Tài khoản nhận chuyển khoản. Chưa đặt thì đơn chuyển khoản báo "nhân viên gửi số tài khoản khi gọi xác nhận" |
| `SESSION_COOKIE_SECURE` | theo `SITE_URL` | Tự bật khi `SITE_URL` là `https://` (kèm header HSTS); `1` bật, `0` tắt |
| `SITE_URL` | lấy theo request | Địa chỉ chính thức, ví dụ `https://www.eurogold.vn`, dùng cho canonical, sitemap, dữ liệu cấu trúc |
| `TRUST_PROXY` | trống | Đặt `1` khi chạy sau Nginx, để giới hạn số lần thử tính đúng theo IP khách |
| `DATABASE` | `instance/store.db` | Đường dẫn file cơ sở dữ liệu |

## Bảo mật, SEO và khả năng truy cập đã có

- Header bảo mật trên mọi trang: CSP chặn script lạ, chống nhúng iframe, `nosniff`, `Referrer-Policy`, HSTS khi chạy HTTPS
- Mọi form có mã chống giả mạo (CSRF); cookie `HttpOnly`, `SameSite=Lax`; phiên quản trị tự hết hạn sau 3 ngày
- Giới hạn số lần thử: đăng nhập quản trị 8 lần / 10 phút, đặt hàng 10 đơn / 10 phút, tra cứu đơn 15 lần / 10 phút (theo IP)
- Trang giỏ hàng, đặt hàng, đơn hàng, quản trị không lưu cache và không cho Google lập chỉ mục
- `robots.txt`, `sitemap.xml` (khoảng 270 link), `/.well-known/security.txt`
- Canonical cho mọi trang; dữ liệu cấu trúc Product/Offer (giá VND, còn hàng), BreadcrumbList, thông tin cửa hàng
- Link cũ của eurogold.vn chuyển hướng 301 sang link mới: `/sp/...`, `/pc/...` (danh mục), các trang chính sách, liên hệ, catalogue
- Link của eurogold.com.vn cũng vậy (khi tên miền đó trỏ về web này): `/<sản phẩm>`, `/<danh mục>`, `/<danh mục>/page/N`,
  trang giới thiệu; sản phẩm web đó đăng hai lần thì về bản giữ lại (`aliases` trong `data/catalog.json`)
- Link "bỏ qua đến nội dung", menu điện thoại giữ và trả con trỏ bàn phím đúng chỗ, nút bấm đủ cỡ 24px, độ tương phản chữ đạt 4,5:1

Tin tức: cả 15 bài của web cũ ở `/tin-tuc`, kèm ảnh. Link cũ `eurogold.vn/<tên-bài>/` và `/category/tin-tuc/` chuyển hướng 301 sang trang mới.
Mỗi bài có dữ liệu cấu trúc BlogPosting và có trong sitemap. Dữ liệu nằm ở `data/posts.json`, lấy lại bằng `tools/import_catalog.py`
(lấy lại sẽ ghi đè các lỗi chữ đã sửa tay trong file này: xem `git diff` trước khi giữ).

Giới hạn số lần thử được đếm riêng trong từng tiến trình. Chạy 3 tiến trình gunicorn thì con số thực tế cao hơn tối đa 3 lần.
Nếu cần chặt hơn, đặt thêm `limit_req` ở Nginx.

## Link chính và link tạm

**Link chính trên GitHub Pages** (không cần bật máy): https://ngwyren.github.io/Eurogold/

```bash
./tools/publish_pages.sh
```

Xuất mọi trang thành file tĩnh (`tools/export_static.py`) vào `Eurogold-pages` (ngay trong thư mục mã, không đưa vào Git), rồi đẩy lên nhánh `gh-pages`
của kho `ngwyren/Eurogold`; khoảng 1 phút sau link có bản mới. Chạy lại sau mỗi lần sửa web hoặc sửa sản phẩm.
Bản tĩnh không có máy chủ (cấu hình `STATIC_SITE`): không có giỏ hàng, đặt hàng, tra cứu đơn, quản trị, catalogue PDF;
khách gọi hotline để đặt. Tìm kiếm lọc `search.json` ngay trên trình duyệt; trang 2 trở đi của danh sách là file
`<đường dẫn>-trang-2`. Ảnh đổi sang JPEG nền trắng và thu nhỏ (`tools/jpeg.swift`, cần macOS): khoảng 70 MB.
Trang có thẻ `noindex`: Google chưa lập chỉ mục link này.
GitHub trả mỗi trang sau 0,3–0,9 giây, nên bản tĩnh tải trước trang khi khách rê chuột hoặc chạm vào link
(`js/features/prefetch.js`): Chrome dựng sẵn cả trang, mọi trình duyệt (cả Safari) giữ sẵn HTML trong bộ nhớ đệm.
Bản Flask làm việc này bằng header `Speculation-Rules`.

**Link tạm có đủ giỏ hàng, đặt hàng** (máy phải bật):

```bash
./tools/share.sh
```

In ra link tạm `https://….trycloudflare.com` (đường hầm Cloudflare, cần `cloudflared`), mở được ở mọi nơi khi máy còn bật.
Web chạy bằng gunicorn trên bản sao dữ liệu `instance/preview.db`: đơn đặt thử không lẫn vào dữ liệu thật.
Link đổi mỗi lần chạy; Ctrl+C để tắt.

## Đưa lên máy chủ

Mã nguồn: https://github.com/ngwyren/Eurogold, nhánh `main` (kho công khai; nhánh `gh-pages` là bản web tĩnh do script sinh ra). Không có trong Git (xem `.gitignore`):
- `instance/`: dữ liệu chạy thật, đơn hàng, mật khẩu quản trị, khoá ký phiên. Chỉ nằm trên máy chủ, sao lưu riêng.
- `static/media/`, `static/thumbs/`: ảnh sản phẩm, ảnh thu nhỏ, catalogue PDF (~1,1 GB). Chép thẳng lên máy chủ:
  `rsync -a static/media static/thumbs <user>@<máy-chủ>:/srv/eurogold/static/`
  Máy chưa có ảnh: `python3 tools/fetch_images.py` tải đúng những ảnh web đang dùng, không đụng tới danh mục, sản phẩm.
- `data/raw/`: dữ liệu thô đã tải (`tools/import_comvn.py`, `tools/import_catalog.py` tạo lại được).

Cập nhật mã: sửa ở máy, chạy kiểm thử, `git push`; trên máy chủ `git pull` rồi khởi động lại gunicorn.
Không chép `instance/store.db` từ máy mình đè lên máy chủ: mất đơn hàng.

Một VPS Linux nhỏ (1 CPU, 1 GB RAM) là đủ. Cần khoảng 1,2 GB dung lượng cho ảnh.

```bash
.venv/bin/gunicorn -w 3 -b 127.0.0.1:8000 app:app
```

Đặt Nginx phía trước: phục vụ thẳng thư mục `static/` và chuyển phần còn lại sang cổng 8000, bật HTTPS (Let's Encrypt).
Gunicorn chỉ nghe `127.0.0.1`: nếu mở ra ngoài, ai cũng gửi được `X-Forwarded-For` giả để lách giới hạn số lần thử.

```nginx
location /static/ {
    alias /srv/eurogold/static/;
    add_header X-Content-Type-Options nosniff;
    add_header Strict-Transport-Security "max-age=31536000";
    location ~ \.(css|js|woff2)$ { add_header Cache-Control "public, max-age=31536000, immutable"; }
}
location / {
    proxy_pass http://127.0.0.1:8000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```
Sao lưu định kỳ file `instance/store.db`: đây là nơi lưu đơn hàng.

Trước khi chạy thật:
- **Đặt `SITE_URL`** (địa chỉ chính thức, ví dụ `https://eurogold.com.vn`). Thiếu biến này, canonical, sitemap và dữ liệu cấu trúc lấy tên miền theo
  từng yêu cầu; sau Nginx có thể thành `http://127.0.0.1:8000`, Google sẽ lập chỉ mục sai địa chỉ.
- Đặt `TRUST_PROXY=1` (chạy sau Nginx). Cookie chỉ gửi qua HTTPS và header HSTS tự bật khi `SITE_URL` là https.
- Chạy `.venv/bin/flask --app app assets` để gộp CSS và JS mới nhất vào `static/`. Máy chủ cũng tự gộp khi khởi động
  nếu có thư mục `assets/` và được quyền ghi `static/`; không có thì phục vụ nguyên bản đã gộp.
- Chạy kiểm thử (xem mục Kiểm thử): có một kiểm thử báo lỗi nếu `static/` cũ hơn `assets/`.

## Cập nhật sản phẩm từ eurogold.com.vn

```bash
rm -r data/raw/comvn                 # bỏ bản trang đã tải, để lấy bản mới nhất
python3 tools/import_comvn.py        # danh mục, sản phẩm, ảnh; ghi data/catalog.json
python3 tools/make_thumbs.py         # ảnh thu nhỏ cho ảnh mới (kèm bản AVIF nhẹ bằng nửa, cần macOS)
.venv/bin/flask --app app seed       # nạp vào cơ sở dữ liệu (thêm --reset khi đổi nguồn: xoá hàng không còn)
python3 tools/measure_bars.py        # đo ảnh có viền sẵn
```

Công cụ lấy danh mục theo menu "Sản phẩm" của web đó, sản phẩm theo từng trang danh mục; mục "Sản phẩm bán chạy" thành
hàng nổi bật. Hàng không nằm trong menu bị bỏ, hàng đăng hai lần (cùng tên) được gộp. Tên viết hoa được đổi về chữ
thường (giữ mã hàng); tab Thông số chép lại phần Chi tiết thì bỏ; video YouTube thành link.

Lưu ý: `seed` ghi đè giá và thông tin sản phẩm bằng dữ liệu tải về, mà web đó không có giá: chạy lại sau khi chủ shop
đã nhập giá ở trang quản trị thì mất giá. Đơn hàng không bị ảnh hưởng.

## Cấu trúc thư mục

```
app.py                        điểm chạy (flask --app app …, gunicorn app:app)
store/                        mã Python
  __init__.py                 tạo ứng dụng, lệnh seed
  config.py                   cấu hình từ biến môi trường
  shopinfo.py                 thông tin công ty (theo eurogold.com.vn), thay thông tin liên hệ cũ trong dữ liệu
  db.py                       SQLite: lược đồ, kết nối, nạp dữ liệu
  catalog.py                  danh mục, sản phẩm, tìm kiếm (chỉ đọc)
  cart.py                     giỏ hàng, lưu trong cookie phiên đã ký
  orders.py                   kiểm tra thông tin và tạo đơn
  content.py                  trang chính sách, tin tức
  security.py                 CSRF, header bảo mật, cache, giới hạn số lần thử
  richtext.py                 lọc HTML của mô tả, trang, bài viết (chỉ giữ thẻ an toàn); dùng qua bộ lọc |rich
  assets.py                   gộp assets/ thành static/ (danh sách BUNDLES)
  templating.py, format.py    bộ lọc template, định dạng tiền và ngày
  admin.py                    trang quản trị /quan-tri
  views/                      các nhóm trang: shop, cart, orders, content, seo; common.py dùng chung
templates/                    giao diện Jinja
  base.html                   khung trang, ghép partials/ (header, drawer, footer, toast)
  macros.html                 thẻ sản phẩm và các mảnh dùng lại
  shop/ cart/ orders/         từng trang, đặt theo nhóm trang trong store/views/
  content/ admin/
assets/                       MÃ NGUỒN giao diện: sửa ở đây
  css/tokens.css              biến thiết kế: màu, góc bo, lớp chồng, đường cong chuyển động
  css/base.css                mặc định trình duyệt, chữ, bố cục, ẩn thanh cuộn
  css/components/             thành phần dùng lại: nút, đầu trang, menu, ngăn kéo, thẻ, ô nhập…
  css/pages/                  kiểu riêng của từng trang
  css/motion.css              chuyển động dùng chung (nạp cuối cùng)
  css/admin.css               trang quản trị
  js/core.js                  lõi window.EG, nạp đầu tiên
  js/features/                mỗi tính năng một file (menu, tìm kiếm, giỏ hàng…)
  js/product/                 chỉ trang sản phẩm
  js/scene.js                 hình bếp ở trang chủ
static/                       file trình duyệt tải
  css/*.css, js/*.js          TỰ SINH từ assets/: đừng sửa, sẽ bị ghi đè
  fonts/ media/ thumbs/       font, ảnh gốc và catalogue PDF, ảnh thu nhỏ 520px (JPEG và AVIF), bản AVIF cỡ lớn (.lg) và nhỏ (.xs)
data/                         dữ liệu đã chuẩn hóa: catalog.json (eurogold.com.vn), pages.json, posts.json (eurogold.vn)
tests/                        kiểm thử tự động
tools/                        script lấy dữ liệu, tải ảnh gốc (fetch_images.py), tạo ảnh thu nhỏ, cập nhật link chính (publish_pages.sh), link tạm (share.sh), gói Three.js cho bếp 3D (vendor_three.sh)
index.html                    bản concept trang chủ (một file) làm ở bước trước
```

## Sửa giao diện

Sửa file trong `assets/`, tải lại trang: máy chủ thấy file nguồn đổi thì gộp lại ngay thành `static/css/site.css`,
`static/js/site.js`… và đổi mã phiên bản `?v=` để trình duyệt tải bản mới. Thêm file mới thì ghi tên vào `BUNDLES`
trong `store/assets.py` (lệnh `flask --app app assets` và kiểm thử đều báo nếu quên).

| Muốn đổi | Mở các file |
|---|---|
| Màu, góc bo, đường cong chuyển động của cả web | `assets/css/tokens.css` |
| Đầu trang, ô tìm kiếm, huy hiệu giỏ | `templates/partials/header.html`, `css/components/header.css`, `js/features/search.js`, `js/features/cart.js` |
| Nhóm và danh mục con trong menu (theo eurogold.com.vn), tên gọn | `MENU`, `SHORT_NAMES` trong `store/catalog.py` |
| Điểm bấm của hình bếp ở trang chủ (món → danh mục) | `spots` trong `assets/js/scene.js` |
| Menu sản phẩm (máy tính) | `templates/partials/header.html`, `css/components/mega.css`, `js/features/menu.js` |
| Ngăn kéo menu (điện thoại) | `templates/partials/drawer.html`, `css/components/drawer.css`, `js/features/drawer.js` |
| Thẻ sản phẩm, lưới thẻ (5 / 4 / 2 cột, 40 thẻ mỗi trang: `PER_PAGE`) | `templates/macros.html`, `css/components/card.css` |
| Trang sản phẩm; ảnh lệch khung (`loose()`) và ảnh có viền sẵn (`fill()`) | `templates/shop/product.html`, `css/pages/product.css`, `js/product/`, `store/templating.py` |
| Giỏ hàng, đặt hàng | `templates/cart/`, `templates/orders/`, `css/pages/cart.css`, `css/pages/order.css`, `js/features/cart-page.js` |
| Hình bếp ở trang chủ, bấm vào món để mở danh mục (mảng `spots`) | `templates/shop/home.html`, `css/pages/scene.css`, `js/scene.js` |
| Ảnh bên dưới chờ thứ thấy trước (4 ảnh đầu danh mục, bếp 3D) tải xong: class `.hold` | `css/components/card.css`, `js/features/image-hold.js` |
| Three.js rút gọn: chạy `tools/vendor_three.sh` khi `kitchen3d.js` dùng thêm một `THREE.` mới | `static/vendor/three/`, `templates/macros.html` |
| Hiện dần khi cuộn, chuyển trang, viên nền trượt khi đổi tab danh mục (hàng tab giữ vị trí cuộn) | `css/motion.css`, `js/features/reveal.js`, `js/features/page-transition.js`, `js/features/scrollers.js`, `css/pages/listing.css` |
| Kính lỏng (liquid glass): thanh đầu trang, menu Sản phẩm, thông báo giỏ hàng, thanh mua nhanh trên điện thoại; mép thấu kính chỉ bật trên máy tính dùng Chrome, Edge | `css/components/glass.css`, `js/features/glass.js` |
| Gợi ý tìm kiếm (danh mục khớp chữ gõ đứng đầu, đọc từ ngăn kéo menu) | `js/features/search.js`, `css/components/header.css` |
| Thanh dính đáy trên điện thoại: "Thêm vào giỏ", hoặc Gọi và Zalo khi không mua được | `templates/shop/product.html`, `js/product/buy.js`, `css/pages/product.css` |
| Chữ lớn tô xanh (cam kết, mã lỗi, "Cảm ơn") | macro `mark()` trong `templates/macros.html`, `css/components/mark.css` |

Đầu mỗi file CSS, JS và template đều ghi file đó làm gì và đi cùng những file nào.

**Quy ước nội dung**
- HTML lấy từ web cũ hoặc gõ trong quản trị (mô tả sản phẩm, trang chính sách, bài viết) in ra bằng `|rich`, không dùng `|safe`.
  Bộ lọc chỉ giữ thẻ và thuộc tính an toàn, hạ `h1` thành `h2`, bỏ link trần bọc quanh ảnh, cho ảnh tải chậm.
- Đăng nhập quản trị lưu mã phiên trong bảng `admin_sessions`: đăng xuất là cookie cũ hết hiệu lực, kể cả khi bị chép.
- Trang đặt hàng gửi kèm dấu của giỏ (`sig`): giá hoặc giỏ đổi giữa lúc xem và lúc bấm thì không tạo đơn, khách được báo kiểm tra lại.

**Quy ước CSS**
- Thứ tự nạp: font → tokens → base → components → pages → motion. CSS nạp sau đè CSS nạp trước.
- Màu luôn lấy từ biến trong `tokens.css`, không viết mã màu trực tiếp ở file khác.
- Template không có `<style>`. Thuộc tính `style=""` chỉ dùng cho giá trị tính lúc chạy: độ trễ so le `--i`, `--k`,
  ảnh nền `fill()`, độ dài thanh miễn phí vận chuyển (`--p`). Khối `.rv` không cần ghi `--i`: `reveal.js` tự đánh số
  theo nhóm khối cùng hiện.
- Lưới luôn đủ hàng: số cột cố định theo bề rộng (không dùng `auto-fill`), số thẻ chia hết cho số cột.
  Ảnh trong khung bo góc tự bo góc theo khung (`border-radius:inherit`), không phóng hay trôi ảnh bên trong khung khi cuộn.
- Thanh cuộn ẩn trên toàn web bằng một quy tắc trong `base.css`; vẫn cuộn được bằng chuột, vuốt và bàn phím.
- Chuyển động: thứ gì có hiệu ứng vào thì có hiệu ứng ra, và ra nhanh hơn vào. Khối hiện dần khi cuộn tới thì mờ đi khi
  cuộn qua dưới đầu trang (`.rv-exit`), cuộn ngược lên lại hiện dần. Người dùng bật "giảm chuyển động"
  thì mọi hiệu ứng tắt, ẩn hiện tức thì.

**Quy ước JS** (mọi file dựa vào `window.EG` trong `assets/js/core.js`)

| Hàm | Dùng để |
|---|---|
| `EG.feature(name, fn)` | Bọc mỗi tính năng. Tính năng lỗi chỉ ghi console, các tính năng khác vẫn chạy. |
| `EG.post(url, data)` | Gửi POST kèm CSRF. Các yêu cầu xếp hàng chạy lần lượt; luôn trả về `{ok, error?}`, không bao giờ reject. |
| `EG.show(el, on)` | Hiện, ẩn phần tử có class `.fx` kèm hiệu ứng vào và ra. Không đặt `el.hidden` trực tiếp. |
| `EG.esc(text)` | Thoát ký tự HTML trước khi ghép chuỗi vào `innerHTML`. |
| `EG.$`, `EG.$$` | Tìm một hoặc mọi phần tử (`EG.$$` trả về mảng). |
| `EG.reduce`, `EG.behavior` | Người dùng bật giảm chuyển động; `"auto"` hoặc `"smooth"` cho lệnh cuộn. |

Không có script nội tuyến: CSP chỉ cho chạy script từ chính web (`script-src 'self'`).
Máy chủ trả JSON `{ok: false, error}` cho mọi lỗi khi yêu cầu gửi kèm `Accept: application/json` (cách `EG.post` gửi),
còn trình duyệt mở trang thường vẫn nhận trang lỗi HTML.

## Kiểm thử

```bash
.venv/bin/python -m unittest discover -s tests -t .
```

Mỗi nhóm kiểm thử chạy trên một bản sao cơ sở dữ liệu tạm, không đụng `instance/store.db`.
Phủ: mọi link trong sitemap mở được, giỏ hàng, đặt hàng, trang quản trị, bảo mật (CSRF, header, cache), lỗi trả JSON,
và các quy ước giao diện ở trên (gói `static/` khớp `assets/`, màu lấy từ biến, không style hoặc script nội tuyến,
ẩn hiện đi qua `EG.show`, thanh cuộn ẩn ở một chỗ).
