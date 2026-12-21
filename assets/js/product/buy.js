/* ═════ Trang sản phẩm: chọn phân loại, thêm vào giỏ, thanh mua nhanh dính đáy ═════
   Chọn phân loại: cập nhật giá, giá gốc, mức tiết kiệm, mã, và chuyển tới ảnh của phân loại đó.
   Sản phẩm có phân loại mà chưa chọn: cuộn tới ô chọn và nhắc bằng chữ đỏ, không gửi.
   Thanh mua nhanh (điện thoại) hiện khi nút "Thêm vào giỏ" đã cuộn khuất phía trên; hai nút cùng khoá khi đang gửi.
   Bản xem thử tĩnh không có nút mua (chỉ gọi đặt hàng): vẫn chọn phân loại để xem giá, mã, ảnh.
   Nút "Sao chép mã" (#copyCode): chép tên, mã, link để khách dán vào Zalo.
   HTML: templates/shop/product.html (#buyForm, .opt, #stickyBuy). CSS: assets/css/pages/product.css. */
EG.feature("buy", function () {
  var form = EG.$("#buyForm"), addBtn = EG.$("#addBtn");
  if (!form) return;
  var opts = EG.$$(".opt"), variation = EG.$("#variationId"), picked = EG.$("#optPicked");
  var now = EG.$("#priceNow"), old = EG.$("#priceOld"), save = EG.$("#priceSave"), sku = EG.$("#sku");
  var sticky = EG.$("#stickyBuy"), stickyAdd = EG.$("#stickyAdd"), stickyPrice = EG.$("#stickyPrice");
  var vnd = function (n) { return Number(n).toLocaleString("vi-VN") + "₫"; };   // giống bộ lọc vnd (store/format.py)
  var buttons = [addBtn, stickyAdd].filter(Boolean), remindTimer;

  function choose(opt) {
    opts.forEach(function (o) { o.setAttribute("aria-pressed", String(o === opt)); });
    variation.value = opt.dataset.id;
    picked.textContent = opt.childNodes[0].textContent.trim();
    picked.classList.remove("need");
    var price = +opt.dataset.price, regular = +opt.dataset.regular;
    var discount = regular > price ? Math.round((1 - price / regular) * 100) : 0;
    if (now) now.textContent = vnd(price);
    if (stickyPrice) stickyPrice.textContent = vnd(price);
    if (old) { EG.show(old, discount); if (discount) old.textContent = vnd(regular); }
    if (save) { EG.show(save, discount); if (discount) save.textContent = EG.t("Tiết kiệm") + " " + vnd(regular - price) + " (" + discount + "%)"; }
    if (sku && opt.dataset.sku) sku.textContent = EG.t("Mã:") + " " + opt.dataset.sku;
    if (opt.dataset.image && EG.gallery) {
      var k = EG.gallery.find(opt.dataset.image);
      if (k >= 0) EG.gallery.go(k);
    }
  }
  opts.forEach(function (o) { o.addEventListener("click", function () { if (!o.disabled) choose(o); }); });
  var available = opts.filter(function (o) { return !o.disabled; });
  if (available.length === 1) choose(available[0]);

  function remind() {
    EG.$("#optLabel").scrollIntoView({ block: "center", behavior: EG.behavior });
    var first = opts.filter(function (o) { return !o.disabled; })[0];
    if (first) first.focus({ preventScroll: true });
    picked.textContent = EG.t("Vui lòng chọn một phân loại");
    picked.classList.add("need");
    clearTimeout(remindTimer);
    remindTimer = setTimeout(function () { picked.classList.remove("need"); }, 2200);
  }
  function submit() {
    if (addBtn.disabled) return;                       // lần bấm trước chưa xong
    if (opts.length && !variation.value) return remind();
    EG.addToCart({ product_id: form.product_id.value, variation_id: variation ? variation.value : "", qty: EG.$("#qty").value },
                 EG.gallery && EG.gallery.currentImage(), buttons);
  }
  form.addEventListener("submit", function (e) { e.preventDefault(); if (addBtn) submit(); });
  // Không có nút mua (chưa có giá, hết hàng, bản tĩnh): thanh gọi và Zalo dính đáy hiện khi nút gọi đã cuộn khuất
  var stickyCall = EG.$("#stickyCall"), callBtn = EG.$("#callBtn");
  if (stickyCall && callBtn && "IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      var e = entries[0];
      stickyCall.classList.toggle("show", !e.isIntersecting && e.boundingClientRect.top < 0);
    }, { rootMargin: "0px 0px 10000% 0px" }).observe(callBtn);
  }
  // Chép tên, mã (theo phân loại đang chọn) và link trang để khách dán vào Zalo hay tin nhắn
  var copyBtn = EG.$("#copyCode");
  if (copyBtn) {
    var label = copyBtn.querySelector("span"), idle = label.textContent, copyT;
    var copied = function (ok) {
      label.textContent = ok ? EG.t("Đã chép, dán vào Zalo để hỏi giá") : EG.t("Chưa chép được, hãy chụp màn hình gửi Zalo");
      copyBtn.classList.toggle("done", ok);
      clearTimeout(copyT);
      copyT = setTimeout(function () { label.textContent = idle; copyBtn.classList.remove("done"); }, 2600);
    };
    // Cách cũ (execCommand) cho trình duyệt chặn navigator.clipboard, ví dụ trang nhúng trong ứng dụng khác
    var legacy = function (text) {
      var t = document.createElement("textarea");
      t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select();
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
      t.remove(); copyBtn.focus({ preventScroll: true });
      return ok;
    };
    copyBtn.addEventListener("click", function () {
      var code = sku && sku.textContent.trim();
      var text = copyBtn.dataset.name + (code ? "\n" + code : "") + "\n" + location.href.split("#")[0];
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { copied(true); }, function () { copied(legacy(text)); });
      } else copied(legacy(text));
    });
  }
  if (!addBtn) return;

  /* Thanh mua dính hiện khi nút "Thêm vào giỏ" đã trôi lên trên khung nhìn.
     Vùng quan sát kéo dài xuống rất xa, nên nút chỉ "ra khỏi vùng" khi nó nằm phía trên;
     nhờ vậy cú nhảy thẳng từ đầu trang xuống cuối trang (phím End, liên kết neo) vẫn báo đúng. */
  if (sticky && stickyAdd && "IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      var e = entries[0];
      sticky.classList.toggle("show", !e.isIntersecting && e.boundingClientRect.top < 0);
    }, { rootMargin: "0px 0px 10000% 0px" }).observe(addBtn);
    stickyAdd.addEventListener("click", submit);
  }
});
