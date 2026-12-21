/* ═════ Biểu mẫu nhỏ dùng nhiều nơi ═════
   - Bộ tăng giảm số lượng [data-qty] (trang sản phẩm, giỏ hàng): giữ trong 1…99, báo "change" cho nơi lắng nghe.
   - Nút Sao chép [data-copy] (thông tin chuyển khoản ở trang đơn hàng).
   - Ô sắp xếp [data-autosubmit] (trang danh sách): đổi lựa chọn là áp dụng.
   - Nút Đặt hàng #placeBtn: khoá sau lần bấm đầu (máy chủ cũng chống đơn trùng bằng token). */
EG.feature("forms", function () {
  var MAX_QTY = 99;   // trùng cart.MAX_QTY trong store/cart.py

  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-qty]");
    if (!btn) return;
    var input = EG.$("input", btn.parentNode);
    var now = parseInt(input.value, 10) || 1;
    var next = Math.max(1, Math.min(MAX_QTY, now + parseInt(btn.dataset.qty, 10)));
    if (next !== now || String(next) !== input.value) {
      input.value = next;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });

  // Cách dự phòng (trình duyệt cũ, trang http, hoặc bị từ chối quyền): chép qua một ô ẩn, rồi trả tiêu điểm về nút.
  function legacyCopy(text, btn) {
    var area = document.createElement("textarea"), ok = false;
    area.value = text;
    area.setAttribute("readonly", "");
    area.className = "sr";
    document.body.appendChild(area);
    area.select();
    try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
    area.remove();
    btn.focus({ preventScroll: true });
    return ok;
  }
  function copyText(text, btn) {
    var fallback = function () { if (!legacyCopy(text, btn)) throw new Error("copy"); };
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).catch(fallback);
    return Promise.resolve().then(fallback);
  }
  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-copy]");
    if (!btn || btn.dataset.copying) return;
    var label = btn.textContent;
    var show = function (text) {
      btn.dataset.copying = "1";
      btn.textContent = text;
      setTimeout(function () { btn.textContent = label; delete btn.dataset.copying; }, 1800);
    };
    copyText(btn.dataset.copy, btn).then(function () { show(EG.t("Đã chép")); }, function () { show(EG.t("Chưa chép được")); });
  });

  EG.$$("[data-autosubmit]").forEach(function (select) {
    select.addEventListener("change", function () { select.form.submit(); });
  });

  var place = EG.$("#placeBtn");
  if (place) {
    var placeLabel = place.textContent;
    place.form.addEventListener("submit", function () {
      setTimeout(function () { place.disabled = true; place.textContent = EG.t("Đang gửi đơn…"); }, 0);
    });
    // Bấm Quay lại sau khi gửi: trình duyệt khôi phục trang cũ nguyên trạng, nên mở khoá nút lại.
    window.addEventListener("pageshow", function (e) {
      if (e.persisted) { place.disabled = false; place.textContent = placeLabel; }
    });
  }
});
