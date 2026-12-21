/* ── Gian bếp 3D không dựng được: hiện lưới ô món ──
   Khi trình duyệt có JS, kitchen.css giữ sẵn chỗ cho khung vẽ và ẩn lưới ô món ngay từ lần vẽ đầu. Nếu kitchen3d.js
   không tải được (mạng rớt, trình duyệt cũ không chạy được module) thì không có gì gắn .k3-on: trang tải xong mà
   chưa có .k3-on thì gắn .k3-off để lưới ô hiện ra, khách vẫn bấm vào các món được. */
(function () {
  var k = document.querySelector("[data-kitchen]");
  if (!k) return;
  var check = function () {
    setTimeout(function () { if (!k.classList.contains("k3-on")) k.classList.add("k3-off"); }, 1500);
  };
  if (document.readyState === "complete") check(); else window.addEventListener("load", check);
})();
