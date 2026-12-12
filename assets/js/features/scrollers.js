/* ═════ Hàng cuộn ngang ═════
   .scroller ([data-dir] ‹ ›): hàng chip danh mục con, cùng dòng sản phẩm. Nút chỉ hiện với chuột (CSS);
     ở đầu/cuối hàng thì nút bên đó bị khoá. Mục đang chọn (.on) được cuộn vào giữa khi tải trang.
   [data-rail]: băng chuyền sản phẩm ở trang chủ, hai nút mũi tên đặt ngoài hàng.
   CSS: assets/css/components/scroller.css. */
EG.feature("scrollers", function () {
  var page = function (list, dir) {
    list.scrollBy({ left: dir * list.clientWidth * 0.8, behavior: EG.behavior });
  };

  EG.$$(".scroller").forEach(function (wrap) {
    var list = EG.$(".scroller-list", wrap), btns = EG.$$(".scroller-btn", wrap);
    if (!list) return;
    var sync = function () {
      var max = list.scrollWidth - list.clientWidth;
      btns.forEach(function (b) { b.disabled = b.dataset.dir === "-1" ? list.scrollLeft < 4 : list.scrollLeft > max - 4; });
    };
    btns.forEach(function (b) { b.addEventListener("click", function () { page(list, +b.dataset.dir); }); });
    var current = EG.$(".on", list);
    if (current) {
      var l = list.getBoundingClientRect(), c = current.getBoundingClientRect();
      list.scrollLeft += c.left + c.width / 2 - (l.left + l.width / 2);
    }
    list.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    sync();
  });

  EG.$$("[data-rail]").forEach(function (wrap) {
    var rail = document.getElementById(wrap.dataset.rail), btns = EG.$$("button", wrap);
    if (!rail || btns.length < 2) return;
    var sync = function () {
      btns[0].disabled = rail.scrollLeft < 8;
      btns[1].disabled = rail.scrollLeft + rail.clientWidth > rail.scrollWidth - 8;
    };
    btns.forEach(function (b) { b.addEventListener("click", function () { page(rail, +b.dataset.dir); }); });
    rail.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    sync();
  });
});
