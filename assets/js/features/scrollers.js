/* ═════ Hàng cuộn ngang ═════
   .scroller ([data-dir] ‹ ›): hàng chip danh mục con, cùng dòng sản phẩm. Nút chỉ hiện với chuột (CSS);
     ở đầu/cuối hàng thì nút bên đó bị khoá.
     Vị trí cuộn: bấm sang tab khác (hoặc Quay lại) thì trang mới giữ nguyên vị trí cuộn của hàng như trang cũ,
     chỉ cuộn thêm vừa đủ nếu tab đang chọn bị khuất; nhờ vậy khi chuyển trang chữ các tab đứng yên, chỉ viên nền
     trượt sang (assets/css/motion.css). Vào thẳng từ nơi khác thì tab đang chọn được cuộn vào giữa.
   CSS: assets/css/components/scroller.css. */
EG.feature("scrollers", function () {
  var page = function (list, dir) {
    list.scrollBy({ left: dir * list.clientWidth * 0.8, behavior: EG.behavior });
  };
  var KEY = "eg-row";
  // Hai trang có "cùng một hàng" khi hàng có cùng nhãn và cùng link đầu, link cuối (các tab anh em, các mẫu cùng dòng)
  function rowId(list) {
    var links = EG.$$("a[href]", list);
    return links.length ? (list.getAttribute("aria-label") || "") + "|" + links[0].getAttribute("href") + "|" +
                          links[links.length - 1].getAttribute("href") : "";
  }
  function cameFrom() {                      // trang vừa rời: Chrome có navigation.activation, trình duyệt khác dùng referrer
    try {
      var a = window.navigation && navigation.activation;
      var from = a && a.from ? a.from.url : document.referrer;
      return from ? new URL(from).pathname : "";
    } catch (e) { return ""; }
  }
  var saved = {};
  try { saved = JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch (e) { /* chế độ riêng tư: bỏ qua */ }
  var restore = saved.path && saved.path === cameFrom() ? saved.rows || {} : {};
  var rows = [];
  // Mép mờ theo vị trí cuộn: Chrome để CSS lo (scroller.css); Safari và trình duyệt chưa hỗ trợ thì đặt ở đây
  var cssFade = window.CSS && CSS.supports("animation-timeline", "scroll()") && !CSS.supports("font", "-apple-system-body");

  EG.$$(".scroller").forEach(function (wrap) {
    var list = EG.$(".scroller-list", wrap), btns = EG.$$(".scroller-btn", wrap);
    if (!list) return;
    var sync = function () {
      var max = list.scrollWidth - list.clientWidth;
      btns.forEach(function (b) { b.disabled = b.dataset.dir === "-1" ? list.scrollLeft < 4 : list.scrollLeft > max - 4; });
      if (cssFade) return;
      list.style.setProperty("--fade-start", Math.max(0, Math.min(fade, list.scrollLeft)) + "px");
      list.style.setProperty("--fade-end", Math.max(0, Math.min(fade, max - list.scrollLeft)) + "px");
    };
    var fade = parseFloat(getComputedStyle(list).getPropertyValue("--fade")) || 44;
    btns.forEach(function (b) { b.addEventListener("click", function () { page(list, +b.dataset.dir); }); });
    var id = rowId(list), current = EG.$(".on", list);
    rows.push({ id: id, list: list });
    if (id && typeof restore[id] === "number") {
      list.scrollLeft = restore[id];
      if (current) {                         // tab đang chọn khuất dưới mép mờ: cuộn vừa đủ, không căn giữa lại
        var pad = parseFloat(getComputedStyle(list).scrollPaddingInlineStart) || 0;
        var lb = list.getBoundingClientRect(), cb = current.getBoundingClientRect();
        if (cb.left < lb.left + pad) list.scrollLeft -= lb.left + pad - cb.left;
        else if (cb.right > lb.right - pad) list.scrollLeft += cb.right - (lb.right - pad);
      }
    } else if (current) {
      var l = list.getBoundingClientRect(), c = current.getBoundingClientRect();
      list.scrollLeft += c.left + c.width / 2 - (l.left + l.width / 2);
    }
    list.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    sync();
  });
  // Rời trang: ghi vị trí cuộn của từng hàng cho trang kế tiếp. Ghi ngay lúc bấm link (trước khi trang mới chạy),
  // lúc pageswap (Chrome, cả khi Quay lại) và lúc pagehide (mọi trình duyệt).
  function save() {
    var data = { path: location.pathname, rows: {} };
    rows.forEach(function (r) { if (r.id) data.rows[r.id] = r.list.scrollLeft; });
    try { sessionStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* bộ nhớ đầy, chế độ riêng tư */ }
  }
  if (rows.length) {
    document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("a[href]")) save(); }, true);
    window.addEventListener("pageswap", save);
    window.addEventListener("pagehide", save);
  }
});
