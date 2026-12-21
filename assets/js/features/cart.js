/* ═════ Thêm vào giỏ: huy hiệu số lượng, thông báo, ảnh bay vào giỏ ═════
   Dùng ở mọi trang: nút + trên thẻ sản phẩm ([data-add]) và trang sản phẩm (assets/js/product/buy.js).
   Cung cấp cho file khác: EG.addToCart(data, img, buttons), EG.setCartCount(n), EG.toast(d).
   HTML: #cartBadge, #cartLink (partials/header.html), #toast (partials/toast.html).
   CSS: assets/css/components/toast.css. Máy chủ: POST /gio-hang/them (store/views/cart.py). */
EG.feature("cart", function () {
  var badge = EG.$("#cartBadge"), link = EG.$("#cartLink"), toast = EG.$("#toast"), hideTimer;

  /* Số trên giỏ nằm ở phiên phía máy chủ. Mỗi khi biết số mới thì ghi lại trong tab (sessionStorage),
     để trang được trình duyệt khôi phục khi bấm Quay lại (bfcache) cập nhật theo, không hiện số cũ. */
  var KEY = "eg-cart-count";
  function remember(n) { try { sessionStorage.setItem(KEY, n); } catch (err) { /* chế độ riêng tư: bỏ qua */ } }
  var count = badge && !badge.hidden ? parseInt(badge.textContent, 10) || 0 : 0;   // số đang hiện
  function shown() { return count; }

  /* Huy hiệu: từ 0 lên thì nảy ra (hiệu ứng vào của .fx), về 0 thì thu lại mà vẫn giữ số cũ trong lúc thu,
     đổi số khi đang hiện thì nảy nhẹ (.bump). CSS: .badge trong assets/css/components/header.css. */
  function render(n, bump) {
    var appearing = n && !count;
    count = n;
    if (n) badge.textContent = n;
    EG.show(badge, n);
    if (link) link.setAttribute("aria-label", EG.t("Giỏ hàng, %(n)s sản phẩm", { n: n }));
    if (!bump || !n || appearing) return;
    badge.classList.remove("bump");
    void badge.offsetWidth;            // khởi động lại hiệu ứng nảy
    badge.classList.add("bump");
  }
  EG.setCartCount = function (n) {
    if (!badge || typeof n !== "number") return;
    remember(n);
    render(n, true);
  };

  remember(shown());                   // số máy chủ vừa in ra trang này
  window.addEventListener("pageshow", function (e) {
    if (!e.persisted || !badge) return;
    var n = parseInt(sessionStorage.getItem(KEY), 10);
    if (isNaN(n) || n === shown()) return;
    if (EG.$("#cartEmpty, #placeBtn")) location.reload();   // giỏ hàng (kể cả giỏ trống), đặt hàng: tải lại để dòng hàng và tổng tiền đúng
    else render(n, false);
  });

  /* d: phản hồi của máy chủ {ok, name, variant, image} hoặc {ok: false, error} */
  EG.toast = function (d) {
    if (!toast) return;
    toast.classList.toggle("err", !d.ok);
    EG.$("#toastHead").textContent = d.ok ? "✓ " + EG.t("Đã thêm vào giỏ") : EG.t("Chưa thực hiện được");
    EG.$("#toastName").textContent = d.ok ? d.name + (d.variant ? " · " + d.variant : "") : d.error;
    var img = EG.$("#toastImg");
    img.hidden = !(d.ok && d.image);
    if (d.ok && d.image) img.src = d.image;
    toast.classList.add("show");
    autoHide();
    var live = EG.$("#toastLive");
    if (live) {                        // xoá rồi ghi lại: hai lần thêm cùng món vẫn được đọc
      live.textContent = "";
      setTimeout(function () { live.textContent = d.ok ? EG.t("Đã thêm vào giỏ") + ": " + EG.$("#toastName").textContent : d.error; }, 60);
    }
  };
  function autoHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () { toast.classList.remove("show"); }, 4200);
  }
  if (toast) {
    EG.$("[data-close-toast]", toast).addEventListener("click", function () { toast.classList.remove("show"); });
    toast.addEventListener("mouseenter", function () { clearTimeout(hideTimer); });   // đang đọc thì không tự ẩn
    toast.addEventListener("mouseleave", autoHide);
    toast.addEventListener("focusin", function () { clearTimeout(hideTimer); });      // đang Tab trong hộp cũng vậy
    toast.addEventListener("focusout", function (e) { if (!toast.contains(e.relatedTarget)) autoHide(); });
  }

  /* Bản sao của ảnh sản phẩm bay từ chỗ bấm vào biểu tượng giỏ hàng */
  function fly(img) {
    if (EG.reduce || !img || !link) return;
    var from = img.getBoundingClientRect(), to = link.getBoundingClientRect();
    if (!from.width) return;
    var copy = img.cloneNode();
    ["style", "loading", "srcset", "sizes", "id"].forEach(function (a) { copy.removeAttribute(a); });
    copy.className = "fly";
    copy.alt = "";
    copy.setAttribute("aria-hidden", "true");
    copy.style.left = from.left + "px";
    copy.style.top = from.top + "px";
    copy.style.width = from.width + "px";
    copy.style.height = from.height + "px";
    document.body.appendChild(copy);
    var dx = to.left + to.width / 2 - (from.left + from.width / 2);
    var dy = to.top + to.height / 2 - (from.top + from.height / 2);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        copy.style.transform = "translate(" + dx + "px," + dy + "px) scale(" + (28 / from.width) + ")";
        copy.style.opacity = ".3";
      });
    });
    setTimeout(function () { copy.remove(); }, 800);
  }

  /* data: {product_id, variation_id?, qty}. buttons: nút cần khoá trong lúc gửi (chống bấm lặp). */
  EG.addToCart = function (data, img, buttons) {
    buttons = [].concat(buttons || []).filter(Boolean);
    buttons.forEach(function (b) { b.disabled = true; b.setAttribute("aria-busy", "true"); });
    return EG.post("/gio-hang/them", data).then(function (d) {
      buttons.forEach(function (b) { b.disabled = false; b.removeAttribute("aria-busy"); });
      if (d.ok) {
        fly(img);
        remember(d.count);             // ghi ngay, phòng khi khách rời trang trước lúc huy hiệu kịp đổi
        setTimeout(function () { EG.setCartCount(d.count); }, EG.reduce ? 0 : 650);
      }
      EG.toast(d);
      return d;
    });
  };

  /* Nút + thêm nhanh trên thẻ sản phẩm (macro card trong templates/macros.html) */
  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-add]");
    if (!btn) return;
    e.preventDefault();
    if (btn.disabled) return;
    var card = btn.closest(".card");
    EG.addToCart({ product_id: btn.dataset.add, qty: 1 }, card && EG.$(".plate img", card), btn);
  });
});
