/* ═════ Nhãn "Xem" đi theo con trỏ (kiểu Framer) ═════
   Chỉ máy có chuột và không bật "giảm chuyển động". Rê lên ảnh thẻ sản phẩm, ô danh mục, sản phẩm tiêu điểm,
   bài viết: một viên thuốc nhỏ hiện cạnh con trỏ (con trỏ thật vẫn giữ nguyên) và trôi theo nó, hơi trễ cho mềm.
   Hiện thì phóng ra, ẩn thì thu về nhanh hơn (CSS: assets/css/components/cursor.css). Chỉ chạy vòng vẽ khi đang hiện
   hoặc đang trôi tới chỗ con trỏ. */
EG.feature("cursor", function () {
  if (EG.reduce || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  var SEL = ".card .plate, .cat-tile, .spot, .posts a";
  if (!document.querySelector(SEL)) return;

  var chip = document.createElement("div");
  chip.className = "cursor-chip";
  chip.setAttribute("aria-hidden", "true");
  chip.innerHTML = '<span class="cc-in">Xem<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12 12 4M5.5 4H12v6.5"/></svg></span>';
  document.body.appendChild(chip);

  var x = 0, y = 0, cx = 0, cy = 0, raf = 0, on = false;
  var loop = function () {
    cx += (x - cx) * 0.22;
    cy += (y - cy) * 0.22;
    chip.style.transform = "translate3d(" + cx.toFixed(1) + "px," + cy.toFixed(1) + "px,0)";
    raf = (on || Math.abs(x - cx) + Math.abs(y - cy) > 0.5) ? requestAnimationFrame(loop) : 0;
  };
  var start = function () { if (!raf) raf = requestAnimationFrame(loop); };

  document.addEventListener("pointermove", function (e) {
    if (e.pointerType !== "mouse") return;
    x = e.clientX; y = e.clientY;
    var over = !!(e.target.closest && e.target.closest(SEL));
    if (over && !on) { cx = x; cy = y; }                 // hiện ngay tại con trỏ, không bay từ chỗ cũ tới
    if (over !== on) { on = over; chip.classList.toggle("on", on); }
    if (on) start();
  }, { passive: true });
  var hide = function () { if (on) { on = false; chip.classList.remove("on"); } };
  document.addEventListener("pointerleave", hide);
  addEventListener("blur", hide);
  addEventListener("scroll", function () { if (on) hide(); }, { passive: true });   // cuộn: thẻ dưới con trỏ đã đổi
});
