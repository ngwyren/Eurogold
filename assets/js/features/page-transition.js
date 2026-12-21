/* ═════ Chuyển trang: ảnh thẻ sản phẩm bay sang ảnh lớn ở trang chi tiết (và bay về khi bấm Quay lại) ═════
   Dùng View Transitions giữa các trang (@view-transition trong assets/css/motion.css). Trang chi tiết đặt tên
   "pimg" cho ảnh đầu tiên bằng CSS; ở trang danh sách, file này gắn .vt-photo cho đúng ảnh thẻ được bấm. */
EG.feature("page-transition", function () {
  var root = document.documentElement;
  var isProduct = function (path) { return path.indexOf(EG.root + "/sp/") === 0; };
  var onProductPage = !!EG.$(".g-main");

  // Một sản phẩm có thể có hai thẻ trên cùng trang (băng chuyền và lưới, "Có thể bạn cần"). Ảnh bay đi từ thẻ vừa bấm;
  // khi Quay lại thì bay về thẻ đang nằm trong màn hình, không bay về một thẻ khuất ở chỗ khác.
  var clicked = null;
  document.addEventListener("click", function (e) { clicked = e.target.closest ? e.target.closest(".card") : null; }, true);
  function inView(a) {
    var r = a.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  }
  function cardImage(path, mustSee) {
    var sel = 'a.plate[href="' + path + '"]';
    var link = clicked && EG.$(sel, clicked);
    if (!link) {
      var links = EG.$$(".card " + sel);
      link = links.filter(inView)[0] || (mustSee ? null : links[0]);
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
  // Gắn một class cho <html> trong lúc chuyển cảnh, xong thì gỡ (trang cũ có thể được giữ lại cho nút Quay lại)
  function during(transition, cls) {
    var off = function () { root.classList.toggle(cls, false); };
    root.classList.add(cls);
    transition.finished.then(off, off);
  }
  // Ảnh thẻ được chụp vuông góc (.vt-sq), khung bay bo góc thay (motion.css); xong thì trả lại góc bo. Ảnh lớn ở trang
  // chi tiết vốn không tự bo góc (khung .g-main cắt góc), nên chụp ra đã vuông.
  // Ở trang sản phẩm, ảnh lớn của trang đang giữ tên "pimg": nó nhường tên cho ảnh thẻ (html.vt-card, motion.css).
  function tag(img, transition) {
    if (!img) return false;
    var done = function () { img.classList.toggle("vt-photo", false); img.classList.toggle("vt-sq", false); };
    img.classList.add("vt-photo", "vt-sq");
    transition.finished.then(done, done);
    if (onProductPage) during(transition, "vt-card");
    return true;
  }
  // Danh sách không kể số trang: "/danh-muc/x-trang-2" (bản tĩnh) và "/danh-muc/x?trang=2" đều là "/danh-muc/x"
  function listing(path) { return path.replace(/-trang-\d+$/, ""); }
  // Trang kia (sắp tới, hoặc vừa rời) có phải vẫn là chỗ này không: một tab khác trong cùng nhóm danh mục, trang khác
  // của cùng danh sách, cách sắp xếp khác. Hỏi được từ cả hai phía, vì các tab của một nhóm giống nhau ở mọi trang.
  function staysHere(other) {
    if (other.href === location.href) return false;
    var path = listing(other.pathname);
    if (path === listing(location.pathname) && EG.$(".grid")) return true;
    return EG.$$(".chips a.chip").some(function (a) { return listing(new URL(a.href).pathname) === path; });
  }
  // Dấu của lần chuyển cảnh trước có thể còn lại (trang lấy từ bộ nhớ đệm khi bấm Quay lại, hiệu ứng bị huỷ giữa
  // chừng): gỡ hết trước khi đánh dấu cho lần này, để không phần tử nào mang tên chuyển cảnh nhầm lúc
  function clearMarks() {
    ["vt-tab", "vt-card"].forEach(function (c) { root.classList.toggle(c, false); });
    EG.$$(".vt-photo").forEach(function (img) { img.classList.toggle("vt-photo", false); img.classList.toggle("vt-sq", false); });
  }

  // Rời trang này. Sang một trang sản phẩm thì ảnh của thẻ dẫn tới đó bay lên thành ảnh lớn.
  // Riêng ở trang sản phẩm: chỉ khi khách vừa bấm một thẻ của trang ("Có thể bạn cần"). Bấm Quay lại, Tiến tới hay
  // chọn mẫu cùng dòng thì ảnh lớn của hai trang đổi cho nhau tại chỗ.
  window.addEventListener("pageswap", function (e) {
    if (!e.viewTransition) return;
    quiet(e.viewTransition);
    clearMarks();
    if (!e.activation || !e.activation.entry) return;
    var to = new URL(e.activation.entry.url);
    // Đổi tab: thanh tab của trang này mang tên riêng để viên nền trượt sang tab mới (motion.css, .vt-tab)
    if (staysHere(to)) during(e.viewTransition, "vt-tab");
    if (!isProduct(to.pathname)) return;
    if (!onProductPage) tag(cardImage(to.pathname), e.viewTransition);
    else if (e.activation.navigationType !== "traverse" && clicked && EG.$('a.plate[href="' + to.pathname + '"]', clicked)) {
      tag(cardImage(to.pathname), e.viewTransition);
    }
  });
  // Vào trang này. Vừa rời một trang sản phẩm thì ảnh lớn của nó bay về thẻ của sản phẩm đó trên trang này.
  // Riêng ở trang sản phẩm: chỉ khi bấm Quay lại và thẻ đó đang nằm trong màn hình.
  window.addEventListener("pagereveal", function (e) {
    if (!e.viewTransition) return;
    quiet(e.viewTransition);
    clearMarks();
    var nav = window.navigation, act = nav && nav.activation;
    if (!act || !act.from) return;
    var from = new URL(act.from.url);
    var flew = false;
    if (isProduct(from.pathname)) {
      var back = act.navigationType === "traverse" && act.entry && act.entry.index < act.from.index;
      if (!onProductPage) flew = tag(cardImage(from.pathname), e.viewTransition);
      else if (back) flew = tag(cardImage(from.pathname, true), e.viewTransition);
    }
    // Đổi mẫu trong "Cùng dòng sản phẩm": vẫn là trang đó, chỉ khác mẫu. Ảnh lớn đổi tại chỗ, thông tin mờ chuyển tại
    // chỗ, không hiện lại từng dòng (html.vt-still, product.css). Class này để nguyên: gỡ ra thì hiệu ứng vào chạy lại.
    var sibling = !flew && EG.$$("a.fam").some(function (a) { return new URL(a.href).pathname === from.pathname; });
    if (sibling) root.classList.add("vt-still");
    // Vẫn ở cùng một chỗ (đổi tab trong nhóm danh mục, sang trang khác, đổi sắp xếp, đổi mẫu cùng dòng): trang chỉ mờ
    // chuyển tại chỗ, viên nền tab trượt (motion.css, .vt-tab)
    if (sibling || staysHere(from)) during(e.viewTransition, "vt-tab");
  });
});
