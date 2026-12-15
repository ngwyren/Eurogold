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

   Đồ họa: vân đá, gỗ, bê tông vẽ bằng canvas (không tải ảnh). Sau khi vẽ lần đầu, nạp thêm phần hậu kỳ
   (addons/postprocessing): phát sáng cho đèn led và bếp, khử răng cưa FXAA.
   Thẻ ảnh sản phẩm vẽ riêng sau hậu kỳ để giữ đúng màu trắng. */
import * as THREE from '../vendor/three/three.module.js';
import { RoomEnvironment } from '../vendor/three/addons/RoomEnvironment.js';
import { RoundedBoxGeometry } from '../vendor/three/addons/RoundedBoxGeometry.js';

const root = document.querySelector('[data-kitchen]');
if (root) start(root);

function start(root) {
  const canvas = root.querySelector('.k3-canvas');
  const tip = root.querySelector('.k3-tip');
  const links = [...root.querySelectorAll('.k3-zones a[data-k]')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    return;                                   // không có WebGL: giữ lưới ô danh mục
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
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;

  /* ── Vật liệu: tủ đen mờ, mặt đá trắng vân xám, sàn bê tông bóng nhẹ, tường thạch cao tối, thép xước, kính đen ── */
  const marbleTex = paint(2048, 340, marble);
  const splashTex = paint(2048, 300, marble);
  const frontRough = paint(256, 256, grain(118, 26), { color: false });
  const floorTex = paint(512, 512, grain(22, 10, 40), { repeat: [14, 9] });
  const floorRough = paint(512, 512, grain(120, 60, 30), { repeat: [9, 6], color: false });
  const wallTex = paint(512, 512, grain(20, 6, 24), { repeat: [10, 3] });
  const woodTex = paint(256, 512, wood);
  const M = {
    front: new THREE.MeshPhysicalMaterial({ color: '#1c1d21', roughness: 1, roughnessMap: frontRough, metalness: 0.06, clearcoat: 0.2, clearcoatRoughness: 0.55 }),
    body: new THREE.MeshStandardMaterial({ color: '#0f1012', roughness: 0.8 }),
    inner: new THREE.MeshStandardMaterial({ color: '#2a2c31', roughness: 0.7 }),
    stone: new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: marbleTex, roughness: 0.24, clearcoat: 0.5, clearcoatRoughness: 0.18 }),
    splash: new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: splashTex, roughness: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.25 }),
    wall: new THREE.MeshStandardMaterial({ color: '#ffffff', map: wallTex, roughness: 0.92 }),
    floor: new THREE.MeshStandardMaterial({ color: '#ffffff', map: floorTex, roughness: 1, roughnessMap: floorRough, metalness: 0.0 }),
    wood: new THREE.MeshStandardMaterial({ color: '#ffffff', map: woodTex, roughness: 0.6 }),
    leaf: new THREE.MeshStandardMaterial({ color: '#2f5a3a', roughness: 0.7 }),
    pot: new THREE.MeshStandardMaterial({ color: '#e9e7e2', roughness: 0.55 }),
    steel: new THREE.MeshStandardMaterial({ color: '#d3d6dc', roughness: 0.26, metalness: 1 }),
    steelDark: new THREE.MeshStandardMaterial({ color: '#9ea3ab', roughness: 0.38, metalness: 1 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#050506', roughness: 0.06, metalness: 0.1, clearcoat: 1 }),
    led: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.4, 3.4) }),          // sáng hơn 1: hậu kỳ cho phát sáng
    ledBlue: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 2.6, 10) }),
    china: new THREE.MeshStandardMaterial({ color: '#f4f3ef', roughness: 0.35 }),
  };

  const rbox = (w, h, d, mat, r = 0.006) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)), mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const at = (obj, x, y, z) => { obj.position.set(x, y, z); return obj; };
  const kitchen = new THREE.Group();
  scene.add(kitchen);

  /* ── Phòng: sàn, tường, trần tối ── */
  const floor = at(new THREE.Mesh(new THREE.PlaneGeometry(30, 20), M.floor), 0, 0, 4);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const wall = at(new THREE.Mesh(new THREE.PlaneGeometry(30, 8), M.wall), 0, 4, 0);
  wall.receiveShadow = true;
  scene.add(wall);

  /* ── Khung tủ dưới, mặt đá, chân tủ, ốp tường ── */
  const BASE_Y = 0.1, BASE_TOP = 0.86, FRONT_Z = 0.6;
  kitchen.add(at(rbox(4.0, BASE_TOP - BASE_Y, 0.57, M.body, 0.002), 0.3, (BASE_Y + BASE_TOP) / 2, 0.285));
  kitchen.add(at(rbox(4.6, BASE_Y, 0.52, M.body, 0.002), 0, BASE_Y / 2, 0.26));
  kitchen.add(at(rbox(4.04, 0.04, 0.64, M.stone, 0.004), 0.3, BASE_TOP + 0.02, 0.32));
  kitchen.add(at(rbox(4.0, 0.55, 0.012, M.splash, 0.002), 0.3, BASE_TOP + 0.04 + 0.275, 0.006));

  /* ── Tủ trên: khung, đèn led dưới đáy ── */
  const UP_Y = 1.45, UP_TOP = 2.18, UP_Z = 0.36;
  kitchen.add(at(rbox(0.95, UP_TOP - UP_Y, 0.34, M.body, 0.002), -1.225, (UP_Y + UP_TOP) / 2, 0.17));
  kitchen.add(at(rbox(2.15, UP_TOP - UP_Y, 0.34, M.body, 0.002), 1.225, (UP_Y + UP_TOP) / 2, 0.17));
  const ledLights = [];
  for (const [x0, x1] of [[-1.68, -0.77], [0.17, 2.28]]) {
    const strip = at(new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.006, 0.012), M.led), (x0 + x1) / 2, UP_Y - 0.004, 0.3);
    kitchen.add(strip);
    const n = Math.max(1, Math.round((x1 - x0) / 0.75));
    for (let i = 0; i < n; i++) {
      const s = new THREE.SpotLight('#ffe6c2', 1.6, 1.6, 1.15, 0.85, 1.2);
      s.position.set(x0 + (i + 0.5) * (x1 - x0) / n, UP_Y - 0.02, 0.28);
      s.target.position.set(s.position.x, BASE_TOP, 0.05);
      kitchen.add(s, s.target);
      ledLights.push(s);
    }
  }

  /* ── Kệ mở bên phải tủ trên: vài chiếc bát đĩa trang trí ── */
  for (const y of [1.7, 1.95]) kitchen.add(at(rbox(0.88, 0.02, 0.32, M.front, 0.003), 1.86, y, 0.18));
  const bowl = new THREE.CylinderGeometry(0.075, 0.05, 0.05, 32);
  [[1.6, 1.735], [1.62, 1.785], [1.8, 1.985], [2.05, 1.735]].forEach(([x, y]) => {
    const b = at(new THREE.Mesh(bowl, M.china), x, y, 0.2); b.castShadow = true; kitchen.add(b);
  });
  const jar = at(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.18, 24), M.steelDark), 2.1, 2.05, 0.2);
  jar.castShadow = true; kitchen.add(jar);

  /* ── Đồ trên mặt đá: thớt gỗ dựa tường, ấm đun thép, chậu cây nhỏ (cho gian bếp có hơi người) ── */
  {
    const board = at(rbox(0.32, 0.42, 0.022, M.wood, 0.02), -1.35, BASE_TOP + 0.04 + 0.21, 0.05);
    board.rotation.x = -0.12;
    const board2 = at(rbox(0.24, 0.32, 0.02, M.wood, 0.02), -1.12, BASE_TOP + 0.04 + 0.16, 0.06);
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

  /* ── Led xanh chân tủ: dải sáng dưới chân tủ dưới, hắt một vệt xanh mờ ra sàn (vẽ giả, không tốn đèn) ── */
  {
    kitchen.add(at(new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.008, 0.01), M.ledBlue), 0.3, 0.012, 0.53));
    const glow = paint(512, 128, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(61,123,255,0.85)'); grd.addColorStop(0.25, 'rgba(61,123,255,0.28)'); grd.addColorStop(1, 'rgba(61,123,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      // hai đầu tan dần, không thành mép cắt thẳng
      g.globalCompositeOperation = 'destination-in';
      const side = g.createLinearGradient(0, 0, w, 0);
      side.addColorStop(0, 'rgba(0,0,0,0)'); side.addColorStop(0.12, '#000'); side.addColorStop(0.88, '#000'); side.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = side; g.fillRect(0, 0, w, h);
    }, { color: true });
    glow.wrapS = glow.wrapT = THREE.ClampToEdgeWrapping;
    const pool = at(new THREE.Mesh(new THREE.PlaneGeometry(4.5, 0.85), new THREE.MeshBasicMaterial({
      map: glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.4 })), 0.3, 0.003, 0.53 + 0.425);
    pool.rotation.x = -Math.PI / 2;          // mép sáng (trên canvas) quay về phía chân tủ
    kitchen.add(pool);
  }

  /* ── Món bấm được ──
     Mỗi món: phần chuyển động (move), viền xanh (edge), vùng bấm vô hình phủ rộng (hit), chỗ thẻ ảnh bay ra (card),
     hàm open(t) đặt trạng thái theo t từ 0 (đóng) tới 1 (mở). */
  const EDGE = '#3d7bff';
  const zones = new Map();
  const hits = [];
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const zone = (key, { hit, card, open, edges = [] }) => {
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
    zones.set(key, { key, t: 0, goal: 0, card: new THREE.Vector3(...card), open, edgeMat: mat });
  };

  // Mặt ngăn kéo / cánh tủ dưới: khối mỏng có tay nắm thép mảnh ở mép trên
  const front = (w, h, handle = true) => {
    const g = new THREE.Group();
    g.add(rbox(w - 0.006, h - 0.006, 0.02, M.front, 0.004));
    if (handle) g.add(at(rbox(w * 0.72, 0.008, 0.014, M.steel, 0.003), 0, h / 2 - 0.035, 0.016));
    return g;
  };
  // Khay bên trong (giỏ, rổ) đi theo ngăn kéo: đáy và bốn thành mỏng
  const tray = (w, h, d, mat = M.inner) => {
    const g = new THREE.Group();
    g.add(at(rbox(w, 0.012, d, mat, 0.002), 0, -h / 2, 0));
    g.add(at(rbox(w, h, 0.01, mat, 0.002), 0, 0, -d / 2));
    g.add(at(rbox(0.01, h, d, mat, 0.002), -w / 2, 0, 0));
    g.add(at(rbox(0.01, h, d, mat, 0.002), w / 2, 0, 0));
    return g;
  };
  const ease = t => 1 - Math.pow(1 - t, 3);

  // Tủ kho cao: cả mặt tủ kéo ra cùng các tầng giỏ
  {
    const x = -2.0, w = 0.6, y0 = BASE_Y, y1 = UP_TOP, h = y1 - y0;
    kitchen.add(at(rbox(w, h, 0.58, M.body, 0.002), x, (y0 + y1) / 2, 0.29));
    const move = at(new THREE.Group(), x, (y0 + y1) / 2, FRONT_Z - 0.01);
    const f = front(w, h, false);
    f.add(at(rbox(0.012, 0.5, 0.014, M.steel, 0.003), w / 2 - 0.05, 0.05, 0.016));
    move.add(f);
    for (const y of [-0.75, -0.3, 0.15, 0.6]) move.add(at(tray(w - 0.08, 0.12, 0.46, M.steelDark), 0, y, -0.25));
    kitchen.add(move);
    zone('pantry', {
      hit: [x - w / 2 - 0.02, y0, x + w / 2, y1, FRONT_Z + 0.02], card: [x + 0.15, 1.35, 1.25],
      edges: [[f, w, h, 0.02]],
      open: t => { move.position.z = FRONT_Z - 0.01 + 0.5 * ease(t); },
    });
  }

  // Tủ dưới, trái sang phải: ngăn xoong nồi, giá gia vị rút, bếp + lò, máy rửa bát, chậu (2 cánh), thùng rác, ngăn kéo
  const baseFront = (x, w, y0, y1, handle) => at(front(w, y1 - y0, handle), x, (y0 + y1) / 2, FRONT_Z);
  {
    // Ngăn xoong nồi: hai ngăn, ngăn dưới (to) kéo ra cùng giỏ
    const x = -1.3, w = 0.8;
    kitchen.add(baseFront(x, w, 0.5, BASE_TOP - 0.02, true));
    const move = at(new THREE.Group(), x, 0.3, FRONT_Z);
    const f = front(w, 0.4);
    move.add(f, at(tray(w - 0.1, 0.22, 0.46, M.steelDark), 0, 0.0, -0.26));
    kitchen.add(move);
    zone('pots', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02], card: [x, 0.95, 1.3],
      edges: [[f, w, 0.4, 0.02]],
      open: t => { move.position.z = FRONT_Z + 0.42 * ease(t); },
    });
  }
  {
    // Giá gia vị rút dọc khe hẹp
    const x = -0.75, w = 0.3, h = BASE_TOP - 0.02 - BASE_Y;
    const move = at(new THREE.Group(), x, BASE_Y + h / 2, FRONT_Z);
    const f = front(w, h);
    move.add(f);
    for (const y of [-0.22, 0.08]) move.add(at(tray(w - 0.06, 0.1, 0.44, M.steelDark), 0, y, -0.25));
    kitchen.add(move);
    zone('spice', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02], card: [x - 0.05, 1.0, 1.35],
      edges: [[f, w, h, 0.02]],
      open: t => { move.position.z = FRONT_Z + 0.45 * ease(t); },
    });
  }
  {
    // Bếp từ trên mặt đá (vòng nấu đỏ lên khi mở) và lò nướng bên dưới
    const x = -0.3, w = 0.6;
    kitchen.add(baseFront(x, w, BASE_Y, 0.2, true));
    const oven = at(new THREE.Group(), x, 0.48, FRONT_Z);
    oven.add(rbox(w - 0.006, 0.56, 0.02, M.glass, 0.004));
    oven.add(at(rbox(0.44, 0.012, 0.03, M.steel, 0.004), 0, 0.22, 0.025));
    kitchen.add(oven);
    const hob = at(rbox(0.56, 0.008, 0.5, M.glass, 0.003), x, BASE_TOP + 0.044, 0.32);
    kitchen.add(hob);
    const rings = [];
    [[-0.14, 0.09, 0.09], [0.13, 0.09, 0.07], [-0.14, -0.12, 0.07], [0.13, -0.12, 0.09]].forEach(([dx, dz, r]) => {
      const m = new THREE.MeshStandardMaterial({ color: '#202020', emissive: '#ff4d12', emissiveIntensity: 0, roughness: 0.4 });
      const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.55, r, 48), m);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x + dx, BASE_TOP + 0.0495, 0.32 + dz);
      kitchen.add(ring);
      rings.push(m);
    });
    zone('hob', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP + 0.1, FRONT_Z + 0.02], card: [x, 1.3, 1.25],
      edges: [[oven, w, 0.56, 0.02]],
      open: t => rings.forEach((m, i) => { m.emissiveIntensity = 6 * Math.max(0, Math.min(1, t * 1.4 - i * 0.12)); }),
    });
  }
  {
    // Máy rửa bát âm tủ: cánh lật xuống quanh mép dưới
    const x = 0.3, w = 0.6, h = BASE_TOP - 0.02 - BASE_Y;
    const hinge = at(new THREE.Group(), x, BASE_Y, FRONT_Z);
    const f = at(front(w, h), 0, h / 2, 0);
    hinge.add(f);
    kitchen.add(hinge);
    const racks = at(new THREE.Group(), x, 0.32, 0.3);
    racks.add(at(tray(w - 0.1, 0.12, 0.46, M.steel), 0, 0, 0), at(tray(w - 0.1, 0.1, 0.46, M.steel), 0, 0.26, 0));
    kitchen.add(racks);
    zone('dish', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02], card: [x, 1.05, 1.35],
      edges: [[f, w, h, 0.02]],
      open: t => { hinge.rotation.x = 1.25 * ease(t); racks.position.z = 0.3 + 0.18 * ease(Math.max(0, t * 1.3 - 0.3)); },
    });
  }
  {
    // Chậu rửa (mặt đá) + vòi; dưới chậu hai cánh mở ra hai bên, bên trong là giá chai lọ tẩy rửa
    const x = 1.0, w = 0.8, h = BASE_TOP - 0.02 - BASE_Y;
    const basin = at(rbox(0.62, 0.006, 0.4, M.steelDark, 0.03), x, BASE_TOP + 0.042, 0.33);
    kitchen.add(basin);
    const spout = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.26, 0), new THREE.Vector3(0, 0.36, 0.06),
      new THREE.Vector3(0, 0.34, 0.16), new THREE.Vector3(0, 0.27, 0.19),
    ]);
    const faucet = at(new THREE.Mesh(new THREE.TubeGeometry(spout, 40, 0.012, 12), M.steel), x, BASE_TOP + 0.04, 0.1);
    faucet.castShadow = true;
    kitchen.add(faucet);
    kitchen.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.03, 24), M.steel), x, BASE_TOP + 0.055, 0.1));
    const waterMat = new THREE.MeshPhysicalMaterial({ color: '#cfe4ff', roughness: 0.05, transparent: true, opacity: 0, transmission: 0.4 });
    const water = at(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.26, 12), waterMat), x, BASE_TOP + 0.04 + 0.27 - 0.13, 0.29);
    kitchen.add(water);
    zone('sink', {
      hit: [x - w / 2, BASE_TOP, x + w / 2, BASE_TOP + 0.42, 0.45], card: [x - 0.05, 1.42, 1.1],
      edges: [[basin, 0.62, 0.006, 0.4]],
      open: t => { waterMat.opacity = 0.75 * t; water.scale.y = Math.max(0.001, t); water.position.y = BASE_TOP + 0.31 - 0.13 * t; },
    });

    const left = at(new THREE.Group(), x - w / 2, BASE_Y + h / 2, FRONT_Z);
    const right = at(new THREE.Group(), x + w / 2, BASE_Y + h / 2, FRONT_Z);
    const fl = at(front(w / 2, h), w / 4, 0, 0), fr = at(front(w / 2, h), -w / 4, 0, 0);
    left.add(fl); right.add(fr);
    kitchen.add(left, right);
    const rack = at(tray(w - 0.14, 0.14, 0.4, M.steel), x, 0.3, 0.3);
    rack.add(...[-0.2, -0.07, 0.07, 0.2].map((dx, i) => {
      const b = at(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2 - i * 0.02, 20),
        new THREE.MeshStandardMaterial({ color: ['#e9eef7', '#3d7bff', '#f2f1ec', '#9aa3b2'][i], roughness: 0.3 })), dx, 0.06, 0);
      b.castShadow = true;
      return b;
    }));
    kitchen.add(rack);
    zone('bottle', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02], card: [x + 0.05, 0.85, 1.4],
      edges: [[fl, w / 2, h, 0.02], [fr, w / 2, h, 0.02]],
      open: t => { left.rotation.y = -1.7 * ease(t); right.rotation.y = 1.7 * ease(t); rack.position.z = 0.3 + 0.12 * ease(t); },
    });
  }
  {
    // Thùng rác rút: mặt tủ kéo ra cùng hai thùng
    const x = 1.625, w = 0.45, h = BASE_TOP - 0.02 - BASE_Y;
    const move = at(new THREE.Group(), x, BASE_Y + h / 2, FRONT_Z);
    const f = front(w, h);
    move.add(f);
    [-0.1, 0.1].forEach(dx => move.add(at(rbox(0.17, 0.4, 0.36, new THREE.MeshStandardMaterial({ color: dx < 0 ? '#e8e8e6' : '#2f3238', roughness: 0.5 }), 0.03), dx, -0.12, -0.24)));
    kitchen.add(move);
    zone('bin', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02], card: [x + 0.1, 0.95, 1.35],
      edges: [[f, w, h, 0.02]],
      open: t => { move.position.z = FRONT_Z + 0.42 * ease(t); },
    });
  }
  // Ngăn kéo cuối dãy (không bấm)
  kitchen.add(baseFront(2.075, 0.45, BASE_Y, 0.48, true), baseFront(2.075, 0.45, 0.48, BASE_TOP - 0.02, true));

  {
    // Giá bát nâng hạ: cánh tủ lật lên quanh mép trên, giá bát hạ xuống và ra trước
    const x = -1.225, w = 0.95, h = UP_TOP - UP_Y;
    const hinge = at(new THREE.Group(), x, UP_TOP, UP_Z);
    const f = at(front(w, h, false), 0, -h / 2, 0);
    hinge.add(f);
    kitchen.add(hinge);
    const rack = at(new THREE.Group(), x, 1.82, 0.17);
    rack.add(tray(w - 0.12, 0.08, 0.28, M.steel), at(tray(w - 0.12, 0.08, 0.28, M.steel), 0, 0.2, 0));
    [-0.26, -0.13, 0, 0.13, 0.26].forEach(dx => rack.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.01, 28), M.china), dx, 0.05, 0)));
    kitchen.add(rack);
    zone('bowl', {
      hit: [x - w / 2, UP_Y, x + w / 2, UP_TOP, UP_Z + 0.02], card: [x + 0.1, 1.55, 1.1],
      edges: [[f, w, h, 0.02]],
      open: t => {
        hinge.rotation.x = -1.35 * ease(Math.min(1, t * 1.25));
        const r = ease(Math.max(0, t * 1.25 - 0.25));
        rack.position.set(x, 1.82 - 0.3 * r, 0.17 + 0.28 * r);
      },
    });
  }
  {
    // Máy hút mùi: mặt kính nghiêng, ống khói lên trần; mở thì đèn dưới máy bật
    const x = -0.3;
    const hood = at(new THREE.Group(), x, 1.72, 0.25);
    const glass = rbox(0.6, 0.34, 0.03, M.glass, 0.006);
    glass.rotation.x = -0.42;
    hood.add(at(glass, 0, 0, 0.06), at(rbox(0.6, 0.06, 0.42, M.front, 0.004), 0, -0.17, 0));
    kitchen.add(hood);
    kitchen.add(at(rbox(0.26, 1.2, 0.26, M.front, 0.004), x, 2.48, 0.15));
    const lamp = new THREE.SpotLight('#fff1d6', 0, 1.6, 0.8, 0.6, 1.2);
    lamp.position.set(x, 1.53, 0.3);
    lamp.target.position.set(x, BASE_TOP, 0.32);
    kitchen.add(lamp, lamp.target);
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#3a3a3a' });
    [-0.15, 0.15].forEach(dx => {
      const b = at(new THREE.Mesh(new THREE.CircleGeometry(0.02, 20), bulbMat), x + dx, 1.548, 0.3);
      b.rotation.x = Math.PI / 2;
      kitchen.add(b);
    });
    const off = new THREE.Color('#3a3a3a'), on = new THREE.Color(6, 5.4, 4.4);
    zone('hood', {
      hit: [x - 0.32, 1.45, x + 0.32, 2.6, 0.5], card: [x + 0.05, 1.95, 1.05],
      edges: [[hood, 0.6, 0.4, 0.42]],
      open: t => { lamp.intensity = 6 * t; bulbMat.color.lerpColors(off, on, t); },
    });
  }
  {
    // Giá gia vị nâng hạ (tủ trên bên phải bếp): cánh mở quanh bản lề trái, giá hạ xuống
    const x = 0.6, w = 0.86, h = UP_TOP - UP_Y;
    const hinge = at(new THREE.Group(), x - w / 2, (UP_Y + UP_TOP) / 2, UP_Z);
    const f = at(front(w, h, false), w / 2, 0, 0);
    hinge.add(f);
    kitchen.add(hinge);
    const rack = at(tray(w - 0.14, 0.12, 0.26, M.steel), x, 1.86, 0.17);
    [-0.25, -0.12, 0, 0.12, 0.25].forEach(dx => rack.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.11, 16), M.china), dx, 0.05, 0)));
    kitchen.add(rack);
    kitchen.add(baseFrontUpper(1.2 + 0.075, 0.25));
    zone('spice-up', {
      hit: [x - w / 2, UP_Y, x + w / 2, UP_TOP, UP_Z + 0.02], card: [x + 0.05, 1.55, 1.1],
      edges: [[f, w, h, 0.02]],
      open: t => {
        hinge.rotation.y = -1.6 * ease(Math.min(1, t * 1.2));
        const r = ease(Math.max(0, t * 1.25 - 0.25));
        rack.position.set(x, 1.86 - 0.26 * r, 0.17 + 0.22 * r);
      },
    });
  }
  function baseFrontUpper(x, w) {   // cánh tủ trên cố định cạnh giá gia vị
    return at(front(w, UP_TOP - UP_Y, false), x, (UP_Y + UP_TOP) / 2, UP_Z);
  }

  /* ── Ánh sáng: một nguồn chính đổ bóng mềm từ trên trái, ánh sáng nền rất nhẹ ── */
  scene.add(new THREE.HemisphereLight('#dfe6ff', '#0b0b0c', 0.25));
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
  const rim = new THREE.DirectionalLight('#9db8ff', 0.5);
  rim.position.set(3.5, 2.5, 3);
  scene.add(rim);

  /* ── Thẻ ảnh sản phẩm: khung trắng bo góc, ảnh vuông bên trong, luôn quay về phía người xem ── */
  const cardShape = (() => {
    const s = 0.44, r = 0.04, h = s / 2, p = new THREE.Shape();
    p.moveTo(-h + r, -h); p.lineTo(h - r, -h); p.quadraticCurveTo(h, -h, h, -h + r); p.lineTo(h, h - r);
    p.quadraticCurveTo(h, h, h - r, h); p.lineTo(-h + r, h); p.quadraticCurveTo(-h, h, -h, h - r); p.lineTo(-h, -h + r);
    p.quadraticCurveTo(-h, -h, -h + r, -h);
    return new THREE.ShapeGeometry(p, 8);
  })();
  const card = new THREE.Group();
  const cardBg = new THREE.Mesh(cardShape, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, toneMapped: false }));
  // Luôn có map (ô trắng 1 điểm khi chưa có ảnh): đổi ảnh chỉ đổi texture, không phải dịch lại shader giữa chừng
  const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  blank.colorSpace = THREE.SRGBColorSpace;      // cùng kiểu với ảnh thật, để dùng chung một shader
  blank.needsUpdate = true;
  const photoMat = new THREE.MeshBasicMaterial({ color: '#ffffff', map: blank, transparent: true, opacity: 0, toneMapped: false });
  const photo = at(new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), photoMat), 0, 0, 0.002);
  card.add(cardBg, photo);
  card.renderOrder = 20;
  cardBg.renderOrder = photo.renderOrder = 20;
  cardBg.material.depthTest = photoMat.depthTest = false;
  card.visible = false;
  const overlay = new THREE.Scene();             // vẽ sau hậu kỳ: không bị tone map, không phát sáng
  overlay.add(card);
  // Ảnh sản phẩm giải nén ở luồng phụ (ImageBitmap) rồi mới đưa lên GPU: lần đầu thẻ hiện không bị khựng ~200 ms
  // vì giải nén JPEG giữa khung hình. ImageBitmap không lật được lúc tải lên, nên lật sẵn khi giải nén.
  const textures = new Map();
  const texture = a => {
    if (!textures.has(a)) {
      const img = a.querySelector('img');
      let tex = null;
      if (img) {
        tex = new THREE.Texture();
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.flipY = false;
        fetch(img.getAttribute('src')).then(r => r.blob())
          .then(b => createImageBitmap(b, { imageOrientation: 'flipY' }))
          .then(bmp => { tex.image = bmp; tex.needsUpdate = true; renderer.initTexture(tex); needs = true; kick(); })
          .catch(() => {});
      }
      textures.set(a, tex);
    }
    return textures.get(a);
  };
  const cardState = { t: 0, key: null };

  /* ── Máy quay: đặt vừa khung theo tỉ lệ khung hình; điện thoại dọc thì cắt bớt hai bên (kéo ngang để xem) ── */
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  const LOOK = new THREE.Vector3(0.05, 1.08, 0.3);
  const view = { yaw: 0, pitch: 0, dist: 8, goalYaw: 0, goalPitch: 0, intro: reduce ? 1 : 0, scroll: 0, scrollGoal: 0 };
  /* ── Hậu kỳ: nạp sau lần vẽ đầu. Chỉ phát sáng (led, bếp đỏ, đèn hút mùi) + khử răng cưa FXAA.
     Đã đo (Chrome, M1 Pro, 1440px): bóng góc khuất GTAO tốn ~5 ms/khung, khử răng cưa MSAA trên ảnh nền HDR gây giật
     tới 30 ms; bỏ hai thứ đó thì mỗi khung còn ~7 ms, đủ 60 khung/giây khi cuộn và rê chuột. ── */
  let post = null;
  // Độ nét: 1.5 lần là đủ mịn; vẽ 2 lần trên màn Retina tốn gần gấp đôi mà mắt khó thấy khác
  const ratio = () => Math.min(devicePixelRatio, 1.5);
  const loadPost = async () => {
    // đường dẫn viết đủ (không ghép chuỗi) để tools/export_static.py lần theo và chép kèm
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { FXAAPass }] = await Promise.all([
      import('../vendor/three/addons/postprocessing/EffectComposer.js'),
      import('../vendor/three/addons/postprocessing/RenderPass.js'),
      import('../vendor/three/addons/postprocessing/UnrealBloomPass.js'),
      import('../vendor/three/addons/postprocessing/OutputPass.js'),
      import('../vendor/three/addons/postprocessing/FXAAPass.js')]);
    const w = canvas.clientWidth, h = canvas.clientHeight, pr = ratio();
    const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType }));
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    composer.addPass(new RenderPass(scene, camera));
    // ngưỡng cao (1.7): chỉ led, bếp đỏ, đèn hút mùi phát sáng; mặt đá trắng dưới đèn thì không
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.4, 1.7));
    composer.addPass(new OutputPass());
    composer.addPass(new FXAAPass());           // sau OutputPass: FXAA làm việc trên màu đã ra màn hình
    post = composer;
    // Vẽ trước thẻ ảnh một lần, trong suốt: card đồ họa dựng sẵn bộ vẽ, lần rê chuột đầu tiên khỏi khựng ~100 ms
    card.position.copy(LOOK);
    card.visible = true;
    draw();
    card.visible = false;
    needs = true; kick();
  };
  const draw = () => {
    if (post) post.render(); else renderer.render(scene, camera);
    if (card.visible) {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(overlay, camera);
      renderer.autoClear = true;
    }
  };

  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(ratio());
    renderer.setSize(w, h, false);
    if (post) { post.setPixelRatio(ratio()); post.setSize(w, h); }
    camera.aspect = w / h;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const width = camera.aspect < 1 ? 3.3 : 5.0, height = 2.75;
    view.dist = Math.max(width / 2 / (tan * camera.aspect), height / 2 / tan) + 0.4;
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
  const setActive = key => {
    if (key === active) return;
    if (active) zones.get(active).goal = 0;
    active = key && zones.has(key) ? key : null;
    if (active) {
      zones.get(active).goal = 1;
      const a = linkOf(active);
      const tex = texture(a);
      photoMat.map = tex || blank;
      cardState.key = active;
      tip.querySelector('b').textContent = a.querySelector('b').textContent;
      tip.querySelector('small').textContent = a.querySelector('small').textContent;
      tip.href = a.href;
    }
    canvas.style.cursor = active ? 'pointer' : '';
    root.classList.toggle('k3-has', !!active);
    needs = true;
    kick();
  };

  canvas.addEventListener('pointermove', e => {
    if (drag) {
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 6) drag.moved = true;
      view.goalYaw = THREE.MathUtils.clamp(drag.yaw - dx * 0.0035, -0.5, 0.5);
      needs = true;
      return;
    }
    if (e.pointerType === 'mouse') {
      setActive(pick(e.clientX, e.clientY));
      const r = canvas.getBoundingClientRect();
      if (!reduce) {
        view.goalYaw = (((e.clientX - r.left) / r.width) - 0.5) * -0.14;
        view.goalPitch = (((e.clientY - r.top) / r.height) - 0.5) * 0.06;
      }
    }
  });
  canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !drag) { setActive(null); view.goalYaw = view.goalPitch = 0; } });
  canvas.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, yaw: view.goalYaw, moved: false, id: e.pointerId };
  });
  const endDrag = e => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    if (e.pointerType !== 'mouse') view.goalYaw = 0;          // chạm: thả ra thì bếp tự quay về
    if (moved || e.type === 'pointercancel') return;
    const key = pick(e.clientX, e.clientY);
    if (!key) { setActive(null); return; }
    // Chuột: bấm là đi. Chạm: lần đầu mở món, chạm lại đúng món đó mới đi.
    if (e.pointerType === 'mouse' || key === active) location.href = linkOf(key).href;
    else setActive(key);
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  links.forEach(a => a.addEventListener('focus', () => setActive(a.dataset.k)));
  root.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget)) setActive(null); });

  /* ── Vòng vẽ: chỉ chạy khi có gì đổi; ngoài màn hình hay tab ẩn thì dừng ── */
  const tmp = new THREE.Vector3();
  let last = performance.now(), frame = 0;
  const approach = (cur, goal, k, dt) => cur + (goal - cur) * (1 - Math.exp(-k * dt));
  const tick = now => {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    let moving = false;

    if (view.intro < 1) { view.intro = Math.min(1, view.intro + dt / 2.2); moving = true; }
    const intro = 1 - Math.pow(1 - view.intro, 4);
    for (const k of ['yaw', 'pitch']) {
      const g = k === 'yaw' ? view.goalYaw : view.goalPitch;
      view[k] = approach(view[k], g, drag ? 14 : 5, dt);
      if (Math.abs(view[k] - g) > 1e-4) moving = true;
    }
    // Cuộn trang xuống: máy quay tiến lại gần và cúi nhẹ, gian bếp như mở rộng ra (kiểu Framer)
    // vị trí cuộn được làm mượt (đuổi theo thanh cuộn), không nhảy theo từng nấc con lăn
    if (Math.abs(view.scroll - view.scrollGoal) > 1e-4) { view.scroll = approach(view.scroll, view.scrollGoal, 7, dt); moving = true; }
    else view.scroll = view.scrollGoal;
    const sp = reduce ? 0 : view.scroll;
    const dist = view.dist * (1 - 0.22 * sp) + (1 - intro) * 3.2;
    const yaw = view.yaw + (1 - intro) * 0.35, pitch = 0.1 + 0.07 * sp + view.pitch + (1 - intro) * 0.12;
    camera.position.set(LOOK.x + Math.sin(yaw) * dist * Math.cos(pitch), LOOK.y + Math.sin(pitch) * dist, LOOK.z + Math.cos(yaw) * dist * Math.cos(pitch));
    camera.lookAt(LOOK);

    for (const z of zones.values()) {
      if (Math.abs(z.t - z.goal) > 1e-3) {
        z.t = reduce ? z.goal : approach(z.t, z.goal, z.goal ? 6 : 9, dt);   // đóng nhanh hơn mở
        moving = true;
        renderer.shadowMap.needsUpdate = true;
      } else z.t = z.goal;
      z.open(z.t);
      z.edgeMat.opacity = 0.9 * z.t;
    }

    // Thẻ ảnh: bay ra từ món đang mở, thu về khi không còn món nào
    const goalCard = active ? 1 : 0;
    if (Math.abs(cardState.t - goalCard) > 1e-3) { cardState.t = approach(cardState.t, goalCard, active ? 7 : 12, dt); moving = true; }
    else cardState.t = goalCard;
    const shown = cardState.t > 0.01 && cardState.key;
    card.visible = !!shown;
    if (shown) {
      const z = zones.get(cardState.key);
      const s = 0.7 + 0.3 * cardState.t;
      card.position.copy(z.card);
      card.position.y += (1 - cardState.t) * -0.08;
      card.scale.setScalar(s);
      card.quaternion.copy(camera.quaternion);
      cardBg.material.opacity = cardState.t;
      photoMat.opacity = photoMat.map !== blank && photoMat.map.image ? cardState.t : 0;
      // Nhãn HTML bám mép phải thẻ; khung hẹp (điện thoại) thì nằm giữa, dưới thẻ (kitchen.css dịch -50%)
      const r = canvas.getBoundingClientRect();
      if (r.width > 600) tmp.set(0.24 * s, 0.2 * s, 0); else tmp.set(0, -0.25 * s, 0);
      tmp.applyQuaternion(card.quaternion).add(card.position).project(camera);
      tip.style.transform = `translate(${((tmp.x + 1) / 2 * r.width).toFixed(1)}px, ${((1 - tmp.y) / 2 * r.height).toFixed(1)}px)`;
      tip.style.opacity = active ? cardState.t : 0;
    }
    tip.style.visibility = shown ? 'visible' : 'hidden';

    draw();
    needs = false;
    if (moving) needs = true;
    if (needs && visible) frame = requestAnimationFrame(tick);
  };
  const kick = () => { if (!frame && visible) { last = performance.now(); frame = requestAnimationFrame(tick); } };
  ['pointermove', 'pointerdown', 'pointerup', 'pointerleave'].forEach(t => canvas.addEventListener(t, () => kick()));
  root.addEventListener('focusin', () => kick());
  root.addEventListener('focusout', () => kick());

  addEventListener('scroll', () => {
    const r = root.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (innerHeight * 0.35 - r.top) / r.height));
    if (Math.abs(p - view.scrollGoal) > 1e-4) { view.scrollGoal = p; needs = true; kick(); }
  }, { passive: true });

  new IntersectionObserver(([e]) => { visible = e.isIntersecting && !document.hidden; if (visible) { needs = true; kick(); } }).observe(root);
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; if (visible) { needs = true; kick(); } });
  new ResizeObserver(() => { fit(); kick(); }).observe(canvas);

  root.classList.add('k3-on');
  fit();
  requestAnimationFrame(() => root.classList.add('k3-in'));
  kick();
  // Sau khi gian bếp đã hiện: nạp hậu kỳ (không có cũng không sao, chỉ kém đẹp hơn)
  setTimeout(() => loadPost().catch(() => {}), 300);

  // Lúc rảnh thì nạp trước ảnh của mọi món, để thẻ hiện ngay khi rê chuột tới
  setTimeout(() => (window.requestIdleCallback || setTimeout)(() => links.forEach(texture)), 1500);
}
