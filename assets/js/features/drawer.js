/* ═════ Ngăn kéo menu (điện thoại) ═════
   Nút ☰ mở; nền mờ, nút ✕ hoặc Esc đóng. Khi mở: khoá cuộn trang, giữ con trỏ bàn phím trong menu.
   Màn hình nới rộng sang khổ máy tính (nút ☰ biến mất) thì tự đóng.
   HTML: templates/partials/drawer.html. CSS: assets/css/components/drawer.css. */
EG.feature("drawer", function () {
  var drawer = EG.$("#drawer"), btn = EG.$("#menuBtn");
  if (!drawer || !btn) return;
  var root = document.documentElement;

  var isOpen = function () { return drawer.classList.contains("open"); };
  var focusables = function () {
    return EG.$$("a[href], button, summary", drawer).filter(function (el) { return el.offsetParent !== null; });
  };
  function set(open, quiet) {
    if (open === isOpen()) return;
    drawer.classList.toggle("open", open);
    drawer.setAttribute("aria-hidden", String(!open));
    btn.setAttribute("aria-expanded", String(open));
    root.classList.toggle("drawer-open", open);
    if (open) { var f = focusables(); if (f.length) f[0].focus(); }
    else if (!quiet) btn.focus();
  }

  btn.addEventListener("click", function () { set(true); });
  EG.$$("[data-close]", drawer).forEach(function (el) { el.addEventListener("click", function () { set(false); }); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && isOpen()) set(false);
  });
  drawer.addEventListener("keydown", function (e) {
    if (e.key !== "Tab" || !isOpen()) return;
    var f = focusables(), first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  // Bấm link trong ngăn kéo rồi Back: trang lấy từ bộ nhớ đệm vẫn đang mở ngăn kéo và khoá cuộn
  window.addEventListener("pageshow", function (e) { if (e.persisted) set(false, true); });
  var mobile = window.matchMedia("(max-width: 820px)");
  var onChange = function (e) { if (!e.matches) set(false); };
  if (mobile.addEventListener) mobile.addEventListener("change", onChange); else mobile.addListener(onChange);
});
