/* ═════ Chuyển trang: ảnh thẻ sản phẩm bay sang ảnh lớn ở trang chi tiết (và bay về khi bấm Quay lại) ═════
   Dùng View Transitions giữa các trang (@view-transition trong assets/css/motion.css). Trang chi tiết đặt tên
   "pimg" cho ảnh đầu tiên bằng CSS; ở trang danh sách, file này gắn .vt-photo cho đúng ảnh thẻ được bấm. */
EG.feature("page-transition", function () {
  var isProduct = function (path) { return path.indexOf(EG.base + "/sp/") === 0; };
  var onProductPage = !!EG.$(".g-main");

  function cardImage(path) {
    var link = EG.$('.card a.plate[href="' + path + '"]');
    return link ? EG.$("img", link) : null;
  }
  // Trình duyệt có thể huỷ hiệu ứng giữa chừng (trang đã hiện trước khi kịp chụp, máy chậm, tab không được vẽ).
  // Khi đó các promise của viewTransition bị từ chối; gắn sẵn hàm bỏ qua để không thành lỗi trong console.
  function noop() {}
  function quiet(transition) {
    [transition.ready, transition.finished, transition.updateCallbackDone].forEach(function (p) {
      if (p) p.catch(noop);
    });
  }
  function tag(img, transition) {
    if (!img) return;
    var done = function () { img.classList.remove("vt-photo"); };
    img.classList.add("vt-photo");
    transition.finished.then(done, done);
  }

  window.addEventListener("pageswap", function (e) {
    if (!e.viewTransition) return;
    quiet(e.viewTransition);
    if (onProductPage || !e.activation || !e.activation.entry) return;
    var to = new URL(e.activation.entry.url);
    if (isProduct(to.pathname)) tag(cardImage(to.pathname), e.viewTransition);
  });
  window.addEventListener("pagereveal", function (e) {
    if (!e.viewTransition) return;
    quiet(e.viewTransition);
    var nav = window.navigation;
    if (onProductPage || !nav || !nav.activation || !nav.activation.from) return;
    var from = new URL(nav.activation.from.url);
    if (isProduct(from.pathname)) tag(cardImage(from.pathname), e.viewTransition);
  });
});
