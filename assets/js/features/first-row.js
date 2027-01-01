/* ═════ Danh mục: bốn ảnh đầu tải xong rồi mới tới các ảnh bên dưới ═════
   Trình duyệt coi ảnh cách màn hình cả nghìn px là "sắp tới", nên tải luôn hơn chục ảnh lazy cùng lúc; trên mạng chậm
   chúng chia đường truyền với ảnh đang hiện trước mắt. Lưới có sẵn class .hold trong HTML (templates/shop/listing.html):
   CSS giữ ảnh lazy lại ngay từ khung hình đầu và tự thả sau 3 giây, kể cả khi JS không chạy (css/pages/listing.css).
   File này chỉ thả sớm hơn: khi bốn ảnh đầu xong (kể cả lỗi), hoặc khi khách cuộn trang. */
EG.feature("first-row", function () {
  var grid = EG.$(".grid.hold");
  if (!grid) return;
  var release = function () { grid.classList.remove("hold"); removeEventListener("scroll", release); };
  var wait = EG.$$("img:not([loading])", grid).filter(function (im) { return !im.complete; }), left = wait.length;
  if (!left) return release();
  var done = function () { if (!--left) release(); };
  wait.forEach(function (im) { im.addEventListener("load", done, { once: true }); im.addEventListener("error", done, { once: true }); });
  addEventListener("scroll", release, { passive: true });
});
