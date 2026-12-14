/* ═════ Hiện dần khi cuộn tới (kiểu Framer) ═════
   1. Gắn .rv cho các khối nội dung chính (danh sách AUTO bên dưới) để không phải sửa từng template.
   2. Tiêu đề lớn được tách thành từng chữ (.w) để chữ hiện lần lượt, mờ sang rõ.
   3. Khối nằm dưới màn hình nhận .rv-pre (ẩn); cuộn tới thì gỡ .rv-pre để hiện. Hiện xong gỡ luôn .rv,
      để độ trễ so le chỉ dùng lúc hiện, không làm chậm hiệu ứng rê chuột về sau.
      Độ trễ so le (--i) tính theo nhóm khối cùng lọt vào màn hình một lúc, theo thứ tự đọc (trên xuống, trái sang),
      không theo vị trí trong cả danh sách: thẻ thứ 20 của lưới không phải chờ 1,4 giây mới hiện. Nhiều hàng cùng
      lọt vào thì so le theo đường chéo (hàng + cột).
   4. Hiệu ứng ra: khối trôi lên dưới đầu trang thì mờ đi theo thanh cuộn (.rv-exit, chỉ CSS); khối ra khỏi
      mép dưới khi cuộn lên thì ẩn lại (.rv-pre), lần sau cuộn tới lại hiện dần.
   5. Lúc mở trang: đo mọi khối trước rồi mới đổi class (không xen đọc, ghi), để trình duyệt chỉ tính bố cục một lần.
   Người dùng bật "giảm chuyển động" thì bỏ qua toàn bộ. CSS: assets/css/motion.css. */
EG.feature("reveal", function () {
  if (EG.reduce || !("IntersectionObserver" in window)) return;

  var AUTO = ".sec-head, .promise > div, .visit-head, .vrow, .perks > div, .lines .line, .summary, .fieldset, .bank, " +
             ".doc article, .doc nav, .post-head, .post-cta, .list-head, .desc .prose > *:nth-child(-n+6), .empty, .steps";
  var HEADINGS = ".h2, .sec-head h2, .list-head h1, .post-head h1";
  var STAGGER_MS = 70, SETTLE_MS = 1100, MAX_STAGGER = 5;

  EG.$$(AUTO).forEach(function (el) { el.classList.add("rv"); });

  EG.$$(HEADINGS).forEach(function (h) {
    if (h.dataset.split) return;
    h.dataset.split = "1";
    var n = 0;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (child) {
        if (child.nodeType === 1) return walk(child);
        if (child.nodeType !== 3 || !child.textContent.trim()) return;
        var frag = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach(function (part) {
          if (!part) return;
          if (/^\s+$/.test(part)) return frag.appendChild(document.createTextNode(part));
          var word = document.createElement("span");
          word.className = "w";
          word.style.setProperty("--w", n++);
          word.textContent = part;
          frag.appendChild(word);
        });
        child.parentNode.replaceChild(frag, child);
      });
    })(h);
  });

  var timers = new WeakMap();
  function settle(el) {
    var i = parseInt(getComputedStyle(el).getPropertyValue("--i"), 10) || 0;
    timers.set(el, setTimeout(function () { el.classList.remove("rv"); }, SETTLE_MS + i * STAGGER_MS));
  }
  function rearm(el) {                       // ra khỏi mép dưới: ẩn lại để lần sau cuộn tới lại hiện dần
    clearTimeout(timers.get(el));
    el.classList.add("rv", "rv-pre");
  }
  function reveal(el, i) {
    el.style.setProperty("--i", i);
    el.classList.remove("rv-pre");
    settle(el);
  }
  var observer = new IntersectionObserver(function (entries) {
    var batch = [];
    entries.forEach(function (e) {
      if (e.isIntersecting) {
        if (e.target.classList.contains("rv-pre")) batch.push(e);
      } else if (e.rootBounds && e.boundingClientRect.top >= e.rootBounds.bottom) {
        rearm(e.target);
      }
    });
    batch.sort(function (a, b) {
      var A = a.boundingClientRect, B = b.boundingClientRect;
      return Math.abs(A.top - B.top) > 8 ? A.top - B.top : A.left - B.left;
    });
    // So le theo đường chéo: hàng r, cột c chờ (r + c) nhịp. Cuộn nhanh làm nhiều hàng cùng lọt vào thì hàng nào
    // cũng chạy từ trái sang, không dồn cả hàng sau về cùng một nhịp.
    var row = -1, col = 0, rowTop = null;
    batch.forEach(function (e) {
      var top = e.boundingClientRect.top;
      if (rowTop === null || Math.abs(top - rowTop) > 8) { row++; col = 0; rowTop = top; } else col++;
      reveal(e.target, Math.min(row + col, MAX_STAGGER));
    });
  }, { rootMargin: "0px 0px -5% 0px" });

  // Đọc hết rồi mới ghi: đổi class xen giữa các lần đo bắt trình duyệt tính lại bố cục cả trang cho từng khối
  // (trang danh mục có hàng chục khối: điện thoại khựng cả trăm mili giây lúc mở trang).
  var fold = window.innerHeight * 0.95;
  EG.$$(".rv").map(function (el) {
    // Mờ khi trôi lên dưới đầu trang. Bỏ qua khối dính (tóm tắt giỏ hàng, mục lục) và khối đã có hiệu ứng riêng.
    var cs = getComputedStyle(el);
    return { el: el, exit: cs.position !== "sticky" && cs.animationName === "none", below: el.getBoundingClientRect().top > fold };
  }).forEach(function (it) {
    if (it.exit) it.el.classList.add("rv-exit");
    if (it.below) it.el.classList.add("rv-pre");
    else it.el.classList.remove("rv");
    observer.observe(it.el);
  });
});
