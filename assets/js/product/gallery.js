/* ═════ Trang sản phẩm: thư viện ảnh ═════
   Vuốt hoặc bấm ‹ › để đổi ảnh; ảnh nhỏ bên dưới đánh dấu ảnh đang xem và tự cuộn theo (chỉ cuộn hàng ảnh nhỏ,
   không kéo cả trang). Bấm ảnh lớn (nút .g-zoom) để phóng to toàn màn hình; bấm lần nữa, nút ✕ hoặc Esc để đóng,
   tiêu điểm bàn phím trở về ảnh vừa mở.
   Cung cấp EG.gallery.go(i), EG.gallery.find(src), EG.gallery.currentImage() cho buy.js.
   HTML: templates/shop/product.html (#gTrack, #gThumbs, #gCount, #zoom). CSS: assets/css/pages/product.css. */
EG.feature("gallery", function () {
  var track = EG.$("#gTrack"), thumbsBox = EG.$("#gThumbs"), count = EG.$("#gCount"), zoom = EG.$("#zoom");
  if (!track) return;
  var figures = EG.$$("figure", track), thumbs = thumbsBox ? EG.$$("button", thumbsBox) : [];
  var current = 0, scrollTimer;

  function mark() {
    figures.forEach(function (f, k) { f.classList.toggle("cur", k === current); });   // ảnh mang tên chuyển trang (motion.css)
    thumbs.forEach(function (t, k) {
      t.classList.toggle("on", k === current);
      t.setAttribute("aria-current", String(k === current));
    });
    var on = thumbs[current];
    if (on && thumbsBox.scrollWidth > thumbsBox.clientWidth) {
      var box = thumbsBox.getBoundingClientRect(), r = on.getBoundingClientRect();
      if (r.left < box.left || r.right > box.right) {
        thumbsBox.scrollBy({ left: r.left + r.width / 2 - (box.left + box.width / 2), behavior: EG.behavior });
      }
    }
    if (count) count.textContent = (current + 1) + " / " + figures.length;
  }
  function go(i) {
    if (!figures.length) return;
    current = (i + figures.length) % figures.length;
    track.scrollTo({ left: figures[current].offsetLeft - figures[0].offsetLeft, behavior: EG.behavior });   // có khe giữa ảnh (product.css)
    mark();
  }

  thumbs.forEach(function (t) { t.addEventListener("click", function () { go(+t.dataset.i); }); });
  EG.$$(".g-nav").forEach(function (b) { b.addEventListener("click", function () { go(current + +b.dataset.step); }); });
  track.addEventListener("scroll", function () {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () {
      var step = figures.length > 1 ? figures[1].offsetLeft - figures[0].offsetLeft : 1;
      var i = Math.round(track.scrollLeft / step);
      if (i !== current) { current = i; mark(); }
    }, 80);
  }, { passive: true });

  if (zoom) {
    var big = EG.$("img", zoom), closeBtn = EG.$(".zoom-x", zoom), opener = null;
    var close = function () {
      if (zoom.hidden) return;
      EG.show(zoom, false);
      if (opener) opener.focus({ preventScroll: true });
    };
    track.addEventListener("click", function (e) {
      var btn = e.target.closest(".g-zoom");
      if (!btn) return;
      var img = EG.$("img", btn);
      opener = btn;
      big.src = img.currentSrc || img.src;   // đúng bản đang hiện (AVIF hoặc JPEG): phóng to là thấy ngay, không tải thêm
      big.alt = img.alt;
      EG.show(zoom, true);
      closeBtn.focus({ preventScroll: true });
    });
    zoom.addEventListener("click", close);                     // bấm đâu cũng đóng, kể cả nút ✕
    document.addEventListener("keydown", function (e) {
      if (zoom.hidden) return;
      if (e.key === "Escape") close();
      else if (e.key === "Tab") { e.preventDefault(); closeBtn.focus(); }   // hộp thoại chỉ có một nút: giữ tiêu điểm ở đó
    });
  }

  EG.gallery = {
    go: go,
    find: function (src) {
      return figures.findIndex(function (f) { return EG.$("img", f).getAttribute("src") === src; });
    },
    currentImage: function () { return figures[current] ? EG.$("img", figures[current]) : null; }
  };
});
