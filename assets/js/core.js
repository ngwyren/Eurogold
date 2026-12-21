/* ═════ Lõi JS dùng chung: mọi file trong assets/js/ dựa vào window.EG ═════
   Gói js/site.js nạp file này đầu tiên (thứ tự ghi trong BUNDLES, store/assets.py). Các gói được nạp bằng
   <script defer>, nên khi chúng chạy thì HTML đã sẵn sàng; không cần chờ DOMContentLoaded.

   EG.$(sel, root), EG.$$(sel, root)   tìm một / mọi phần tử (EG.$$ trả về mảng thường)
   EG.reduce, EG.behavior              người dùng bật "giảm chuyển động"; "auto" hoặc "smooth" cho scrollTo
   EG.isStatic, EG.base                bản xem thử tĩnh trên GitHub Pages (<html data-static data-base>): không có máy chủ;
                                       mọi đường dẫn ghép trong JS phải thêm EG.base ở đầu ("" khi chạy bằng Flask)
   EG.lang, EG.root                    ngôn ngữ đang xem ("vi", "en"…) và gốc đường dẫn của nó: EG.base + "/en". Link tới trang,
                                       API thì ghép với EG.root; file trong /static thì ghép với EG.base
   EG.t(text, vars)                    bản dịch một câu (viết tiếng Việt trong mã); vars điền vào %(tên)s (store/i18n.py)
   EG.esc(text)                        thoát ký tự HTML khi ghép chuỗi vào innerHTML
   EG.post(url, data)                  gửi POST kèm CSRF, luôn trả về Promise<{ok, error?, ...}> (không bao giờ reject).
                                       Các yêu cầu xếp hàng chạy lần lượt, nên bấm nhanh nhiều lần không làm giỏ hàng lệch.
   EG.feature(name, fn)                chạy một tính năng; tính năng lỗi chỉ ghi console, các tính năng khác vẫn chạy.
   EG.show(el, on)                     hiện / ẩn phần tử có class .fx, có hiệu ứng vào và ra (CSS: assets/css/motion.css).
                                       Trả về Promise xong khi hiệu ứng kết thúc. */
(function () {
  "use strict";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var CSRF = ($('meta[name="csrf"]') || {}).content || "";

  var HTML = document.documentElement;
  var BASE = HTML.getAttribute("data-base") || "";
  var LANG = HTML.getAttribute("data-lang") || "vi";
  var ROOT = BASE + (LANG === "vi" ? "" : "/" + LANG);

  // Bản dịch: tiếng Việt viết thẳng trong mã, ngôn ngữ khác tra trong bảng đi kèm trang (<script id="i18n">)
  var dict = null;
  function t(text, vars) {
    if (dict === null) {
      var el = document.getElementById("i18n");
      try { dict = el ? JSON.parse(el.textContent) : {}; } catch (e) { dict = {}; }
    }
    var out = dict[text] || text;
    if (Array.isArray(out)) out = vars && Number(vars.n) === 1 ? out[0] : out[out.length - 1];
    if (vars) {
      for (var k in vars) out = out.split("%(" + k + ")s").join(vars[k]);
      out = out.split("%%").join("%");
    }
    return out;
  }
  var MESSAGE = {
    offline: function () { return EG.t("Mất kết nối. Vui lòng kiểm tra mạng và thử lại."); },
    failed: function () { return EG.t("Có lỗi xảy ra. Vui lòng tải lại trang và thử lại."); }
  };

  var ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function esc(text) {
    return String(text == null ? "" : text).replace(/[&<>"']/g, function (c) { return ENTITIES[c]; });
  }

  /* Một yêu cầu POST. Máy chủ trả JSON {ok, error?, ...}, kể cả khi lỗi (store/views/__init__.py).
     Phản hồi không phải JSON hoặc mất mạng cũng thành {ok: false, error} để nơi gọi chỉ cần xét d.ok. */
  function send(url, data) {
    var body = new URLSearchParams(data || {});
    body.set("csrf", CSRF);
    return fetch(ROOT + url, {
      method: "POST", body: body, credentials: "same-origin",
      headers: { "Accept": "application/json", "X-CSRF": CSRF }
    }).then(function (r) {
      if ((r.headers.get("Content-Type") || "").indexOf("application/json") !== 0) {
        return { ok: false, status: r.status, error: MESSAGE.failed() };
      }
      return r.json().then(function (d) {
        d.status = r.status;
        if (!r.ok) d.ok = false;
        if (!d.ok && !d.error) d.error = MESSAGE.failed();
        return d;
      });
    }, function () {
      return { ok: false, status: 0, error: MESSAGE.offline() };
    }).catch(function () {
      return { ok: false, status: 0, error: MESSAGE.failed() };
    });
  }

  var queue = Promise.resolve();
  function post(url, data) {
    var next = queue.then(function () { return send(url, data); });
    queue = next;
    return next;
  }

  /* Hiện / ẩn có hiệu ứng vào và ra. Thuộc tính hidden ẩn ngay lập tức, nên:
     - Vào: bỏ hidden, đặt phần tử ở điểm đầu (.fx-out), rồi bỏ .fx-out để CSS chạy tới trạng thái thường.
     - Ra: thêm .fx-out, chờ hiệu ứng chạy xong mới đặt hidden.
     Gọi ngược chiều giữa chừng thì đổi hướng ngay từ vị trí đang có. Thời gian chờ đọc từ CSS
     (transition-duration + delay), nên bật "giảm chuyển động" thì ẩn hiện tức thì. */
  var fxTimers = new WeakMap();
  function fxTime(el) {
    var cs = getComputedStyle(el);
    var dur = cs.transitionDuration.split(","), delay = cs.transitionDelay.split(",");
    return 1000 * dur.reduce(function (max, d, i) {
      return Math.max(max, parseFloat(d) + parseFloat(delay[i % delay.length]));
    }, 0);
  }
  function show(el, on) {
    if (!el) return Promise.resolve();
    on = !!on;
    var visible = !el.hidden && !el.classList.contains("fx-out");
    if (on === visible) return Promise.resolve();
    clearTimeout(fxTimers.get(el));
    return new Promise(function (done) {
      if (on) {
        if (el.hidden) {
          el.classList.add("fx-out");
          el.hidden = false;
          void el.offsetWidth;               // vẽ điểm đầu trước khi chạy hiệu ứng vào
        }
        el.classList.remove("fx-out");
        fxTimers.set(el, setTimeout(done, fxTime(el)));
      } else {
        el.classList.add("fx-out");
        fxTimers.set(el, setTimeout(function () {
          el.hidden = true;
          el.classList.remove("fx-out");
          done();
        }, fxTime(el)));
      }
    });
  }

  /* Phần tử đã ẩn khỏi trình đọc màn hình (aria-hidden) nhưng vẫn bấm được bằng chuột: ảnh trong thẻ sản phẩm (trùng
     link tên), nút ‹ › của hàng cuộn. Bấm chuột không đưa tiêu điểm vào chúng, vì phần tử có tiêu điểm mà bị ẩn khỏi
     trình đọc màn hình thì trình duyệt chặn aria-hidden và báo lỗi. Link vẫn mở, nút vẫn chạy như thường. */
  document.addEventListener("mousedown", function (e) {
    if (e.button === 0 && e.target.closest && e.target.closest('[aria-hidden="true"][tabindex="-1"]')) e.preventDefault();
  });

  function feature(name, fn) {
    try { fn(); } catch (err) {
      if (window.console) console.error("[Eurogold] Tính năng \"" + name + "\" bị lỗi:", err);
    }
  }

  window.EG = {
    $: $, $$: $$, esc: esc, post: post, feature: feature, show: show,
    reduce: reduce, behavior: reduce ? "auto" : "smooth",
    isStatic: HTML.hasAttribute("data-static"),
    base: BASE, lang: LANG, root: ROOT, t: t
  };
})();
