/* FILE TỰ SINH từ assets/js. Đừng sửa file này: sửa file nguồn, tải lại trang. */

/* ── assets/js/scene.js ── */
/* ═════ Trang chủ: hình bếp vẽ nét ═════
   Dựng SVG gian bếp (tủ, bếp, lò, máy rửa bát…) và các điểm chạm dẫn tới danh mục. Chuyển động theo trạng thái,
   chỉ chạy lúc đổi trạng thái nên nhẹ máy:
   1. .drawing  lần đầu: nét vẽ chạy từ trái sang phải, mỗi nét một lần; màu nền hiện ở cuối nét.
   2. .open     JS bật tắt theo nhịp: cánh tủ mở và mờ đi, đồ bên trong nảy lên, giỏ kéo ra, giá bát hạ xuống;
                tắt thì mọi thứ về chỗ theo thứ tự ngược lại.
   3. Kể chuyện: lần lượt từng món sáng xanh kèm nhãn (.lit, .on); rê chuột hay Tab vào điểm chạm thì dừng ở món đó.
   4. Điện thoại: ảnh toàn cảnh vuốt ngang; kể chuyện đi từ trái sang phải và tự lướt tới món đang sáng.
   Ra khỏi màn hình thì dừng hết (.idle). Cảnh đứng yên với con trỏ (chủ shop không muốn khung lung lay theo chuột).
   Người dùng bật "giảm chuyển động": hiện sẵn tủ mở, không chạy gì.
   Món nào shop có bán mà đã vẽ thì phải có điểm chạm (mảng spots).
   Gói riêng js/scene.js, chỉ trang chủ nạp. HTML: #scene (templates/shop/home.html). CSS: assets/css/pages/scene.css. */
(function(){
  var svg = document.getElementById('scene'); if(!svg) return;

  var W = 1240;                                 // bề rộng viewBox, dùng để so le theo chiều ngang
  var DRAW_S = 1.3;                             // thời lượng vẽ một nét (khớp @keyframes draw trong scene.css)
  var FIRST_OPEN_MS = 700, OPEN_MS = 8000, CLOSED_MS = 3200, STORY_MS = 2600;

  /* ── Bút vẽ ── */
  var R = function(x,y,w,h,c,r){ return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"'+(r?' rx="'+r+'"':'')+(c?' class="'+c+'"':'')+'/>'; };
  var L = function(x1,y1,x2,y2,c){ return '<path d="M'+x1+' '+y1+'L'+x2+' '+y2+'"'+(c?' class="'+c+'"':'')+'/>'; };
  var P = function(d,c,extra){ return '<path d="'+d+'"'+(c?' class="'+c+'"':'')+(extra||'')+'/>'; };
  var s = '', fx = '', doors = '', d = 0;
  // Cánh tủ: bản lề ở phía đối diện tay nắm (tay nắm đứng tại hx, từ hy xuống 26)
  var hinged = function(x,y,w,h,hx,hy){
    var kind = hx > x + w/2 ? 'hl' : 'hr';
    doors += '<g class="door '+kind+'" style="--d:'+(d++)+'">' + R(x,y,w,h,'pn') + L(hx,hy,hx,hy+26) + '</g>';
  };
  // Mặt ngăn kéo hoặc khoang kéo: tay nắm ngang ở giữa, phía trên
  var front = function(x,y,w,h,hy){
    var half = Math.min(20, Math.round(w * .15)), cx = x + w/2;
    doors += '<g class="door dr" style="--d:'+(d++)+'">' + R(x,y,w,h,'pn') + L(cx-half,hy,cx+half,hy) + '</g>';
  };
  // Giỏ kéo: khung và hai nan đi cùng nhau trong một nhóm
  var basket = function(x,y,w,h){
    h = h || 26;
    return '<g class="bkt">' + R(x,y,w,h,'bk',3) + L(x,y+Math.round(h*.35),x+w,y+Math.round(h*.35),'w') + L(x,y+Math.round(h*.68),x+w,y+Math.round(h*.68),'w') + '</g>';
  };
  var pot = function(x,y,w){ return R(x,y-28,w,32,'i',4) + L(x-4,y-28,x+w+4,y-28,'i') + R(x+w/2-5,y-33,10,5,'i',2); };

  /* ── Tủ đồ khô 5 tầng (sát dãy tủ bếp, chung cạnh x=210) ── */
  s += R(80,30,130,480);
  for(var k=0;k<5;k++){
    var y = 58 + k*90;
    [[103,34],[125,24],[145,38],[169,28]].forEach(function(j,idx){
      var hh = j[1] - ((k*2+idx)%3)*5; s += R(j[0], y+32-hh, 16, hh, 'i', 3);
    });
    s += basket(90, y+28, 110, 32);
  }
  hinged(80,30,130,480,196,256);

  /* ── Tủ trên có giá bát nâng hạ ── */
  s += R(210,30,280,180);
  var lift = R(222,42,256,158,'fr',4) + L(222,118,478,118,'i');
  for(var i=0;i<6;i++){ var bx = 238+i*40; lift += P('M'+bx+' 101h34a17 17 0 0 1-34 0z','i'); }
  for(i=0;i<15;i++){ lift += R(238+i*12,144,5,54,'i',2.5); }
  lift += R(426,172,20,26,'i',3) + R(452,172,20,26,'i',3);
  s += '<g class="lift">'+lift+'</g>';
  hinged(210,30,140,180,338,172); hinged(350,30,140,180,362,172);

  /* ── Máy hút mùi ── */
  s += R(602,30,56,110) + P('M540 140h180l18 34H522z');

  /* ── Tủ trên bên phải: giá gia vị nâng hạ, hai tầng hũ lọ ──
     Hạ ít hơn giá bát (.short) để đáy giá không chạm vòi rửa bên dưới (đỉnh vòi y=279). */
  s += R(770,30,280,180);
  var spice = R(782,42,256,158,'fr',4) + L(782,120,1038,120,'i');
  [796,816,836,856].forEach(function(x){ spice += R(x,84,14,34,'i',2); });
  [[896,72,46],[936,80,38],[976,66,52]].forEach(function(j){ spice += R(j[0],j[1],26,j[2],'i',5); });
  [[796,46],[836,36],[876,52],[916,34],[956,44],[996,38]].forEach(function(j){ spice += R(j[0],198-j[1],28,j[1],'i',5); });
  s += '<g class="lift short">'+spice+'</g>';
  hinged(770,30,140,180,898,172); hinged(910,30,140,180,922,172);
  s += R(1050,30,110,180) + L(1050,120,1160,120,'w');
  [[1064,40],[1092,48],[1120,34]].forEach(function(j){ s += R(j[0],118-j[1],20,j[1],'i',4) + R(j[0],208-j[1]-2,20,j[1]+2,'i',4); });
  hinged(1050,30,110,180,1062,172);

  /* ── Mặt bàn, bếp từ, nồi, vòi rửa ── */
  s += R(210,330,958,10);
  s += R(566,325,128,5) + R(598,293,64,32,'',5) + '<g class="lid">' + L(592,293,668,293) + R(624,287,12,6,'',2) + '</g>';
  s += P('M930 330v-34a17 17 0 0 1 34 0v6') + R(922,324,16,6,'',2);
  fx += '<ellipse class="flame" cx="630" cy="324" rx="46" ry="6" fill="url(#sc-flame)"/>';
  [614,630,646].forEach(function(x,idx){ fx += P('M'+x+' 276q-7-9 0-18t0-18','steam',' style="--d:'+idx+'"'); });
  fx += '<circle class="drop" cx="964" cy="306" r="2.2"/>';

  /* ── Tủ dưới 1: hai ngăn kéo xoong nồi ── */
  s += R(210,340,240,170);
  s += pot(236,392,60) + pot(330,392,74) + basket(220,392,220);
  s += pot(250,470,74) + pot(356,470,56) + basket(220,470,220);
  front(210,340,240,85,356); front(210,425,240,85,441);

  /* ── Tủ dưới 2: khoang kéo gia vị, chai lọ ── */
  s += R(450,340,80,170);
  [416,498].forEach(function(y){
    [[460,44],[482,36],[504,48]].forEach(function(j){ s += R(j[0],y-j[1],14,j[1],'i',3) + R(j[0]+4,y-j[1]-9,6,9,'i',1.5); });
    s += L(454,y,526,y,'w') + L(454,y-14,526,y-14,'w');
  });
  front(450,340,80,170,356);

  /* ── Lò nướng ── */
  s += R(530,340,200,170) + R(548,392,164,96,'oven',8) + L(560,374,700,374);
  [578,606,654,682].forEach(function(x){ s += '<circle cx="'+x+'" cy="356" r="5" class="i"/>'; });
  fx += L(566,440,694,440,'rack') + L(566,466,694,466,'rack');

  /* ── Khoang kéo dao thớt ── */
  s += R(730,340,80,170) + R(742,372,12,126,'i',3);
  [[766,380],[780,392],[794,404]].forEach(function(j){
    var x=j[0], t=j[1], bl=498-t-40;
    s += R(x-3,t,6,30,'i',3) + P('M'+(x-3)+' '+(t+30)+'v'+bl+'l3 10l3-10v-'+bl,'i');
  });
  s += L(734,498,806,498,'w') + L(734,440,806,440,'w');
  front(730,340,80,170,356);

  /* ── Máy rửa bát âm tủ dưới chậu (nửa trái): dải điều khiển, màn hình, tay nắm ngang ── */
  s += R(810,340,120,170);
  s += R(816,344,108,160,'dw',3) + L(816,362,924,362) + R(890,348,26,9,'i',2);
  [826,838,850].forEach(function(x){ s += '<circle cx="'+x+'" cy="352.5" r="2.4" class="i"/>'; });
  s += L(834,376,906,376) + L(834,379,906,379);
  fx += '<circle class="dw-led" cx="870" cy="500" r="2"/>';

  /* ── Tủ dưới chậu (nửa phải): giá chai lọ tẩy rửa hai tầng ──
     Tầng trên: bình xịt, chai nước rửa, can có quai. Tầng dưới: ba chai thấp dần, miếng rửa bát. */
  s += R(930,340,120,170);
  s += R(946,362,18,30,'i',4) + R(951,356,8,6,'i',1.5) + R(947,349,16,7,'i',2) + L(963,352,969,352,'i');
  s += R(974,356,16,36,'i',5) + R(978,349,8,7,'i',1.5);
  s += R(998,362,30,30,'i',6) + R(1003,355,9,7,'i',1.5) + P('M1016 362v-5h6a5 5 0 0 1 5 5','i');
  s += basket(938,392,104);
  [[946,36,14],[966,32,16],[988,26,14]].forEach(function(j){
    s += R(j[0],470-j[1],j[2],j[1],'i',4) + R(j[0]+j[2]/2-4,463-j[1],8,7,'i',1.5);
  });
  s += R(1010,456,26,14,'i',3) + L(1010,462,1036,462,'i');
  s += basket(938,470,104);
  hinged(930,340,120,170,942,352);

  /* ── Khoang kéo thùng rác ── */
  s += R(1050,340,110,170) + R(1060,404,40,96,'i',5) + R(1057,398,46,5,'tlid',2) + R(1110,404,40,96,'i',5) + R(1107,398,46,5,'tlid',2);
  front(1050,340,110,170,356);

  /* ── Chân tủ và sàn ── */
  s += R(88,510,114,12) + R(222,510,926,12) + L(30,522,1210,522,'w');

  /* ── Lớp nền: ánh đèn LED dưới tủ trên (trong bề rộng tủ), mặt bàn, bóng sàn ── */
  var defs = '<defs>'
    + '<linearGradient id="sc-led" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf70" stop-opacity=".22"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></linearGradient>'
    + '<radialGradient id="sc-floor" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#15171c" stop-opacity=".09"/><stop offset="1" stop-color="#15171c" stop-opacity="0"/></radialGradient>'
    + '<radialGradient id="sc-flame" cx=".5" cy=".5" r=".5"><stop offset="0" class="fl0"/><stop offset="1" class="fl1"/></radialGradient>'
    + '</defs>';
  var bg = '<g class="bg">'
    + '<ellipse cx="624" cy="524" rx="600" ry="16" fill="url(#sc-floor)"/>'
    + P('M214 212h272l8 72H206z','led',' fill="url(#sc-led)"')
    + P('M774 212h382l8 72H766z','led',' fill="url(#sc-led)"')
    + '<rect x="210" y="330" width="958" height="10" fill="#e9eaee"/>'
    + '</g>';
  var leds = L(214,211,486,211,'ledl') + L(774,211,1156,211,'ledl');

  /* ── Điểm chạm: [x, y, nhãn, danh mục, khung vùng của món (x, y, rộng, cao)] ──
     Khung vùng tính theo vị trí khi tủ đóng (giá nâng hạ đo ở chỗ chưa hạ). Hai tủ trên cao 178 chứ không 180:
     dải đèn ngay dưới (y=211) thuộc điểm Đèn led tủ, không sáng theo giá bát hay giá gia vị. */
  var spots = [
    [145,150,'Tủ đồ khô','tu-do-kho-tu-do-kho-eurogold',[80,30,130,480]],
    [350,150,'Giá bát nâng hạ','gia-bat-dia-nang-ha',[210,30,280,178]],
    [910,96,'Giá gia vị nâng hạ','gia-nang-ha-gia-vi',[770,30,280,178]],
    [1105,240,'Đèn led tủ','den-led-tu',[206,206,958,10]],
    [330,432,'Giá để xoong nồi','gia-de-xoong-noi',[210,340,240,170]],
    [490,432,'Giá gia vị, chai lọ','gia-gia-vi-chai-lo',[450,340,80,170]],
    [770,432,'Giá dao thớt','gia-dao-thot',[730,340,80,170]],
    [1105,452,'Thùng rác','thung-rac',[1050,340,110,170]],
    [630,96,'Máy hút mùi','hut-mui',[522,30,216,144]],
    [686,318,'Bếp từ','bep-tu',[556,270,148,62]],
    [630,440,'Lò nướng','lo-nuong',[530,340,200,170]],
    [947,312,'Chậu và vòi rửa','chau-voi',[908,274,66,58]],
    [870,440,'Máy rửa bát','may-rua-bat',[810,340,120,170]],
    [990,432,'Giá chai lọ tẩy rửa','gia-dao-thot-chai-lo-gia-vi-gia-dung-chai-lo-tay-rua',[930,340,120,170]]
  ];
  var base = document.documentElement.getAttribute('data-base') || '';   // bản xem thử tĩnh nằm trong thư mục con
  var hs = '<g class="spots">';
  spots.forEach(function(p,n){
    var z = p[4];
    hs += '<a class="hs" href="'+base+'/danh-muc/'+p[3]+'" data-i="'+n+'">'
      + '<rect class="hs-zone" x="'+z[0]+'" y="'+z[1]+'" width="'+z[2]+'" height="'+z[3]+'"/>'   // chỉ bấm được trên màn cảm ứng
      + '<circle class="hs-hit" cx="'+p[0]+'" cy="'+p[1]+'" r="30"/>'
      + '<circle class="hs-ring" cx="'+p[0]+'" cy="'+p[1]+'" r="13"/>'
      + '<circle class="hs-dot" cx="'+p[0]+'" cy="'+p[1]+'" r="6"/>'
      + '<g class="hs-tag"><rect y="'+(p[1]-50)+'" height="30" rx="6"/><text x="'+p[0]+'" y="'+(p[1]-30)+'" text-anchor="middle">'+p[2]+'</text></g>'
      + '<title>'+p[2]+'</title></a>';
  });
  hs += '</g>';

  svg.innerHTML = defs + bg + leds + '<g class="art" aria-hidden="true">' + s + '</g>' + doors + '<g class="fxl" aria-hidden="true">' + fx + '</g>' + hs;

  // Ô nhãn rộng theo chữ; --k = bề rộng viewBox chia bề rộng đang hiện, để bù độ dày nét lúc vẽ (scene.css).
  // Đo lại khi font tải xong và mỗi khi hình đổi cỡ: Safari có khi chạy tệp này trước khi CSS nạp xong (hình lúc đó
  // chưa đúng cỡ, nhãn chưa đúng cỡ chữ), rồi xoay máy, đổi cỡ cửa sổ, qua lại mốc 720px.
  var measure = function(){
    [].forEach.call(svg.querySelectorAll('.hs'), function(a){
      var t = a.querySelector('text'), r = a.querySelector('.hs-tag rect');
      var w = t.getComputedTextLength() + 24, cx = +t.getAttribute('x');
      r.setAttribute('x', cx - w/2); r.setAttribute('width', w);
    });
  };
  var fit = function(){ measure(); svg.style.setProperty('--k', (W / (svg.clientWidth || W)).toFixed(3)); };
  fit();
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  if('ResizeObserver' in window) new ResizeObserver(fit).observe(svg); else addEventListener('resize', fit);
  var narrow = matchMedia('(max-width: 720px)');
  var box = function(el){ try { return el.getBBox(); } catch(e){ return null; } };
  // Đồ vật nảy, giỏ kéo ra, nắp thùng rác bật lần lượt từ trái sang phải (--s)
  [].forEach.call(svg.querySelectorAll('.art .i, .art .bkt, .art .tlid'), function(el){
    var b = box(el); if(b) el.style.setProperty('--s', ((b.x / W) * 0.9).toFixed(2) + 's');
  });

  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var visible = true, started = false;
  var still = function(){ return !visible; };   // đang đứng yên: khuất màn hình

  /* ── 2. Nhịp mở / đóng tủ ── */
  var isOpen = false, cycleT = null;
  var schedule = function(ms){
    clearTimeout(cycleT); cycleT = null;
    if(!started || still()) return;
    cycleT = setTimeout(function(){
      isOpen = !isOpen; svg.classList.toggle('open', isOpen);
      schedule(isOpen ? OPEN_MS : CLOSED_MS);
    }, ms);
  };

  /* ── 3. Món đang chọn: nét vẽ sáng xanh và hiện nhãn ──
     Gán từng nét vẽ vào món chứa trọn nó (theo khung vùng của điểm chạm); tính một lần khi cần. */
  var list = svg.querySelectorAll('.hs'), members = null, lit = [], cur = -1, hold = false, storyT = null;
  var collect = function(){
    members = spots.map(function(){ return []; });
    [].forEach.call(svg.querySelectorAll('.art > *, .door, .ledl'), function(el){
      var b = box(el); if(!b) return;
      spots.forEach(function(p, n){
        var z = p[4], t = 2;
        if(b.x >= z[0]-t && b.y >= z[1]-t && b.x + b.width <= z[0]+z[2]+t && b.y + b.height <= z[1]+z[3]+t) members[n].push(el);
      });
    });
  };
  var select = function(n){
    if(n >= 0 && !members) collect();
    cur = n;
    [].forEach.call(list, function(a, m){ a.classList.toggle('on', m === n); });
    lit.forEach(function(el){ el.classList.remove('lit'); });
    lit = n >= 0 ? members[n] : [];
    lit.forEach(function(el){ el.classList.add('lit'); });
  };
  var running = function(){ return started && !still() && !reduce; };

  /* ── 4. Điện thoại (≤720px): hình là ảnh toàn cảnh vuốt ngang (.stage-clip cuộn ngang, xem scene.css).
     Kể chuyện đi lần lượt từ trái sang phải và tự lướt tới món đang sáng. Khách vừa chạm hay vuốt hình thì
     để yên PAN_REST_MS rồi mới lướt tiếp. ── */
  var clip = svg.parentNode, touchedAt = 0, PAN_REST_MS = 6000;
  ['touchstart', 'pointerdown', 'wheel'].forEach(function(t){
    clip.addEventListener(t, function(){ touchedAt = Date.now(); }, { passive: true });
  });
  var order = spots.map(function(p, n){ return n; });
  var byX = order.slice().sort(function(a, b){ return spots[a][0] - spots[b][0] || spots[a][1] - spots[b][1]; });
  var seq = function(){ return narrow.matches ? byX : order; };
  var pan = function(n){
    var room = clip.scrollWidth - clip.clientWidth;
    if(!narrow.matches || room <= 0 || Date.now() - touchedAt < PAN_REST_MS) return;
    var k = (svg.clientWidth || W) / W;
    var left = Math.max(0, Math.min(room, spots[n][0] * k - clip.clientWidth / 2));
    if(Math.abs(left - clip.scrollLeft) > 2) clip.scrollTo({ left: left, behavior: 'smooth' });
  };
  var next = function(){
    var q = seq(), n = q[(q.indexOf(cur) + 1) % q.length];
    select(n); pan(n);
  };

  var story = function(){
    clearInterval(storyT); storyT = null;
    if(running()) storyT = setInterval(function(){ if(!hold) next(); }, STORY_MS);
  };
  [].forEach.call(list, function(a, n){
    var on = function(){ hold = true; select(n); story(); };
    var off = function(){ hold = false; if(running()) story(); else select(-1); };   // đang kể thì để món này thêm một nhịp
    // Chỉ chuột mới "rê vào". Chạm trên điện thoại thì mở danh mục luôn: nếu lúc chạm mà nhãn hiện ra, iPhone coi
    // lần chạm đầu là rê chuột và không mở link.
    var mouse = function(fn){ return function(e){ if(e.pointerType === 'mouse') fn(); }; };
    if(window.PointerEvent){ a.addEventListener('pointerenter', mouse(on)); a.addEventListener('pointerleave', mouse(off)); }
    else { a.addEventListener('mouseenter', on); a.addEventListener('mouseleave', off); }
    a.addEventListener('focus', on); a.addEventListener('blur', off);
  });

  // Ra khỏi màn hình: dừng mọi chuyển động (đỡ vẽ lại liên tục khi đang xem phần dưới trang)
  var apply = function(){
    svg.classList.toggle('idle', still());
    schedule(isOpen ? OPEN_MS : CLOSED_MS); story();
  };
  if('IntersectionObserver' in window){
    new IntersectionObserver(function(es){
      visible = es[es.length - 1].isIntersecting;   // mục mới nhất: một lần gọi có thể gộp cả "ra" lẫn "vào"
      apply();
    }).observe(svg);
  }
  // Quay lại trang bằng nút Back (trang lấy từ bộ nhớ đệm): bỏ món đang giữ do lần chạm trước
  addEventListener('pageshow', function(e){ if(e.persisted){ hold = false; story(); } });

  if(reduce){ svg.classList.add('open'); return; }

  /* ── 1. Vẽ nét lần đầu, từ trái sang phải ── */
  var last = 0;
  [].forEach.call(svg.querySelectorAll('.art *, .door *'), function(el){
    if(el.tagName === 'g') return;
    var b = box(el); if(!b) return;
    var t = 0.35 + (b.x / W) * 1.1 + Math.random() * 0.15;
    last = Math.max(last, t);
    el.setAttribute('pathLength', '1');
    el.style.setProperty('--t', t.toFixed(2) + 's');
  });
  svg.classList.add('drawing');
  // Bỏ .drawing khi nét cuối cùng đã vẽ xong, rồi mới bắt đầu nhịp mở tủ và kể chuyện
  setTimeout(function(){
    svg.classList.remove('drawing');
    started = true;
    schedule(FIRST_OPEN_MS);
    setTimeout(function(){ if(!hold && cur < 0) next(); story(); }, FIRST_OPEN_MS + 1200);
  }, (last + DRAW_S) * 1000 + 50);
})();
