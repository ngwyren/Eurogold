/* ═════ Kính lỏng: vệt sáng theo con trỏ và mép kính bẻ cong ánh sáng ═════
   CSS: assets/css/components/glass.css.
   1. Vệt sáng: rê chuột trên thanh đầu trang, thanh tab danh mục thì vệt sáng trong kính đi theo con trỏ (--gx, --gy).
   2. Thấu kính: gần mép, những gì nằm sau kính bị kéo vào giữa và phóng to, giữa kính vẫn trong. Độ bẻ tăng từ 0 ở
      ngay mép, lớn nhất ở giữa dải mép rồi về 0 trước khi tới giữa, không bao giờ gập lại, nên nội dung trượt vào dưới
      kính không bị che, nhân đôi hay giật: nó giãn ra khi vào rồi ổn định. Mỗi tấm kính có một bản đồ (đỏ: đẩy ngang,
      xanh lá: đẩy dọc), vẽ lại khi tấm kính đổi cỡ. Chỉ Chromium bẻ được thứ nằm sau một phần tử, và chỉ bật trên máy
      có chuột: điện thoại giữ kính mờ thường cho nhẹ máy. */
EG.feature("glass", function () {
  var panes = EG.$$(".glass");
  if (!panes.length) return;
  var fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var plain = matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more)").matches;

  // 1. Vệt sáng theo con trỏ
  if (fine && !EG.reduce) {
    EG.$$(".hdr-in.glass, .tabbar.glass").forEach(function (el) {
      var raf = 0, x = 0, y = 0;
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect();
        x = e.clientX - r.left; y = e.clientY - r.top;
        if (!raf) raf = requestAnimationFrame(function () {
          raf = 0;
          el.style.setProperty("--gx", x + "px");
          el.style.setProperty("--gy", y + "px");
        });
      });
      el.addEventListener("pointerleave", function () {
        el.style.removeProperty("--gx");
        el.style.removeProperty("--gy");
      });
    });
  }

  // 2. Thấu kính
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
