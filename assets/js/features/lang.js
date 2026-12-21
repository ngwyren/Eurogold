/* ═════ Nút đổi ngôn ngữ ở đầu trang ═════
   HTML: <details id="langMenu"> trong templates/partials/header.html, tự mở đóng khi bấm vào nút.
   File này chỉ thêm: bấm ra ngoài hoặc nhấn Esc thì đóng. CSS: assets/css/components/header.css. */
EG.feature("lang", function () {
  var menu = EG.$("#langMenu");
  if (!menu) return;
  document.addEventListener("click", function (e) {
    if (menu.open && !menu.contains(e.target)) menu.open = false;
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !menu.open) return;
    menu.open = false;
    EG.$("summary", menu).focus();
  });
});
