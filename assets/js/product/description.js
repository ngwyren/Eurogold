/* ═════ Trang sản phẩm: mô tả dài thì thu gọn, có nút "Xem thêm" ═════
   Chỉ hiện nút khi mô tả cao hơn khung thu gọn (đo lại sau khi ảnh trong mô tả tải xong).
   HTML: #descFold, #descMore (templates/shop/product.html). CSS: .desc-fold (assets/css/pages/product.css). */
EG.feature("description", function () {
  var fold = EG.$("#descFold"), more = EG.$("#descMore");
  if (!fold || !more) return;
  var check = function () {
    if (!fold.classList.contains("open") && fold.scrollHeight > fold.clientHeight + 40) EG.show(more, true);
  };
  check();
  window.addEventListener("load", check);
  EG.$("button", more).addEventListener("click", function () {
    fold.classList.add("open");
    EG.show(more, false);
    // Nút vừa ẩn: đưa tiêu điểm vào phần mô tả để người dùng bàn phím đọc tiếp, không bị đẩy về đầu trang.
    fold.tabIndex = -1;
    fold.focus({ preventScroll: true });
  });
});
