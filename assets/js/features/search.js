/* ═════ Gợi ý tìm kiếm ═════
   Gõ từ 2 ký tự: sau 160ms hỏi /api/goi-y, hiện tối đa vài sản phẩm và link "Xem tất cả".
   Yêu cầu cũ bị huỷ khi gõ tiếp hoặc xoá ô, nên gợi ý không bao giờ thuộc về chữ đã xoá.
   Hộp hiện ra và thu lại có hiệu ứng (EG.show). Bàn phím: ↑ ↓ chọn, Enter mở, Esc đóng. Theo mẫu combobox của WAI-ARIA (aria-expanded, aria-activedescendant).
   HTML: templates/partials/header.html (#q, #suggest). CSS: assets/css/components/header.css. */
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
  function render(d, q) {
    if (!d.items || !d.items.length) {
      say("Không có sản phẩm phù hợp.");
      return show('<p class="muted none">Không có sản phẩm phù hợp.</p>');
    }
    say(d.total + " sản phẩm phù hợp. Dùng phím mũi tên để chọn.");
    var html = d.items.map(function (it, k) {
      return '<a id="sg-' + k + '" role="option" aria-selected="false" href="' + EG.esc(it.url) + '">' +
        '<img src="' + EG.esc(it.image) + '" alt=""><span class="nm">' + EG.esc(it.name) + "</span>" +
        '<span class="pr">' + EG.esc(it.price) + "</span></a>";
    }).join("");
    if (d.total > d.items.length) {
      html += '<a id="sg-all" role="option" aria-selected="false" class="all" href="/tim-kiem?q=' + encodeURIComponent(q) + '">' +
        "Xem tất cả " + d.total + " kết quả</a>";
    }
    show(html);
  }
  function lookup(q) {
    if (request) request.abort();
    request = "AbortController" in window ? new AbortController() : null;
    fetch("/api/goi-y?q=" + encodeURIComponent(q), { signal: request && request.signal, headers: { "Accept": "application/json" } })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) { if (input.value.trim() === q) render(d, q); })
      .catch(function (err) { if (err.name !== "AbortError") hide(); });
  }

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
