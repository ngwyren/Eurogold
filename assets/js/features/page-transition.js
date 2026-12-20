/* ═════ Chuyển trang: ảnh thẻ sản phẩm bay sang ảnh lớn ở trang chi tiết (và bay về khi bấm Quay lại) ═════
   Dùng View Transitions giữa các trang (@view-transition trong assets/css/motion.css). Trang chi tiết đặt tên
   "pimg" cho ảnh đầu tiên bằng CSS; ở trang danh sách, file này gắn .vt-photo cho đúng ảnh thẻ được bấm. */
EG.feature("page-transition", function () {
  var isProduct = function (path) { return path.indexOf(EG.base + "/sp/") === 0; };
  var onProductPage = !!EG.$(".g-main");

  // Một sản phẩm có thể có hai thẻ trên cùng trang (băng chuyền và lưới, "Có thể bạn cần"). Ảnh bay đi từ thẻ vừa bấm;
  // khi Quay lại thì bay về thẻ đang nằm trong màn hình, không bay về một thẻ khuất ở chỗ khác.
  var clicked = null;
  document.addEventListener("click", function (e) { clicked = e.target.closest ? e.target.closest(".card") : null; }, true);
  function cardImage(path) {
    var sel = 'a.plate[href="' + path + '"]';
    var link = clicked && EG.$(sel, clicked);
    if (!link) {
      var links = EG.$$(".card " + sel);
      link = links.filter(function (a) {
        var r = a.getBoundingClientRect();
        return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      })[0] || links[0];
    }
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
  // Ảnh thẻ được chụp vuông góc (.vt-sq), khung bay bo góc thay (motion.css); xong thì trả lại góc bo. Ảnh lớn ở trang
  // chi tiết vốn không tự bo góc (khung .g-main cắt góc), nên chụp ra đã vuông.
  function tag(img, transition, cls) {
    if (!img) return;
    var done = function () { img.classList.remove(cls, "vt-sq"); };
    img.classList.add(cls, "vt-sq");
    transition.finished.then(done, done);
  }

  window.addEventListener("pageswap", function (e) {
    if (!e.viewTransition) return;
    quiet(e.viewTransition);
    if (onProductPage || !e.activation || !e.activation.entry) return;
    var to = new URL(e.activation.entry.url);
    if (isProduct(to.pathname)) tag(cardImage(to.pathname), e.viewTransition, "vt-photo");
  });
  window.addEventListener("pagereveal", function (e) {
    if (!e.viewTransition) return;
    quiet(e.viewTransition);
    var nav = window.navigation;
    if (onProductPage || !nav || !nav.activation || !nav.activation.from) return;
    var from = new URL(nav.activation.from.url);
    if (isProduct(from.pathname)) tag(cardImage(from.pathname), e.viewTransition, "vt-photo");
    // Đi từ một tab danh mục cùng nhóm sang: trang chỉ mờ chuyển tại chỗ, viên nền tab trượt (motion.css, .vt-tab)
    var isTab = EG.$$(".chips a.chip").some(function (a) { return new URL(a.href).pathname === from.pathname; });
    if (isTab && from.pathname !== location.pathname) {
      var root = document.documentElement;
      var clear = function () { root.classList.toggle("vt-tab", false); };
      root.classList.add("vt-tab");
      e.viewTransition.finished.then(clear, clear);
    }
  });
});
