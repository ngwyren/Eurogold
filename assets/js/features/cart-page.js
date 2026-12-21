/* ═════ Trang giỏ hàng: sửa số lượng, xoá dòng tại chỗ (không tải lại trang) ═════
   Mỗi lần đổi gửi POST /gio-hang/cap-nhat; máy chủ trả số lượng đã lưu và tổng tiền mới.
   Bấm + liên tục: chỉ phản hồi của lần bấm cuối được vẽ ra, nên số trong ô không nhảy lùi.
   Lỗi (mất mạng, phiên hết hạn): báo bằng thông báo, ô số lượng trở về số đã lưu.
   HTML: templates/cart/cart.html (#cart, .line form). CSS: assets/css/pages/cart.css. */
EG.feature("cart-page", function () {
  var cart = EG.$("#cart");
  if (!cart) return;

  function showTotals(d) {
    EG.setCartCount(d.count);
    EG.$("#sumSub").textContent = d.subtotal;
    EG.$("#sumShip").textContent = d.shipping;
    EG.$("#sumTotal").textContent = d.total;
    EG.$("#shipBar").classList.toggle("done", !d.free_left);
    EG.$("#shipText").innerHTML = d.free_left
      ? EG.t("Thêm %(amount)s để miễn phí giao hàng", { amount: "<b>" + EG.esc(d.free_left_text) + "</b>" })
      : EG.t("Được miễn phí giao hàng");
    EG.$("#shipFill").style.setProperty("--p", d.free_pct + "%");
    EG.show(EG.$("#shipNote"), d.free_left);
  }
  /* Xoá dòng: mờ và lùi sang trái (.gone), rồi co chiều cao về 0 (.shut) để dòng dưới trượt lên chứ không nhảy.
     Dòng cuối cùng: cả khối giỏ hàng mờ đi, rồi trạng thái "giỏ trống" hiện ra. Thời gian khớp cart.css. */
  var FADE_MS = 300, SHUT_MS = 300, live = EG.$("#cartLive");
  function say(text) { if (live) live.textContent = text; }
  /* Tiêu điểm đang ở dòng sắp xoá: chuyển sang tên món kế tiếp (hoặc trước đó), hết món thì về tiêu đề trang */
  function moveFocus(line) {
    if (!line.contains(document.activeElement)) return;
    var near = line.nextElementSibling || line.previousElementSibling;
    var to = near && near.classList.contains("line") ? EG.$(".nm", near) : EG.$(".page-title");
    if (to) to.focus({ preventScroll: true });
  }
  function removeLine(line, empty) {
    moveFocus(line);
    line.classList.add("gone");
    setTimeout(function () {
      if (empty) {
        return EG.show(cart, false).then(function () { cart.remove(); EG.show(EG.$("#cartEmpty"), true); });
      }
      line.style.height = line.offsetHeight + "px";
      void line.offsetHeight;
      line.classList.add("shut");
      line.style.height = "0px";
      setTimeout(function () { line.remove(); }, SHUT_MS);
    }, FADE_MS);
  }

  EG.$$(".line form", cart).forEach(function (form) {
    var line = form.closest(".line"), input = EG.$("[name=qty]", form), key = EG.$("[name=key]", form).value;
    var saved = input.value, latest = 0;

    function update(remove) {
      var qty = parseInt(input.value, 10);
      if (!remove && isNaN(qty)) { input.value = saved; return; }   // ô trống: giữ số cũ, không xoá dòng
      var data = { key: key, qty: remove ? 0 : qty };
      if (remove) data.remove = 1;
      var mine = ++latest;
      EG.post("/gio-hang/cap-nhat", data).then(function (d) {
        if (mine !== latest) return;              // đã có lần đổi mới hơn đang chờ
        if (!d.ok) { input.value = saved; EG.toast(d); return; }
        showTotals(d);
        var name = EG.$(".nm", line).textContent;
        // Dòng máy chủ đã bỏ (hết hàng, ngừng bán trong lúc trang đang mở) thì bỏ luôn trên trang
        if (!d.empty && d.keys) EG.$$(".line", cart).forEach(function (l) {
          if (l !== line && d.keys.indexOf(l.dataset.key) < 0 && !l.classList.contains("gone")) removeLine(l, false);
        });
        if (!d.qty) {
          say(EG.t("Đã xoá %(name)s.", { name: name }) + " " + (d.empty ? EG.t("Giỏ hàng trống.") : EG.t("Tổng cộng %(total)s.", { total: d.total })));
          return removeLine(line, d.empty);
        }
        saved = input.value = d.qty;
        EG.$("[data-line-total]", line).textContent = d.line_total;
        say(name + ": " + d.qty + ". " + EG.t("Tổng cộng %(total)s.", { total: d.total }));
      });
    }

    input.addEventListener("change", function () { update(false); });
    EG.$(".rm", form).addEventListener("click", function (e) { e.preventDefault(); update(true); });
    form.addEventListener("submit", function (e) { e.preventDefault(); update(false); });
  });
});
