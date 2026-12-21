/* ═════ Tải trước trang: bấm link là trang mở gần như ngay ═════
   Chạy bằng Flask thì máy chủ đã gửi header Speculation-Rules (store/views/seo.py), file này không làm gì.
   Bản tĩnh trên GitHub Pages không gửi được header, và mỗi trang phải chờ GitHub 0,3–0,9 giây, nên:
   - Chrome, Edge (có Speculation Rules): khách rê chuột vào link khoảng 0,2 giây, hoặc chạm vào link trên điện thoại,
     thì trình duyệt dựng sẵn trang đó (prerender); bấm là hiện ngay, hiệu ứng chuyển trang vẫn chạy.
     Trang chủ chỉ tải trước, không dựng sẵn, để hình bếp bắt đầu vẽ đúng lúc khách nhìn thấy.
   - Mọi trình duyệt (cách duy nhất ở Safari, Firefox; dự phòng ở bản Chrome tắt prerender, như trình duyệt nhúng):
     rê chuột 65ms hoặc chạm vào link thì tải trước HTML vào bộ nhớ đệm (GitHub cho giữ 10 phút); bấm vào là trang
     lấy từ bộ nhớ đệm, không chờ mạng. Mỗi trang tải trước một lần.
   Bỏ qua khi khách bật tiết kiệm dữ liệu hoặc mạng 2G, link mở tab mới, link tải file và file trong /static/. */
EG.feature("prefetch", function () {
  if (!EG.isStatic) return;
  var conn = navigator.connection;
  if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ""))) return;
  var base = EG.base, home = EG.root + "/";
  var skip = { not: { selector_matches: "[rel~=nofollow], [download], [target=_blank]" } };
  var files = { not: { href_matches: base + "/static/*" } };

  if (window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports("speculationrules")) {
    var rules = {
      prerender: [{ where: { and: [{ href_matches: base + "/*" }, files, { not: { href_matches: home } }, skip] }, eagerness: "moderate" }],
      prefetch: [{ where: { and: [{ href_matches: home }, skip] }, eagerness: "moderate" }]
    };
    var s = document.createElement("script");
    s.type = "speculationrules";
    s.textContent = JSON.stringify(rules);
    document.head.appendChild(s);
  }

  var done = {}, timer;
  function warm(a) {
    if (!a || a.target === "_blank" || a.hasAttribute("download") || a.origin !== location.origin) return;
    if (a.pathname.indexOf(base + "/static/") === 0 || a.pathname === location.pathname) return;
    var url = a.origin + a.pathname + a.search;
    if (done[url]) return;
    done[url] = true;
    fetch(url, { credentials: "same-origin" }).catch(function () { done[url] = false; });
  }
  var link = function (e) { return e.target.closest ? e.target.closest("a[href]") : null; };
  document.addEventListener("touchstart", function (e) { warm(link(e)); }, { passive: true, capture: true });
  document.addEventListener("mouseover", function (e) {
    var a = link(e);
    clearTimeout(timer);
    if (a) timer = setTimeout(function () { warm(a); }, 65);
  }, { passive: true });
});
