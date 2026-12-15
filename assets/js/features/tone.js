/* ── Đầu trang đổi tông theo nền bên dưới ──
   Khi viên thuốc đầu trang nằm trên một phần nền đen ([data-tone="dark"]: mở đầu trang chủ, liên hệ, chân trang),
   gắn .on-dark cho #hdr: kính tối, chữ trắng (glass.css). Ra khỏi phần đen thì trở lại kính sáng. */
(function () {
  var hdr = document.getElementById("hdr");
  var dark = [].slice.call(document.querySelectorAll('[data-tone="dark"]'));
  if (!hdr || !dark.length) return;
  var queued = false;
  var check = function () {
    queued = false;
    var y = hdr.getBoundingClientRect().bottom - 26;          // giữa viên thuốc
    var on = dark.some(function (el) { var r = el.getBoundingClientRect(); return r.top <= y && r.bottom >= y; });
    hdr.classList.toggle("on-dark", on);
  };
  var queue = function () { if (!queued) { queued = true; requestAnimationFrame(check); } };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  check();
})();
