/* FILE TỰ SINH từ assets/js/js/features. Đừng sửa file này: sửa file nguồn, tải lại trang. */

/* ── assets/js/core.js ── */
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

/* ── assets/js/features/image-hold.js ── */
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

/* ── assets/js/features/menu.js ── */
/* ═════ Menu sản phẩm (máy tính) ═════
   Rê chuột vào nút "Sản phẩm" hoặc vào menu thì mở; rời đi 180ms thì đóng.
   Bấm chuột luôn mở (không đóng ngược cái vừa mở do rê chuột); Enter/Space trên bàn phím thì bật/tắt.
   Esc, bấm ra ngoài, hoặc Tab ra khỏi menu thì đóng.
   HTML: templates/partials/header.html (#megaBtn, #mega). CSS: assets/css/components/mega.css. */
EG.feature("menu", function () {
  var btn = EG.$("#megaBtn"), menu = EG.$("#mega");
  if (!btn || !menu) return;
  var hover = window.matchMedia("(hover: hover)").matches, closeTimer;

  var isOpen = function () { return menu.classList.contains("open"); };
  function set(open) {
    clearTimeout(closeTimer);
    menu.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
  }

  btn.addEventListener("click", function (e) {
    var byMouse = e.detail > 0;   // e.detail = 0 khi bấm bằng bàn phím
    set(hover && byMouse ? true : !isOpen());
  });
  if (hover) {
    [btn, menu].forEach(function (el) {
      el.addEventListener("mouseenter", function () { set(true); });
      el.addEventListener("mouseleave", function () { closeTimer = setTimeout(function () { set(false); }, 180); });
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && isOpen()) { set(false); btn.focus(); }
  });
  document.addEventListener("click", function (e) {
    if (isOpen() && !menu.contains(e.target) && !btn.contains(e.target)) set(false);
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted && isOpen()) set(false); });   // Back về trang cũ
  menu.addEventListener("focusout", function (e) {
    var to = e.relatedTarget;
    if (to && !menu.contains(to) && to !== btn) set(false);
  });
});

/* ── assets/js/features/drawer.js ── */
/* ═════ Ngăn kéo menu (điện thoại) ═════
   Nút ☰ mở; nền mờ, nút ✕ hoặc Esc đóng. Khi mở: khoá cuộn trang, giữ con trỏ bàn phím trong menu.
   Màn hình nới rộng sang khổ máy tính (nút ☰ biến mất) thì tự đóng.
   HTML: templates/partials/drawer.html. CSS: assets/css/components/drawer.css. */
EG.feature("drawer", function () {
  var drawer = EG.$("#drawer"), btn = EG.$("#menuBtn");
  if (!drawer || !btn) return;
  var root = document.documentElement;

  var isOpen = function () { return drawer.classList.contains("open"); };
  var focusables = function () {
    return EG.$$("a[href], button, summary", drawer).filter(function (el) { return el.offsetParent !== null; });
  };
  function set(open, quiet) {
    if (open === isOpen()) return;
    drawer.classList.toggle("open", open);
    drawer.setAttribute("aria-hidden", String(!open));
    btn.setAttribute("aria-expanded", String(open));
    root.classList.toggle("drawer-open", open);
    if (open) { var f = focusables(); if (f.length) f[0].focus(); }
    else if (!quiet) btn.focus();
  }

  btn.addEventListener("click", function () { set(true); });
  EG.$$("[data-close]", drawer).forEach(function (el) { el.addEventListener("click", function () { set(false); }); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && isOpen()) set(false);
  });
  drawer.addEventListener("keydown", function (e) {
    if (e.key !== "Tab" || !isOpen()) return;
    var f = focusables(), first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  // Bấm link trong ngăn kéo rồi Back: trang lấy từ bộ nhớ đệm vẫn đang mở ngăn kéo và khoá cuộn
  window.addEventListener("pageshow", function (e) { if (e.persisted) set(false, true); });
  var mobile = window.matchMedia("(max-width: 820px)");
  var onChange = function (e) { if (!e.matches) set(false); };
  if (mobile.addEventListener) mobile.addEventListener("change", onChange); else mobile.addListener(onChange);
});

/* ── assets/js/features/search.js ── */
/* ═════ Gợi ý tìm kiếm ═════
   Gõ từ 2 ký tự: sau 160ms hỏi /api/goi-y, hiện tối đa vài sản phẩm và link "Xem tất cả".
   Danh mục có tên khớp chữ gõ (tối đa 3) đứng đầu hộp gợi ý và đầu trang kết quả: gõ "giá góc" thì có ngay danh mục
   Giá góc, dù tên từng sản phẩm trong đó là "Mâm xoay…". Danh sách danh mục đọc từ ngăn kéo menu (#drawer) có sẵn
   trong mọi trang, nên không cần hỏi máy chủ. Gõ có dấu thì so có dấu ("tủ bếp" không khớp "Bếp điện từ"),
   gõ không dấu thì so bỏ dấu; mỗi từ gõ phải là đầu một từ trong tên danh mục.
   Yêu cầu cũ bị huỷ khi gõ tiếp hoặc xoá ô, nên gợi ý không bao giờ thuộc về chữ đã xoá.
   Hộp hiện ra và thu lại có hiệu ứng (EG.show). Bàn phím: ↑ ↓ chọn, Enter mở, Esc đóng. Theo mẫu combobox của WAI-ARIA (aria-expanded, aria-activedescendant).
   Bản xem thử tĩnh (EG.isStatic): không có /api/goi-y, nên đọc search.json (tools/export_static.py) một lần,
   ngay khi khách bấm vào ô tìm kiếm, và lọc ngay trên trình duyệt, bỏ dấu giống fold() ở store/db.py; trang /tim-kiem cũng vẽ kết quả từ đó.
   HTML: templates/partials/header.html (#q, #suggest), templates/shop/listing.html (#srGrid).
   CSS: assets/css/components/header.css. */
(function () {
  var index;   // Promise<[{n tên, u link, i ảnh, a có bản AVIF (i + ".avif" cỡ thẻ, i + ".xs.avif" ảnh nhỏ), f style ảnh, p giá, r giá gốc, d % giảm, v có phân loại, c mã, m số mẫu, s chữ tìm}]>
  function load() {
    if (!index) {
      index = fetch(EG.root + "/search.json").then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
      index.catch(function () { index = null; });   // lỗi mạng: lần gõ sau thử tải lại
    }
    return index;
  }
  EG.loadProducts = load;
  function fold(text) {
    return String(text || "").replace(/[đĐ]/g, "d").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/\s+/g, " ").trim();
  }
  var cats;
  function categories() {
    if (cats) return cats;
    cats = [];
    var seen = {};
    EG.$$('#drawer a[href*="/danh-muc/"]').forEach(function (a) {
      var href = a.getAttribute("href"), text = a.textContent.trim(), group = a.closest("details");
      if (seen[href]) return;
      seen[href] = true;
      if (group && a.hasAttribute("data-all")) text = EG.$("summary", group).textContent.trim();   // link "Tất cả" của nhóm
      cats.push({ name: text, url: href, folded: fold(text), lower: text.toLowerCase().normalize("NFC") });
    });
    return cats;
  }
  EG.findCategories = function (q) {
    var lower = String(q || "").toLowerCase().normalize("NFC").replace(/\s+/g, " ").trim();
    var marked = lower !== fold(lower);                    // khách gõ có dấu
    var words = (marked ? lower : fold(lower)).split(" ").filter(Boolean);
    if (!words.length) return [];
    return categories().filter(function (c) {
      var names = (marked ? c.lower : c.folded).split(/[\s,]+/);
      return words.every(function (w) { return names.some(function (n) { return n.indexOf(w) === 0; }); });
    }).slice(0, 3);
  };
  /* Mọi từ của q đều phải có trong chữ tìm của sản phẩm, như list_products(q=...). Giữ thứ tự "nổi bật" của file. */
  EG.findProducts = function (q) {
    var words = fold(q).split(" ").filter(Boolean);
    return load().then(function (items) {
      return words.length ? items.filter(function (it) {
        return words.every(function (w) { return it.s.indexOf(w) >= 0; });
      }) : [];
    });
  };
})();

/* Như macro pic (templates/macros.html): trình duyệt đọc được AVIF thì tải bản nhẹ, không thì dùng <img> JPEG. */
EG.pic = function (light, img) {
  return light ? '<picture><source type="image/avif" srcset="' + EG.esc(light) + '">' + img + "</picture>" : img;
};

EG.feature("search", function () {
  var input = EG.$("#q"), box = EG.$("#suggest");
  if (!input || !box) return;
  var form = input.form, timer, request, active = -1, open = false;

  var options = function () { return EG.$$('[role="option"]', box); };
  function setActive(i) {
    var opts = options();
    active = i;
    opts.forEach(function (o, k) { o.classList.toggle("on", k === i); o.setAttribute("aria-selected", String(k === i)); });
    if (i >= 0) { input.setAttribute("aria-activedescendant", opts[i].id); opts[i].scrollIntoView({ block: "nearest" }); }
    else input.removeAttribute("aria-activedescendant");
  }
  function show(html) {
    box.innerHTML = html;
    open = true;
    EG.show(box, true);
    input.setAttribute("aria-expanded", "true");
    setActive(-1);
  }
  function hide() {
    clearTimeout(timer);                 // Esc, bấm ra ngoài: yêu cầu đang chờ không được mở lại hộp gợi ý
    if (request) request.abort();
    say("");
    if (!open) return;
    open = false;
    EG.show(box, false);
    input.setAttribute("aria-expanded", "false");
    setActive(-1);
  }
  var status = EG.$("#sgStatus");
  function say(text) { if (status && status.textContent !== text) status.textContent = text; }
  var GRID = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">' +
             '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/>' +
             '<rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>';
  function render(d, q) {
    var found = EG.findCategories(q), items = d.items || [];
    if (!items.length && !found.length) {
      say(EG.t("Không có sản phẩm phù hợp."));
      return show('<p class="muted none">' + EG.esc(EG.t("Không có sản phẩm phù hợp.")) + '</p>');
    }
    say((found.length ? EG.t("%(n)s danh mục", { n: found.length }) + ", " : "") + EG.t("%(n)s sản phẩm phù hợp. Dùng phím mũi tên để chọn.", { n: d.total }));
    var html = found.map(function (c, k) {
      return '<a id="sg-c' + k + '" role="option" aria-selected="false" class="cat" href="' + EG.esc(c.url) + '">' +
        '<span class="ic">' + GRID + '</span><span class="nm">' + EG.esc(c.name) + '</span><span class="pr">' + EG.esc(EG.t("Danh mục")) + '</span></a>';
    }).join("");
    html += items.map(function (it, k) {
      return '<a id="sg-' + k + '" role="option" aria-selected="false" href="' + EG.esc(it.url) + '">' +
        EG.pic(it.light, '<img src="' + EG.esc(it.image) + '" alt="">') + '<span class="nm">' + EG.esc(it.name) + "</span>" +
        '<span class="pr">' + EG.esc(it.price) + "</span></a>";
    }).join("");
    if (d.total > d.items.length) {
      html += '<a id="sg-all" role="option" aria-selected="false" class="all" href="' + EG.root + '/tim-kiem?q=' + encodeURIComponent(q) + '">' +
        EG.esc(EG.t("Xem tất cả %(n)s kết quả", { n: d.total })) + "</a>";
    }
    show(html);
  }
  function lookup(q) {
    if (EG.isStatic) {
      EG.findProducts(q).then(function (list) {
        if (input.value.trim() !== q) return;
        render({ total: list.length, items: list.slice(0, 6).map(function (it) {
          return { name: it.n, url: it.u, image: it.i, light: it.a ? it.i + ".xs.avif" : "", price: it.p || EG.t("Liên hệ") };
        }) }, q);
      }, hide);
      return;
    }
    if (request) request.abort();
    request = "AbortController" in window ? new AbortController() : null;
    fetch(EG.root + "/api/goi-y?q=" + encodeURIComponent(q), { signal: request && request.signal, headers: { "Accept": "application/json" } })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) { if (input.value.trim() === q) render(d, q); })
      .catch(function (err) { if (err.name !== "AbortError") hide(); });
  }

  /* Bản tĩnh: bấm vào ô là tải danh sách luôn, gõ xong 2 chữ thì thường đã có sẵn */
  if (EG.isStatic) input.addEventListener("focus", function () { EG.loadProducts().catch(function () {}); });
  input.addEventListener("input", function () {
    clearTimeout(timer);
    var q = input.value.trim();
    if (q.length < 2) {
      if (request) request.abort();
      hide();
      return;
    }
    timer = setTimeout(function () { lookup(q); }, 160);
  });
  input.addEventListener("keydown", function (e) {
    var opts = options(), n = opts.length;
    if (!open || !n) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      var step = e.key === "ArrowDown" ? 1 : -1;
      setActive(active < 0 ? (step > 0 ? 0 : n - 1) : (active + step + n) % n);
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      location.href = opts[active].href;
    } else if (e.key === "Escape") {
      e.preventDefault();
      hide();
    }
  });
  document.addEventListener("click", function (e) { if (!form.contains(e.target)) hide(); });
  form.addEventListener("focusout", function (e) {
    if (e.relatedTarget && !form.contains(e.relatedTarget)) hide();
  });
});

/* Trang kết quả tìm kiếm (cả bản Flask lẫn bản tĩnh): danh mục khớp chữ tìm hiện thành hàng chip dưới tiêu đề. */
EG.searchCategories = function (q) {
  var head = EG.$(".list-head");
  if (!q || !head || !EG.findCategories || EG.$(".sr-cats")) return;
  var found = EG.findCategories(q);
  if (!found.length) return;
  head.insertAdjacentHTML("afterend", '<nav class="sr-cats" aria-label="' + EG.esc(EG.t("Danh mục phù hợp")) + '">' + found.map(function (c) {
    return '<a class="chip" href="' + EG.esc(c.url) + '">' + EG.esc(c.name) + "</a>";
  }).join("") + "</nav>");
};
EG.feature("search-categories", function () {
  if (location.pathname !== EG.root + "/tim-kiem" || EG.isStatic) return;   // bản tĩnh: search-page gọi sau khi đọc q
  EG.searchCategories((new URLSearchParams(location.search).get("q") || "").trim().slice(0, 80));
});

/* Trang /tim-kiem của bản xem thử tĩnh: đọc ?q=, vẽ thẻ sản phẩm giống macro card (templates/macros.html),
   mỗi lần 40 thẻ (đủ hàng 5, 4, 2 cột), nút "Xem thêm" vẽ tiếp. Như trang danh mục: bốn ảnh đầu tải ngay,
   các ảnh còn lại chờ bốn ảnh đó (image-hold.js). search.json được nạp trước từ đầu trang (listing.html). */
EG.feature("search-page", function () {
  var grid = EG.$("#srGrid");
  if (!grid || !EG.findProducts) return;
  var PAGE = 40, esc = EG.esc;
  var q = (new URLSearchParams(location.search).get("q") || "").trim().slice(0, 80);
  var title = EG.$("#srTitle"), count = EG.$("#srCount"), empty = EG.$("#srEmpty"), more = EG.$("#srMore");
  var input = EG.$("#q");
  if (input) input.value = q;
  if (q) {
    title.textContent = EG.t("Kết quả cho “%(q)s”", { q: q });
    document.title = title.textContent + " " + EG.t("· Eurogold Việt Nam");
  }
  EG.searchCategories(q);
  function card(it, k) {
    var plate = '<a class="plate" href="' + esc(it.u) + '" tabindex="-1" aria-hidden="true">' +
      (it.d ? '<span class="off">−' + it.d + "%</span>" : "") +
      (it.i ? EG.pic(it.a && it.i + ".avif", '<img src="' + esc(it.i) + '" alt="" ' +
              (shown + k >= 4 ? 'loading="lazy" ' : shown + k === 0 ? 'fetchpriority="high" ' : "") +
              'decoding="async" width="520" height="520"' + (it.f ? ' style="' + esc(it.f) + '"' : "") + ">") : "") + "</a>";
    var code = esc(it.c || "") + (it.c && it.m ? " · " : "") + (it.m ? '<span class="fam-n">' + esc(EG.t("%(n)s mẫu", { n: it.m })) + "</span>" : "");
    var price = it.p ? (it.v ? '<span class="from">' + esc(EG.t("Từ")) + '</span>' : "") + "<b>" + esc(it.p) + "</b>" + (it.r ? "<s>" + esc(it.r) + "</s>" : "")
                     : "<b>" + esc(EG.t("Liên hệ")) + "</b>";
    return '<article class="card">' + plate +
      '<div class="meta"><a class="nm" href="' + esc(it.u) + '">' + esc(it.n) + '</a><span class="card-code">' + code + "</span></div>" +
      '<div class="pr">' + price + "</div></article>";
  }
  var list = [], shown = 0;
  function next() {
    grid.insertAdjacentHTML("beforeend", list.slice(shown, shown + PAGE).map(card).join(""));
    shown = Math.min(list.length, shown + PAGE);
    EG.show(more, shown < list.length);
  }
  EG.$("button", more).addEventListener("click", next);
  EG.findProducts(q).then(function (found) {
    list = found;
    count.textContent = EG.t("%(n)s sản phẩm", { n: list.length });
    EG.show(empty, !list.length);
    grid.classList.add("hold");
    next();
    EG.holdImages([grid]);
  }, function () {
    count.textContent = EG.t("Chưa tải được danh sách sản phẩm. Vui lòng tải lại trang.");
  });
});

/* ── assets/js/features/cart.js ── */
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

/* ── assets/js/features/cart-page.js ── */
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

/* ── assets/js/features/forms.js ── */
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

/* ── assets/js/features/scrollers.js ── */
/* ═════ Hàng cuộn ngang ═════
   .scroller ([data-dir] ‹ ›): hàng chip danh mục con, cùng dòng sản phẩm. Nút chỉ hiện với chuột (CSS);
     ở đầu/cuối hàng thì nút bên đó bị khoá.
     Vị trí cuộn: bấm sang tab khác (hoặc Quay lại) thì trang mới giữ nguyên vị trí cuộn của hàng như trang cũ,
     chỉ cuộn thêm vừa đủ nếu tab đang chọn bị khuất; nhờ vậy khi chuyển trang chữ các tab đứng yên, chỉ viên nền
     trượt sang (assets/css/motion.css). Vào thẳng từ nơi khác thì tab đang chọn được cuộn vào giữa.
   CSS: assets/css/components/scroller.css. */
EG.feature("scrollers", function () {
  var page = function (list, dir) {
    list.scrollBy({ left: dir * list.clientWidth * 0.8, behavior: EG.behavior });
  };
  var KEY = "eg-row";
  // Hai trang có "cùng một hàng" khi hàng có cùng nhãn và cùng link đầu, link cuối (các tab anh em, các mẫu cùng dòng)
  function rowId(list) {
    var links = EG.$$("a[href]", list);
    return links.length ? (list.getAttribute("aria-label") || "") + "|" + links[0].getAttribute("href") + "|" +
                          links[links.length - 1].getAttribute("href") : "";
  }
  function cameFrom() {                      // trang vừa rời: Chrome có navigation.activation, trình duyệt khác dùng referrer
    try {
      var a = window.navigation && navigation.activation;
      var from = a && a.from ? a.from.url : document.referrer;
      return from ? new URL(from).pathname : "";
    } catch (e) { return ""; }
  }
  var saved = {};
  try { saved = JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch (e) { /* chế độ riêng tư: bỏ qua */ }
  var restore = saved.path && saved.path === cameFrom() ? saved.rows || {} : {};
  var rows = [];
  // Mép mờ theo vị trí cuộn: Chrome để CSS lo (scroller.css); Safari và trình duyệt chưa hỗ trợ thì đặt ở đây
  var cssFade = window.CSS && CSS.supports("animation-timeline", "scroll()") && !CSS.supports("font", "-apple-system-body");

  EG.$$(".scroller").forEach(function (wrap) {
    var list = EG.$(".scroller-list", wrap), btns = EG.$$(".scroller-btn", wrap);
    if (!list) return;
    var sync = function () {
      var max = list.scrollWidth - list.clientWidth;
      btns.forEach(function (b) { b.disabled = b.dataset.dir === "-1" ? list.scrollLeft < 4 : list.scrollLeft > max - 4; });
      if (cssFade) return;
      list.style.setProperty("--fade-start", Math.max(0, Math.min(fade, list.scrollLeft)) + "px");
      list.style.setProperty("--fade-end", Math.max(0, Math.min(fade, max - list.scrollLeft)) + "px");
    };
    var fade = parseFloat(getComputedStyle(list).getPropertyValue("--fade")) || 44;
    btns.forEach(function (b) { b.addEventListener("click", function () { page(list, +b.dataset.dir); }); });
    var id = rowId(list), current = EG.$(".on", list);
    rows.push({ id: id, list: list });
    if (id && typeof restore[id] === "number") {
      list.scrollLeft = restore[id];
      if (current) {                         // tab đang chọn khuất dưới mép mờ: cuộn vừa đủ, không căn giữa lại
        var pad = parseFloat(getComputedStyle(list).scrollPaddingInlineStart) || 0;
        var lb = list.getBoundingClientRect(), cb = current.getBoundingClientRect();
        if (cb.left < lb.left + pad) list.scrollLeft -= lb.left + pad - cb.left;
        else if (cb.right > lb.right - pad) list.scrollLeft += cb.right - (lb.right - pad);
      }
    } else if (current) {
      var l = list.getBoundingClientRect(), c = current.getBoundingClientRect();
      list.scrollLeft += c.left + c.width / 2 - (l.left + l.width / 2);
    }
    list.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    sync();
  });
  // Rời trang: ghi vị trí cuộn của từng hàng cho trang kế tiếp. Ghi ngay lúc bấm link (trước khi trang mới chạy),
  // lúc pageswap (Chrome, cả khi Quay lại) và lúc pagehide (mọi trình duyệt).
  function save() {
    var data = { path: location.pathname, rows: {} };
    rows.forEach(function (r) { if (r.id) data.rows[r.id] = r.list.scrollLeft; });
    try { sessionStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* bộ nhớ đầy, chế độ riêng tư */ }
  }
  if (rows.length) {
    document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("a[href]")) save(); }, true);
    window.addEventListener("pageswap", save);
    window.addEventListener("pagehide", save);
  }
});

/* ── assets/js/features/reveal.js ── */
/* ═════ Hiện dần khi cuộn tới (kiểu Framer) ═════
   1. Gắn .rv cho các khối nội dung chính (danh sách AUTO bên dưới) để không phải sửa từng template.
   2. Tiêu đề lớn được tách thành từng chữ (.w) để chữ hiện lần lượt, mờ sang rõ.
   3. Khối nằm dưới màn hình nhận .rv-pre (ẩn); cuộn tới thì gỡ .rv-pre để hiện. Hiện xong gỡ luôn .rv,
      để độ trễ so le chỉ dùng lúc hiện, không làm chậm hiệu ứng rê chuột về sau.
      Độ trễ so le (--i) tính theo nhóm khối cùng lọt vào màn hình một lúc, theo thứ tự đọc (trên xuống, trái sang),
      không theo vị trí trong cả danh sách: thẻ thứ 20 của lưới không phải chờ 1,4 giây mới hiện. Nhiều hàng cùng
      lọt vào thì so le theo đường chéo (hàng + cột).
   4. Hiệu ứng ra: khối trôi lên dưới đầu trang thì mờ đi theo thanh cuộn (.rv-exit, chỉ CSS); khối ra khỏi
      mép dưới khi cuộn lên thì ẩn lại (.rv-pre), lần sau cuộn tới lại hiện dần.
   5. Lúc mở trang: đo mọi khối trước rồi mới đổi class (không xen đọc, ghi), để trình duyệt chỉ tính bố cục một lần.
   Người dùng bật "giảm chuyển động" thì bỏ qua toàn bộ. CSS: assets/css/motion.css. */
EG.feature("reveal", function () {
  if (EG.reduce || !("IntersectionObserver" in window)) return;

  var AUTO = ".sec-head, .promise > div, .visit-head, .vrow, .perks > div, .lines .line, .summary, .fieldset, .bank, " +
             ".doc article, .doc nav, .post-head, .post-cta, .list-head, .desc .prose > *:nth-child(-n+6), .empty, .steps";
  var HEADINGS = ".h2, .sec-head h2, .list-head h1, .post-head h1";
  var STAGGER_MS = 70, SETTLE_MS = 1100, MAX_STAGGER = 5;

  EG.$$(AUTO).forEach(function (el) { el.classList.add("rv"); });

  EG.$$(HEADINGS).forEach(function (h) {
    if (h.dataset.split) return;
    h.dataset.split = "1";
    var n = 0;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (child) {
        if (child.nodeType === 1) return walk(child);
        if (child.nodeType !== 3 || !child.textContent.trim()) return;
        var frag = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach(function (part) {
          if (!part) return;
          if (/^\s+$/.test(part)) return frag.appendChild(document.createTextNode(part));
          var word = document.createElement("span");
          word.className = "w";
          word.style.setProperty("--w", n++);
          word.textContent = part;
          frag.appendChild(word);
        });
        child.parentNode.replaceChild(frag, child);
      });
    })(h);
  });

  var timers = new WeakMap();
  function settle(el) {
    var i = parseInt(getComputedStyle(el).getPropertyValue("--i"), 10) || 0;
    timers.set(el, setTimeout(function () { el.classList.remove("rv"); }, SETTLE_MS + i * STAGGER_MS));
  }
  function rearm(el) {                       // ra khỏi mép dưới: ẩn lại để lần sau cuộn tới lại hiện dần
    clearTimeout(timers.get(el));
    el.classList.add("rv", "rv-pre");
  }
  function reveal(el, i) {
    el.style.setProperty("--i", i);
    el.classList.remove("rv-pre");
    settle(el);
  }
  var observer = new IntersectionObserver(function (entries) {
    var batch = [];
    entries.forEach(function (e) {
      if (e.isIntersecting) {
        if (e.target.classList.contains("rv-pre")) batch.push(e);
      } else if (e.rootBounds && e.boundingClientRect.top >= e.rootBounds.bottom) {
        rearm(e.target);
      }
    });
    batch.sort(function (a, b) {
      var A = a.boundingClientRect, B = b.boundingClientRect;
      return Math.abs(A.top - B.top) > 8 ? A.top - B.top : A.left - B.left;
    });
    // So le theo đường chéo: hàng r, cột c chờ (r + c) nhịp. Cuộn nhanh làm nhiều hàng cùng lọt vào thì hàng nào
    // cũng chạy từ trái sang, không dồn cả hàng sau về cùng một nhịp.
    var row = -1, col = 0, rowTop = null;
    batch.forEach(function (e) {
      var top = e.boundingClientRect.top;
      if (rowTop === null || Math.abs(top - rowTop) > 8) { row++; col = 0; rowTop = top; } else col++;
      reveal(e.target, Math.min(row + col, MAX_STAGGER));
    });
  }, { rootMargin: "0px 0px -5% 0px" });

  // Đọc hết rồi mới ghi: đổi class xen giữa các lần đo bắt trình duyệt tính lại bố cục cả trang cho từng khối
  // (trang danh mục có hàng chục khối: điện thoại khựng cả trăm mili giây lúc mở trang).
  var fold = window.innerHeight * 0.95;
  EG.$$(".rv").map(function (el) {
    // Mờ khi trôi lên dưới đầu trang. Bỏ qua khối dính (tóm tắt giỏ hàng, mục lục) và khối đã có hiệu ứng riêng.
    var cs = getComputedStyle(el);
    return { el: el, exit: cs.position !== "sticky" && cs.animationName === "none", below: el.getBoundingClientRect().top > fold };
  }).forEach(function (it) {
    if (it.exit) it.el.classList.add("rv-exit");
    if (it.below) it.el.classList.add("rv-pre");
    else it.el.classList.remove("rv");
    observer.observe(it.el);
  });
});

/* ── assets/js/features/page-transition.js ── */
/* ═════ Chuyển trang: ảnh thẻ sản phẩm bay sang ảnh lớn ở trang chi tiết (và bay về khi bấm Quay lại) ═════
   Dùng View Transitions giữa các trang (@view-transition trong assets/css/motion.css). Trang chi tiết đặt tên
   "pimg" cho ảnh đầu tiên bằng CSS; ở trang danh sách, file này gắn .vt-photo cho đúng ảnh thẻ được bấm. */
EG.feature("page-transition", function () {
  var root = document.documentElement;
  var isProduct = function (path) { return path.indexOf(EG.root + "/sp/") === 0; };
  var onProductPage = !!EG.$(".g-main");

  // Một sản phẩm có thể có hai thẻ trên cùng trang (băng chuyền và lưới, "Có thể bạn cần"). Ảnh bay đi từ thẻ vừa bấm;
  // khi Quay lại thì bay về thẻ đang nằm trong màn hình, không bay về một thẻ khuất ở chỗ khác.
  var clicked = null;
  document.addEventListener("click", function (e) { clicked = e.target.closest ? e.target.closest(".card") : null; }, true);
  function inView(a) {
    var r = a.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  }
  function cardImage(path, mustSee) {
    var sel = 'a.plate[href="' + path + '"]';
    var link = clicked && EG.$(sel, clicked);
    if (!link) {
      var links = EG.$$(".card " + sel);
      link = links.filter(inView)[0] || (mustSee ? null : links[0]);
    }
    return link ? EG.$("img", link) : null;
  }
  // Trình duyệt có thể huỷ hiệu ứng giữa chừng (trang đã hiện trước khi kịp chụp, máy chậm, tab không được vẽ).
  // Khi đó các promise của viewTransition bị từ chối; gắn sẵn hàm bỏ qua để không thành lỗi trong console.
  function noop() {}
  function quiet(transition) {
    [transition.ready, transition.finished, transition.updateCallbackDone].forEach(function (p) {
      if (p) p.catch(noop);
    });
  }
  // Gắn một class cho <html> trong lúc chuyển cảnh, xong thì gỡ (trang cũ có thể được giữ lại cho nút Quay lại)
  function during(transition, cls) {
    var off = function () { root.classList.toggle(cls, false); };
    root.classList.add(cls);
    transition.finished.then(off, off);
  }
  // Ảnh thẻ được chụp vuông góc (.vt-sq), khung bay bo góc thay (motion.css); xong thì trả lại góc bo. Ảnh lớn ở trang
  // chi tiết vốn không tự bo góc (khung .g-main cắt góc), nên chụp ra đã vuông.
  // Ở trang sản phẩm, ảnh lớn của trang đang giữ tên "pimg": nó nhường tên cho ảnh thẻ (html.vt-card, motion.css).
  function tag(img, transition) {
    if (!img) return false;
    var done = function () { img.classList.toggle("vt-photo", false); img.classList.toggle("vt-sq", false); };
    img.classList.add("vt-photo", "vt-sq");
    transition.finished.then(done, done);
    if (onProductPage) during(transition, "vt-card");
    return true;
  }
  // Danh sách không kể số trang: "/danh-muc/x-trang-2" (bản tĩnh) và "/danh-muc/x?trang=2" đều là "/danh-muc/x"
  function listing(path) { return path.replace(/-trang-\d+$/, ""); }
  // Trang kia (sắp tới, hoặc vừa rời) có phải vẫn là chỗ này không: một tab khác trong cùng nhóm danh mục, trang khác
  // của cùng danh sách, cách sắp xếp khác. Hỏi được từ cả hai phía, vì các tab của một nhóm giống nhau ở mọi trang.
  function staysHere(other) {
    if (other.href === location.href) return false;
    var path = listing(other.pathname);
    if (path === listing(location.pathname) && EG.$(".grid")) return true;
    return EG.$$(".chips a.chip").some(function (a) { return listing(new URL(a.href).pathname) === path; });
  }
  // Dấu của lần chuyển cảnh trước có thể còn lại (trang lấy từ bộ nhớ đệm khi bấm Quay lại, hiệu ứng bị huỷ giữa
  // chừng): gỡ hết trước khi đánh dấu cho lần này, để không phần tử nào mang tên chuyển cảnh nhầm lúc
  function clearMarks() {
    ["vt-tab", "vt-card"].forEach(function (c) { root.classList.toggle(c, false); });
    EG.$$(".vt-photo").forEach(function (img) { img.classList.toggle("vt-photo", false); img.classList.toggle("vt-sq", false); });
  }

  // Rời trang này. Sang một trang sản phẩm thì ảnh của thẻ dẫn tới đó bay lên thành ảnh lớn.
  // Riêng ở trang sản phẩm: chỉ khi khách vừa bấm một thẻ của trang ("Có thể bạn cần"). Bấm Quay lại, Tiến tới hay
  // chọn mẫu cùng dòng thì ảnh lớn của hai trang đổi cho nhau tại chỗ.
  window.addEventListener("pageswap", function (e) {
    if (!e.viewTransition) return;
    quiet(e.viewTransition);
    clearMarks();
    if (!e.activation || !e.activation.entry) return;
    var to = new URL(e.activation.entry.url);
    // Đổi tab: thanh tab của trang này mang tên riêng để viên nền trượt sang tab mới (motion.css, .vt-tab)
    if (staysHere(to)) during(e.viewTransition, "vt-tab");
    if (!isProduct(to.pathname)) return;
    if (!onProductPage) tag(cardImage(to.pathname), e.viewTransition);
    else if (e.activation.navigationType !== "traverse" && clicked && EG.$('a.plate[href="' + to.pathname + '"]', clicked)) {
      tag(cardImage(to.pathname), e.viewTransition);
    }
  });
  // Vào trang này. Vừa rời một trang sản phẩm thì ảnh lớn của nó bay về thẻ của sản phẩm đó trên trang này.
  // Riêng ở trang sản phẩm: chỉ khi bấm Quay lại và thẻ đó đang nằm trong màn hình.
  window.addEventListener("pagereveal", function (e) {
    if (!e.viewTransition) return;
    quiet(e.viewTransition);
    clearMarks();
    var nav = window.navigation, act = nav && nav.activation;
    if (!act || !act.from) return;
    var from = new URL(act.from.url);
    var flew = false;
    if (isProduct(from.pathname)) {
      var back = act.navigationType === "traverse" && act.entry && act.entry.index < act.from.index;
      if (!onProductPage) flew = tag(cardImage(from.pathname), e.viewTransition);
      else if (back) flew = tag(cardImage(from.pathname, true), e.viewTransition);
    }
    // Đổi mẫu trong "Cùng dòng sản phẩm": vẫn là trang đó, chỉ khác mẫu. Ảnh lớn đổi tại chỗ, thông tin mờ chuyển tại
    // chỗ, không hiện lại từng dòng (html.vt-still, product.css). Class này để nguyên: gỡ ra thì hiệu ứng vào chạy lại.
    var sibling = !flew && EG.$$("a.fam").some(function (a) { return new URL(a.href).pathname === from.pathname; });
    if (sibling) root.classList.add("vt-still");
    // Vẫn ở cùng một chỗ (đổi tab trong nhóm danh mục, sang trang khác, đổi sắp xếp, đổi mẫu cùng dòng): trang chỉ mờ
    // chuyển tại chỗ, viên nền tab trượt (motion.css, .vt-tab)
    if (sibling || staysHere(from)) during(e.viewTransition, "vt-tab");
  });
});

/* ── assets/js/features/prefetch.js ── */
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

/* ── assets/js/features/glass.js ── */
/* ═════ Kính lỏng: mép kính bẻ cong ánh sáng ═════
   CSS: assets/css/components/glass.css.
   Thấu kính: gần mép, những gì nằm sau kính bị kéo vào giữa và phóng to, giữa kính vẫn trong. Độ bẻ tăng từ 0 ở
      ngay mép, lớn nhất ở giữa dải mép rồi về 0 trước khi tới giữa, không bao giờ gập lại, nên nội dung trượt vào dưới
      kính không bị che, nhân đôi hay giật: nó giãn ra khi vào rồi ổn định. Mỗi tấm kính có một bản đồ (đỏ: đẩy ngang,
      xanh lá: đẩy dọc), vẽ lại khi tấm kính đổi cỡ. Chỉ Chromium bẻ được thứ nằm sau một phần tử, và chỉ bật trên máy
      có chuột: điện thoại giữ kính mờ thường cho nhẹ máy. */
EG.feature("glass", function () {
  var panes = EG.$$(".glass");
  if (!panes.length) return;
  var fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var plain = matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more)").matches;

  // Thấu kính
  if (!fine || plain || !window.chrome || !CSS.supports("backdrop-filter", "url(#a) blur(1px)")) return;
  var K = 4;                                             // độ bẻ: mép phóng tới khoảng 4 lần; quá 5,2 sẽ gập
  var maps = new Map();
  var LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  // Bản đồ chỉ tính dọc các mép (giữa kính không dịch), mỗi cỡ một lần, rồi đổi thành ảnh ngoài luồng chính
  function lensMap(w, h, rad, band) {
    var key = w + "x" + h + "x" + rad + "x" + band;
    if (maps.has(key)) return maps.get(key);
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var g = c.getContext("2d"), img = g.createImageData(w, h), d = img.data;
    var hw = w / 2, hh = h / 2, r = Math.min(rad, hw, hh);
    new Uint32Array(d.buffer).fill(LE ? 0xff808080 : 0x808080ff);   // xám giữa: không dịch
    var e = Math.ceil(Math.max(band, r)) + 1, skip = w - e > e;
    for (var y = 0; y < h; y++) {
      var mid = skip && y >= e && y < h - e;
      for (var x = 0; x < w; x++) {
        if (mid && x === e) { x = w - e - 1; continue; }              // bỏ qua giữa hàng
        var px = x + .5 - hw, py = y + .5 - hh, qx = Math.abs(px) - (hw - r), qy = Math.abs(py) - (hh - r);
        var nx, ny, dist;                                              // hướng ra mép gần nhất, và độ sâu tính từ mép
        if (qx > 0 && qy > 0) { var l = Math.hypot(qx, qy) || 1; nx = qx / l; ny = qy / l; dist = r - l; }
        else if (qx > qy) { nx = 1; ny = 0; dist = r - qx; } else { nx = 0; ny = 1; dist = r - qy; }
        nx *= Math.sign(px) || 1; ny *= Math.sign(py) || 1;
        var u = clamp(dist / band, 0, 1), a = 16 * u * u * (1 - u) * (1 - u), o = (y * w + x) * 4;
        d[o] = 128 + nx * a * 127; d[o + 1] = 128 + ny * a * 127; d[o + 2] = 128; d[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    var p = new Promise(function (res) {
      var now = function () { res(c.toDataURL()); };
      c.toBlob(function (b) {
        if (!b) return now();
        var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = now; fr.readAsDataURL(b);
      });
    });
    if (maps.size >= 24) maps.delete(maps.keys().next().value);
    maps.set(key, p);
    return p;
  }

  var NS = "http://www.w3.org/2000/svg", defs = document.createElementNS(NS, "svg");
  defs.setAttribute("width", "0"); defs.setAttribute("height", "0"); defs.setAttribute("aria-hidden", "true");
  defs.style.position = "absolute";
  document.body.appendChild(defs);
  var fx = getComputedStyle(document.documentElement).getPropertyValue("--glass-fx").trim() || "saturate(190%) brightness(1.06)";

  panes.forEach(function (el, n) {
    var id = "eg-lens" + n, f = document.createElementNS(NS, "filter"), im = document.createElementNS(NS, "feImage");
    var dm = document.createElementNS(NS, "feDisplacementMap"), fl = document.createElementNS(NS, "feFlood");
    var mg = document.createElementNS(NS, "feMerge"), mA = document.createElementNS(NS, "feMergeNode"), mB = document.createElementNS(NS, "feMergeNode");
    f.id = id; f.setAttribute("color-interpolation-filters", "sRGB"); f.setAttribute("filterUnits", "userSpaceOnUse");
    f.setAttribute("x", "0"); f.setAttribute("y", "0");
    fl.setAttribute("flood-color", "rgb(128, 128, 128)"); fl.setAttribute("result", "still");
    im.setAttribute("x", "0"); im.setAttribute("y", "0"); im.setAttribute("result", "bend"); im.setAttribute("preserveAspectRatio", "none");
    mA.setAttribute("in", "still"); mB.setAttribute("in", "bend"); mg.setAttribute("result", "map"); mg.appendChild(mA); mg.appendChild(mB);
    dm.setAttribute("in", "SourceGraphic"); dm.setAttribute("in2", "map");
    dm.setAttribute("xChannelSelector", "R"); dm.setAttribute("yChannelSelector", "G");
    f.appendChild(fl); f.appendChild(im); f.appendChild(mg); f.appendChild(dm); defs.appendChild(f);

    var last = "", on = false;
    var blur = getComputedStyle(el).getPropertyValue("--glass-blur").trim() || "18px";
    var draw = function () {
      var w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight), key = w + "x" + h;
      if (!w || !h || key === last) return;
      last = key;
      var rad = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, band = Math.min(22, h / 2);
      f.setAttribute("width", w); f.setAttribute("height", h); im.setAttribute("width", w); im.setAttribute("height", h);
      dm.setAttribute("scale", (band * K / 8).toFixed(2));
      lensMap(w, h, rad, band).then(function (url) {
        if (last !== key) return;                       // đã đổi cỡ lần nữa trong lúc chờ
        im.setAttribute("href", url);
        if (!on) { on = true; el.style.backdropFilter = "url(#" + id + ") blur(" + blur + ") " + fx; }
      });
    };
    new ResizeObserver(draw).observe(el);
    draw();
  });
});

/* ── assets/js/features/lang.js ── */
/* ═════ Nút đổi ngôn ngữ ở đầu trang ═════
   HTML: <details id="langMenu"> trong templates/partials/header.html, tự mở đóng khi bấm vào nút.
   File này chỉ thêm: bấm ra ngoài hoặc nhấn Esc thì đóng. CSS: assets/css/components/header.css. */
EG.feature("lang", function () {
  var menu = EG.$("#langMenu");
  if (!menu) return;
  document.addEventListener("click", function (e) {
    if (menu.open && !menu.contains(e.target)) menu.open = false;
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !menu.open) return;
    menu.open = false;
    EG.$("summary", menu).focus();
  });
});

/* ── assets/js/features/tone.js ── */
/* ── Đầu trang đổi tông theo nền bên dưới ──
   Khi viên thuốc đầu trang nằm trên một phần nền đen ([data-tone="dark"]: mở đầu trang chủ, liên hệ, chân trang),
   gắn .on-dark cho #hdr: kính tối, chữ trắng (glass.css). Ra khỏi phần đen thì trở lại kính sáng. */
(function () {
  var hdr = document.getElementById("hdr");
  var dark = [].slice.call(document.querySelectorAll('[data-tone="dark"]'));
  if (!hdr || !dark.length) return;
  var queued = false;
  var check = function () {
    queued = false;
    var y = hdr.getBoundingClientRect().bottom - 26;          // giữa viên thuốc
    var on = dark.some(function (el) { var r = el.getBoundingClientRect(); return r.top <= y && r.bottom >= y; });
    hdr.classList.toggle("on-dark", on);
  };
  var queue = function () { if (!queued) { queued = true; requestAnimationFrame(check); } };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  check();
})();

/* ── assets/js/features/kitchen-wait.js ── */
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
