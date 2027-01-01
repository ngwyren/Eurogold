/* ── Gian bếp 3D không dựng được: hiện lưới ô món ──
   Khi trình duyệt có JS, kitchen.css giữ sẵn chỗ cho khung vẽ và ẩn lưới ô món ngay từ lần vẽ đầu. Nếu kitchen3d.js
   không tải được (mạng rớt, trình duyệt cũ không chạy được module) thì không có gì gắn .k3-on: trang tải xong mà
   chưa có .k3-on thì gắn .k3-off để lưới ô hiện ra, khách vẫn bấm vào các món được. Đã chạy tới kitchen3d.js
   (data-k3) thì thôi: máy chậm dựng lâu hơn 1,5 giây, và dựng hỏng thì chính file đó gắn .k3-off. */
(function () {
  var k = document.querySelector("[data-kitchen]");
  if (!k) return;
  var check = function () {
    setTimeout(function () { if (!k.dataset.k3 && !k.classList.contains("k3-on")) k.classList.add("k3-off"); }, 1500);
  };
  if (document.readyState === "complete") check(); else window.addEventListener("load", check);
})();
