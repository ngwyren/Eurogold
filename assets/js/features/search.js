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
