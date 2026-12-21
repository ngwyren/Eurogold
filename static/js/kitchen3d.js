/* FILE TỰ SINH từ assets/js. Đừng sửa file này: sửa file nguồn, tải lại trang. */

/* ── assets/js/kitchen3d.js ── */
/* ═════ Gian bếp 3D ở đầu trang chủ (Three.js, static/vendor/three) ═════
   Danh sách món (templates/shop/home.html, .k3-zones) là nguồn dữ liệu: mỗi <a data-k> là một món, kèm link danh mục,
   tên, số sản phẩm và ảnh sản phẩm. Không có WebGL: danh sách đó hiện thành lưới ô danh mục, không mất gì.
   Có WebGL: danh sách ẩn khỏi mắt nhưng vẫn Tab tới được; Tab vào món nào thì món đó mở trong bếp.

   Rê chuột (hoặc chạm lần đầu trên điện thoại) vào một món: món đó mở (ngăn kéo kéo ra, cánh tủ mở, bếp đỏ lửa…),
   viền xanh hiện quanh, thẻ ảnh sản phẩm bay ra trước món, nhãn tên hiện cạnh thẻ. Bấm (chạm lần hai) thì sang danh mục.
   Kéo ngang để xoay gian bếp một chút; thả ra thì tự về. Chỉ vẽ lại khi có gì đang chuyển động, và dừng hẳn khi bếp
   ra khỏi màn hình. Đơn vị: mét. Tường sau ở z = 0, mặt tủ dưới ở z = 0.6.

   Phụ kiện trong tủ dựng theo hình sản phẩm thật của Eurogold (21/12): rổ inox nan có khay hứng, giá nâng hạ hai tầng,
   tủ kho năm tầng khay, giá chai lọ dưới chậu, thùng rác đôi; trong rổ có nồi, lọ, chai, bát đĩa. Xem "Dựng đồ đạc".

   Đồ họa: vân đá, gỗ, bê tông vẽ bằng canvas (không tải ảnh). Quầng sáng của led, bếp, đèn hút mùi là các tấm
   mờ cộng sáng (halo), không dùng hậu kỳ: đã thử EffectComposer + bloom, nét mảnh bị răng cưa vì mất MSAA của khung vẽ,
   quầng led (mảnh hơn một điểm ảnh) lúc có lúc không, và mỗi khung hình nặng hơn.

   Nâng đồ họa (21/12): (1) phòng chụp tự dựng làm môi trường phản chiếu (xem "Phòng chụp"), mặt tủ, kính, thép soi
   thấy các tấm đèn mềm; (2) sàn bóng soi hình gian bếp, tan dần vào nền đen (xem "Sàn bóng"); (3) lúc bếp đứng yên thì
   vẽ lại một khung hình nét hơn, lúc đang chuyển động thì giữ độ nét thấp cho mượt (xem ratioFor). */
import * as THREE from '../vendor/three/three.module.js';
import { RoundedBoxGeometry } from '../vendor/three/addons/RoundedBoxGeometry.js';

const root = document.querySelector('[data-kitchen]');
// Dựng cảnh (vài trăm ms trên điện thoại) sau khi trang đã vẽ xong lần đầu: tiêu đề và đầu trang hiện ngay, không chờ
if (root) requestAnimationFrame(() => setTimeout(() => start(root), 0));

function start(root) {
  const canvas = root.querySelector('.k3-canvas');
  const tip = root.querySelector('.k3-tip');
  const links = [...root.querySelectorAll('.k3-zones a[data-k]')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;
  // ?render: chụp hình món cho trang danh mục (static/kitchen): không viền sáng quanh món, không tự giới thiệu
  const still = /[?&]render\b/.test(location.search);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    root.classList.add('k3-off');             // không có WebGL: hiện lưới ô danh mục (kitchen.css)
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;      // đèn đứng yên: chỉ tính lại bóng khi có món đang mở / đóng
  renderer.shadowMap.needsUpdate = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;          // 0.187: PCF có bán kính làm mềm (PCFSoft đã bỏ)
  const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  /* ── Vân vật liệu vẽ bằng canvas, có hạt giống cố định để lần nào cũng giống nhau ── */
  let seed = 7;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const paint = (w, h, draw, { repeat = [1, 1], color = true } = {}) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
    t.anisotropy = ANISO;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  // Hạt mịn: mỗi điểm ảnh lệch quanh một độ xám (bê tông, thạch cao, độ nhám)
  const grain = (base, spread, blotch = 0) => (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = base + (rnd() - 0.5) * spread;
      img.data.set([v, v, v, 255], i * 4);
    }
    g.putImageData(img, 0, 0);
    for (let i = 0; i < blotch; i++) {                      // mảng loang to, rất nhạt
      const x = rnd() * w, y = rnd() * h, r = 30 + rnd() * 120, grd = g.createRadialGradient(x, y, 0, x, y, r);
      const a = rnd() < 0.5 ? '0,0,0' : '255,255,255';
      grd.addColorStop(0, `rgba(${a},${0.02 + rnd() * 0.03})`); grd.addColorStop(1, `rgba(${a},0)`);
      g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  };
  // Đá trắng vân xám: nền ngà, vài đường vân mềm (mờ) và vài vân mảnh sắc
  const marble = (g, w, h) => {
    g.fillStyle = '#f2f1ed'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      const x = rnd() * w, y = rnd() * h, r = 40 + rnd() * 160, grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, `rgba(205,204,200,${0.12 + rnd() * 0.12})`); grd.addColorStop(1, 'rgba(205,204,200,0)');
      g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const vein = (alpha, width, blur) => {
      g.save(); g.filter = `blur(${blur}px)`;
      g.strokeStyle = `rgba(118,118,124,${alpha})`; g.lineWidth = width; g.lineCap = 'round';
      let x = -50, y = rnd() * h, a = (rnd() - 0.5) * 0.9;
      g.beginPath(); g.moveTo(x, y);
      while (x < w + 50) { a += (rnd() - 0.5) * 0.35; a = Math.max(-0.8, Math.min(0.8, a)); x += 14; y += Math.sin(a) * 14; g.lineTo(x, y); }
      g.stroke(); g.restore();
    };
    for (let i = 0; i < 7; i++) vein(0.16 + rnd() * 0.12, 4 + rnd() * 8, 6);
    for (let i = 0; i < 9; i++) vein(0.28 + rnd() * 0.25, 0.8 + rnd() * 1.2, 0.4);
  };
  // Gỗ: thớ dọc lượn nhẹ trên nền nâu ấm
  const wood = (g, w, h) => {
    g.fillStyle = '#9b6b43'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x0 = rnd() * w, amp = 2 + rnd() * 6, f = 0.004 + rnd() * 0.01, ph = rnd() * 6;
      g.strokeStyle = rnd() < 0.6 ? `rgba(70,40,20,${0.12 + rnd() * 0.2})` : `rgba(200,150,105,${0.1 + rnd() * 0.15})`;
      g.lineWidth = 0.6 + rnd() * 2.2;
      g.beginPath();
      for (let y = 0; y <= h; y += 6) g.lineTo(x0 + Math.sin(y * f + ph) * amp, y);
      g.stroke();
    }
  };

  const scene = new THREE.Scene();
  const NIGHT = new THREE.Color('#0b0b0c');
  scene.background = NIGHT;
  scene.fog = new THREE.Fog(NIGHT, 9, 17);
  /* ── Phòng chụp: môi trường phản chiếu tự dựng (trước đây là căn phòng mẫu của three, sáng đều nên mặt tủ xám phẳng).
     Phòng tối, vài tấm đèn mềm đặt theo chỗ từng bề mặt soi tới:
     · mặt tủ đứng soi vùng ngang tầm mắt phía sau người xem: một tấm lớn lệch trái, nên tủ sáng dần từ trái sang phải;
     · mặt đá và kính bếp nằm ngang soi vùng thấp phía sau tường: một dải ấm, cho mặt đá có vệt bóng;
     · ấm, vòi, nồi (mặt cong) soi cả phòng: hai dải đứng hai bên và một tấm trên trần cho vệt sáng dọc thân. ── */
  const studio = () => {
    const room = new THREE.Scene();
    room.add(new THREE.Mesh(new THREE.BoxGeometry(40, 40, 40), new THREE.MeshBasicMaterial({ color: '#17181b', side: THREE.BackSide })));
    const soft = paint(128, 128, (g, w, h) => {              // tấm đèn: sáng ở giữa, tan dần ra mép
      const img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const u = Math.abs((x + 0.5) / w * 2 - 1), v = Math.abs((y + 0.5) / h * 2 - 1);
        const e = t => { const k = Math.min(1, (1 - t) / 0.45); return k * k * (3 - 2 * k); };
        const a = Math.round(255 * e(u) * e(v));
        img.data.set([a, a, a, 255], (y * w + x) * 4);
      }
      g.putImageData(img, 0, 0);
    });
    const panel = (w, h, x, y, z, power, tint = '#ffffff') => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
        map: soft, color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
      m.position.set(x, y, z);
      m.lookAt(0, 1, 0.3);
      room.add(m);
    };
    panel(18, 10, -7, 2.5, 14, 5.5);                 // sau người xem, lệch trái: mặt tủ
    panel(10, 7, 9, 1.5, 12, 2.2);                  // sau người xem, bên phải, yếu: đầu phải không tối hẳn
    panel(20, 5, 0, 4.5, -13, 1.5, '#ffe9cf');       // sau tường, thấp, ấm: mặt đá, kính bếp
    panel(2.5, 11, -11, 4, 3, 7);                    // dải đứng bên trái
    panel(2, 9, 11, 4, 5, 4);                        // dải đứng bên phải
    panel(10, 10, 0, 13, 3, 3.2);                    // trần
    const tex = pmrem.fromScene(room, 0.02).texture;
    soft.dispose();
    return tex;
  };
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = studio();
  scene.environmentIntensity = 0.8;

  /* ── Vật liệu: tủ đen mờ, mặt đá trắng vân xám, thép xước, kính đen ── */
  const marbleTex = paint(2048, 340, marble);
  const splashTex = paint(2048, 300, marble);
  const frontRough = paint(256, 256, grain(118, 16), { color: false });
  const woodTex = paint(256, 512, wood);
  const M = {
    front: new THREE.MeshPhysicalMaterial({ color: '#1c1d21', roughness: 1, roughnessMap: frontRough, metalness: 0.06, clearcoat: 0.4, clearcoatRoughness: 0.42 }),
    body: new THREE.MeshStandardMaterial({ color: '#0f1012', roughness: 0.8 }),
    inner: new THREE.MeshStandardMaterial({ color: '#2a2c31', roughness: 0.7 }),
    stone: new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: marbleTex, roughness: 0.24, clearcoat: 0.5, clearcoatRoughness: 0.18 }),
    splash: new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: splashTex, roughness: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.25 }),
    wood: new THREE.MeshStandardMaterial({ color: '#ffffff', map: woodTex, roughness: 0.6 }),
    leaf: new THREE.MeshStandardMaterial({ color: '#2f5a3a', roughness: 0.7 }),
    pot: new THREE.MeshStandardMaterial({ color: '#e9e7e2', roughness: 0.55 }),
    steel: new THREE.MeshStandardMaterial({ color: '#d3d6dc', roughness: 0.26, metalness: 1 }),
    steelDark: new THREE.MeshStandardMaterial({ color: '#9ea3ab', roughness: 0.38, metalness: 1 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#050506', roughness: 0.06, metalness: 0.1, clearcoat: 1 }),
    led: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.4, 3.4) }),          // sáng hơn 1: tone map ra gần trắng như đèn thật
    ledBlue: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),      // led trắng (20/12: bỏ led xanh)
    china: new THREE.MeshStandardMaterial({ color: '#f4f3ef', roughness: 0.35, side: THREE.DoubleSide }),          // bát đĩa tiện tròn: thấy cả mặt trong
    gloss: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.25, clearcoat: 0.7, clearcoatRoughness: 0.12, side: THREE.DoubleSide }),   // lọ, chai: màu ghi ở đỉnh
    matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),                                  // hộp giấy, khay nhựa, thùng rác
    ware: new THREE.MeshStandardMaterial({ color: '#e6e8ec', roughness: 0.3, metalness: 1, envMapIntensity: 1.8, side: THREE.DoubleSide }),   // nồi, chảo, nắp
  };

  const rbox = (w, h, d, mat, r = 0.006) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)), mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const at = (obj, x, y, z) => { obj.position.set(x, y, z); return obj; };

  /* ── Dựng đồ đạc (21/12: chủ shop muốn phụ kiện trong tủ giống đồ thật) ──
     Mỗi món nhỏ (nan rổ, lọ, chai, đĩa…) là một "part": hình mẫu + vị trí + tỉ lệ + màu. merged() gộp mọi part cùng
     vật liệu thành một lưới, màu từng part ghi vào đỉnh: cả một tầng rổ đầy lọ chỉ tốn vài lần vẽ. */
  const HALF = Math.PI / 2;
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  const part = (geo, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, order = 'XYZ', s = 1, c = '#ffffff' } = {}) => ({ geo, x, y, z, rx, ry, rz, order, s, c });
  const merged = (parts, mat) => {
    let n = 0;
    const list = parts.map(p => {
      const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
      const sc = Array.isArray(p.s) ? p.s : [p.s, p.s, p.s];
      g.applyMatrix4(_m4.compose(_p.set(p.x, p.y, p.z), _q.setFromEuler(_e.set(p.rx, p.ry, p.rz, p.order)), _s.set(sc[0], sc[1], sc[2])));
      n += g.attributes.position.count;
      return [g, p.c];
    });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0;
    for (const [g, c] of list) {
      const k = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      _c.set(c);
      for (let i = 0; i < k; i++) { col[(o + i) * 3] = _c.r; col[(o + i) * 3 + 1] = _c.g; col[(o + i) * 3 + 2] = _c.b; }
      o += k;
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const flat = g => { const f = g.toNonIndexed(); f.computeVertexNormals(); return f; };
  // Hình mẫu, đáy nằm ở y = 0. Kích thước gốc ghi ở từng dòng; part() co giãn về cỡ cần dùng.
  const G = {
    box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),                                                    // 1 × 1 × 1
    jar: lathe([[0, 0], [0.028, 0], [0.03, 0.004], [0.03, 0.08], [0.025, 0.092], [0.025, 0.1], [0, 0.1]], 16),   // lọ: r 0.03, cao 0.1
    lid: new THREE.CylinderGeometry(0.027, 0.027, 0.016, 16).translate(0, 0.008, 0),
    bottle: lathe([[0, 0], [0.028, 0], [0.03, 0.005], [0.03, 0.14], [0.027, 0.162], [0.012, 0.198], [0.011, 0.236], [0, 0.236]], 16),   // chai: r 0.03, cao 0.236
    cap: new THREE.CylinderGeometry(0.013, 0.013, 0.02, 12).translate(0, 0.01, 0),
    plate: lathe([[0, 0.004], [0.052, 0.004], [0.058, 0], [0.066, 0.002], [0.1, 0.017], [0.1, 0.02], [0.064, 0.008], [0.052, 0.009], [0, 0.009]], 28),   // đĩa: r 0.1
    bowl: lathe([[0, 0], [0.03, 0], [0.034, 0.004], [0.06, 0.03], [0.075, 0.052], [0.073, 0.054], [0.057, 0.032], [0.03, 0.008], [0, 0.008]], 24),      // bát: r 0.075
    cup: lathe([[0, 0], [0.027, 0], [0.03, 0.003], [0.036, 0.08], [0.034, 0.08], [0.028, 0.006], [0, 0.006]], 18),                                      // cốc: cao 0.08
    pot: lathe([[0, 0], [0.092, 0], [0.1, 0.008], [0.1, 0.1], [0.104, 0.103], [0.097, 0.103], [0.096, 0.012], [0, 0.008]], 28),                         // nồi: r 0.1, cao 0.1
    potLid: lathe([[0, 0.028], [0.03, 0.026], [0.07, 0.016], [0.099, 0.003], [0.102, 0], [0, 0]], 28),                                                   // nắp nồi: r 0.1
    bin: flat(new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2 * 0.86, 1, 4, 1, true).rotateY(Math.PI / 4)).translate(0, 0.5, 0),                   // thùng thuôn đáy, miệng 1 × 1, cao 1
  };
  const C = { amber: '#b0742a', soy: '#2a211c', olive: '#77793f', red: '#8e3226', mustard: '#c59a33', cream: '#ece7da', kraft: '#b79a72', char: '#34363b',
    sage: '#8fa58b', white: '#f1f0ec', pepper: '#40372f', pasta: '#d8bd80', blue: '#8a9fb3', anth: '#3d4046', tray: '#d0d3d8', black: '#1d1e21', lidRed: '#b23a2e' };
  // Bộ gom đồ: gọi jar(), bottle(), box()… rồi build() trả về một nhóm, mỗi vật liệu một lưới
  const kit = () => {
    const gloss = [], matte = [], ware = [], china = [];
    const k = {
      jar(x, y, z, r, h, c, lid = C.white) {
        const s = r / 0.03;
        gloss.push(part(G.jar, x, y, z, { s: [s, h / 0.1, s], c }), part(G.lid, x, y + h - 0.004, z, { s: [s, 1, s], c: lid }));
        return k;
      },
      bottle(x, y, z, r, h, c, cap = C.black) {
        const s = r / 0.03;
        gloss.push(part(G.bottle, x, y, z, { s: [s, h / 0.236, s], c }), part(G.cap, x, y + h - 0.004, z, { s: [s, 1, s], c: cap }));
        return k;
      },
      box(x, y, z, w, h, d, c, ry = 0) { matte.push(part(G.box, x, y, z, { s: [w, h, d], c, ry })); return k; },
      bin(x, y, z, w, h, d, c) {
        matte.push(part(G.bin, x, y, z, { s: [w, h, d], c }), part(G.box, x, y + h - 0.006, z, { s: [w * 0.9, 0.004, d * 0.9], c: '#0d0d0e' }));
        return k;
      },
      plate(x, y, z, r, rot = {}) { china.push(part(G.plate, x, y, z, { s: r / 0.1, ...rot })); return k; },
      bowl(x, y, z, r, rot = {}) { china.push(part(G.bowl, x, y, z, { s: r / 0.075, ...rot })); return k; },
      cup(x, y, z, rot = {}) { china.push(part(G.cup, x, y, z, rot)); return k; },
      // Nồi: thân thép, hai quai đen, nắp có núm. lid = false: nồi mở (thấy lòng nồi)
      pot(x, y, z, r, h, lid = true) {
        const s = r / 0.1;
        ware.push(part(G.pot, x, y, z, { s: [s, h / 0.1, s] }));
        for (const side of [-1, 1]) matte.push(part(G.box, x + side * (r + 0.014), y + h - 0.03, z, { s: [0.03, 0.01, 0.055], c: C.black }));
        if (lid) {
          ware.push(part(G.potLid, x, y + h + 0.002, z, { s }));
          matte.push(part(G.lid, x, y + h + 0.002 + 0.026 * s, z, { s: [0.6, 1.1, 0.6], c: C.black }));
        }
        return k;
      },
      // Chảo: lòng nông, cán đen chĩa về phía sau
      pan(x, y, z, r) {
        const s = r / 0.1;
        ware.push(part(G.pot, x, y, z, { s: [s, 0.45, s] }));
        matte.push(part(G.box, x, y + 0.03, z - r - 0.075, { s: [0.024, 0.012, 0.15], c: C.black }));
        return k;
      },
      build() {
        const g = new THREE.Group();
        if (gloss.length) g.add(merged(gloss, M.gloss));
        if (matte.length) g.add(merged(matte, M.matte));
        if (ware.length) g.add(merged(ware, M.ware));
        if (china.length) g.add(merged(china, M.china));
        return g;
      },
    };
    return k;
  };
  // Nan inox tròn, dọc theo từng trục
  const WIRE = 0.0035;
  const rodX = (len, x, y, z, r = WIRE) => part(new THREE.CylinderGeometry(r, r, len, 6), x, y, z, { rz: HALF });
  const rodY = (len, x, y, z, r = WIRE) => part(new THREE.CylinderGeometry(r, r, len, 6), x, y + len / 2, z);
  const rodZ = (len, x, y, z, r = WIRE) => part(new THREE.CylinderGeometry(r, r, len, 6), x, y, z, { rx: HALF });
  /* Rổ phụ kiện: vành nan inox quanh bốn phía (rổ cao có thêm vành giữa), nan đứng cách đều, đáy là khay hứng có gờ
     thấp (màu tray). grid: đáy bằng nan (giàn máy rửa bát), không có khay. Gốc toạ độ: giữa mặt đáy. */
  const basket = (w, d, h, { tray = C.tray, lip = 0.012, bars = 0.1, grid = false } = {}) => {
    const g = new THREE.Group(), wires = [], x = w / 2, z = d / 2;
    for (const y of (h > 0.09 ? [h, h / 2] : [h])) wires.push(rodX(w, 0, y, -z), rodX(w, 0, y, z), rodZ(d, -x, y, 0), rodZ(d, x, y, 0));
    const nx = Math.max(1, Math.round(w / bars)), nz = Math.max(1, Math.round(d / bars));
    for (let i = 0; i <= nx; i++) for (const s of [-z, z]) wires.push(rodY(h, -x + w * i / nx, 0, s));
    for (let i = 1; i < nz; i++) for (const s of [-x, x]) wires.push(rodY(h, s, 0, -z + d * i / nz));
    if (grid) {
      for (let i = 0; i <= nx * 2; i++) wires.push(rodZ(d, -x + w * i / (nx * 2), 0.004, 0));
      wires.push(rodX(w, 0, 0.004, -z), rodX(w, 0, 0.004, z));
    }
    g.add(merged(wires, M.steel));
    if (!grid) {
      const t = [part(G.box, 0, 0, 0, { s: [w, 0.006, d], c: tray })];
      if (lip) t.push(part(G.box, 0, 0, -z, { s: [w, lip, 0.006], c: tray }), part(G.box, 0, 0, z, { s: [w, lip, 0.006], c: tray }),
        part(G.box, -x, 0, 0, { s: [0.006, lip, d], c: tray }), part(G.box, x, 0, 0, { s: [0.006, lip, d], c: tray }));
      g.add(merged(t, M.matte));
    }
    return g;
  };
  // Thùng tủ rỗng (lưng, hai hông, nóc, đáy): cánh mở ra thì thấy đồ bên trong. Gốc toạ độ: giữa mặt lưng, sát tường.
  const carcass = (w, h, d, { top = true } = {}) => {
    const g = new THREE.Group(), T = 0.018;
    g.add(at(rbox(w, h, T, M.inner, 0.002), 0, 0, T / 2));
    for (const s of [-1, 1]) g.add(at(rbox(T, h, d, M.body, 0.002), s * (w - T) / 2, 0, d / 2));
    g.add(at(rbox(w, T, d, M.inner, 0.002), 0, -(h - T) / 2, d / 2));
    if (top) g.add(at(rbox(w, T, d, M.body, 0.002), 0, (h - T) / 2, d / 2));
    return g;
  };
  const kitchen = new THREE.Group();
  scene.add(kitchen);

  /* Không dựng tường, sàn (20/12): gian bếp đứng trên nền đen phẳng, cùng màu với trang, nên khung vẽ không có mép
     và không cần lớp mờ che mép. Vệt sáng led chân tủ là thứ cho thấy mặt sàn. */

  /* ── Khung tủ dưới, mặt đá, chân tủ, ốp tường ── */
  const BASE_Y = 0.1, BASE_TOP = 0.86, FRONT_Z = 0.6;
  // Thân tủ dưới gồm hai nửa, chừa hốc rộng 0.6 ở giữa (x từ 0 tới 0.6) cho khoang máy rửa bát
  // Riêng tủ dưới chậu (x 0.6 tới 1.4) là thùng rỗng, dựng ở phần món "bottle": mở cánh thấy được bên trong
  [[-0.85, 1.7], [1.85, 0.9]].forEach(([x, w]) => kitchen.add(at(rbox(w, BASE_TOP - BASE_Y, 0.57, M.body, 0.002), x, (BASE_Y + BASE_TOP) / 2, 0.285)));
  kitchen.add(at(rbox(4.6, BASE_Y, 0.52, M.body, 0.002), 0, BASE_Y / 2, 0.26));
  kitchen.add(at(rbox(4.04, 0.04, 0.64, M.stone, 0.004), 0.3, BASE_TOP + 0.02, 0.32));
  kitchen.add(at(rbox(4.0, 0.55, 0.012, M.splash, 0.002), 0.3, BASE_TOP + 0.04 + 0.275, 0.006));

  /* ── Quầng sáng: tấm mờ cộng sáng đặt trước đèn. Sáng nhất ở giữa, tắt dần ra mép, nên góc nhìn nào cũng đều ── */
  const haloTex = (round = false) => {
    const t = paint(256, 128, (g, w, h) => {
      const img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const v = Math.abs((y + 0.5) / h * 2 - 1), u = Math.abs((x + 0.5) / w * 2 - 1);
        const d = round ? Math.min(1, Math.hypot(u, v)) : v;
        const end = round ? 1 : Math.min(1, (1 - u) / 0.06);           // dải dài: chỉ hai đầu mút tan dần
        const a = (0.35 * Math.exp(-d * d * 90) + 0.65 * Math.pow(1 - d, 3)) * end * end * (3 - 2 * end);
        img.data.set([255, 255, 255, Math.round(a * 255)], (y * w + x) * 4);
      }
      g.putImageData(img, 0, 0);
    });
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  };
  const HALO = haloTex(), HALO_ROUND = haloTex(true);
  const halo = (w, h, color, opacity, round = false) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
      map: round ? HALO_ROUND : HALO, color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    m.renderOrder = 5;
    return m;
  };

  /* ── Tủ trên: khung, đèn led dưới đáy ── */
  const UP_Y = 1.45, UP_TOP = 2.18, UP_Z = 0.36;
  // Hai thùng tủ trên là thùng rỗng (carcass), dựng ở phần món "bowl" và "spice-up"
  // dimmers: mỗi nhóm đèn một hàm đặt độ sáng 0..1 (dải trái, dải phải, led chân tủ), để màn mở đầu bật đèn lần lượt
  const dimmers = [], LED_OFF = new THREE.Color('#1a1a1a');
  for (const [x0, x1] of [[-1.68, -0.77], [0.17, 2.28]]) {
    const mat = M.led.clone(), lit = mat.color.clone(), spots = [];
    const strip = at(new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.006, 0.012), mat), (x0 + x1) / 2, UP_Y - 0.004, 0.3);
    const glow = at(halo(x1 - x0 + 0.12, 0.34, '#ffd9a0', 0.5), (x0 + x1) / 2, UP_Y - 0.004, UP_Z + 0.03);
    kitchen.add(strip, glow);
    const n = Math.max(1, Math.round((x1 - x0) / 0.75));
    for (let i = 0; i < n; i++) {
      const s = new THREE.SpotLight('#ffe6c2', 1.6, 1.6, 1.15, 0.85, 1.2);
      s.position.set(x0 + (i + 0.5) * (x1 - x0) / n, UP_Y - 0.02, 0.28);
      s.target.position.set(s.position.x, BASE_TOP, 0.05);
      kitchen.add(s, s.target);
      spots.push(s);
    }
    dimmers.push(k => { mat.color.lerpColors(LED_OFF, lit, k); glow.material.opacity = 0.5 * k; spots.forEach(s => { s.intensity = 1.6 * k; }); });
  }

  /* ── Kệ mở bên phải tủ trên (x 1.42 tới 2.30): lưng, hông, nóc, đáy và hai tầng kệ, trên có vài chiếc bát đĩa.
     Kệ thụt vào 1 cm so với mép khung: hai mặt trùng nhau sẽ tranh nhau hiện, mép kệ đứt đoạn. ── */
  kitchen.add(at(rbox(0.88, UP_TOP - UP_Y, 0.02, M.body, 0.002), 1.86, (UP_Y + UP_TOP) / 2, 0.01));
  kitchen.add(at(rbox(0.02, UP_TOP - UP_Y, 0.34, M.body, 0.002), 2.29, (UP_Y + UP_TOP) / 2, 0.17));
  for (const y of [UP_Y + 0.01, UP_TOP - 0.01]) kitchen.add(at(rbox(0.86, 0.02, 0.34, M.body, 0.002), 1.85, y, 0.17));
  for (const y of [1.7, 1.95]) kitchen.add(at(rbox(0.86, 0.02, 0.31, M.front, 0.003), 1.85, y, 0.175));
  {
    const k = kit();
    [[1.6, 1.71], [1.6, 1.728], [1.8, 1.96], [2.05, 1.71]].forEach(([x, y]) => k.bowl(x, y, 0.2, 0.075));
    k.plate(1.84, 1.71, 0.18, 0.09).plate(1.84, 1.722, 0.18, 0.09).cup(2.02, 1.96, 0.2).cup(1.55, 1.96, 0.19);
    kitchen.add(k.build());
  }
  const jar = at(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.18, 24), M.steelDark), 2.1, 2.05, 0.2);
  jar.castShadow = true; kitchen.add(jar);

  /* ── Đồ trên mặt đá: thớt gỗ dựa tường (bên phải, dưới kệ mở: bên trái là chỗ giá bát hạ xuống), ấm đun thép, chậu cây nhỏ (cho gian bếp có hơi người) ── */
  {
    const board = at(rbox(0.32, 0.42, 0.022, M.wood, 0.02), 1.62, BASE_TOP + 0.04 + 0.21, 0.05);
    board.rotation.x = -0.12;
    const board2 = at(rbox(0.24, 0.32, 0.02, M.wood, 0.02), 1.84, BASE_TOP + 0.04 + 0.16, 0.06);
    board2.rotation.x = -0.1;
    const kettle = new THREE.Group();
    kettle.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.16, 32), M.steel), 0, 0.08, 0));
    kettle.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.075, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.steel), 0, 0.16, 0));
    kettle.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 8, 24, Math.PI), M.front), 0, 0.2, 0));
    kettle.position.set(1.95, BASE_TOP + 0.04, 0.3);
    const plant = new THREE.Group();
    plant.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.13, 28), M.pot), 0, 0.065, 0));
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), M.leaf);
      const a = i / 7 * Math.PI * 2;
      leaf.scale.set(0.55, 1.5, 0.35);
      leaf.position.set(Math.cos(a) * 0.04, 0.2 + (i % 3) * 0.025, Math.sin(a) * 0.04);
      leaf.rotation.set(Math.sin(a) * 0.5, a, Math.cos(a) * 0.5);
      plant.add(leaf);
    }
    plant.position.set(2.18, BASE_TOP + 0.04, 0.16);
    [board, board2, kettle, plant].forEach(o => { o.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); kitchen.add(o); });
  }

  /* ── Led trắng chân tủ: dải sáng dưới chân tủ dưới, hắt một vệt sáng mờ ra sàn (vẽ giả, không tốn đèn) ── */
  {
    kitchen.add(at(new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.014, 0.01), M.ledBlue), 0.3, 0.014, 0.53));
    // Quầng nằm sát ngay sau dải đèn: đặt xa thì nhìn nghiêng là lệch khỏi đèn, đặt trước thì cộng màu thành xanh ngọc
    const toeGlow = at(halo(4.1, 0.22, '#ffffff', 0.45), 0.3, 0.014, 0.524);
    kitchen.add(toeGlow);
    const glow = paint(512, 128, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(255,255,255,0.42)'); grd.addColorStop(0.25, 'rgba(255,255,255,0.13)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      // hai đầu tan dần, không thành mép cắt thẳng
      g.globalCompositeOperation = 'destination-in';
      const side = g.createLinearGradient(0, 0, w, 0);
      side.addColorStop(0, 'rgba(0,0,0,0)'); side.addColorStop(0.12, '#000'); side.addColorStop(0.88, '#000'); side.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = side; g.fillRect(0, 0, w, h);
    }, { color: true });
    glow.wrapS = glow.wrapT = THREE.ClampToEdgeWrapping;
    const pool = at(new THREE.Mesh(new THREE.PlaneGeometry(4.5, 0.85), new THREE.MeshBasicMaterial({
      map: glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.4 })), 0.3, 0.003, 0.53 + 0.425);
    pool.rotation.x = -Math.PI / 2;          // mép sáng (trên canvas) quay về phía chân tủ
    kitchen.add(pool);
    const toeLit = M.ledBlue.color.clone();
    dimmers.push(k => { M.ledBlue.color.lerpColors(LED_OFF, toeLit, k); toeGlow.material.opacity = 0.45 * k; pool.material.opacity = 0.4 * k; });
  }

  /* ── Sàn bóng: sàn đen đánh bóng soi hình gian bếp (chân tủ, dải led, mặt tủ dưới), càng xa chân tủ càng nhoè và tan
     vào nền đen, nên khung vẽ vẫn không có mép (quyết định 20/12 không dựng sàn có màu vẫn giữ).
     Cách làm: mỗi khung hình vẽ thêm một lần cảnh từ máy quay lật qua mặt sàn vào một ảnh nhỏ bằng nửa khung vẽ,
     rồi tấm sàn lấy ảnh đó, cộng sáng lên nền. Độ nhoè lấy từ các bậc thu nhỏ của ảnh (mipmap). ── */
  const mirror = (() => {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cam = new THREE.PerspectiveCamera();
    const texMat = new THREE.Matrix4();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.2), new THREE.ShaderMaterial({
      uniforms: { map: { value: rt.texture }, texMat: { value: texMat }, strength: { value: 0.28 } },
      vertexShader: `uniform mat4 texMat; varying vec4 vP; varying vec3 vW; varying vec4 vC;
        void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vP = texMat * w; vC = projectionMatrix * viewMatrix * w; gl_Position = vC; }`,
      fragmentShader: `uniform sampler2D map; uniform float strength; varying vec4 vP; varying vec3 vW; varying vec4 vC;
        void main() {
          vec2 uv = vP.xy / vP.w;
          float d = max(0.0, vW.z - 0.53);                       // cách chân tủ bao xa
          float lod = min(4.5, 0.4 + d * 2.2);
          vec2 px = (1.2 * exp2(lod)) / vec2(textureSize(map, 0));
          vec3 c = textureLod(map, uv, lod).rgb * 0.36
            + (textureLod(map, uv + vec2(px.x, 0.0), lod).rgb + textureLod(map, uv - vec2(px.x, 0.0), lod).rgb
            +  textureLod(map, uv + vec2(0.0, px.y), lod).rgb + textureLod(map, uv - vec2(0.0, px.y), lod).rgb) * 0.16;
          float fade = 1.0 - smoothstep(0.0, 1.9, d);
          float side = 1.0 - smoothstep(2.5, 4.4, abs(vW.x - 0.3));
          vec2 s = vC.xy / vC.w * 0.5 + 0.5;                     // vị trí trong khung vẽ: tới mép khung thì phải tắt hẳn, không lộ mép
          float edge = smoothstep(0.0, 0.16, s.y) * smoothstep(0.0, 0.05, s.x) * smoothstep(0.0, 0.05, 1.0 - s.x);
          gl_FragColor = vec4(c * strength * fade * fade * side * edge, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0.3, 0.001, 0.53 + 2.1);
    floor.renderOrder = 4;
    scene.add(floor);
    return {
      size: (w, h) => rt.setSize(Math.max(4, Math.round(w / 2)), Math.max(4, Math.round(h / 2))),
      // Điện thoại (on = false): không có sàn bóng. Bếp chiếm hết chiều ngang, sàn chỉ còn một dải mỏng, không đáng một lần vẽ thêm.
      render: (camera, look, on) => {
        floor.visible = on;
        if (!on) return;
        cam.position.set(camera.position.x, -camera.position.y, camera.position.z);
        cam.up.set(0, -1, 0);                       // lật cả hướng "trên": khung nhìn đúng là ảnh gương của máy quay thật
        cam.lookAt(look.x, -look.y, look.z);
        cam.projectionMatrix.copy(camera.projectionMatrix);
        cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
        cam.updateMatrixWorld();
        texMat.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
        floor.visible = false;
        scene.background = null;                    // nền của ảnh gương phải đen tuyệt đối, kẻo sàn sáng lên thành một mảng
        renderer.setRenderTarget(rt);
        renderer.render(scene, cam);
        renderer.setRenderTarget(null);
        scene.background = NIGHT;
        floor.visible = true;
      },
      // Ảnh gương dùng bộ shader riêng (không tone map): biên dịch trước cùng lúc với bộ chính
      warm: () => { renderer.setRenderTarget(rt); renderer.compile(scene, cam); renderer.setRenderTarget(null); },
    };
  })();

  /* ── Món bấm được ──
     Mỗi món: phần chuyển động (move), viền sáng (edge), vùng bấm vô hình phủ rộng (hit, cũng là khung để đặt nhãn món
     ra bên cạnh), hàm open(t) đặt trạng thái theo t từ 0 (đóng) tới 1 (mở). */
  const EDGE = '#ffffff';
  const zones = new Map();
  const hits = [];
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  // drop: điện thoại nhìn gần thì hạ tâm nhìn xuống chừng này mét; frame: [rộng, cao] của khung nhìn gần, thay cho cỡ tính từ vùng bấm;
  // tilt: nhìn gần thì máy quay cúi thêm chừng này radian (món nằm trên mặt đá: bếp từ, chậu rửa, phải nhìn từ trên xuống)
  const zone = (key, { hit, open, edges = [], drop = 0, frame = null, tilt = 0 }) => {
    const [x0, y0, x1, y1, z] = hit;
    const h = at(new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), hitMat), (x0 + x1) / 2, (y0 + y1) / 2, z);
    h.userData.key = key;
    h.layers.set(1);                          // lớp riêng: máy quay không vẽ, chỉ tia chọn món thấy
    kitchen.add(h);
    hits.push(h);
    const mat = new THREE.LineBasicMaterial({ color: EDGE, transparent: true, opacity: 0, depthTest: false });
    edges.forEach(([parent, w, hh, d, x = 0, y = 0, zz = 0]) => {
      const l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.01, hh + 0.01, d + 0.01)), mat);
      l.position.set(x, y, zz);
      l.renderOrder = 10;
      parent.add(l);
    });
    zones.set(key, { key, t: 0, goal: 0, hit: h, w: x1 - x0, h: y1 - y0, open, edgeMat: mat, drop, frame, tilt });
  };

  // Mặt ngăn kéo / cánh tủ dưới: khối mỏng có tay nắm thép mảnh ở mép trên
  const front = (w, h, handle = true) => {
    const g = new THREE.Group();
    g.add(rbox(w - 0.006, h - 0.006, 0.02, M.front, 0.004));
    if (handle) g.add(at(rbox(w * 0.72, 0.008, 0.014, M.steel, 0.003), 0, h / 2 - 0.035, 0.016));
    return g;
  };
  const ease = t => 1 - Math.pow(1 - t, 3);
  const clamp01 = v => Math.min(1, Math.max(0, v));
  /* Món kéo thẳng ra phía người xem (tủ kho, xoong nồi, gia vị, thùng rác): mặt tủ đi trước nên che hết rổ và đồ phía
     sau. Khi mở, mặt tủ mờ dần thành tấm kính khói (viền sáng vẫn giữ hình mặt tủ), nhìn xuyên qua thấy phụ kiện.
     Mặt tủ loại này không đổ bóng: bóng của nó sẽ trùm lên chính rổ đồ vừa kéo ra. */
  const ghost = f => {
    const mats = [];
    f.traverse(m => {
      if (!m.isMesh) return;
      m.material = m.material.clone();
      m.material.transparent = true;
      m.castShadow = false;
      mats.push(m.material);
    });
    return t => {
      const o = 1 - 0.88 * ease(clamp01(t * 1.6 - 0.3));
      mats.forEach(m => { m.opacity = o; m.depthWrite = o > 0.98; });
    };
  };

  // Tủ kho cao: cả mặt tủ kéo ra cùng khung năm tầng khay (kiểu tủ kho nhôm anode), mỗi tầng một loại đồ khô
  {
    const x = -2.0, w = 0.6, y0 = BASE_Y, y1 = UP_TOP, h = y1 - y0;
    kitchen.add(at(rbox(w, h, 0.58, M.body, 0.002), x, (y0 + y1) / 2, 0.29));
    const move = at(new THREE.Group(), x, (y0 + y1) / 2, FRONT_Z - 0.01);
    const f = front(w, h, false);
    f.add(at(rbox(0.012, 0.5, 0.014, M.steel, 0.003), w / 2 - 0.05, 0.05, 0.016));
    move.add(f);
    const fade = ghost(f);
    const TW = 0.48, TD = 0.44, cz = -0.27, k = kit();
    for (const z of [cz - TD / 2 - 0.012, cz + TD / 2 + 0.012]) move.add(at(rbox(0.034, h - 0.16, 0.012, M.steelDark, 0.003), 0, -0.01, z));   // hai trụ khung
    [-0.93, -0.55, -0.17, 0.21, 0.59].forEach((y, tier) => {
      move.add(at(basket(TW, TD, 0.075, { tray: C.anth, lip: 0.032 }), 0, y, cz));
      for (let ix = 0; ix < 2; ix++) for (let iz = 0; iz < 3; iz++) {
        const px = ix ? 0.12 : -0.12, pz = cz + (iz - 1) * 0.14, py = y + 0.006, n = ix * 3 + iz;
        if (tier === 0) k.bottle(px, py, pz, 0.036, 0.27 + (n % 2) * 0.02, [C.amber, C.soy, C.olive, C.amber, C.mustard, C.soy][n], n % 2 ? C.white : C.black);
        else if (tier === 1) ix ? k.jar(px, py, pz, 0.042, 0.16, [C.pasta, C.red, C.mustard][iz]) : k.box(px, py, pz, 0.16, 0.23 - iz * 0.02, 0.06, [C.kraft, C.cream, C.char][iz]);
        else if (tier === 2) k.jar(px, py, pz, 0.046, 0.17, [C.pasta, C.pepper, C.cream, C.sage, C.mustard, C.red][n], C.black);
        else if (tier === 3) ix ? k.box(px, py, pz, 0.15, 0.2 + iz * 0.02, 0.07, [C.cream, C.sage, C.kraft][iz]) : k.jar(px, py, pz, 0.036, 0.11, [C.red, C.white, C.olive][iz], C.tray);
        else ix ? k.bottle(px, py, pz, 0.03, 0.22, [C.olive, C.amber, C.soy][iz], C.tray) : k.box(px, py, pz, 0.14, 0.16, 0.08, [C.char, C.kraft, C.cream][iz]);
      }
    });
    move.add(k.build());
    kitchen.add(move);
    zone('pantry', {
      hit: [x - w / 2 - 0.02, y0, x + w / 2, y1, FRONT_Z + 0.02],
      edges: [[f, w, h, 0.02]],
      open: t => { move.position.z = FRONT_Z - 0.01 + 0.5 * ease(t); fade(t); },
    });
  }

  // Tủ dưới, trái sang phải: ngăn xoong nồi, giá gia vị rút, bếp + lò, máy rửa bát, chậu (2 cánh), thùng rác, ngăn kéo
  const baseFront = (x, w, y0, y1, handle) => at(front(w, y1 - y0, handle), x, (y0 + y1) / 2, FRONT_Z);
  {
    // Giá xoong nồi: ngăn kéo dưới (to) kéo ra cùng rổ inox nan có khay hứng nước, trong rổ là nồi, chảo
    const x = -1.3, w = 0.8;
    kitchen.add(baseFront(x, w, 0.5, BASE_TOP - 0.02, true));
    const move = at(new THREE.Group(), x, 0.3, FRONT_Z);
    const f = front(w, 0.4), fade = ghost(f);
    const by = -0.17, cz = -0.27, py = by + 0.006;
    move.add(f, at(basket(w - 0.1, 0.46, 0.13, { tray: C.tray }), 0, by, cz));
    move.add(kit()
      .pot(-0.2, py, cz + 0.09, 0.105, 0.11).pot(0.035, py, cz + 0.1, 0.085, 0.13).pan(0.25, py, cz + 0.09, 0.1)
      .pot(-0.08, py, cz - 0.13, 0.075, 0.09, false).pot(0.12, py, cz - 0.12, 0.08, 0.07).build());
    kitchen.add(move);
    zone('pots', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02],
      edges: [[f, w, 0.4, 0.02]],
      open: t => { move.position.z = FRONT_Z + 0.42 * ease(t); fade(t); },
    });
  }
  {
    // Giá gia vị rút dọc khe hẹp: ba tầng rổ nan gắn vào cánh. Tầng dưới chai dầu, nước mắm; hai tầng trên lọ gia vị
    const x = -0.75, w = 0.3, h = BASE_TOP - 0.02 - BASE_Y;
    const move = at(new THREE.Group(), x, BASE_Y + h / 2, FRONT_Z);
    const f = front(w, h), fade = ghost(f);
    move.add(f);
    const TW = 0.2, TD = 0.42, cz = -0.26, k = kit(), posts = [];
    for (const px of [-TW / 2, TW / 2]) for (const pz of [cz - TD / 2, cz + TD / 2]) posts.push(rodY(0.6, px, -0.34, pz, 0.005));
    move.add(merged(posts, M.steel));
    const spices = [C.red, C.mustard, C.pepper, C.sage, C.cream, C.olive, C.pasta];
    [-0.34, -0.09, 0.15].forEach((y, tier) => {
      move.add(at(basket(TW, TD, 0.07, { tray: tier ? C.tray : C.anth }), 0, y, cz));
      for (let r = 0; r < 5; r++) for (const sx of [-0.048, 0.048]) {
        const pz = cz + (r - 2) * 0.078, n = r * 2 + (sx > 0 ? 1 : 0);
        if (tier === 0) k.bottle(sx, y + 0.006, pz, 0.03, 0.2 + (n % 3) * 0.01, [C.amber, C.olive, C.soy, C.amber, C.mustard][n % 5], n % 2 ? C.tray : C.black);
        else k.jar(sx, y + 0.006, pz, 0.03, tier === 1 ? 0.13 : 0.1, spices[(n + tier * 3) % spices.length], tier === 1 ? C.lidRed : C.white);
      }
    });
    move.add(k.build());
    kitchen.add(move);
    zone('spice', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02],
      edges: [[f, w, h, 0.02]],
      open: t => { move.position.z = FRONT_Z + 0.45 * ease(t); fade(t); },
    });
  }
  {
    // Bếp từ trên mặt đá (vòng nấu đỏ lên khi mở) và lò nướng bên dưới
    const x = -0.3, w = 0.6;
    kitchen.add(baseFront(x, w, BASE_Y, 0.2, true));
    const oven = at(new THREE.Group(), x, 0.48, FRONT_Z);
    oven.add(rbox(w - 0.006, 0.56, 0.02, M.glass, 0.004));
    oven.add(at(rbox(0.44, 0.012, 0.03, M.steel, 0.004), 0, 0.2, 0.025));
    // Ô kính nhìn vào lòng lò (nhạt hơn mặt kính một chút) và đồng hồ nhỏ trên dải điều khiển
    oven.add(at(rbox(0.46, 0.3, 0.004, new THREE.MeshPhysicalMaterial({ color: '#17181c', roughness: 0.12, metalness: 0.3, clearcoat: 1 }), 0.002), 0, -0.05, 0.0105));
    oven.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.014), new THREE.MeshBasicMaterial({ color: '#c9ced6' })), 0, 0.247, 0.0105));
    kitchen.add(oven);
    // Kính bếp nằm ngang, nhìn gần thì soi trọn dải đèn ấm sau tường và ngả màu be: cho soi yếu đi, kính giữ màu đen
    const hobGlass = M.glass.clone(); hobGlass.envMapIntensity = 0.22; hobGlass.clearcoat = 0; hobGlass.specularIntensity = 0.25;
    const hob = at(rbox(0.56, 0.008, 0.5, hobGlass, 0.003), x, BASE_TOP + 0.044, 0.32);
    kitchen.add(hob);
    const rings = [], heat = [];
    [[-0.14, 0.09, 0.09], [0.13, 0.09, 0.07], [-0.14, -0.12, 0.07], [0.13, -0.12, 0.09]].forEach(([dx, dz, r]) => {
      const m = new THREE.MeshStandardMaterial({ color: '#202020', emissive: '#ff4d12', emissiveIntensity: 0, roughness: 0.4 });
      const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.55, r, 48), m);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x + dx, BASE_TOP + 0.0495, 0.32 + dz);
      kitchen.add(ring);
      rings.push(m);
      const hot = at(halo(r * 4, r * 4, '#ff5a1c', 0, true), x + dx, BASE_TOP + 0.053, 0.32 + dz);
      hot.rotation.x = -Math.PI / 2;
      kitchen.add(hot);
      heat.push(hot.material);
    });
    zone('hob', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP + 0.1, FRONT_Z + 0.02],
      edges: [[oven, w, 0.56, 0.02]],
      frame: [1.4, 1.15], tilt: 0.42, drop: -0.2,        // tâm nhìn nâng lên mặt bếp, cúi xuống thấy vòng nấu đỏ lên
      open: t => rings.forEach((m, i) => {
        const k = Math.max(0, Math.min(1, t * 1.4 - i * 0.12));
        m.emissiveIntensity = 3 * k;
        heat[i].opacity = 0.6 * k;
      }),
    });
  }
  {
    // Máy rửa bát âm tủ. Chủ shop báo (20/12) bản cũ mở ra chỉ thấy hai khay trống trong hốc tối, không ra máy rửa bát.
    // Khoang thép sáng (đèn khoang bật khi mở), cánh lật xuống gần nằm ngang có lòng thép, giàn dưới bằng nan chở đĩa
    // dựng nghiêng trượt ra nằm trên cánh, giàn trên chở cốc úp trượt ra ngắn hơn.
    const x = 0.3, w = 0.6, h = BASE_TOP - 0.02 - BASE_Y;
    const tubMat = new THREE.MeshStandardMaterial({ color: '#bfc3c9', roughness: 0.42, metalness: 0.45, emissive: '#ffffff', emissiveIntensity: 0 });
    const tw = w - 0.04, th = h - 0.04, td = 0.52;
    const tub = at(new THREE.Group(), x, BASE_Y + h / 2, 0.03 + td / 2);
    tub.add(at(rbox(tw, th, 0.01, tubMat, 0.002), 0, 0, -td / 2),
      at(rbox(0.01, th, td, tubMat, 0.002), -tw / 2, 0, 0), at(rbox(0.01, th, td, tubMat, 0.002), tw / 2, 0, 0),
      at(rbox(tw, 0.01, td, tubMat, 0.002), 0, th / 2, 0), at(rbox(tw, 0.01, td, tubMat, 0.002), 0, -th / 2, 0));
    kitchen.add(tub);
    const hinge = at(new THREE.Group(), x, BASE_Y, FRONT_Z);
    const f = at(front(w, h), 0, h / 2, 0);
    hinge.add(f, at(rbox(w - 0.07, h - 0.09, 0.008, tubMat, 0.002), 0, h / 2, -0.014));   // lòng cánh bằng thép
    kitchen.add(hinge);
    const lower = at(new THREE.Group(), x, BASE_Y + 0.12, 0.3);
    const kl = kit();
    [-0.2, -0.12, -0.04, 0.04, 0.12, 0.2].forEach(dx => kl.plate(dx, 0.105, 0.02, 0.1, { rx: HALF, ry: 0.95, order: 'YXZ' }));   // đĩa dựng, xoay nghiêng để thấy mặt đĩa
    lower.add(basket(tw - 0.06, 0.44, 0.09, { grid: true }), kl.build());
    const upper = at(new THREE.Group(), x, BASE_Y + 0.465, 0.3);
    const ku = kit();
    for (const dz of [0.11, -0.05]) [-0.18, -0.06, 0.06, 0.18].forEach(dx => ku.cup(dx, 0.09, dz, { rx: Math.PI }));          // cốc úp
    upper.add(basket(tw - 0.06, 0.44, 0.06, { grid: true }), ku.build());
    kitchen.add(lower, upper);
    zone('dish', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02],
      edges: [[f, w, h, 0.02]],
      open: t => {
        const door = ease(Math.min(1, t * 1.25)), out = ease(Math.max(0, t * 1.3 - 0.3));
        hinge.rotation.x = 1.46 * door;
        lower.position.z = 0.3 + 0.44 * out;
        upper.position.z = 0.3 + 0.24 * out;
        tubMat.emissiveIntensity = 0.24 * door;
      },
    });
  }
  {
    // Chậu rửa (mặt đá) + vòi. Lòng chậu là một tấm phẳng vẽ bóng đổ vào trong và lỗ xả, nhìn ra chậu trũng xuống.
    const x = 1.0, w = 0.8, h = BASE_TOP - 0.02 - BASE_Y;
    const basinTex = paint(256, 160, (g, tw, th) => {
      g.fillStyle = '#8e939b'; g.fillRect(0, 0, tw, th);
      const shade = (x0, y0, x1, y1) => {
        const grd = g.createLinearGradient(x0, y0, x1, y1);
        grd.addColorStop(0, 'rgba(8,9,11,0.78)'); grd.addColorStop(1, 'rgba(8,9,11,0)');
        g.fillStyle = grd; g.fillRect(0, 0, tw, th);
      };
      shade(0, 0, 0, th * 0.42); shade(0, th, 0, th * 0.78); shade(0, 0, tw * 0.2, 0); shade(tw, 0, tw * 0.8, 0);
      g.fillStyle = '#2a2c30'; g.beginPath(); g.arc(tw / 2, th * 0.56, 13, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#c3c7cd'; g.lineWidth = 3; g.beginPath(); g.arc(tw / 2, th * 0.56, 14, 0, Math.PI * 2); g.stroke();
    });
    basinTex.wrapS = basinTex.wrapT = THREE.ClampToEdgeWrapping;
    kitchen.add(at(rbox(0.66, 0.004, 0.44, M.steel, 0.03), x, BASE_TOP + 0.041, 0.33));                       // vành chậu
    const basin = at(new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.38), new THREE.MeshStandardMaterial({ map: basinTex, roughness: 0.4, metalness: 0.75 })), x, BASE_TOP + 0.0445, 0.33);
    basin.rotation.x = -HALF;
    basin.receiveShadow = true;
    kitchen.add(basin);
    const spout = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.26, 0), new THREE.Vector3(0, 0.36, 0.06),
      new THREE.Vector3(0, 0.34, 0.16), new THREE.Vector3(0, 0.27, 0.19),
    ]);
    const faucet = at(new THREE.Mesh(new THREE.TubeGeometry(spout, 40, 0.012, 12), M.steel), x, BASE_TOP + 0.04, 0.1);
    faucet.castShadow = true;
    kitchen.add(faucet);
    kitchen.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.03, 24), M.steel), x, BASE_TOP + 0.055, 0.1));
    const lever = at(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 10), M.steel), x + 0.045, BASE_TOP + 0.12, 0.1);   // cần gạt nước
    lever.rotation.z = -1.1;
    kitchen.add(lever);
    const waterMat = new THREE.MeshPhysicalMaterial({ color: '#cfe4ff', roughness: 0.05, transparent: true, opacity: 0, transmission: 0.4 });
    const water = at(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.26, 12), waterMat), x, BASE_TOP + 0.04 + 0.27 - 0.13, 0.29);
    kitchen.add(water);
    zone('sink', {
      hit: [x - w / 2, BASE_TOP, x + w / 2, BASE_TOP + 0.42, 0.45],
      edges: [[basin, 0.6, 0.38, 0.002]],
      frame: [1.3, 0.95], tilt: 0.5, drop: 0.12,
      open: t => { waterMat.opacity = 0.75 * t; water.scale.y = Math.max(0.001, t); water.position.y = BASE_TOP + 0.31 - 0.13 * t; },
    });

    /* Tủ dưới chậu: thùng tủ rỗng (hai cánh mở ra thấy bên trong), có đáy chậu và ống xả như tủ chậu thật.
       Giá chai lọ tẩy rửa hai tầng (khay đáy đặc, vành inox) nằm bên trái ống xả, trượt ra khi mở.
       Bản cũ đặt giá trong một khối tủ đặc nên mở cánh chỉ thấy cái khay trống thò ra (chủ shop báo 21/12). */
    kitchen.add(at(carcass(w, BASE_TOP - BASE_Y, 0.57, { top: false }), x, (BASE_Y + BASE_TOP) / 2, 0));
    kitchen.add(at(rbox(0.56, 0.18, 0.36, M.steelDark, 0.04), x, BASE_TOP - 0.09, 0.33));                     // đáy chậu
    const drain = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.68, 0.33), new THREE.Vector3(0, 0.5, 0.33), new THREE.Vector3(0, 0.43, 0.3),
      new THREE.Vector3(0, 0.42, 0.2), new THREE.Vector3(0, 0.47, 0.12), new THREE.Vector3(0, 0.47, 0.02),
    ]);
    const pipe = at(new THREE.Mesh(new THREE.TubeGeometry(drain, 32, 0.02, 12), M.pot), x + 0.08, 0, 0);
    pipe.castShadow = true;
    kitchen.add(pipe);
    const left = at(new THREE.Group(), x - w / 2, BASE_Y + h / 2, FRONT_Z);
    const right = at(new THREE.Group(), x + w / 2, BASE_Y + h / 2, FRONT_Z);
    const fl = at(front(w / 2, h), w / 4, 0, 0), fr = at(front(w / 2, h), -w / 4, 0, 0);
    left.add(fl); right.add(fr);
    kitchen.add(left, right);
    const RW = 0.28, RD = 0.42, rack = at(new THREE.Group(), x - 0.2, BASE_Y + 0.03, 0.3), k = kit(), frame = [];
    for (const px of [-RW / 2, RW / 2]) for (const pz of [-RD / 2, RD / 2]) frame.push(rodY(0.4, px, 0, pz, 0.005));
    frame.push(rodX(RW, 0, 0.4, RD / 2, 0.005), rodX(RW, 0, 0.4, -RD / 2, 0.005));                           // tay kéo trên cùng
    rack.add(merged(frame, M.steel), basket(RW, RD, 0.085, { tray: C.white, lip: 0.04 }), at(basket(RW, RD, 0.085, { tray: C.white, lip: 0.04 }), 0, 0.27, 0));
    k.bottle(-0.075, 0.006, 0.12, 0.04, 0.24, C.sage, C.white).bottle(0.07, 0.006, 0.12, 0.04, 0.22, C.white, C.blue)
      .bottle(-0.075, 0.006, -0.02, 0.036, 0.25, C.blue, C.white).jar(0.07, 0.006, -0.03, 0.05, 0.16, C.white, C.blue)
      .bottle(-0.07, 0.006, -0.14, 0.04, 0.23, C.white, C.sage).bottle(0.07, 0.006, -0.15, 0.036, 0.24, C.mustard, C.black)
      .bottle(-0.075, 0.276, 0.12, 0.034, 0.2, C.white, C.sage).jar(0.065, 0.276, 0.12, 0.04, 0.12, C.sage, C.white)
      .box(-0.07, 0.276, -0.02, 0.1, 0.035, 0.07, C.mustard).box(-0.07, 0.311, -0.02, 0.1, 0.03, 0.07, C.sage)
      .bottle(0.07, 0.276, -0.03, 0.034, 0.21, C.blue, C.black).jar(-0.07, 0.276, -0.15, 0.04, 0.13, C.white, C.tray).bottle(0.07, 0.276, -0.15, 0.032, 0.19, C.cream, C.white);
    rack.add(k.build());
    kitchen.add(rack);
    zone('bottle', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02],
      edges: [[fl, w / 2, h, 0.02], [fr, w / 2, h, 0.02]],
      open: t => {
        left.rotation.y = -1.7 * ease(Math.min(1, t * 1.3)); right.rotation.y = 1.7 * ease(Math.min(1, t * 1.3));
        rack.position.z = 0.3 + 0.36 * ease(clamp01(t * 1.4 - 0.4));
      },
    });
  }
  {
    // Thùng rác âm tủ gắn cánh: mặt tủ kéo ra cùng khung treo hai thùng thuôn đáy (một xám than, một xám nhạt)
    const x = 1.625, w = 0.45, h = BASE_TOP - 0.02 - BASE_Y;
    const move = at(new THREE.Group(), x, BASE_Y + h / 2, FRONT_Z);
    const f = front(w, h), fade = ghost(f);
    move.add(f);
    const cz = -0.25, k = kit();
    k.box(0, 0.085, cz, 0.39, 0.018, 0.42, C.anth)                                    // khay khung treo
      .bin(-0.095, -0.29, cz, 0.168, 0.41, 0.36, '#5a5d64').bin(0.095, -0.29, cz, 0.168, 0.41, 0.36, '#d5d6d8');
    move.add(k.build(), merged([rodZ(0.46, -0.2, 0.08, cz, 0.006), rodZ(0.46, 0.2, 0.08, cz, 0.006)], M.steel));   // hai ray
    kitchen.add(move);
    zone('bin', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02],
      edges: [[f, w, h, 0.02]],
      open: t => { move.position.z = FRONT_Z + 0.42 * ease(t); fade(t); },
    });
  }
  // Ngăn kéo cuối dãy (không bấm)
  kitchen.add(baseFront(2.075, 0.45, BASE_Y, 0.48, true), baseFront(2.075, 0.45, 0.48, BASE_TOP - 0.02, true));

  /* Giá nâng hạ trong tủ trên: hai tầng rổ nan có khay hứng, hai má trắng hai bên, thanh tay kéo phía trước.
     Mở: giá ra trước cho khỏi đáy tủ rồi mới hạ xuống (như cơ cấu thật), không đi xuyên qua đáy tủ. */
  const LIFT_Y = 1.478, LIFT_Z = 0.17;
  const liftRack = (w, d) => {
    const g = new THREE.Group();
    g.add(at(basket(w, d, 0.07), 0, 0.03, 0), at(basket(w, d, 0.07), 0, 0.33, 0));
    for (const s of [-1, 1]) g.add(at(rbox(0.012, 0.44, d * 0.72, M.pot, 0.004), s * (w / 2 + 0.012), 0.25, 0));
    g.add(at(rbox(w * 0.5, 0.012, 0.012, M.steel, 0.005), 0, 0.03, d / 2 + 0.022));
    return g;
  };
  const liftTo = (rack, x, t, down) => {
    const u = clamp01(t * 1.25 - 0.25);
    rack.position.set(x, LIFT_Y - down * ease(clamp01(u * 1.7 - 0.7)), LIFT_Z + 0.31 * ease(clamp01(u * 1.7)));
  };
  {
    // Giá bát nâng hạ: cánh tủ lật lên quanh mép trên; tầng trên đĩa dựng xếp hàng, tầng dưới bát úp và cốc
    const x = -1.225, w = 0.95, h = UP_TOP - UP_Y;
    kitchen.add(at(carcass(w, h, 0.34), x, (UP_Y + UP_TOP) / 2, 0));
    const hinge = at(new THREE.Group(), x, UP_TOP, UP_Z);
    const f = at(front(w, h, false), 0, -h / 2, 0);
    hinge.add(f);
    kitchen.add(hinge);
    const RW = w - 0.14, rack = at(liftRack(RW, 0.26), x, LIFT_Y, LIFT_Z), k = kit();
    for (let i = 0; i < 13; i++) k.plate(-0.3 + i * 0.05, 0.33 + 0.076, 0, 0.068, { rx: HALF, ry: 1.1, order: 'YXZ' });
    [-0.3, -0.15, 0, 0.15].forEach(dx => k.bowl(dx, 0.03 + 0.058, 0.01, 0.07, { rx: Math.PI }));
    [0.27, 0.34].forEach(dx => k.cup(dx, 0.03 + 0.088, 0.02, { rx: Math.PI }));
    rack.add(k.build());
    kitchen.add(rack);
    zone('bowl', {
      hit: [x - w / 2, UP_Y, x + w / 2, UP_TOP, UP_Z + 0.02],
      edges: [[f, w, h, 0.02]],
      open: t => { hinge.rotation.x = -1.35 * ease(Math.min(1, t * 1.25)); liftTo(rack, x, t, 0.3); },
    });
  }
  {
    // Máy hút mùi: mặt kính nghiêng, nẹp thép dưới mép kính, tấm lọc dưới đáy, ống khói ngắn; mở thì đèn dưới máy bật
    const x = -0.3;
    const hood = at(new THREE.Group(), x, 1.72, 0.25);
    const glass = rbox(0.6, 0.34, 0.03, M.glass, 0.006);
    glass.rotation.x = -0.42;
    hood.add(at(glass, 0, 0, 0.06), at(rbox(0.6, 0.06, 0.42, M.front, 0.004), 0, -0.17, 0),
      at(rbox(0.6, 0.01, 0.008, M.steel, 0.003), 0, -0.146, 0.212), at(rbox(0.5, 0.004, 0.3, M.steelDark, 0.002), 0, -0.202, 0.02));
    kitchen.add(hood);
    kitchen.add(at(rbox(0.26, UP_TOP - 1.86, 0.26, M.front, 0.004), x, (UP_TOP + 1.86) / 2, 0.15));   // ống khói cao bằng nóc tủ trên (không còn trần)
    const lamp = new THREE.SpotLight('#fff1d6', 0, 1.6, 0.8, 0.6, 1.2);
    lamp.position.set(x, 1.53, 0.3);
    lamp.target.position.set(x, BASE_TOP, 0.32);
    kitchen.add(lamp, lamp.target);
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#3a3a3a' });
    [-0.15, 0.15].forEach(dx => {
      const b = at(new THREE.Mesh(new THREE.CircleGeometry(0.02, 20), bulbMat), x + dx, 1.514, 0.3);
      b.rotation.x = Math.PI / 2;
      kitchen.add(b);
    });
    const off = new THREE.Color('#3a3a3a'), on = new THREE.Color(6, 5.4, 4.4);
    zone('hood', {
      hit: [x - 0.32, 1.45, x + 0.32, 2.6, 0.5],
      edges: [[hood, 0.6, 0.4, 0.42]],
      drop: 0.42,                                   // để thấy cả mặt bếp được đèn máy hút mùi rọi sáng
      frame: [1.7, 1.3],                            // vùng bấm cao tới nóc ống hút (1.15 m) nên cỡ tự tính gần như không phóng: đặt khung riêng
      open: t => { lamp.intensity = 6 * t; bulbMat.color.lerpColors(off, on, t); },
    });
  }
  {
    // Giá gia vị nâng hạ (tủ trên bên phải bếp): cánh mở quanh bản lề trái; tầng dưới lọ gia vị, tầng trên hộp và chai
    const x = 0.6, w = 0.86, h = UP_TOP - UP_Y;
    kitchen.add(at(carcass(1.27, h, 0.34), 0.785, (UP_Y + UP_TOP) / 2, 0));
    kitchen.add(at(rbox(0.018, h - 0.03, 0.32, M.body, 0.002), x + w / 2 + 0.012, (UP_Y + UP_TOP) / 2, 0.17));   // vách ngăn với ô tủ cố định bên phải
    const hinge = at(new THREE.Group(), x - w / 2, (UP_Y + UP_TOP) / 2, UP_Z);
    const f = at(front(w, h, false), w / 2, 0, 0);
    hinge.add(f);
    kitchen.add(hinge);
    const RW = w - 0.14, rack = at(liftRack(RW, 0.24), x, LIFT_Y, LIFT_Z), k = kit();
    const spices = [C.red, C.mustard, C.pepper, C.sage, C.cream, C.olive, C.pasta, C.red, C.mustard];
    for (let i = 0; i < 9; i++) {
      k.jar(-0.3 + i * 0.075, 0.036, 0.05, 0.03, 0.11, spices[i], i % 3 ? C.white : C.black);
      k.jar(-0.3 + i * 0.075, 0.036, -0.045, 0.03, 0.13, spices[(i + 4) % 9], C.lidRed);
    }
    [C.kraft, C.cream, C.char].forEach((c, i) => k.box(-0.27 + i * 0.1, 0.336, 0, 0.085, 0.2 - i * 0.02, 0.15, c));
    [C.amber, C.olive, C.soy, C.amber].forEach((c, i) => k.bottle(0.06 + i * 0.085, 0.336, 0.03, 0.032, 0.22 + (i % 2) * 0.015, c, i % 2 ? C.white : C.black));
    rack.add(k.build());
    kitchen.add(rack);
    kitchen.add(baseFrontUpper(1.225, 0.39));
    zone('spice-up', {
      hit: [x - w / 2, UP_Y, x + w / 2, UP_TOP, UP_Z + 0.02],
      edges: [[f, w, h, 0.02]],
      open: t => { hinge.rotation.y = -1.6 * ease(Math.min(1, t * 1.2)); liftTo(rack, x, t, 0.2); },
    });
  }
  function baseFrontUpper(x, w) {   // cánh tủ trên cố định cạnh giá gia vị
    return at(front(w, UP_TOP - UP_Y, false), x, (UP_Y + UP_TOP) / 2, UP_Z);
  }

  /* ── Ánh sáng: một nguồn chính đổ bóng mềm từ trên trái, ánh sáng nền rất nhẹ ── */
  scene.add(new THREE.HemisphereLight('#ffffff', '#0b0b0c', 0.25));
  const key = new THREE.DirectionalLight('#ffffff', 2.1);
  key.position.set(-3.6, 3.8, 3.4);
  key.target.position.set(0.2, 0.8, 0.3);
  key.castShadow = true;
  key.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3, bottom: -1.5, near: 1, far: 12 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 6;
  key.shadow.blurSamples = 16;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight('#ffffff', 0.5);
  rim.position.set(3.5, 2.5, 3);
  scene.add(rim);

  /* ── Nhãn món (HTML): hiện cạnh món đang chọn. Chủ shop bỏ thẻ ảnh sản phẩm bay ra (20/12), rồi báo nhãn nằm giữa
     món thì che mất món: nhãn đứng ngoài khung của món. Thử lần lượt phía trên, bên phải, bên trái, phía dưới; phía nào
     nằm trọn trong khung vẽ thì dùng. Món mở ra theo hướng xuống hoặc ra trước, nên phía trên là chỗ thoáng nhất.
     Phía được chọn một lần lúc mở món (cardState.side), để nhãn không nhảy chỗ khi máy quay nhích. ── */
  const cardState = { t: 0, key: null, side: 0 };
  const TIP_GAP = 12, TIP_PAD = 10, TIP_TOP = 16;
  let tipW = 0, tipH = 0;
  const corner = new THREE.Vector3();
  const box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  // Khung bấm của món chiếu lên màn hình, tính bằng px trong khung vẽ
  const outline = (z, r) => {
    box.x0 = box.y0 = Infinity;
    box.x1 = box.y1 = -Infinity;
    for (let i = 0; i < 4; i++) {
      corner.set((i & 1 ? 1 : -1) * z.w / 2, (i & 2 ? 1 : -1) * z.h / 2, 0);
      z.hit.localToWorld(corner).project(camera);
      const px = (corner.x + 1) / 2 * r.width, py = (1 - corner.y) / 2 * r.height;
      box.x0 = Math.min(box.x0, px); box.x1 = Math.max(box.x1, px);
      box.y0 = Math.min(box.y0, py); box.y1 = Math.max(box.y1, py);
    }
    return box;
  };
  // Góc trên trái của nhãn ở một phía của món: 0 trên, 1 phải, 2 trái, 3 dưới
  const spot = (side, b, r) => {
    const mid = clamp((b.x0 + b.x1) / 2 - tipW / 2, TIP_PAD, r.width - TIP_PAD - tipW);
    const level = clamp(b.y0, TIP_TOP, r.height - TIP_PAD - tipH);
    if (side === 1) return [b.x1 + TIP_GAP, level];
    if (side === 2) return [b.x0 - TIP_GAP - tipW, level];
    return [mid, side ? b.y1 + TIP_GAP : b.y0 - TIP_GAP - tipH];
  };
  const fits = ([x, y], r) => x >= TIP_PAD && x + tipW <= r.width - TIP_PAD && y >= TIP_TOP && y + tipH <= r.height - TIP_PAD;
  const sideFor = z => {
    const r = canvas.getBoundingClientRect(), b = outline(z, r);
    for (let side = 0; side < 4; side++) if (fits(spot(side, b, r), r)) return side;
    return 0;                                          // không phía nào vừa: nằm trên, ép vào trong khung vẽ
  };

  /* ── Máy quay: đặt vừa khung theo tỉ lệ khung hình, gian bếp luôn hiện trọn chiều ngang.
     Điện thoại (view.narrow): bếp nhỏ nên khi mở một món, máy quay tiến lại gần món đó và nhìn hơi chéo từ phía
     giữa bếp (view.focus từ 0 tới 1). Hàng nút tên món dưới bếp (.k3-zones) là chỗ chọn món, nút đang chọn kiêm
     luôn nhãn món (CSS ẩn .k3-tip), nên không có gì đè lên món. ── */
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  const LOOK = new THREE.Vector3(0.05, 1.08, 0.3);
  const view = { yaw: 0, pitch: 0, dist: 8, goalYaw: 0, goalPitch: 0, intro: reduce ? 1 : 0, scroll: 0, scrollGoal: 0, narrow: false, focus: 0 };
  const NARROW = matchMedia('(max-width:809px)');           // cùng mốc với assets/css/pages/kitchen.css
  const look = new THREE.Vector3(), focusAt = new THREE.Vector3(), focusGoal = new THREE.Vector3();
  const focusDist = { cur: 0, goal: 0 }, focusYaw = { cur: 0, goal: 0 }, focusTilt = { cur: 0, goal: 0 };
  const TAN = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  /* Độ nét. Đang chuyển động: tối đa 1.5 lần (2 lần trên màn Retina: có khung hình tới 27 ms khi rê chuột).
     Đứng yên: vẽ lại đúng một khung hình nét hơn, tối đa 2 lần trên máy tính (màn thường cũng vẽ gấp đôi rồi thu lại,
     nan rổ và tay nắm mảnh hết răng cưa), 3 lần trên điện thoại (khung vẽ nhỏ), có trần số điểm ảnh. */
  const size = { w: 0, h: 0, r: 0 };
  const ratioFor = still => {
    const moving = Math.min(devicePixelRatio, 1.5);
    if (!still) return moving;
    const budget = Math.sqrt((coarse ? 2e6 : 6e6) / (size.w * size.h));
    return Math.max(moving, Math.min(Math.max(devicePixelRatio, 2), coarse ? 3 : 2, budget));
  };
  const setRatio = r => {
    if (Math.abs(r - size.r) < 0.01) return false;
    size.r = r;
    renderer.setPixelRatio(r);
    renderer.setSize(size.w, size.h, false);
    mirror.size(size.w * r, size.h * r);
    return true;
  };
  const draw = () => {
    mirror.render(camera, look, !view.narrow);
    renderer.render(scene, camera);
  };

  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    size.w = w; size.h = h; size.r = 0;
    setRatio(ratioFor(false));
    camera.aspect = w / h;
    view.narrow = NARROW.matches;
    const width = 5.0, height = 2.75;
    view.dist = Math.max(width / 2 / (TAN * camera.aspect), height / 2 / TAN) + 0.4;
    camera.updateProjectionMatrix();
    needs = true;
  };

  /* ── Chọn món: chuột, chạm, bàn phím ── */
  const ray = new THREE.Raycaster();
  ray.layers.set(1);
  const ndc = new THREE.Vector2();
  let active = null, needs = true, visible = true, drag = null;
  const linkOf = key => links.find(a => a.dataset.k === key);
  const pick = (cx, cy) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(hits, false)[0];
    return hit ? hit.object.userData.key : null;
  };
  // Điện thoại: chỗ máy quay tiến tới khi mở món. Khung nhìn rộng gấp đôi món (món mở ra còn lớn hơn lúc đóng);
  // món ở đầu bếp thì nhìn chéo nhiều hơn món ở giữa, để thấy bên trong phần kéo ra.
  const aim = z => {
    const w = z.frame ? z.frame[0] : THREE.MathUtils.clamp(z.w * 2.3, 1.9, 3.4), h = z.frame ? z.frame[1] : THREE.MathUtils.clamp(z.h * 1.7, 1.3, 2.6);
    focusDist.goal = Math.max(w / 2 / (TAN * camera.aspect), h / 2 / TAN);
    z.hit.getWorldPosition(focusGoal);
    focusGoal.y -= z.drop;
    focusYaw.goal = THREE.MathUtils.clamp((LOOK.x - focusGoal.x) * 0.18, -0.34, 0.34);
    focusTilt.goal = z.tilt;
    if (view.focus < 0.01) { focusAt.copy(focusGoal); focusDist.cur = focusDist.goal; focusYaw.cur = focusYaw.goal; focusTilt.cur = focusTilt.goal; }
  };
  const setActive = key => {
    if (key === active) return;
    if (active) zones.get(active).goal = 0;
    active = key && zones.has(key) ? key : null;
    if (active) {
      zones.get(active).goal = 1;
      const a = linkOf(active);
      cardState.key = active;
      tip.querySelector('b').textContent = a.querySelector('b').textContent;
      tip.querySelector('small').textContent = a.querySelector('small').textContent;
      tip.href = a.href;
      tipW = tip.offsetWidth; tipH = tip.offsetHeight;  // đo một lần khi đổi chữ, không đo mỗi khung hình
      cardState.side = sideFor(zones.get(active));
      aim(zones.get(active));
    }
    links.forEach(l => l.classList.toggle('on', l.dataset.k === active));
    const on = view.narrow && active && linkOf(active), list = on && on.closest('.k3-zones');
    // Đưa nút đang chọn ra giữa hàng, một lần (nút đổi cỡ ngay, không nở dần: kitchen.css)
    const center = () => { if (on.classList.contains('on')) list.scrollTo({ left: on.offsetLeft - (list.clientWidth - on.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' }); };
    if (list) center();
    canvas.style.cursor = active ? 'pointer' : '';
    root.classList.toggle('k3-has', !!active);
    needs = true;
    kick();
  };

  /* ── Tự giới thiệu (21/12): sau màn mở đầu, gian bếp tự mở lần lượt từng món, mỗi món vài giây, đi một vòng rồi nghỉ.
     Rê chuột vào bếp thì nhường cho khách (rời chuột vài giây lại chạy tiếp); bấm, chạm, dùng phím hay cuộn trang là
     dừng hẳn. Điện thoại: máy quay tiến tới từng món như khi khách chạm (chủ shop muốn thấy gần, 21/12), mỗi món lâu hơn
     một chút vì máy quay mất gần một giây để tới.
     Người bật "giảm chuyển động": không chạy. ── */
  const TOUR = ['pantry', 'bowl', 'hood', 'hob', 'pots', 'dish', 'sink', 'bottle', 'spice-up', 'spice', 'bin'].filter(k => zones.has(k) && linkOf(k));
  const tour = { on: false, i: 0, timer: 0, done: reduce || still || !TOUR.length, touched: false };
  const tourStep = () => {
    tour.timer = 0;
    if (tour.done) return;
    if (!visible) { tour.timer = setTimeout(tourStep, 1500); return; }
    if (tour.i >= TOUR.length) { tour.done = true; tour.on = false; setActive(null); return; }
    tour.on = true;
    setActive(TOUR[tour.i++]);
    tour.timer = setTimeout(tourStep, view.narrow ? 3800 : 3000);
  };
  const tourWait = ms => { if (!tour.done) { clearTimeout(tour.timer); tour.timer = setTimeout(tourStep, ms); } };
  const tourHold = () => { clearTimeout(tour.timer); tour.timer = 0; tour.on = false; };       // nhường cho khách, còn chạy tiếp được
  const tourStop = close => {                                                                 // dừng hẳn
    if (tour.done) return;
    const was = tour.on;
    tourHold();
    tour.done = true;
    if (was) { if (close) setActive(null); needs = true; kick(); }
  };
  // Chạm hay bấm ở đâu trong khối bếp cũng dừng. touched: lần chạm này rơi vào lúc bếp đang tự mở một món, nên chạm
  // đúng món đó vẫn chỉ là lần chạm đầu (tiến lại gần), chưa phải lần thứ hai (đi tới danh mục).
  root.addEventListener('pointerdown', () => { tour.touched = tour.on; tourStop(false); }, true);

  canvas.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' && !tour.done) tourHold();
    if (drag) {
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 6) drag.moved = true;
      if (!view.narrow) view.goalYaw = THREE.MathUtils.clamp(drag.yaw - dx * 0.0035, -0.5, 0.5);   // điện thoại: bếp đứng yên
      needs = true;
      return;
    }
    // Rê chuột chỉ chọn món, gian bếp đứng yên (chủ shop không muốn bếp nghiêng theo chuột)
    if (e.pointerType === 'mouse') setActive(pick(e.clientX, e.clientY));
  });
  canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !drag) { setActive(null); tourWait(3500); } });
  canvas.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, yaw: view.goalYaw, moved: false, id: e.pointerId, was: active, toured: tour.touched };   // was: món đang mở lúc đặt tay
  });
  const endDrag = e => {
    if (!drag) return;
    const moved = drag.moved, was = drag.was, toured = drag.toured;
    drag = null;
    view.goalYaw = 0;                                         // thả tay là bếp tự quay về chính diện
    if (moved || e.type === 'pointercancel') return;
    const key = pick(e.clientX, e.clientY);
    if (!key) { setActive(null); return; }
    // Chuột: bấm là đi. Chạm: lần đầu mở món, chạm lại đúng món đó mới đi.
    if (e.pointerType === 'mouse' || (!toured && (key === active || key === was))) location.href = linkOf(key).href;
    else setActive(key);
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  links.forEach(a => a.addEventListener('focus', () => { tourStop(false); setActive(a.dataset.k); }));
  // Hàng nút tên món (điện thoại): chạm lần đầu mở món trong bếp, chạm lại nút đang chọn mới đi tới danh mục.
  // Bàn phím (Enter, e.detail = 0) thì đi luôn, vì Tab tới nút là món đã mở.
  let armed = null;
  links.forEach(a => {
    a.addEventListener('pointerdown', () => { armed = !tour.touched && active === a.dataset.k ? active : null; });
    a.addEventListener('click', e => {
      if (!view.narrow || !e.detail || armed === a.dataset.k) return;
      e.preventDefault();
      setActive(a.dataset.k);
    });
  });
  root.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget)) setActive(null); });

  /* ── Vòng vẽ: chỉ chạy khi có gì đổi; ngoài màn hình hay tab ẩn thì dừng ── */
  let last = performance.now(), frame = 0, power = -1, shownOnce = false;
  const approach = (cur, goal, k, dt) => cur + (goal - cur) * (1 - Math.exp(-k * dt));
  const tick = now => {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    let moving = false;

    if (view.intro < 1) { view.intro = Math.min(1, view.intro + dt / 2.6); moving = true; }
    const intro = 1 - Math.pow(1 - view.intro, 4);
    // Bật đèn: bếp hiện ra trong ánh sáng phòng, rồi dải led dưới tủ trên sáng từ trái sang phải, sau cùng là led chân tủ
    if (power !== view.intro) {
      power = view.intro;
      dimmers.forEach((set, i) => { const k = clamp01((power - 0.36 - i * 0.13) / 0.22); set(k * k * (3 - 2 * k)); });
    }
    for (const k of ['yaw', 'pitch']) {
      const g = k === 'yaw' ? view.goalYaw : view.goalPitch;
      view[k] = approach(view[k], g, drag ? 14 : 5, dt);
      if (Math.abs(view[k] - g) > 1e-4) moving = true;
    }
    // Cuộn trang xuống: máy quay tiến lại gần và cúi nhẹ, gian bếp như mở rộng ra (kiểu Framer)
    // vị trí cuộn được làm mượt (đuổi theo thanh cuộn), không nhảy theo từng nấc con lăn
    if (Math.abs(view.scroll - view.scrollGoal) > 1e-4) { view.scroll = approach(view.scroll, view.scrollGoal, 7, dt); moving = true; }
    else view.scroll = view.scrollGoal;
    const sp = reduce || view.narrow ? 0 : view.scroll;       // điện thoại: không tiến theo cuộn, kẻo cắt mất hai đầu bếp
    // Điện thoại: tiến tới món đang mở; đổi món thì đích trượt sang món mới, đóng món thì lùi về toàn cảnh
    const fGoal = view.narrow && active ? 1 : 0;
    if (Math.abs(view.focus - fGoal) > 1e-3) { view.focus = reduce ? fGoal : approach(view.focus, fGoal, fGoal ? 4.5 : 7, dt); moving = true; }
    else view.focus = fGoal;
    if (view.focus > 0 && (focusAt.distanceToSquared(focusGoal) > 1e-6 || Math.abs(focusDist.cur - focusDist.goal) > 1e-3 || Math.abs(focusTilt.cur - focusTilt.goal) > 1e-3)) {
      const k = reduce ? 1 : 1 - Math.exp(-6 * dt);
      focusAt.lerp(focusGoal, k);
      focusDist.cur += (focusDist.goal - focusDist.cur) * k;
      focusYaw.cur += (focusYaw.goal - focusYaw.cur) * k;
      focusTilt.cur += (focusTilt.goal - focusTilt.cur) * k;
      moving = true;
    }
    const far = view.dist * (1 - 0.22 * sp) + (1 - intro) * 3.2;
    const dist = far + (focusDist.cur - far) * view.focus;
    look.copy(LOOK).lerp(focusAt, view.focus);
    const yaw = view.yaw + (1 - intro) * 0.35 + focusYaw.cur * view.focus, pitch = 0.1 + 0.07 * sp + view.pitch + (1 - intro) * 0.12 + focusTilt.cur * view.focus;
    camera.position.set(look.x + Math.sin(yaw) * dist * Math.cos(pitch), look.y + Math.sin(pitch) * dist, look.z + Math.cos(yaw) * dist * Math.cos(pitch));
    camera.lookAt(look);

    for (const z of zones.values()) {
      if (Math.abs(z.t - z.goal) > 1e-3) {
        z.t = reduce ? z.goal : approach(z.t, z.goal, z.goal ? 6 : 9, dt);   // đóng nhanh hơn mở
        moving = true;
        renderer.shadowMap.needsUpdate = true;
      } else z.t = z.goal;
      z.open(z.t);
      z.edgeMat.opacity = still ? 0 : 0.9 * z.t;
    }

    // Nhãn món: nổi lên ở chỗ món đang mở, mờ đi khi không còn món nào
    const goalCard = active ? 1 : 0;
    if (Math.abs(cardState.t - goalCard) > 1e-3) { cardState.t = approach(cardState.t, goalCard, active ? 7 : 12, dt); moving = true; }
    else cardState.t = goalCard;
    const shown = cardState.t > 0.01 && cardState.key;
    if (shown) {
      // Nhãn đứng cạnh món, không tràn ra ngoài khung vẽ; trượt lên 8px khi hiện
      const r = canvas.getBoundingClientRect();
      const [x, y] = spot(cardState.side, outline(zones.get(cardState.key), r), r);
      const px = clamp(x, TIP_PAD, r.width - TIP_PAD - tipW);
      const py = clamp(y, TIP_TOP, r.height - TIP_PAD - tipH) + (1 - cardState.t) * 8;
      tip.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
      tip.style.opacity = active ? cardState.t : 0;
    }
    tip.style.visibility = shown ? 'visible' : 'hidden';

    // Hết chuyển động: đổi sang độ nét cao và vẽ lại một lần. Không có gì đổi thì khỏi vẽ.
    if (setRatio(ratioFor(!moving)) || moving || needs) draw();
    // Khung hình đầu nặng (gửi dữ liệu lên card đồ họa): cho bếp hiện dần từ hai khung hình sau đó, không thì vài khung
    // đầu của hiệu ứng hiện dần bị khựng
    if (!shownOnce) { shownOnce = true; requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('k3-in'))); }
    needs = moving;
    if (needs && visible) frame = requestAnimationFrame(tick);
  };
  let live = false;                           // chưa biên dịch xong shader thì chưa vẽ
  const kick = () => { if (live && !frame && visible) { last = performance.now(); frame = requestAnimationFrame(tick); } };
  ['pointermove', 'pointerdown', 'pointerup', 'pointerleave'].forEach(t => canvas.addEventListener(t, () => kick()));
  root.addEventListener('focusin', () => kick());
  root.addEventListener('focusout', () => kick());

  addEventListener('scroll', () => {
    if (scrollY > 40) tourStop(true);
    if (reduce || view.narrow) return;        // điện thoại: bếp không đổi theo cuộn, vẽ lại chỉ làm trang cuộn giật
    const r = root.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (innerHeight * 0.35 - r.top) / r.height));
    if (Math.abs(p - view.scrollGoal) > 1e-4) { view.scrollGoal = p; needs = true; kick(); }
  }, { passive: true });

  new IntersectionObserver(([e]) => { visible = e.isIntersecting && !document.hidden; if (visible) { needs = true; kick(); } }).observe(root);
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; if (visible) { needs = true; kick(); } });
  new ResizeObserver(() => { fit(); kick(); }).observe(canvas);

  root.classList.add('k3-on');
  fit();
  /* Lần vẽ đầu phải biên dịch shader, trang đứng lại vài trăm ms (điện thoại lâu hơn). compileAsync cho trình duyệt
     biên dịch song song ở nền; xong mới vẽ khung hình đầu và cho bếp hiện dần. */
  const go = () => { live = true; kick(); tourWait(4200); };
  if (!view.narrow) mirror.warm();
  renderer.compileAsync(scene, camera).then(go, go);
}
