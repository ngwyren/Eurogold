/* ═════ Menu sản phẩm (máy tính) ═════
   Rê chuột vào nút "Sản phẩm" hoặc vào menu thì mở; rời đi 180ms thì đóng.
   Bấm chuột luôn mở (không đóng ngược cái vừa mở do rê chuột); Enter/Space trên bàn phím thì bật/tắt.
   Esc, bấm ra ngoài, hoặc Tab ra khỏi menu thì đóng.
   HTML: templates/partials/header.html (#megaBtn, #mega). CSS: assets/css/components/mega.css. */
EG.feature("menu", function () {
  var btn = EG.$("#megaBtn"), menu = EG.$("#mega");
  if (!btn || !menu) return;
  var hover = window.matchMedia("(hover: hover)").matches, closeTimer;

  var isOpen = function () { return menu.classList.contains("open"); };
  function set(open) {
    clearTimeout(closeTimer);
    menu.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
  }

  btn.addEventListener("click", function (e) {
    var byMouse = e.detail > 0;   // e.detail = 0 khi bấm bằng bàn phím
    set(hover && byMouse ? true : !isOpen());
  });
  if (hover) {
    [btn, menu].forEach(function (el) {
      el.addEventListener("mouseenter", function () { set(true); });
      el.addEventListener("mouseleave", function () { closeTimer = setTimeout(function () { set(false); }, 180); });
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && isOpen()) { set(false); btn.focus(); }
  });
  document.addEventListener("click", function (e) {
    if (isOpen() && !menu.contains(e.target) && !btn.contains(e.target)) set(false);
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted && isOpen()) set(false); });   // Back về trang cũ
  menu.addEventListener("focusout", function (e) {
    var to = e.relatedTarget;
    if (to && !menu.contains(to) && to !== btn) set(false);
  });
});
