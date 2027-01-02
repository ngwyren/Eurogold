/* ═════ Thứ thấy trước tải xong rồi mới tới ảnh bên dưới ═════
   Trình duyệt coi ảnh cách màn hình cả nghìn px là "sắp tới", nên tải luôn hơn chục ảnh lazy cùng lúc; trên mạng chậm
   chúng chia đường truyền với thứ khách đang nhìn. Khối ảnh có sẵn class .hold trong HTML: CSS giữ ảnh lazy lại ngay từ
   khung hình đầu và tự thả sau 3 giây, kể cả khi JS không chạy (css/components/card.css).
   File này chỉ thả sớm hơn: khi khách cuộn trang, hoặc khi đã xong hết những thứ phải chờ:
   · danh mục, kết quả tìm kiếm: các ảnh không có loading="lazy" trong khối .hold (bốn ảnh đầu), kể cả ảnh lỗi;
   · trang có bếp, tủ áo 3D: mã 3D và Three.js đã tải (kitchen3d.js vừa chạy là gắn data-k3). */
/* Dùng lại được cho khối vẽ bằng JS: kết quả tìm kiếm của bản tĩnh (search.js). */
EG.holdImages = function (held) {
  if (!held.length) return;
  var left = 1;
  var release = function () {
    held.forEach(function (el) { el.classList.remove("hold"); });
    removeEventListener("scroll", release);
  };
  var done = function () { if (!--left) release(); };

  held.forEach(function (el) {
    EG.$$("img:not([loading])", el).forEach(function (im) {
      if (im.complete) return;
      left++;
      im.addEventListener("load", done, { once: true });
      im.addEventListener("error", done, { once: true });
    });
  });
  var kitchen = EG.$("[data-kitchen]");
  if (kitchen && !kitchen.dataset.k3) {
    left++;
    new MutationObserver(function (_, seen) { seen.disconnect(); done(); }).observe(kitchen, { attributes: true, attributeFilter: ["data-k3"] });
  }
  addEventListener("scroll", release, { passive: true });
  done();
};
EG.feature("image-hold", function () { EG.holdImages(EG.$$(".hold")); });
