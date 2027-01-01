
import * as THREE from '../vendor/three/three.module.js';
import { RoundedBoxGeometry } from '../vendor/three/addons/RoundedBoxGeometry.js';

const root = document.querySelector('[data-kitchen]');
if (root) root.dataset.k3 = 'building';     // báo cho features/kitchen-wait.js: đang dựng, máy chậm cũng đừng hiện lưới ô thay thế
const wardScene = root && (root.dataset.kitchen === 'tu-ao' || (/[?&]render\b/.test(location.search) && /[?&]scene=tu-ao\b/.test(location.search)));
const modelsP = root ? Promise.race([
  fetch((/[?&]scene=tu-ao\b/.test(location.search) ? null : root.dataset.models) || new URL(`../models/${wardScene ? 'tu-ao' : 'bep'}.bin`, import.meta.url))
    .then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null),
  new Promise(r => setTimeout(r, 6000, null)),
]) : null;
function models(buf) {                       // "EGM2", đầu JSON, rồi vị trí Int16 / pháp tuyến Int8 / chỉ số Uint16, ghi theo độ lệch (xem tools/blender/egm.py)
  if (!buf || new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== 'EGM2') return null;
  const n = new DataView(buf).getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  const out = {};
  for (const [k, p] of Object.entries(head.parts)) {
    const q = new Int16Array(buf, p.pos, p.v * 3), nn = new Int8Array(buf, p.nor, p.v * 4), ix = new Uint16Array(buf, p.idx, p.i).slice();
    for (let i = 3; i < q.length; i++) q[i] += q[i - 3];            // cộng dồn độ lệch, tự quay vòng 16 bit
    for (let i = 1; i < ix.length; i++) ix[i] += ix[i - 1];
    const P = new Float32Array(p.v * 3), N = new Float32Array(p.v * 3);
    for (let i = 0; i < p.v; i++) for (let a = 0; a < 3; a++) {
      P[i * 3 + a] = p.min[a] + (q[i * 3 + a] + 32767) / 65534 * (p.max[a] - p.min[a]);
      N[i * 3 + a] = nn[i * 4 + a] / 127;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    g.computeBoundingSphere();
    out[k] = g;
  }
  return out;
}
if (root) requestAnimationFrame(() => setTimeout(async () => {
  try { await start(root, models(await modelsP)); } catch (e) { root.classList.remove('k3-on'); root.classList.add('k3-off'); throw e; }   // dựng hỏng giữa chừng: hiện lưới ô món
}, 0));

let since = 0;
const rest = async () => {
  if (performance.now() - since < 12) return;
  await (window.scheduler && scheduler.yield ? scheduler.yield() : new Promise(r => setTimeout(r, 0)));
  since = performance.now();
};

async function start(root, MODEL) {
  const canvas = root.querySelector('.k3-canvas');
  const tip = root.querySelector('.k3-tip');
  const links = [...root.querySelectorAll('.k3-zones a[data-k]')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const still = /[?&]render\b/.test(location.search);
  const WARD = root.dataset.kitchen === 'tu-ao' || (still && /[?&]scene=tu-ao\b/.test(location.search));

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    root.classList.add('k3-off');             // không có WebGL: hiện lưới ô danh mục (kitchen.css)
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;      // đèn đứng yên: chỉ tính lại bóng khi có món đang mở / đóng
  renderer.shadowMap.needsUpdate = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;          // 0.187: PCF có bán kính làm mềm (PCFSoft đã bỏ)
  const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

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
  const marble = (g, w, h) => {
    const P = new Uint8Array(512);
    for (let i = 0; i < 256; i++) P[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [P[i], P[j]] = [P[j], P[i]]; }
    for (let i = 0; i < 256; i++) P[i + 256] = P[i];
    const noise = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const a = P[P[X] + Y], b = P[P[X + 1] + Y], c = P[P[X] + Y + 1], d = P[P[X + 1] + Y + 1];
      return ((a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v) / 255;
    };
    const fbm = (x, y) => { let s = 0, a = 0.5; for (let o = 0; o < 4; o++) { s += a * noise(x, y); x *= 2.03; y *= 2.03; a *= 0.5; } return s / 0.9375; };
    const k = w / 2048;                                     // điện thoại vẽ ảnh nhỏ hơn: giữ cỡ vân theo mét
    const img = g.createImageData(w, h), D = img.data;
    const gw = (w >> 1) + 2, gh = (h >> 1) + 2, F = [0, 1, 2, 3, 4].map(() => new Float32Array(gw * gh));
    for (let y = 0, i = 0; y < gh; y++) for (let x = 0; x < gw; x++, i++) {
      const px = x * 2 / k, py = y * 2 / k;
      F[0][i] = fbm(px / 150 + 11, py / 150); F[1][i] = fbm(px / 320, py / 320); F[2][i] = fbm(px / 420 + 5, py / 420 + 3);
      F[3][i] = fbm(px / 160 + 3, py / 160 + 9); F[4][i] = fbm(px / 300 + 17, py / 300);
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x / k, py = y / k, a0 = (y >> 1) * gw + (x >> 1), a1 = a0 + (x & 1), a2 = a0 + (y & 1) * gw, a3 = a2 + (x & 1);
      const f = A => (A[a0] + A[a1] + A[a2] + A[a3]) / 4;
      const cloud = f(F[0]), n = f(F[1]);
      const r1 = 1 - Math.abs(Math.sin((px * 0.82 + py * 0.57) / 120 + n * 2.4));           // vân chính: chéo, lượn nhẹ
      const m1 = Math.min(1, Math.max(0, (f(F[2]) - 0.38) * 3.5));   // đậm nhạt theo vùng
      const r2 = 1 - Math.abs(Math.sin((px * 0.55 - py * 0.83) / 60 + f(F[3]) * 1.8));   // vân phụ
      const m2 = Math.min(1, Math.max(0, (f(F[4]) - 0.5) * 4));
      const core = Math.pow(r1, 70 - 40 * n), halo = Math.pow(r1, 6);                      // lõi mảnh, dày mỏng theo n
      const a = Math.min(0.8, (core * 0.7 + halo * 0.1) * m1 + Math.pow(r2, 120) * 0.3 * m2);
      const base = 247 - cloud * 16;
      const i = (y * w + x) * 4;
      D[i] = base + (122 - base) * a; D[i + 1] = base - 1 + (121 - base) * a; D[i + 2] = base - 4 + (122 - base) * a; D[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  };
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
  const studio = () => {
    const room = new THREE.Scene();
    room.add(new THREE.Mesh(new THREE.BoxGeometry(40, 40, 40), new THREE.MeshBasicMaterial({ color: '#181818', side: THREE.BackSide })));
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
  await rest();
  scene.environment = studio();
  await rest();
  scene.environmentIntensity = 0.8;

  const MW = coarse ? 1024 : 1536;                     // vân tính từng điểm ảnh: máy tính ~0.1 s, điện thoại ảnh nhỏ hơn
  const stone = (w, h) => WARD ? paint(1, 1, () => { for (let i = 255; i > 0; i--) rnd(); }) : paint(w, h, marble);
  const marbleTex = stone(MW, MW * 340 / 2048 | 0);
  await rest();
  const splashTex = stone(MW, MW * 300 / 2048 | 0);
  await rest();
  const frontRough = paint(256, 256, grain(118, 16), { color: false });
  const woodTex = paint(256, 512, wood);
  const M = {
    front: new THREE.MeshPhysicalMaterial({ color: '#262626', roughness: 1, roughnessMap: frontRough, metalness: 0.06, clearcoat: 0.4, clearcoatRoughness: 0.42 }),
    body: new THREE.MeshStandardMaterial({ color: '#101010', roughness: 0.8 }),
    inner: new THREE.MeshStandardMaterial({ color: '#2c2c2c', roughness: 0.7 }),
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

  const boxes = new Map();                             // khối cùng cỡ dùng chung một lưới
  const rbox = (w, h, d, mat, r = 0.006) => {
    const k = [w, h, d, r].join();
    if (!boxes.has(k)) boxes.set(k, new RoundedBoxGeometry(w, h, d, coarse && r <= 0.01 ? 1 : 2, Math.min(r, w / 2, h / 2, d / 2)));
    const m = new THREE.Mesh(boxes.get(k), mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const at = (obj, x, y, z) => { obj.position.set(x, y, z); return obj; };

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
  const sheet = (shape, thick, bevel = 0, curve = 20) => {
    if (Array.isArray(shape)) shape = new THREE.Shape(shape.map(([x, z]) => new THREE.Vector2(x, z)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: curve });
    g.rotateX(HALF);
    g.computeBoundingBox();
    return g.translate(0, -g.boundingBox.min.y, 0);
  };
  const sym = r => r.concat(r.slice(1, r[r.length - 1][0] === 0 ? -1 : undefined).reverse().map(([a, b]) => [-a, b]));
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
  const BEP = WARD ? null : MODEL;                     // đồ bếp dựng trong Blender (kitchen.py), cùng cỡ gốc với các mẫu trên
  const C = { amber: '#b0742a', soy: '#2a211c', olive: '#77793f', red: '#8e3226', mustard: '#c59a33', cream: '#ece7da', kraft: '#b79a72', char: '#34363b',
    sage: '#8fa58b', white: '#f1f0ec', pepper: '#40372f', pasta: '#d8bd80', blue: '#8a9fb3', anth: '#3d4046', tray: '#d0d3d8', black: '#1d1e21', label: '#eceae4', lidRed: '#b23a2e' };
  const PLASTIC = new Set([C.white, C.sage, C.blue, C.cream]);
  const clear = (c, k) => (PLASTIC.has(c) ? c : `#${_c.set(c).lerp(new THREE.Color('#aab2ae'), k).getHexString()}`);
  const kit = () => {
    const gloss = [], matte = [], ware = [], china = [];
    const k = {
      jar(x, y, z, r, h, c, lid = C.white) {
        const s = r / 0.03;
        if (BEP) {
          const o = { s: [s, h / 0.1, s] };
          gloss.push(part(BEP.jar_fill, x, y, z, { ...o, c }), part(BEP.jar_neck, x, y, z, { ...o, c: clear(c, 0.6) }), part(BEP.jar_lid, x, y + h * 0.925, z, { s: [s, 1, s], c: lid }));
          if (c !== C.white) matte.push(part(BEP.jar_label, x, y, z, { ...o, c: C.label }), part(BEP.jar_line, x, y, z, { ...o, c: C.black }));
          return k;
        }
        gloss.push(part(G.jar, x, y, z, { s: [s, h / 0.1, s], c }), part(G.lid, x, y + h - 0.004, z, { s: [s, 1, s], c: lid }));
        return k;
      },
      bottle(x, y, z, r, h, c, cap = C.black) {
        const s = r / 0.03;
        if (BEP) {
          const o = { s: [s, h / 0.236, s] };
          gloss.push(part(BEP.bottle_fill, x, y, z, { ...o, c }), part(BEP.bottle_neck, x, y, z, { ...o, c: clear(c, 0.35) }), part(BEP.bottle_cap, x, y + h * 0.926, z, { s: [s, 1, s], c: cap }));
          matte.push(part(BEP.bottle_label, x, y, z, { ...o, c: C.label }), part(BEP.bottle_line, x, y, z, { ...o, c: C.black }));
          return k;
        }
        gloss.push(part(G.bottle, x, y, z, { s: [s, h / 0.236, s], c }), part(G.cap, x, y + h - 0.004, z, { s: [s, 1, s], c: cap }));
        return k;
      },
      spray(x, y, z, h, c, head = C.white, ry = 0) {
        if (!BEP) return k.bottle(x, y, z, 0.036, h, c, head);
        const o = { s: h / 0.25, ry };
        gloss.push(part(BEP.spray_body, x, y, z, { ...o, c }), part(BEP.spray_head, x, y, z, { ...o, c: head }));
        matte.push(part(BEP.spray_label, x, y, z, { ...o, c: c === C.white ? C.black : C.label }));
        return k;
      },
      pump(x, y, z, h, c, head = C.white, ry = 0) {
        if (!BEP) return k.bottle(x, y, z, 0.036, h, c, head);
        const o = { s: h / 0.19, ry };
        gloss.push(part(BEP.pump_body, x, y, z, { ...o, c }), part(BEP.pump_head, x, y, z, { ...o, c: head }));
        matte.push(part(BEP.pump_label, x, y, z, { ...o, c: c === C.white ? C.black : C.label }));
        return k;
      },
      box(x, y, z, w, h, d, c, ry = 0) { matte.push(part(G.box, x, y, z, { s: [w, h, d], c, ry })); return k; },
      bin(x, y, z, w, h, d, c) {
        matte.push(part(G.bin, x, y, z, { s: [w, h, d], c }), part(G.box, x, y + h - 0.006, z, { s: [w * 0.9, 0.004, d * 0.9], c: '#0d0d0e' }));
        matte.push(part(G.box, x, y + h - 0.007, z, { s: [w * 1.04, 0.014, d * 1.04], c }));
        for (const sd of [-1, 1]) matte.push(part(G.box, x + sd * w * 0.52, y + h - 0.03, z, { s: [0.004, 0.016, d * 0.3], c: '#1a1a1a' }));
        matte.push(part(G.box, x, y + h - 0.032, z + d * 0.52, { s: [w * 0.42, 0.016, 0.004], c: '#1a1a1a' }));
        return k;
      },
      plate(x, y, z, r, rot = {}) { china.push(part(G.plate, x, y, z, { s: r / 0.1, ...rot })); return k; },
      bowl(x, y, z, r, rot = {}) { china.push(part(G.bowl, x, y, z, { s: r / 0.075, ...rot })); return k; },
      cup(x, y, z, rot = {}) { china.push(part(BEP ? BEP.cup : G.cup, x, y, z, { ry: -0.7, ...rot })); return k; },   // ry: hướng quai
      pot(x, y, z, r, h, lid = true) {
        const s = r / 0.1;
        if (BEP) {                                     // đáy ba lớp, miệng loe, quai thép uốn, nắp vòm
          ware.push(part(BEP.pot, x, y, z, { s: [s, h / 0.1, s] }));
          for (const side of [0, Math.PI]) ware.push(part(BEP.pot_ear, x + (side ? -1 : 1) * r * 0.995, y + h - 0.024, z, { ry: side }));
          if (lid) {
            ware.push(part(BEP.pot_lid, x, y + h + 0.0005, z, { s }));
            matte.push(part(BEP.pot_knob, x, y + h + 0.0005 + 0.0266 * s, z, { c: C.black }));
          }
          return k;
        }
        ware.push(part(G.pot, x, y, z, { s: [s, h / 0.1, s] }));
        for (const side of [-1, 1]) matte.push(part(G.box, x + side * (r + 0.014), y + h - 0.03, z, { s: [0.03, 0.01, 0.055], c: C.black }));
        if (lid) {
          ware.push(part(G.potLid, x, y + h + 0.002, z, { s }));
          matte.push(part(G.lid, x, y + h + 0.002 + 0.026 * s, z, { s: [0.6, 1.1, 0.6], c: C.black }));
        }
        return k;
      },
      pan(x, y, z, r) {
        const s = r / 0.1;
        if (BEP) {                                     // thành xoè, lòng chống dính đen, cán cong vươn qua miệng
          const gy = y + 0.0458 * (s - 1), gz = z - r * 0.965;
          ware.push(part(BEP.pan, x, y, z, { s }), part(BEP.pan_arm, x, gy, gz));
          matte.push(part(BEP.pan_in, x, y, z, { s, c: C.black }), part(BEP.pan_grip, x, gy, gz, { c: C.black }));
          return k;
        }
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
  const WIRE = 0.0035;
  const rodX = (len, x, y, z, r = WIRE) => part(new THREE.CylinderGeometry(r, r, len, 6), x, y, z, { rz: HALF });
  const rodY = (len, x, y, z, r = WIRE) => part(new THREE.CylinderGeometry(r, r, len, 6), x, y + len / 2, z);
  const rodZ = (len, x, y, z, r = WIRE) => part(new THREE.CylinderGeometry(r, r, len, 6), x, y, z, { rx: HALF });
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
  const carcass = (w, h, d, { top = true, lip = 0, rail = 0 } = {}) => {       // lip: nóc hộp nhô ra sát lưng cánh; rail: thanh giằng dưới nóc, che khe nhìn từ trên xuống
    const g = new THREE.Group(), T = 0.018;
    g.add(at(rbox(w, h, T, M.inner, 0.002), 0, 0, T / 2));
    for (const s of [-1, 1]) g.add(at(rbox(T, h, d, M.body, 0.002), s * (w - T) / 2, 0, d / 2));
    g.add(at(rbox(w, T, d, M.inner, 0.002), 0, -(h - T) / 2, d / 2));
    if (top) g.add(at(rbox(w, T, d + lip, M.body, 0.002), 0, (h - T) / 2, (d + lip) / 2));
    if (rail) g.add(at(rbox(w - T * 2, rail, lip, M.body, 0.002), 0, h / 2 - T - rail / 2, d + lip / 2));
    return g;
  };
  const kitchen = new THREE.Group();
  scene.add(kitchen);


  const BASE_Y = 0.1, BASE_TOP = 0.86, FRONT_Z = 0.6;
  kitchen.add(at(rbox(0.6, BASE_TOP - BASE_Y, 0.57, M.body, 0.002), -0.3, (BASE_Y + BASE_TOP) / 2, 0.285));
  for (const [x, w] of [[-1.3, 0.8], [-0.75, 0.3], [1.625, 0.45], [2.075, 0.45]]) kitchen.add(at(carcass(w, BASE_TOP - BASE_Y, 0.57, { lip: 0.016, rail: w < 0.4 ? 0.042 : 0 }), x, (BASE_Y + BASE_TOP) / 2, 0));
  kitchen.add(at(rbox(5.2, BASE_Y, 0.52, M.body, 0.002), 0.3, BASE_Y / 2, 0.26));        // chân tủ tới hết tủ giá góc (x 2.9)
  const rrect = (path, cx, cy, w, h, r) => {
    const x0 = cx - w / 2, y0 = cy - h / 2, x1 = cx + w / 2, y1 = cy + h / 2;
    path.moveTo(x0 + r, y0); path.lineTo(x1 - r, y0); path.quadraticCurveTo(x1, y0, x1, y0 + r);
    path.lineTo(x1, y1 - r); path.quadraticCurveTo(x1, y1, x1 - r, y1); path.lineTo(x0 + r, y1);
    path.quadraticCurveTo(x0, y1, x0, y1 - r); path.lineTo(x0, y0 + r); path.quadraticCurveTo(x0, y0, x0 + r, y0);
    return path;
  };
  const plate = (shape, depth, mat, cx, y, cz) => {
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 }), mat);
    m.rotation.x = -HALF;
    m.castShadow = m.receiveShadow = true;
    return at(m, cx, y, cz);
  };
  const SINK = { x: 1.0, z: 0.33, w: 0.58, d: 0.36, deep: 0.2 };       // lòng chậu
  await rest();
  {
    const top = rrect(new THREE.Shape(), 0, 0, 4.62, 0.64, 0.004);
    top.holes.push(rrect(new THREE.Path(), SINK.x - 0.61, -(SINK.z - 0.32), SINK.w + 0.02, SINK.d + 0.02, 0.03));
    marbleTex.repeat.set(1 / 4.62, 1 / 0.64); marbleTex.offset.set(0.5, 0.5);
    kitchen.add(plate(top, 0.04, M.stone, 0.61, BASE_TOP, 0.32));
  }
  kitchen.add(at(rbox(4.0, 0.55, 0.012, M.splash, 0.002), 0.3, BASE_TOP + 0.04 + 0.275, 0.006));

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

  const UP_Y = 1.45, UP_TOP = 2.18, UP_Z = 0.36;
  const dimmers = [], LED_OFF = new THREE.Color('#1a1a1a');
  for (const [x0, x1] of [[-1.68, -0.77], [0.17, 2.28]]) {
    const mat = M.led.clone(), lit = mat.color.clone(), spots = [];
    const strip = at(new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.006, 0.012), mat), (x0 + x1) / 2, UP_Y - 0.004, 0.3);
    const glow = at(halo(x1 - x0, 0.34, '#ffd9a0', 0.5), (x0 + x1) / 2, UP_Y - 0.004, 0.31);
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

  kitchen.add(at(rbox(0.88, UP_TOP - UP_Y, 0.02, M.body, 0.002), 1.86, (UP_Y + UP_TOP) / 2, 0.01));
  kitchen.add(at(rbox(0.02, UP_TOP - UP_Y, 0.34, M.body, 0.002), 2.29, (UP_Y + UP_TOP) / 2, 0.17));
  for (const y of [UP_Y + 0.01, UP_TOP - 0.01]) kitchen.add(at(rbox(0.86, 0.02, 0.34, M.body, 0.002), 1.85, y, 0.17));
  for (const y of [1.7, 1.95]) kitchen.add(at(rbox(0.86, 0.02, 0.31, M.front, 0.003), 1.85, y, 0.175));
  await rest();
  {
    const k = kit();
    [[1.6, 1.71], [1.6, 1.728], [1.8, 1.96], [2.05, 1.71]].forEach(([x, y]) => k.bowl(x, y, 0.2, 0.075));
    k.plate(1.84, 1.71, 0.18, 0.09).plate(1.84, 1.722, 0.18, 0.09).cup(2.02, 1.96, 0.2).cup(1.55, 1.96, 0.19);
    kitchen.add(k.build());
  }
  await rest();
  {
    const T = paint(8, 64, (g, w, h) => {
      const v = g.createLinearGradient(0, 0, 0, h);
      v.addColorStop(0, 'rgba(0,0,0,1)'); v.addColorStop(0.35, 'rgba(0,0,0,0.45)'); v.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = v; g.fillRect(0, 0, w, h);
    });
    T.wrapS = T.wrapT = THREE.ClampToEdgeWrapping;
    const mat = op => new THREE.MeshBasicMaterial({ map: T, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const floorAO = mat(0.35), wallAO = mat(0.3), shelfAO = mat(0.55);
    const strip = (w, h, m, x, y, z, rx, rz = 0) => { const o = at(new THREE.Mesh(new THREE.PlaneGeometry(w, h), m), x, y, z); o.rotation.set(rx, 0, rz); o.renderOrder = 1; kitchen.add(o); };
    const top = BASE_TOP + 0.04;
    strip(4.0, 0.1, floorAO, 0.3, top + 0.0008, 0.012 + 0.05, -HALF);             // mặt đá sát ốp tường
    strip(4.0, 0.07, wallAO, 0.3, top + 0.035, 0.0128, 0, Math.PI);               // chân ốp tường
    for (const y of [UP_Y + 0.02, 1.71, 1.96]) {                                      // các tầng kệ mở: mặt kệ sát lưng, lưng sát mặt kệ
      strip(0.84, 0.12, shelfAO, 1.85, y + 0.0008, 0.02 + 0.06, -HALF);
      strip(0.84, 0.08, shelfAO, 1.85, y + 0.04, 0.0208, 0, Math.PI);
    }
  }
  const jar = at(new THREE.Mesh(BEP ? BEP.canister : new THREE.CylinderGeometry(0.045, 0.045, 0.18, 24).translate(0, 0.09, 0), M.steelDark), 2.13, 1.96, 0.19);
  jar.castShadow = true; kitchen.add(jar);

  await rest();
  {
    const slab = (key, w, h, d) => {
      if (!BEP) return rbox(w, h, d, M.wood, 0.02);
      const g = BEP[key], q = g.attributes.position, uv = new Float32Array(q.count * 2);
      for (let i = 0; i < q.count; i++) { uv[i * 2] = q.getX(i) / w + 0.5; uv[i * 2 + 1] = q.getY(i) / h + 0.5; }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      return new THREE.Mesh(g, M.wood);
    };
    const board = at(slab('board_a', 0.32, 0.42, 0.022), 1.62, BASE_TOP + 0.04 + 0.21, 0.05);
    board.rotation.x = -0.12;
    const board2 = at(slab('board_b', 0.24, 0.32, 0.02), 1.84, BASE_TOP + 0.04 + 0.16, 0.06);
    board2.rotation.x = -0.1;
    const kettle = new THREE.Group();
    if (BEP) {                                         // ấm cổ ngỗng: thân thép, quai và đế đen
      kettle.add(new THREE.Mesh(BEP.kettle_steel, M.steel), new THREE.Mesh(BEP.kettle_black, M.front));
      kettle.rotation.y = 2.55;
    } else {
      kettle.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.16, 32), M.steel), 0, 0.08, 0));
      kettle.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.075, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.steel), 0, 0.16, 0));
      kettle.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 8, 24, Math.PI), M.front), 0, 0.2, 0));
    }
    kettle.position.set(1.95, BASE_TOP + 0.04, 0.3);
    const plant = new THREE.Group();
    if (BEP) {                                         // cây đa búp đỏ: chậu sứ, đất, ba thân, lá dày bóng; lá non sáng hơn
      const leaf = c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
      plant.add(new THREE.Mesh(BEP.plant_pot, M.china), new THREE.Mesh(BEP.plant_soil, new THREE.MeshStandardMaterial({ color: '#2a211b', roughness: 1 })),
        new THREE.Mesh(BEP.plant_stem, new THREE.MeshStandardMaterial({ color: '#5a4a38', roughness: 0.8 })),
        new THREE.Mesh(BEP.plant_leaf_a, leaf('#1f4a2b')), new THREE.Mesh(BEP.plant_leaf_b, leaf('#4f7a35')));
    } else {
      plant.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.13, 28), M.pot), 0, 0.065, 0));
      for (let i = 0; i < 7; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), M.leaf);
        const a = i / 7 * Math.PI * 2;
        leaf.scale.set(0.55, 1.5, 0.35);
        leaf.position.set(Math.cos(a) * 0.04, 0.2 + (i % 3) * 0.025, Math.sin(a) * 0.04);
        leaf.rotation.set(Math.sin(a) * 0.5, a, Math.cos(a) * 0.5);
        plant.add(leaf);
      }
    }
    plant.position.set(2.72, BASE_TOP + 0.04, 0.2);
    [board, board2, kettle, plant].forEach(o => { o.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); kitchen.add(o); });
  }

  const toe = {};
  await rest();
  {
    const strip = at(new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.014, 0.01), M.ledBlue), 0.6, 0.014, 0.53);
    kitchen.add(strip);
    const toeGlow = at(halo(4.7, 0.22, '#ffffff', 0.45), 0.6, 0.014, 0.524);
    kitchen.add(toeGlow);
    const glow = paint(512, 128, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(255,255,255,0.42)'); grd.addColorStop(0.25, 'rgba(255,255,255,0.13)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-in';
      const side = g.createLinearGradient(0, 0, w, 0);
      side.addColorStop(0, 'rgba(0,0,0,0)'); side.addColorStop(0.12, '#000'); side.addColorStop(0.88, '#000'); side.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = side; g.fillRect(0, 0, w, h);
    }, { color: true });
    glow.wrapS = glow.wrapT = THREE.ClampToEdgeWrapping;
    const pool = at(new THREE.Mesh(new THREE.PlaneGeometry(5.1, 0.85), new THREE.MeshBasicMaterial({
      map: glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.4 })), 0.6, 0.003, 0.53 + 0.425);
    pool.rotation.x = -Math.PI / 2;          // mép sáng (trên canvas) quay về phía chân tủ
    kitchen.add(pool);
    const toeLit = M.ledBlue.color.clone();
    Object.assign(toe, { parts: [[strip, 4.6], [toeGlow, 4.7], [pool, 5.1]],
      dim: k => { M.ledBlue.color.lerpColors(LED_OFF, toeLit, k); toeGlow.material.opacity = 0.45 * k; pool.material.opacity = 0.4 * k; } });
    dimmers.push(toe.dim);
  }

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
          float side = 1.0 - smoothstep(2.8, 4.7, abs(vW.x - 0.6));
          vec2 s = vC.xy / vC.w * 0.5 + 0.5;                     // vị trí trong khung vẽ: tới mép khung thì phải tắt hẳn, không lộ mép
          float edge = smoothstep(0.0, 0.16, s.y) * smoothstep(0.0, 0.05, s.x) * smoothstep(0.0, 0.05, 1.0 - s.x);
          gl_FragColor = vec4(c * strength * fade * fade * side * edge, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0.6, 0.001, 0.53 + 2.1);
    floor.renderOrder = 4;
    scene.add(floor);
    return {
      floor,
      size: (w, h) => rt.setSize(Math.max(4, Math.round(w / 2)), Math.max(4, Math.round(h / 2))),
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
      warm: () => { renderer.setRenderTarget(rt); renderer.compile(scene, cam); renderer.setRenderTarget(null); },
    };
  })();

  const zones = new Map();
  const hits = [];
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const zone = (key, { hit, open, drop = 0, frame = null, tilt = 0, yaw = null, dur = 1.3 }) => {
    const [x0, y0, x1, y1, z] = hit;
    const h = at(new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), hitMat), (x0 + x1) / 2, (y0 + y1) / 2, z);
    h.userData.key = key;
    h.layers.set(1);                          // lớp riêng: máy quay không vẽ, chỉ tia chọn món thấy
    kitchen.add(h);
    hits.push(h);
    zones.set(key, { key, t: 0, goal: 0, hit: h, w: x1 - x0, h: y1 - y0, open, drop, frame, tilt, yaw, dur });
  };

  const front = (w, h, handle = true) => {
    const g = new THREE.Group();
    g.add(rbox(w - 0.006, h - 0.006, 0.02, M.front, 0.004));
    if (handle) g.add(at(rbox(w * 0.72, 0.008, 0.014, M.steel, 0.003), 0, h / 2 - 0.035, 0.016));
    return g;
  };
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2;
  const clamp01 = v => Math.min(1, Math.max(0, v));

  if (!WARD) {
  await rest();
  {
    const x = -2.0, w = 0.6, y0 = BASE_Y, y1 = UP_TOP, h = y1 - y0;
    kitchen.add(at(carcass(w, h, 0.58), x, (y0 + y1) / 2, 0));               // thùng rỗng: kéo ra thấy lòng tủ trống
    const move = at(new THREE.Group(), x, (y0 + y1) / 2, FRONT_Z - 0.01);
    const f = front(w, h, false);
    f.add(at(rbox(0.012, 0.5, 0.014, M.steel, 0.003), w / 2 - 0.05, 0.05, 0.016));
    move.add(f);
    const TW = 0.48, TD = 0.44, cz = -0.27, k = kit();
    for (const z of [cz - TD / 2 + 0.02, cz + TD / 2 - 0.02]) move.add(at(rbox(0.014, h - 0.16, 0.03, M.steelDark, 0.003), -TW / 2 - 0.012, -0.01, z));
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
      yaw: 0.6, frame: [1.25, 2.1],                                                  // nhìn từ bên phải: hông rổ để trống
      open: t => { move.position.z = FRONT_Z - 0.01 + 0.5 * ease(t); },
    });
  }

  const baseFront = (x, w, y0, y1, handle) => at(front(w, y1 - y0, handle), x, (y0 + y1) / 2, FRONT_Z);
  await rest();
  {
    const x = -1.3, w = 0.8;
    const move = at(new THREE.Group(), x, 0.3, FRONT_Z);
    const f = front(w, 0.4);
    const by = -0.17, cz = -0.27, py = by + 0.006;
    move.add(f, at(basket(w - 0.1, 0.46, 0.13, { tray: C.tray }), 0, by, cz));
    move.add(kit()
      .pot(-0.21, py, cz + 0.1, 0.095, 0.11).pot(0.03, py, cz + 0.1, 0.08, 0.13).pan(0.24, py, cz + 0.1, 0.09)
      .pot(-0.12, py, cz - 0.12, 0.07, 0.09, false).pot(0.1, py, cz - 0.12, 0.075, 0.07).build());
    kitchen.add(move);
    zone('pots', {
      hit: [x - w / 2, BASE_Y, x + w / 2, 0.5, FRONT_Z + 0.02],
      yaw: 0.5, tilt: 0.75, frame: [1.3, 0.95],                                     // nhìn chéo từ trên vào lòng rổ
      open: t => { move.position.z = FRONT_Z + 0.42 * ease(t); },
    });
  }
  await rest();
  {
    const x = -1.3, w = 0.8, y0 = 0.5, y1 = BASE_TOP - 0.02, h = y1 - y0;
    const move = at(new THREE.Group(), x, (y0 + y1) / 2, FRONT_Z), mid = at(new THREE.Group(), x, (y0 + y1) / 2, FRONT_Z);
    const f = front(w, h);
    move.add(f);
    const DW = w - 0.09, DD = 0.46, cz = -0.25, by = -h / 2 + 0.035, k = kit(), steel = [], dark = [], inner = [], half = [];
    k.box(0, by - 0.012, cz, DW, 0.012, DD, C.anth)
      .box(-DW / 2, by - 0.012, cz, 0.014, 0.15, DD, C.anth).box(DW / 2, by - 0.012, cz, 0.014, 0.15, DD, C.anth)
      .box(0, by - 0.012, cz - DD / 2, DW, 0.11, 0.014, C.anth);
    for (const s of [-1, 1]) {
      inner.push(part(G.box, s * (DW / 2 + 0.011), by + 0.01, cz, { s: [0.004, 0.032, DD] }));
      half.push(part(G.box, s * (DW / 2 + 0.016), by + 0.006, cz, { s: [0.004, 0.04, DD] }));
    }
    const CARB = '#232427', n = 7, TW = DW - 0.03, TD = DD - 0.03, ty = by, cw = TW / n;
    k.box(0, ty, cz, TW, 0.006, TD, CARB);
    for (const s of [-1, 1]) k.box(s * TW / 2, ty, cz, 0.008, 0.055, TD, CARB).box(0, ty, cz + s * TD / 2, TW, 0.055, 0.008, CARB);
    for (let i = 1; i < n; i++) k.box(-TW / 2 + i * cw, ty, cz, 0.006, 0.05, TD, CARB);
    const cx = i => -TW / 2 + (i + 0.5) * cw, ly = ty + 0.007;
    k.box(cx(4), ty, cz - 0.12, cw, 0.05, 0.006, CARB).box(cx(6), ty, cz + 0.11, cw, 0.05, 0.006, CARB);   // hai vách ngang
    k.box(cx(0), ly, cz + 0.06, 0.026, 0.012, 0.22, C.kraft).box(cx(0), ly, cz - 0.11, 0.062, 0.006, 0.1, C.black);   // xẻng
    const handle = [[0, 0.1], [0.007, 0.099], [0.0105, 0.093], [0.011, 0.076]];
    const FORK = sheet(sym([...handle, [0.0062, 0.004], [0.0044, -0.018], [0.006, -0.034], [0.0105, -0.048], [0.011, -0.058],
      [0.011, -0.098], [0.0093, -0.1], [0.0075, -0.098], [0.0075, -0.065], [0.0048, -0.065], [0.0048, -0.098], [0.0031, -0.1], [0.0013, -0.098], [0.0013, -0.065]]), 0.0022, 0.0007);
    const bowl = [];
    for (let i = 0; i <= 12; i++) { const a = 0.24 + (Math.PI - 0.24) * i / 12; bowl.push([0.0175 * Math.sin(a), -0.062 + 0.038 * Math.cos(a)]); }
    bowl[12][0] = 0;
    const SPOON = sheet(sym([...handle, [0.0058, 0.002], [0.0036, -0.02], ...bowl]), 0.0022, 0.0007);
    const BLADE = sheet([[-0.0085, 0], [0.0085, 0], [0.0085, -0.13], [0.0062, -0.158], [0.0015, -0.176], [-0.0035, -0.181], [-0.0085, -0.171]], 0.0016, 0.0006);
    const GRIP = sheet(sym([[0, 0.1], [0.0068, 0.099], [0.0092, 0.092], [0.0092, 0.004], [0.0075, 0], [0, 0]]), 0.007, 0.003);
    for (const d of [-0.02, 0.02]) {                                                                                   // dao
      dark.push(part(GRIP, cx(1) + d, ly, cz + 0.05, { c: C.black }));
      steel.push(part(BLADE, cx(1) + d, ly + 0.003, cz + 0.05), part(G.box, cx(1) + d, ly + 0.001, cz + 0.05, { s: [0.019, 0.01, 0.008] }));
    }
    for (const d of [-0.026, 0, 0.026]) {
      steel.push(part(FORK, cx(2) + d, ly + 0.001, cz + 0.005));
      steel.push(part(SPOON, cx(3) + d, ly + 0.001, cz + 0.005));
      steel.push(part(SPOON, cx(4) + d, ly + 0.001, cz + 0.03, { s: [0.72, 1, 0.72] }));
    }
    steel.push(part(sheet(sym([[0, 0.12], [0.006, 0.119], [0.0085, 0.112], [0.0085, 0.09], [0.0045, -0.1], [0, -0.1]]), 0.0025, 0.0008),
      cx(5), ly + 0.013, cz + 0.04, { rx: 0.11 }));                                                                 // muôi: cán thép gác lên miệng,
    dark.push(part(G.bowl, cx(5), ly, cz - 0.1, { s: 0.5, c: C.black }));                                             // lòng muôi nhựa đen
    [-0.024, -0.008, 0.008, 0.024].forEach(d => k.box(cx(6) + d, ly, cz - 0.03, 0.006, 0.006, 0.24, C.kraft));       // đũa
    move.add(k.build(), merged(steel, M.steel), merged(dark, M.matte), merged(inner, M.steel));
    mid.add(merged(half, M.steelDark));
    kitchen.add(move, mid);
    zone('cutlery', {
      hit: [x - w / 2, y0, x + w / 2, BASE_TOP, FRONT_Z + 0.02],
      frame: [1.3, 0.95], tilt: 0.85, yaw: 0.3, drop: -0.05,
      open: t => { const e = ease(t); move.position.z = FRONT_Z + 0.4 * e; mid.position.z = FRONT_Z + 0.2 * e; },
    });
  }
  await rest();
  {
    const x = -0.75, w = 0.3, h = BASE_TOP - 0.02 - BASE_Y;
    const move = at(new THREE.Group(), x, BASE_Y + h / 2, FRONT_Z);
    const f = front(w, h);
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
      yaw: 0.55, tilt: 0.15,                                                        // nhìn chéo vào hông giá
      open: t => { move.position.z = FRONT_Z + 0.45 * ease(t); },
    });
  }
  await rest();
  {
    const x = -0.3, w = 0.6;
    kitchen.add(baseFront(x, w, BASE_Y, 0.2, true));
    const oven = at(new THREE.Group(), x, 0.48, FRONT_Z);
    oven.add(rbox(w - 0.006, 0.56, 0.02, M.glass, 0.004));
    oven.add(at(rbox(0.44, 0.012, 0.03, M.steel, 0.004), 0, 0.2, 0.025));
    const cavity = paint(512, 336, (g, w, h) => {
      g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#161616'; g.fillRect(w * 0.09, h * 0.1, w * 0.82, h * 0.82);          // vách sau, lùi vào trong
      g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 2;
      [[0, 0, w * 0.09, h * 0.1], [w, 0, w * 0.91, h * 0.1], [0, h, w * 0.09, h * 0.92], [w, h, w * 0.91, h * 0.92]]
        .forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); });   // mép bốn góc khoang
      [0.42, 0.68].forEach(k => {                                                           // hai tầng vỉ nướng
        g.strokeStyle = 'rgba(200,200,200,0.32)'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(w * 0.07, h * k); g.lineTo(w * 0.93, h * k); g.stroke();
        g.strokeStyle = 'rgba(200,200,200,0.14)'; g.lineWidth = 2;
        for (let i = 0; i <= 22; i++) { const x = w * (0.1 + 0.8 * i / 22); g.beginPath(); g.moveTo(x, h * k); g.lineTo(x, h * (k - 0.05)); g.stroke(); }
      });
      const lamp = g.createRadialGradient(w * 0.82, h * 0.16, 0, w * 0.82, h * 0.16, w * 0.16);  // đèn khoang
      lamp.addColorStop(0, 'rgba(255,214,160,0.16)'); lamp.addColorStop(1, 'rgba(255,214,160,0)');
      g.fillStyle = lamp; g.fillRect(0, 0, w, h);
    });
    oven.add(at(rbox(0.46, 0.3, 0.004, new THREE.MeshPhysicalMaterial({ map: cavity, roughness: 0.1, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04 }), 0.002), 0, -0.05, 0.0105));
    const clock = paint(256, 64, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#e8eaec'; g.font = `500 ${h * 0.62}px ui-monospace, Menlo, monospace`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('12:00', w / 2, h * 0.54);
    });
    oven.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.0175), new THREE.MeshBasicMaterial({ map: clock, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })), 0, 0.247, 0.0105));
    [-0.19, 0.19].forEach(dx => {
      const knob = at(new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.018, 0.014, 40), M.steel), dx, 0.247, 0.016);
      knob.rotation.x = HALF;
      const mark = at(rbox(0.003, 0.011, 0.002, M.front, 0.001), 0, 0.007, 0.006);         // vạch chỉ trên mặt núm
      mark.rotation.x = -HALF; knob.add(mark);
      oven.add(knob);
    });
    kitchen.add(oven);
    const hobGlass = M.glass.clone(); hobGlass.envMapIntensity = 0.22; hobGlass.clearcoat = 0; hobGlass.specularIntensity = 0.25;
    const hob = at(rbox(0.56, 0.008, 0.5, hobGlass, 0.003), x, BASE_TOP + 0.044, 0.32);
    kitchen.add(hob);
    const ZONES = [[-0.14, 0.09, 0.09], [0.13, 0.09, 0.07], [-0.14, -0.12, 0.07], [0.13, -0.12, 0.09]];
    const print = paint(1024, 914, (g, w, h) => {
      const X = dx => (dx / 0.56 + 0.5) * w, Y = dz => (0.5 + dz / 0.5) * h, R = r => r / 0.56 * w;
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(235,235,235,0.5)'; g.lineWidth = 3;
      ZONES.forEach(([dx, dz, r]) => {
        g.beginPath(); g.arc(X(dx), Y(dz), R(r) * 1.04, 0, Math.PI * 2); g.stroke();
        [0, 1, 2, 3].forEach(q => { const a = q * Math.PI / 2, r0 = R(r) * 1.1, r1 = R(r) * 1.2;  // bốn vạch canh nồi
          g.beginPath(); g.moveTo(X(dx) + Math.cos(a) * r0, Y(dz) + Math.sin(a) * r0); g.lineTo(X(dx) + Math.cos(a) * r1, Y(dz) + Math.sin(a) * r1); g.stroke(); });
      });
      const y = h * 0.935;                                                                  // dải cảm ứng sát mép trước
      g.strokeStyle = 'rgba(235,235,235,0.55)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(w * 0.3, y); g.lineTo(w * 0.7, y); g.stroke();
      g.fillStyle = 'rgba(235,235,235,0.55)';
      for (let i = 0; i <= 9; i++) { g.beginPath(); g.arc(w * (0.3 + 0.4 * i / 9), y, i % 3 ? 3 : 5, 0, Math.PI * 2); g.fill(); }
      g.lineWidth = 4;                                                                      // nút nguồn bên phải
      g.beginPath(); g.arc(w * 0.88, y, 16, -Math.PI * 0.32, Math.PI * 1.32); g.stroke();
      g.beginPath(); g.moveTo(w * 0.88, y - 22); g.lineTo(w * 0.88, y - 4); g.stroke();
      [0.12, 0.18].forEach(k => { g.beginPath(); g.moveTo(w * k - 10, y); g.lineTo(w * k + 10, y); g.stroke(); });   // nút trừ, cộng
      g.beginPath(); g.moveTo(w * 0.18, y - 10); g.lineTo(w * 0.18, y + 10); g.stroke();
    }, { color: true });
    const decal = at(new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.5), new THREE.MeshBasicMaterial({ map: print, transparent: true, depthWrite: false, opacity: 0.8 })), x, BASE_TOP + 0.0484, 0.32);
    decal.rotation.x = -HALF;
    kitchen.add(decal);
    const rings = [], heat = [];
    const coil = paint(256, 256, (g, w) => {
      g.clearRect(0, 0, w, w);
      for (let i = 0; i < 6; i++) {
        const rr = w / 2 * (0.3 + 0.13 * i);
        g.strokeStyle = `rgba(255,255,255,${0.55 + 0.08 * i})`; g.lineWidth = w * 0.022;
        g.beginPath(); g.arc(w / 2, w / 2, rr, 0, Math.PI * 2); g.stroke();
      }
    });
    ZONES.forEach(([dx, dz, r]) => {
      const m = new THREE.MeshBasicMaterial({ color: '#ff4410', map: coil, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.CircleGeometry(r, 64), m);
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
      frame: [1.4, 1.15], tilt: 0.42, drop: -0.2,        // tâm nhìn nâng lên mặt bếp, cúi xuống thấy vòng nấu đỏ lên
      open: t => rings.forEach((m, i) => {
        const k = Math.max(0, Math.min(1, t * 1.4 - i * 0.12));
        m.opacity = 0.9 * k;                                // vòng dây đỏ cam dưới kính
        heat[i].opacity = 0.45 * k;
      }),
    });
  }
  await rest();
  {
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
    kitchen.add(hinge, at(rbox(w, 0.026, 0.012, M.body, 0.002), x, BASE_TOP - 0.013, 0.578));   // thanh giằng: che thân máy sáng màu lộ qua khe dưới mặt đá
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
      open: t => {
        const door = ease(Math.min(1, t * 1.25)), out = ease(Math.max(0, t * 1.3 - 0.3));
        hinge.rotation.x = 1.46 * door;
        lower.position.z = 0.3 + 0.44 * out;
        upper.position.z = 0.3 + 0.24 * out;
        tubMat.emissiveIntensity = 0.24 * door;
      },
    });
  }
  await rest();
  {
    const x = SINK.x, w = 0.8, h = BASE_TOP - 0.02 - BASE_Y;
    const sinkMat = new THREE.MeshStandardMaterial({ color: '#b4b8bf', roughness: 0.34, metalness: 0.85, side: THREE.DoubleSide });
    const rim = rrect(new THREE.Shape(), 0, 0, 0.66, 0.44, 0.04);
    rim.holes.push(rrect(new THREE.Path(), 0, 0, SINK.w, SINK.d, 0.025));
    const rimMesh = plate(rim, 0.004, sinkMat, x, BASE_TOP + 0.04, SINK.z);                              // inox xước như lòng chậu (thép bóng soi phòng tối thành màu đồng)
    kitchen.add(rimMesh);                                                                                    // vành chậu
    const wall = rrect(new THREE.Shape(), 0, 0, SINK.w + 0.008, SINK.d + 0.008, 0.029);
    wall.holes.push(rrect(new THREE.Path(), 0, 0, SINK.w, SINK.d, 0.025));
    kitchen.add(plate(wall, SINK.deep, sinkMat, x, BASE_TOP + 0.04 - SINK.deep, SINK.z));                 // bốn vách
    const FLOOR_Y = BASE_TOP + 0.04 - SINK.deep;
    const bottom = rrect(new THREE.Shape(), 0, 0, SINK.w, SINK.d, 0.025);
    bottom.holes.push(new THREE.Path().absarc(0, 0.02, 0.035, 0, Math.PI * 2, true));
    const basin = plate(bottom, 0.004, sinkMat, x, FLOOR_Y - 0.004, SINK.z);                              // đáy, lỗ xả lệch ra sau
    kitchen.add(basin);
    const hole = at(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.004, 32), new THREE.MeshStandardMaterial({ color: '#1d1f23', roughness: 0.6 })), x, FLOOR_Y - 0.006, SINK.z - 0.02);
    const grate = at(new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.004, 8, 40), M.steel), x, FLOOR_Y + 0.001, SINK.z - 0.02);
    grate.rotation.x = HALF;
    kitchen.add(hole, grate);
    if (BEP) {                                         // vòi cổ ngỗng: chân đế, thân dày, cần gạt, đầu phun (miệng nước cùng chỗ với vòi cũ)
      const faucet = at(new THREE.Mesh(BEP.faucet, M.steel), x, BASE_TOP + 0.04, 0.1);
      faucet.castShadow = faucet.receiveShadow = true;
      kitchen.add(faucet);
    } else {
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
    }
    const SPOUT_Y = BASE_TOP + 0.04 + 0.27 - 0.012, FALL = SPOUT_Y - FLOOR_Y;
    const waterMat = new THREE.MeshPhysicalMaterial({ color: '#dcebff', roughness: 0.04, transparent: true, opacity: 0, depthWrite: false });
    const waterGeo = new THREE.CylinderGeometry(0.0075, 0.005, FALL, 14, 1, true);
    waterGeo.translate(0, -FALL / 2, 0);                                                                    // gốc ở đầu vòi
    const water = at(new THREE.Mesh(waterGeo, waterMat), x, SPOUT_Y, 0.29);
    const splashMat = new THREE.MeshBasicMaterial({ color: '#e8f1ff', transparent: true, opacity: 0, depthWrite: false });
    const splash = at(new THREE.Mesh(new THREE.RingGeometry(0.008, 0.03, 32), splashMat), x, FLOOR_Y + 0.002, 0.29);
    splash.rotation.x = -HALF;
    kitchen.add(water, splash);
    zone('sink', {
      hit: [x - w / 2, BASE_TOP, x + w / 2, BASE_TOP + 0.42, 0.45],
      frame: [1.3, 0.95], tilt: 0.5, drop: 0.12,
      open: t => {
        const fall = clamp01(t * 1.25);
        waterMat.opacity = 0.7 * Math.min(1, t * 3); water.scale.y = Math.max(0.001, fall);
        const hit = clamp01((t - 0.8) / 0.2);                                                    // nước chạm đáy thì loang ra
        splashMat.opacity = 0.35 * hit; splash.scale.setScalar(0.4 + 0.6 * hit);
      },
    });

    kitchen.add(at(carcass(w, BASE_TOP - BASE_Y, 0.57, { top: false }), x, (BASE_Y + BASE_TOP) / 2, 0));
    const drain = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, FLOOR_Y - 0.006, SINK.z - 0.02), new THREE.Vector3(0, 0.5, 0.31), new THREE.Vector3(0, 0.43, 0.29),
      new THREE.Vector3(0, 0.42, 0.2), new THREE.Vector3(0, 0.47, 0.12), new THREE.Vector3(0, 0.47, 0.02),
    ]);
    const pipe = at(new THREE.Mesh(new THREE.TubeGeometry(drain, 32, 0.02, 12), M.pot), x, 0, 0);       // ống xả nối thẳng lỗ xả
    pipe.castShadow = true;
    kitchen.add(pipe);
    const left = at(new THREE.Group(), x - w / 2, BASE_Y + h / 2, FRONT_Z);
    const right = at(new THREE.Group(), x + w / 2, BASE_Y + h / 2, FRONT_Z);
    const fl = at(front(w / 2, h), w / 4, 0, 0), fr = at(front(w / 2, h), -w / 4, 0, 0);
    left.add(fl, at(rbox(0.016, h - 0.01, 0.005, M.body, 0.001), w / 2 - 0.001, 0, -0.0135)); right.add(fr);   // nẹp sau mép cánh trái: che khe giữa hai cánh
    kitchen.add(at(rbox(w, 0.026, 0.012, M.body, 0.002), x, BASE_TOP - 0.013, 0.578));                       // thanh giằng trước chậu
    kitchen.add(left, right);
    const RW = 0.28, RD = 0.42, rack = at(new THREE.Group(), x - 0.2, BASE_Y + 0.03, 0.3), k = kit(), frame = [];
    for (const px of [-RW / 2, RW / 2]) for (const pz of [-RD / 2, RD / 2]) frame.push(rodY(0.4, px, 0, pz, 0.005));
    frame.push(rodX(RW, 0, 0.4, RD / 2, 0.005), rodX(RW, 0, 0.4, -RD / 2, 0.005));                           // tay kéo trên cùng
    rack.add(merged(frame, M.steel), basket(RW, RD, 0.085, { tray: C.white, lip: 0.04 }), at(basket(RW, RD, 0.085, { tray: C.white, lip: 0.04 }), 0, 0.27, 0));
    k.spray(-0.075, 0.006, 0.12, 0.245, C.sage, C.white, 0.35).pump(0.07, 0.006, 0.12, 0.215, C.white, C.black, -0.3)
      .spray(-0.075, 0.006, -0.02, 0.25, C.blue, C.white, 0.2).jar(0.07, 0.006, -0.03, 0.05, 0.16, C.white, C.blue)
      .bottle(-0.07, 0.006, -0.14, 0.04, 0.23, C.white, C.sage).bottle(0.07, 0.006, -0.15, 0.036, 0.24, C.sage, C.black)
      .spray(-0.075, 0.276, 0.12, 0.215, C.white, C.black, 0.3).pump(0.065, 0.276, 0.12, 0.17, C.sage, C.white, -0.35)
      .box(-0.07, 0.276, -0.02, 0.1, 0.035, 0.07, C.mustard).box(-0.07, 0.311, -0.02, 0.1, 0.03, 0.07, C.sage)
      .spray(0.07, 0.276, -0.03, 0.21, C.blue, C.white, -0.2).jar(-0.07, 0.276, -0.15, 0.04, 0.13, C.white, C.tray).bottle(0.07, 0.276, -0.15, 0.032, 0.19, C.cream, C.white);
    rack.add(k.build());
    kitchen.add(rack);
    zone('bottle', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02],
      open: t => {
        left.rotation.y = -1.7 * ease(Math.min(1, t * 1.3)); right.rotation.y = 1.7 * ease(Math.min(1, t * 1.3));
        rack.position.z = 0.3 + 0.36 * ease(clamp01(t * 1.4 - 0.4));
      },
    });
  }
  await rest();
  {
    const x = 1.625, w = 0.45, h = BASE_TOP - 0.02 - BASE_Y;
    const move = at(new THREE.Group(), x, BASE_Y + h / 2, FRONT_Z);
    const f = front(w, h);
    move.add(f);
    const cz = -0.25, k = kit();
    k.box(-0.19, 0.085, cz, 0.014, 0.018, 0.42, C.anth).box(0.19, 0.085, cz, 0.014, 0.018, 0.42, C.anth)   // khung treo: khung hở
      .box(0, 0.085, cz - 0.205, 0.39, 0.018, 0.012, C.anth).box(0, 0.085, cz, 0.012, 0.018, 0.42, C.anth)     // (28/12), thấy nắp thùng
      .bin(-0.095, -0.29, cz, 0.168, 0.41, 0.36, '#5c5c5c').bin(0.095, -0.29, cz, 0.168, 0.41, 0.36, '#d5d6d8');
    move.add(k.build(), merged([rodZ(0.46, -0.2, 0.08, cz, 0.006), rodZ(0.46, 0.2, 0.08, cz, 0.006)], M.steel));   // hai ray
    kitchen.add(move);
    zone('bin', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02],
      yaw: -0.55, tilt: 0.45, frame: [1.4, 1.05],                                   // nhìn chéo từ trên vào miệng thùng
      open: t => { move.position.z = FRONT_Z + 0.42 * ease(t); },
    });
  }
  await rest();
  {
    const x = 2.075, w = 0.45, h = BASE_TOP - 0.02 - BASE_Y;
    const move = at(new THREE.Group(), x, BASE_Y + h / 2, FRONT_Z);
    const mirrorMat = new THREE.MeshPhysicalMaterial({ color: '#4b4b4b', roughness: 0.05, metalness: 0.75, clearcoat: 1, clearcoatRoughness: 0.03 });
    const f = new THREE.Group();
    f.add(rbox(w - 0.006, h - 0.006, 0.02, mirrorMat, 0.004));
    f.add(at(rbox(0.15, 0.045, 0.008, M.body, 0.006), 0, h / 2 - 0.09, 0.008));        // hốc tay nắm
    f.add(at(rbox(0.06, 0.028, 0.006, M.steel, 0.004), 0, -h / 2 + 0.2, 0.011));        // nút nhấn
    move.add(f);
    const riceTex = paint(128, 128, (g, tw, th) => {
      g.fillStyle = '#ebe3cc'; g.fillRect(0, 0, tw, th);
      for (let i = 0; i < 1400; i++) {
        g.fillStyle = i % 3 ? 'rgba(255,253,246,0.8)' : 'rgba(170,150,110,0.35)';
        g.beginPath(); g.ellipse(Math.random() * tw, Math.random() * th, 2.4, 1.1, Math.random() * Math.PI, 0, Math.PI * 2); g.fill();
      }
    }, { repeat: [2, 2] });
    const riceMat = new THREE.MeshStandardMaterial({ map: riceTex, roughness: 0.85 });
    const bw = w - 0.05, bd = 0.44, bh = h - 0.08, yb = -h / 2 + 0.03, cz = -0.24, LIGHT = '#d6d8dc', k = kit();
    k.box(-bw / 2, yb, cz, 0.012, bh, bd, LIGHT).box(bw / 2, yb, cz, 0.012, bh, bd, LIGHT)
      .box(0, yb, cz - bd / 2, bw, bh, 0.012, LIGHT).box(0, yb, cz + bd / 2 - 0.006, bw, bh, 0.012, LIGHT).box(0, yb, cz, bw, 0.012, bd, LIGHT);
    const ly = yb + bh - 0.004;
    k.box(-bw / 2 + 0.01, ly, cz, 0.02, 0.012, bd, C.anth).box(bw / 2 - 0.01, ly, cz, 0.02, 0.012, bd, C.anth)
      .box(0, ly, cz - bd / 2 + 0.01, bw, 0.012, 0.02, C.anth).box(0, ly, cz + bd / 2 - 0.016, bw, 0.012, 0.02, C.anth)
      .box(0, ly + 0.012, cz + bd / 2 - 0.02, 0.12, 0.008, 0.014, C.anth);
    move.add(k.build());
    const riceGeo = new THREE.PlaneGeometry(bw - 0.026, bd - 0.026, 28, 28).rotateX(-HALF), rp = riceGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const u = rp.getX(i) / (bw / 2), v = rp.getZ(i) / (bd / 2), r2 = Math.min(1, u * u * 0.8 + v * v * 0.8);
      rp.setY(i, 0.035 * (1 - r2) * (1 - r2) + 0.002 * Math.sin(u * 9 + v * 7));
    }
    riceGeo.computeVertexNormals();
    const rice = at(new THREE.Mesh(riceGeo, riceMat), 0, yb + bh - 0.07, cz);
    rice.receiveShadow = true;
    const lid = at(new THREE.Mesh(new THREE.PlaneGeometry(bw, bd), new THREE.MeshPhysicalMaterial({ color: '#171717', roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.45, depthWrite: false })), 0, yb + bh + 0.002, cz);
    lid.rotation.x = -HALF;
    move.add(rice, lid);
    const cup = at(new THREE.Group(), 0, -h / 2 + 0.09, 0);
    cup.add(at(rbox(0.2, 0.1, 0.022, M.body, 0.004), 0, 0, 0.004), at(rbox(0.1, 0.01, 0.008, M.steel, 0.003), 0, 0.025, 0.018));
    cup.add(at(rbox(0.18, 0.012, 0.11, M.inner, 0.003), 0, -0.04, -0.06));
    const heap = at(new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 10, 0, Math.PI * 2, 0, HALF), riceMat), 0, -0.034, -0.06);
    heap.scale.set(1.3, 0.5, 0.85);
    cup.add(heap);
    move.add(cup);
    kitchen.add(move);
    zone('rice', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02],
      yaw: -0.5, tilt: 0.55, frame: [1.25, 1.0],                                   // nhìn chéo từ trên qua nắp kính xuống lòng gạo
      open: t => { move.position.z = FRONT_Z + 0.44 * ease(clamp01(t * 1.3)); cup.position.z = 0.1 * ease(clamp01(t * 2.2 - 1.2)); },
    });
  }
  await rest();
  {
    const x = 2.6, w = 0.6, h = BASE_TOP - 0.02 - BASE_Y;
    kitchen.add(at(carcass(w, BASE_TOP - BASE_Y, 0.57, { lip: 0.016 }), x, (BASE_Y + BASE_TOP) / 2, 0));
    const door = at(new THREE.Group(), x + w / 2, BASE_Y + h / 2, FRONT_Z);
    const f = at(front(w, h), -w / 2, 0, 0);
    door.add(f);
    kitchen.add(door);
    const RW = w - 0.12, RD = 0.4, rack = at(new THREE.Group(), x, BASE_Y + h / 2, 0.3), k = kit();
    for (const s of [-1, 1]) rack.add(at(rbox(0.02, h - 0.12, 0.02, M.steelDark, 0.004), s * (RW / 2 - 0.01), -0.02, RD / 2 - 0.01));
    [-0.3, 0.03].forEach((y, tier) => {
      rack.add(at(basket(RW, RD, 0.08, { tray: C.anth, lip: 0.035 }), 0, y, 0));
      const py = y + 0.006;
      if (tier === 0) k.pot(-0.11, py, 0.065, 0.1, 0.12).pot(0.13, py, 0.07, 0.08, 0.09).pot(0.12, py, -0.11, 0.075, 0.07, false).pot(-0.1, py, -0.12, 0.065, 0.075);
      else {
        [C.pasta, C.red, C.mustard].forEach((c, i) => k.jar(-0.17 + i * 0.085, py, 0.1, 0.04, 0.16, c, C.black));
        [C.kraft, C.cream, C.char].forEach((c, i) => k.box(-0.16 + i * 0.1, py, -0.08, 0.085, 0.2 - i * 0.025, 0.14, c));
        k.bottle(0.18, py, 0.08, 0.034, 0.24, C.olive, C.white);
      }
    });
    rack.add(k.build());
    kitchen.add(rack);
    zone('corner', {
      hit: [x - w / 2, BASE_Y, x + w / 2, BASE_TOP, FRONT_Z + 0.02],
      open: t => { door.rotation.y = 1.62 * ease(Math.min(1, t * 1.4)); rack.position.z = 0.3 + 0.44 * ease(clamp01(t * 1.4 - 0.4)); },
    });
  }

  const LIFT_Y = 1.478, LIFT_Z = 0.17;
  const liftRack = (w, d) => {
    const g = new THREE.Group();
    g.add(at(basket(w, d, 0.07), 0, 0.03, 0), at(basket(w, d, 0.07), 0, 0.33, 0));
    for (const s of [-1, 1]) g.add(at(rbox(0.012, 0.44, d * 0.72, M.pot, 0.004), s * (w / 2 + 0.012), 0.25, 0));
    g.add(at(rbox(w * 0.5, 0.012, 0.012, M.steel, 0.005), 0, 0.03, d / 2 + 0.022));
    return g;
  };
  const LIFT_R = 0.34, LIFT_A = Math.asin(0.15 / LIFT_R), LIFT_ATT = [0.45, 0.33];   // chỗ bắt tay đòn trên má giá (cao)
  const lift = (rack, x, RW, wallX, down) => {
    const cosA = Math.cos(LIFT_A), end = Math.acos(cosA - down / LIFT_R);
    const oz = LIFT_Z + LIFT_R * Math.sin(LIFT_A), oy = LIFT_Y - LIFT_R * cosA;      // tâm cung của gốc giá
    const armX = RW / 2 + 0.026, gasX = armX + 0.012, arms = [], gas = [];
    const rivet = new THREE.CylinderGeometry(0.011, 0.011, 0.016, 16);
    for (const s of [-1, 1]) {
      kitchen.add(at(rbox(0.006, 0.2, 0.06, M.steelDark, 0.002), x + s * (wallX - 0.003), oy + 0.39, oz));        // bát bắt tay đòn trên vách tủ
      for (const ay of LIFT_ATT) {
        const arm = at(new THREE.Group(), x + s * armX, oy + ay, oz);
        arm.add(at(rbox(0.008, LIFT_R + 0.03, 0.032, M.steel, 0.003), 0, LIFT_R / 2, 0));
        for (const y of [0, LIFT_R]) { const r = at(new THREE.Mesh(rivet, M.steel), 0, y, 0); r.rotation.z = HALF; arm.add(r); }
        kitchen.add(arm);
        arms.push(arm);
      }
      const base = at(new THREE.Group(), x + s * gasX, oy + 0.35, 0.07);
      kitchen.add(at(rbox(0.006, 0.04, 0.04, M.steelDark, 0.002), x + s * (wallX - 0.003), oy + 0.35, 0.07));
      const body = at(new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.15, 14), M.front), 0, 0.075, 0);
      const rodGeo = new THREE.CylinderGeometry(0.0035, 0.0035, 1, 10);
      rodGeo.translate(0, 0.5, 0);
      const rod = new THREE.Mesh(rodGeo, M.steel);
      body.castShadow = rod.castShadow = true;
      base.add(body, rod);
      kitchen.add(base);
      gas.push({ base, rod });
    }
    const tip = new THREE.Vector2();
    return t => {
      const u = clamp01(t * 1.25 - 0.25), phi = -LIFT_A + (LIFT_A + end) * ease(u);
      const sz = Math.sin(phi), cy = Math.cos(phi);
      rack.position.set(x, oy + LIFT_R * cy, oz + LIFT_R * sz);
      arms.forEach(a => { a.rotation.x = phi; });
      tip.set(oz + 0.6 * LIFT_R * sz, oy + LIFT_ATT[0] + 0.6 * LIFT_R * cy);                     // điểm đẩy trên cánh tay trên
      gas.forEach(({ base, rod }) => {
        const dz = tip.x - base.position.z, dy = tip.y - base.position.y;
        base.rotation.x = Math.atan2(dz, dy);
        rod.scale.y = Math.hypot(dz, dy);
      });
    };
  };
  await rest();
  {
    const x = -1.225, w = 0.95, h = UP_TOP - UP_Y;
    kitchen.add(at(carcass(w, h, 0.34), x, (UP_Y + UP_TOP) / 2, 0));
    const hinge = at(new THREE.Group(), x, UP_TOP, UP_Z);
    const f = at(front(w, h, false), 0, -h / 2, 0);
    hinge.add(f);
    kitchen.add(hinge);
    const RW = w - 0.14, rack = at(liftRack(RW, 0.26), x, LIFT_Y, LIFT_Z), k = kit();
    const mech = lift(rack, x, RW, w / 2 - 0.018, 0.3);
    mech(0);
    for (let i = 0; i < 13; i++) k.plate(-0.3 + i * 0.05, 0.33 + 0.076, 0, 0.068, { rx: HALF, ry: 1.1, order: 'YXZ' });
    [-0.3, -0.15, 0, 0.15].forEach(dx => k.bowl(dx, 0.03 + 0.058, 0.01, 0.07, { rx: Math.PI }));
    [0.262, 0.35].forEach(dx => k.cup(dx, 0.03 + 0.088, 0.01, { rx: Math.PI, ry: HALF }));       // quai chĩa ra trước
    rack.add(k.build());
    kitchen.add(rack);
    zone('bowl', {
      hit: [x - w / 2, UP_Y, x + w / 2, UP_TOP, UP_Z + 0.02],
      dur: 2.2, drop: 0.2,                                                         // giá hạ xuống: nhìn thấp hơn cho đủ hai tầng
      open: t => { hinge.rotation.x = -1.35 * ease(Math.min(1, t * 1.25)); mech(t); },
    });
  }
  await rest();
  {
    const x = -0.3;
    const hood = at(new THREE.Group(), x, 1.72, 0.25);
    const lid = at(new THREE.Group(), 0, 0.155, -0.009);
    lid.rotation.x = -0.42;
    const glass = at(rbox(0.6, 0.34, 0.03, M.glass, 0.006), 0, -0.17, 0);
    lid.add(glass);
    const keys = paint(512, 52, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 3; g.lineCap = 'round';
      const y = h / 2;
      g.beginPath(); g.arc(40, y, 11, -Math.PI * 0.3, Math.PI * 1.3); g.stroke();                 // nguồn
      g.beginPath(); g.moveTo(40, y - 15); g.lineTo(40, y - 3); g.stroke();
      g.beginPath(); g.moveTo(150, y); g.lineTo(170, y); g.stroke();                               // trừ
      [0, 1, 2].forEach(i => g.fillRect(222 + i * 26, y + 10 - (i + 1) * 7, 12, (i + 1) * 7));        // ba vạch tốc độ
      g.beginPath(); g.moveTo(342, y); g.lineTo(362, y); g.moveTo(352, y - 10); g.lineTo(352, y + 10); g.stroke();   // cộng
      g.beginPath(); g.arc(470, y - 3, 9, Math.PI * 0.8, Math.PI * 2.2); g.stroke();                  // đèn
      g.beginPath(); g.moveTo(465, y + 9); g.lineTo(475, y + 9); g.stroke();
    });
    const keyMat = new THREE.MeshBasicMaterial({ map: keys, color: '#505050', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    lid.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.04), keyMat), 0, -0.3, 0.0156));
    const grill = paint(256, 160, (g, w, h) => {
      g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#5a5a5a';
      for (let y = 12; y < h - 8; y += 10) g.fillRect(14, y, w - 28, 4);
    });
    const filter = at(rbox(0.56, 0.3, 0.01, new THREE.MeshStandardMaterial({ map: grill, roughness: 0.45, metalness: 0.6 }), 0.003), 0, -0.012, 0.032);
    filter.rotation.x = -0.42;
    hood.add(lid, filter, at(rbox(0.6, 0.06, 0.42, M.front, 0.004), 0, -0.17, 0),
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
    const off = new THREE.Color('#3a3a3a'), on = new THREE.Color(6, 5.4, 4.4), keyOff = new THREE.Color('#505050'), keyOn = new THREE.Color('#ffffff');
    zone('hood', {
      hit: [x - 0.32, 1.45, x + 0.32, 2.6, 0.5],
      dur: 1.8,
      drop: 0.42,                                   // để thấy cả mặt bếp được đèn máy hút mùi rọi sáng
      frame: [1.7, 1.3],                            // vùng bấm cao tới nóc ống hút (1.15 m) nên cỡ tự tính gần như không phóng: đặt khung riêng
      open: t => {
        const u = ease(clamp01(t * 1.3));
        lid.rotation.x = -0.42 - 0.5 * u;                                         // kính nâng ra, khe hút lộ dần
        lamp.intensity = 6 * clamp01(t * 1.6); bulbMat.color.lerpColors(off, on, clamp01(t * 1.6));
        keyMat.color.lerpColors(keyOff, keyOn, clamp01(t * 2));
      },
    });
  }
  await rest();
  {
    const x = 0.6, w = 0.86, h = UP_TOP - UP_Y;
    kitchen.add(at(carcass(1.27, h, 0.34), 0.785, (UP_Y + UP_TOP) / 2, 0));
    kitchen.add(at(rbox(0.018, h - 0.03, 0.32, M.body, 0.002), x + w / 2 + 0.012, (UP_Y + UP_TOP) / 2, 0.17));   // vách ngăn với ô tủ cố định bên phải
    const hinge = at(new THREE.Group(), x - w / 2, (UP_Y + UP_TOP) / 2, UP_Z);
    const f = at(front(w, h, false), w / 2, 0, 0);
    hinge.add(f);
    kitchen.add(hinge);
    const RW = w - 0.14, rack = at(liftRack(RW, 0.24), x, LIFT_Y, LIFT_Z), k = kit();
    const mech = lift(rack, x, RW, 0.432, 0.2);                                       // vách trong: hông tủ trái và vách ngăn phải
    mech(0);
    const spices = [C.red, C.mustard, C.pepper, C.sage, C.cream, C.olive, C.pasta, C.red, C.mustard];
    for (let i = 0; i < 9; i++) {
      k.jar(-0.3 + i * 0.075, 0.036, 0.05, 0.03, 0.11, spices[i], i % 3 ? C.white : C.black);
      k.jar(-0.3 + i * 0.075, 0.036, -0.045, 0.03, 0.13, spices[(i + 4) % 9], C.lidRed);
    }
    [C.kraft, C.cream, C.char].forEach((c, i) => k.box(-0.27 + i * 0.1, 0.336, 0, 0.085, 0.2 - i * 0.02, 0.15, c));
    [C.amber, C.olive, C.soy, C.amber].forEach((c, i) => k.bottle(0.06 + i * 0.085, 0.336, 0.03, 0.032, 0.22 + (i % 2) * 0.015, c, i % 2 ? C.white : C.black));
    rack.add(k.build());
    kitchen.add(rack);
    zone('spice-up', {
      hit: [x - w / 2, UP_Y, x + w / 2, UP_TOP, UP_Z + 0.02],
      dur: 2.2,
      open: t => { hinge.rotation.y = -1.6 * ease(Math.min(1, t * 1.2)); mech(t); },
    });
  }
  await rest();
  {
    const x = 1.225, w = 0.39, h = UP_TOP - UP_Y, cy = (UP_Y + UP_TOP) / 2, S = 1.5, PX = x + w / 2;
    const door = at(new THREE.Group(), PX, cy, UP_Z);
    const f = at(front(w, h, false), -w / 2, 0, 0);
    door.add(f);
    kitchen.add(door);
    const black = new THREE.MeshStandardMaterial({ color: '#17171a', roughness: 0.38, metalness: 0.55 });
    const disc = new THREE.CylinderGeometry(1, 1, 1, 28), fixed = [], moving = [], screws = [], hollow = [], doorScrews = [];
    const screw = (list, x, y, z, ax) => list.push(part(disc, x, y, z, { [ax]: HALF, s: [0.0052, 0.002, 0.0052] }));
    const AX = PX - 0.032, PZ = UP_Z - 0.09;                                                   // trục tay đòn, tâm đế
    for (const hy of [h / 2 - 0.1, -h / 2 + 0.1]) {
      const yy = cy + hy;
      fixed.push(part(G.box, PX - 0.018, yy - 0.0375, PZ, { s: [0.006, 0.075, 0.024] }),       // đế: thanh đứng
        part(G.box, PX - 0.018, yy - 0.015, PZ, { s: [0.006, 0.03, 0.068] }));                  //      thanh ngang
      for (const d of [-0.028, 0.028]) screw(screws, PX - 0.022, yy + d, PZ, 'rz');
      fixed.push(part(disc, AX, yy, UP_Z - 0.062, { rx: HALF, s: [0.011, 0.104, 0.0105] }));     // tay đòn tròn cạnh
      for (const dz of [-0.085, -0.048]) screw(screws, AX - 0.0112, yy, UP_Z + dz, 'rz');
      fixed.push(part(disc, AX, yy, UP_Z - 0.008, { s: [0.009, 0.032, 0.009] }));                // khớp trục đứng
      for (const d of [-0.0165, 0.0165]) screws.push(part(disc, AX, yy + d, UP_Z - 0.008, { s: [0.0055, 0.002, 0.0055] }));
      moving.push(part(disc, -0.05, hy, -0.0115, { rx: HALF, s: [0.033, 0.003, 0.033] }),       // vành cốc
        part(G.box, -0.05, hy - 0.008, -0.0115, { s: [0.084, 0.016, 0.003] }),                  // hai tai bắt vít
        part(disc, -0.026, hy, -0.02, { rz: HALF, s: [0.008, 0.046, 0.007] }));                 // tay nối cốc với khớp
      hollow.push(part(disc, -0.05, hy, -0.0132, { rx: HALF, s: [0.025, 0.0006, 0.025], c: '#070708' }));
      for (const d of [-0.035, 0.035]) screw(doorScrews, -0.05 + d, hy - 0.0005, -0.0135, 'rx');
    }
    kitchen.add(merged(fixed, black), merged(screws, M.steel));
    door.add(merged(moving, black), merged(hollow, M.matte), merged(doorScrews, M.steel));
    kitchen.add(at(rbox(w - 0.03, 0.016, 0.3, M.body, 0.002), x, cy - 0.04, 0.17));
    const k = kit();
    k.cup(x - 0.115, cy - 0.032, 0.17, { ry: -0.95 }).cup(x - 0.015, cy - 0.032, 0.2, { ry: -0.8 }).cup(x + 0.085, cy - 0.032, 0.16, { ry: -1.05 }).bowl(x - 0.06, UP_Y + 0.02, 0.17, 0.07).bowl(x - 0.06, UP_Y + 0.038, 0.17, 0.07);
    kitchen.add(k.build());
    zone('hinge', {
      hit: [x - w / 2, UP_Y, x + w / 2, UP_TOP, UP_Z + 0.02],
      frame: [1.15, 0.85],
      open: t => { door.rotation.y = 1.68 * ease(t); },
    });
  }
  await rest();
  {
    const x0 = 1.5, x1 = 2.22, gy = UP_Y - 0.012, rack = new THREE.Group(), wires = [];
    for (let i = 0; i <= 12; i++) wires.push(rodZ(0.28, x0 + (x1 - x0) * i / 12, gy, 0.18));
    wires.push(rodX(x1 - x0, (x0 + x1) / 2, gy, 0.04), rodX(x1 - x0, (x0 + x1) / 2, gy, 0.32));
    const rails = [1.6, 1.76, 1.92], ry = gy - 0.03, glasses = [], cups = [];
    for (const rx of rails) for (const d of [-0.02, 0.02]) {
      wires.push(rodZ(0.28, rx + d, ry, 0.18));
      for (const z of [0.05, 0.31]) wires.push(rodY(0.03, rx + d, ry, z));
    }
    const glass = BEP ? BEP.wine : lathe([[0, 0], [0.034, 0], [0.034, 0.003], [0.005, 0.007], [0.004, 0.085], [0.022, 0.096], [0.04, 0.13], [0.042, 0.168], [0.037, 0.2], [0, 0.2]], 24);
    for (const rx of rails) for (const z of [0.14, 0.26]) glasses.push(part(glass, rx, ry - 0.004, z, { rx: Math.PI }));
    const ring = new THREE.TorusGeometry(0.036, 0.003, 6, 28);
    for (const rx of [2.06, 2.15]) for (const z of [0.12, 0.24]) {
      wires.push(part(ring, rx, gy - 0.07, z, { rx: HALF }), rodY(0.07, rx + 0.036, gy - 0.07, z));
      cups.push(part(BEP ? BEP.tumbler : lathe([[0, 0], [0.03, 0], [0.033, 0.1], [0, 0.1]], 20), rx, gy - 0.02, z, { rx: Math.PI }));
    }
    const glassMat = new THREE.MeshPhysicalMaterial({ color: '#e6edf3', roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
    if (BEP) glassMat.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
        float edge = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
        diffuseColor.a = clamp(0.07 + 0.55 * edge * edge * edge + 0.7 * max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)), 0.0, 0.9);
        #include <opaque_fragment>`);
    };
    rack.add(merged(wires, M.steel), merged(glasses.concat(cups), glassMat));
    rack.children[1].castShadow = false;
    kitchen.add(rack);
    zone('glass', {
      hit: [x0 - 0.04, 1.18, x1 + 0.04, UP_Y, UP_Z + 0.02],
      frame: [1.3, 0.9], drop: 0.05,
      open: t => { rack.position.z = 0.06 * ease(t); },
    });
  }

  }   // hết if (!WARD): các món trong bếp
  if (WARD) {
    kitchen.visible = false;
    zones.clear(); hits.length = 0; dimmers.length = 0;     // đèn tủ áo bật lần lượt từ trái sang như đèn bếp
    const ward = new THREE.Group();
    scene.add(ward);
    const WD = 0.56, WH = 2.4, FZ = WD + 0.02;
    const walnutTex = paint(512, 1024, wood);
    const walnut = new THREE.MeshStandardMaterial({ color: '#6a4732', map: walnutTex, bumpMap: walnutTex, bumpScale: 0.6, roughness: 0.55 });
    const anth = new THREE.MeshPhysicalMaterial({ color: '#3c3c3c', roughness: 0.4, metalness: 0.7, anisotropy: 0.4 });
    const weave = paint(64, 64, (g, w, h) => {                       // sợi dệt: ô vuông đan chéo, rất mảnh
      g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
        const v = ((x + y) / 2) % 2 ? 150 : 105, n = (rnd() - 0.5) * 30;
        g.fillStyle = `rgb(${v + n},${v + n},${v + n})`; g.fillRect(x, y, 2, 2);
      }
    }, { repeat: [10, 10], color: false });
    const hide = paint(256, 256, grain(128, 70, 30), { repeat: [3, 3], color: false });   // hạt da
    const leather = new THREE.MeshPhysicalMaterial({ color: '#a65b32', roughness: 0.48, bumpMap: hide, bumpScale: 0.5,
      sheen: 0.5, sheenRoughness: 0.5, sheenColor: '#e3a37c', clearcoat: 0.25, clearcoatRoughness: 0.45 });
    const clothes = new Map(), cloth = c => {
      if (!clothes.has(c)) {
        const col = new THREE.Color(c);
        clothes.set(c, new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.92, bumpMap: weave, bumpScale: 0.35,
          sheen: 1, sheenRoughness: 0.55, sheenColor: col.clone().lerp(new THREE.Color('#ffffff'), 0.45) }));
      }
      return clothes.get(c);
    };
    const clothes2 = new Map(), clothBoth = c => {   // vải một lớp (áo Blender): thấy cả mặt trong ở gấu, cổ tay
      if (!clothes2.has(c)) { const m = cloth(c).clone(); m.side = THREE.DoubleSide; clothes2.set(c, m); }
      return clothes2.get(c);
    };
    const gold = new THREE.MeshStandardMaterial({ color: '#d8b56a', roughness: 0.22, metalness: 1 });
    for (const x of [-1.5, -0.5, 0.5, 1.5]) ward.add(at(rbox(0.025, WH - 0.08, WD, M.front, 0.003), x, 0.08 + (WH - 0.08) / 2, WD / 2));
    ward.add(at(rbox(3.025, 0.04, WD, M.front, 0.003), 0, WH - 0.02, WD / 2));
    ward.add(at(rbox(3.0, 0.08, WD - 0.05, M.body, 0.002), 0, 0.04, (WD - 0.05) / 2));
    ward.add(at(rbox(3.0, 0.02, WD, M.front, 0.002), 0, 0.09, WD / 2));
    for (const [o, w] of toe.parts) { ward.add(o); o.position.x = 0; o.position.z += WD - 0.045 - 0.53; o.scale.x = (w - 1.65) / w; }
    dimmers.push(toe.dim);
    const WASH = paint(32, 128, (g, w, h) => {                      // trên sáng, dưới tối; hai mép mờ
      const v = g.createLinearGradient(0, 0, 0, h);
      v.addColorStop(0, 'rgba(255,255,255,1)'); v.addColorStop(0.35, 'rgba(255,255,255,0.35)'); v.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = v; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-in';
      const s = g.createLinearGradient(0, 0, w, 0);
      s.addColorStop(0, 'rgba(0,0,0,0.2)'); s.addColorStop(0.2, 'rgba(0,0,0,1)'); s.addColorStop(0.8, 'rgba(0,0,0,1)'); s.addColorStop(1, 'rgba(0,0,0,0.2)');
      g.fillStyle = s; g.fillRect(0, 0, w, h);
    });
    WASH.wrapS = WASH.wrapT = THREE.ClampToEdgeWrapping;
    for (const cx of [-1, 0, 1]) {
      ward.add(at(rbox(0.975, WH - 0.12, 0.015, walnut, 0.002), cx, 0.1 + (WH - 0.12) / 2, 0.008));
      const mat = M.led.clone(), lit = mat.color.clone();
      const strip = at(new THREE.Mesh(new THREE.BoxGeometry(0.93, 0.006, 0.012), mat), cx, WH - 0.046, WD - 0.06);
      const glow = at(halo(1.0, 0.3, '#ffd9a0', 0.5), cx, WH - 0.05, WD - 0.03);
      const wash = at(new THREE.Mesh(new THREE.PlaneGeometry(0.97, 1.5), new THREE.MeshBasicMaterial({ map: WASH, color: '#ffcf96',
        opacity: 0.16, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })), cx, WH - 0.06 - 0.75, 0.0165);
      ward.add(wash);
      const spot = new THREE.SpotLight('#ffe6c2', 2.4, 3.2, 0.95, 0.85, 1.2);
      spot.position.set(cx, WH - 0.07, WD - 0.12); spot.target.position.set(cx, 0.5, 0.2);
      ward.add(strip, glow, spot, spot.target);
      dimmers.push(k => { mat.color.lerpColors(LED_OFF, lit, k); glow.material.opacity = 0.5 * k; wash.material.opacity = 0.16 * k; spot.intensity = 2.4 * k; });
    }
    const AOT = paint(8, 64, (g, w, h) => {
      const v = g.createLinearGradient(0, 0, 0, h);
      v.addColorStop(0, 'rgba(0,0,0,1)'); v.addColorStop(0.35, 'rgba(0,0,0,0.45)'); v.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = v; g.fillRect(0, 0, w, h);
    });
    AOT.wrapS = AOT.wrapT = THREE.ClampToEdgeWrapping;
    const BLOB = paint(64, 64, (g, w, h) => {
      const r = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
      r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.55, 'rgba(0,0,0,0.7)'); r.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = r; g.fillRect(0, 0, w, h);
    });
    const aoMat = op => new THREE.MeshBasicMaterial({ map: AOT, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const shade = m => { m.userData.shade = true; return m; };
    const AO_FLOOR = shade(aoMat(0.6)), AO_WALL = shade(aoMat(0.5)),
      AO_BLOB = shade(new THREE.MeshBasicMaterial({ map: BLOB, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    const BACK = 0.0162;                                                   // mặt trước của lưng gỗ
    const aoPlane = (w, h, mat, x, y, z, rx = 0, rz = 0) => { const o = at(new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat), x, y, z); o.rotation.set(rx, 0, rz); o.renderOrder = 1; ward.add(o); return o; };
    const aoShelf = (cx, top, w) => {
      aoPlane(w, 0.2, AO_FLOOR, cx, top + 0.0008, BACK + 0.1, -HALF);                     // mặt kệ, tối sát lưng tủ
      aoPlane(w, 0.14, AO_WALL, cx, top + 0.07, BACK + 0.0008, 0, Math.PI);                // lưng tủ ngay trên mặt kệ
    };
    const blob = (x, y, z, w, d) => { const o = aoPlane(w * 1.25, d * 1.3, AO_BLOB, x, y + 0.0008, z, -HALF); return o; };
    const shelf = (cx, y, w = 0.975) => { ward.add(at(rbox(w, 0.025, WD - 0.03, M.front, 0.003), cx, y, (WD - 0.03) / 2)); aoShelf(cx, y + 0.0125, w); aoPlane(w, 0.06, AO_WALL, cx, y - 0.0125 - 0.03, BACK + 0.0008); };
    const SPLIT = 1.1;                                  // vách chia khoang phải: tháp giày (0.5–1.1), cột kệ (1.1–1.5)
    for (const cx of [-1, 0, 1]) {
      aoShelf(cx, 0.1, 0.975);
      for (const s of [-1, 1]) aoPlane(WH - 0.12, 0.07, AO_WALL, cx + s * (0.4875 - 0.035), 0.1 + (WH - 0.12) / 2, BACK + 0.0008, 0, -s * HALF);   // góc lưng tủ với vách (tối về phía vách)
    }
    for (const s of [-1, 1]) aoPlane(WH - 0.17, 0.05, AO_WALL, SPLIT + s * 0.035, 0.1 + (WH - 0.17) / 2, BACK + 0.0008, 0, s * HALF);
    ward.add(at(rbox(0.02, WH - 0.17, WD - 0.03, M.front, 0.003), SPLIT, 0.1 + (WH - 0.17) / 2, (WD - 0.03) / 2));
    const folded = (c, w, h, d, key = 'fold_a') => {
      if (!MODEL) return rbox(w, h, d, cloth(c), 0.018);
      const m = new THREE.Mesh(MODEL[key], cloth(c)), [bw, bd] = key === 'fold_a' ? [0.32, 0.27] : [0.25, 0.3];
      m.scale.set(w / bw, h / (key === 'fold_a' ? 0.05 : 0.048), d / bd); m.castShadow = m.receiveShadow = true;
      return m;
    };
    const stack = (x, y, z, cols, w = 0.32, d = 0.27) => (blob(x, y, z, w, d), cols).forEach((c, i) => {
      const b = at(folded(c, w, 0.05, d), x + ((i * 37) % 5 - 2) * 0.004, y + 0.025 + i * 0.05, z + ((i * 23) % 3 - 1) * 0.005);
      b.rotation.y = ((i * 29) % 5 - 2) * 0.008;
      ward.add(b);
    });
    const hangerMat = M.wood;
    const T = -0.078, SH = -0.118, NECK = 0.062, SHW = 0.2;                       // cổ, vai, nửa rộng cổ, nửa rộng vai
    const slab = (shape, d = 0.02) => new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelThickness: 0.006,
      bevelSize: 0.006, bevelSegments: 2, curveSegments: 6 }).translate(0, 0, -d / 2);
    const shirtGeo = new Map(), shirtParts = L => {
      if (!shirtGeo.has(L)) {
        const hem = -0.07 - L, b = new THREE.Shape();
        b.moveTo(-NECK, T); b.lineTo(-SHW, SH); b.quadraticCurveTo(-0.188, SH - 0.05, -0.178, SH - 0.13);
        const tail = L > 0.7 ? 0.012 : 0.05;                                        // vạt sơ mi cong; áo dài vạt gần thẳng
        b.lineTo(-0.18, hem + tail); b.quadraticCurveTo(0, hem - tail, 0.18, hem + tail);
        b.lineTo(0.178, SH - 0.13); b.quadraticCurveTo(0.188, SH - 0.05, SHW, SH); b.lineTo(NECK, T);
        b.quadraticCurveTo(0, T - 0.045, -NECK, T);
        const Ls = L * (L > 0.7 ? 0.7 : 0.78), sl = new THREE.Shape();                         // tay áo: rộng ở vai, thon dần tới cổ tay
        sl.moveTo(-0.034, 0); sl.quadraticCurveTo(0, 0.012, 0.03, -0.004); sl.lineTo(0.027, -Ls); sl.lineTo(-0.026, -Ls);
        const col = new THREE.Shape();                                              // một vạt cổ, nhọn chĩa xuống
        col.moveTo(0, 0.008); col.lineTo(0.058, 0.0); col.lineTo(0.012, -0.06); col.quadraticCurveTo(0.002, -0.03, 0, 0.008);
        shirtGeo.set(L, { body: slab(b), sleeve: slab(sl, 0.016), collar: slab(col, 0.004), Ls });
      }
      return shirtGeo.get(L);
    };
    const btnGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.003, 10).rotateX(HALF);
    const btnMat = new THREE.MeshStandardMaterial({ color: '#e9e6df', roughness: 0.3 });
    const shirt = (c, long = 0) => {
      const g = new THREE.Group(), m = cloth(c), L = 0.62 + long;
      const mesh = (geo, mat = m) => { const o = new THREE.Mesh(geo, mat); o.castShadow = o.receiveShadow = true; return o; };
      if (MODEL) {                                  // áo dựng trong Blender: thân, tay, cổ một khối vải rủ thật; khuy bám mặt áo
        g.add(mesh(MODEL[long ? 'coat' : 'shirt'], clothBoth(c)), new THREE.Mesh(MODEL[long ? 'coat_btn' : 'shirt_btn'], btnMat));
      } else {
      const P = shirtParts(L);
      g.add(mesh(P.body));
      for (const s of [-1, 1]) {
        const sl = at(mesh(P.sleeve), s * (SHW - 0.018), SH - 0.004, 0.012);
        sl.rotation.z = s * 0.07; g.add(sl);
        const cl = at(mesh(P.collar), s * 0.004, T + 0.004, 0.02);
        cl.scale.x = s * (long ? 1.5 : 1); cl.scale.y = long ? 2.4 : 1; g.add(cl);
      }
      if (!long) {
        g.add(at(rbox(0.026, L - 0.07, 0.006, m, 0.002), 0, T - 0.04 - (L - 0.07) / 2, 0.017));   // nẹp khuy
        for (let i = 0; i < 6; i++) g.add(at(new THREE.Mesh(btnGeo, btnMat), 0, T - 0.07 - i * (L - 0.12) / 5.5, 0.021));
      } else {
        for (let i = 0; i < 2; i++) g.add(at(new THREE.Mesh(btnGeo, btnMat), 0.015, T - 0.27 - i * 0.12, 0.02));
      }
      }
      for (const s of [-1, 1]) {
        const w = MODEL ? 0.16 : 0.205;             // khớp tay móc làm vật cản khi mô phỏng vải (wardrobe.py HW)
        const arm = at(rbox(w, 0.016, 0.014, hangerMat, 0.006), s * w / 2, (T + SH) / 2 + 0.006 + (MODEL ? 0.004 : 0), 0);
        arm.rotation.z = s * Math.atan2(SH - T, SHW - NECK) * 0.8; g.add(arm);
      }
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.003, 6, 16, Math.PI * 1.3), M.steel);
      hook.position.set(0, -0.02, 0); hook.rotation.z = -0.3;
      g.add(hook, at(rodMesh(0.045), 0, -0.048, 0));
      return g;
    };
    function rodMesh(len) { return new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, len, 6), M.steel); }

    await rest();
    {
      const cx = -1, P = new THREE.Vector3(0, 1.54, 0.28), L = 0.7, SWING = 1.75;      // trục quay, dài tay đòn, góc mở (rad)
      const lift = new THREE.Group(), arms = [];
      lift.add(at(rbox(0.94, 0.022, 0.022, anth, 0.008), 0, 0, 0));
      const pull = at(rbox(0.016, 0.34, 0.016, anth, 0.006), 0, -0.18, 0.03);          // tay kéo giữa thanh
      pull.rotation.x = -0.12; lift.add(pull, at(rbox(0.05, 0.016, 0.03, anth, 0.006), 0, -0.36, 0.05));
      ['#f3f1ec', '#e7e1d3', '#cdd6e0', '#f6f6f3', '#d8c9b0', '#2e3b52'].forEach((c, i) => {
        const sh = at(shirt(c), -0.34 + i * 0.136, 0, 0);
        sh.rotation.y = 1.0;                            // áo treo xuôi theo chiều sâu, hơi chéo cho thấy mặt áo; trọn trong khoang
        lift.add(sh);
      });
      ward.add(lift);
      for (const s of [-1, 1]) {
        ward.add(at(rbox(0.04, 0.26, 0.075, anth, 0.01), cx + s * 0.466, P.y - 0.07, P.z));   // hộp giảm chấn trên hông tủ
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1, 0.03), anth);
        arm.castShadow = true;
        ward.add(arm); arms.push([arm, s]);
      }
      const place = t => {
        const a = SWING * ease(t), y = P.y + L * Math.cos(a), z = P.z + L * Math.sin(a);
        lift.position.set(cx, y, z);
        for (const [arm, s] of arms) {
          arm.position.set(cx + s * 0.45, (y + P.y) / 2, (z + P.z) / 2);
          arm.scale.y = L;
          arm.rotation.x = a;
        }
      };
      place(0);
      shelf(cx, 1.2);
      zone('hang', {
        hit: [cx - 0.5, 1.24, cx + 0.5, WH - 0.04, FZ],
        frame: [1.75, 1.75], drop: 0.95, dur: 1.9,
        open: place,
      });
    }
    await rest();
    {
      const cx = 0.8, tower = new THREE.Group();
      tower.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, WH - 0.17, 16), anth), 0, (WH - 0.17) / 2, 0));
      tower.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.03, 24), anth), 0, 0.015, 0), at(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 24), anth), 0, WH - 0.185, 0));
      const soleM = cloth('#1b1b1d'), shoeCols = ['#1c1c1f', '#a65b32', '#efece6', '#6b4a34', '#26262a', '#c9a27c', '#8d3b2a', '#efece6'];
      const SOLE = sheet(sym([[0, 0.125], [0.024, 0.12], [0.039, 0.096], [0.044, 0.05], [0.041, -0.02], [0.035, -0.09], [0.029, -0.117], [0.015, -0.125], [0, -0.125]]), 0.01, 0.003);
      const side = new THREE.Shape();
      side.moveTo(-0.112, 0); side.lineTo(-0.114, 0.066); side.quadraticCurveTo(-0.112, 0.08, -0.095, 0.078);
      side.lineTo(-0.035, 0.064); side.quadraticCurveTo(0.0, 0.064, 0.03, 0.052);
      side.quadraticCurveTo(0.1, 0.036, 0.113, 0.016); side.quadraticCurveTo(0.117, 0.004, 0.11, 0);
      const UPPER = new THREE.ExtrudeGeometry(side, { depth: 0.058, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.008, bevelSegments: 3, curveSegments: 14 })
        .rotateY(-HALF).translate(0.029, 0, 0);
      {                                                                             // mũi thon lại, gót hơi hẹp: bóp bề ngang theo chiều dài
        const q = UPPER.attributes.position;
        for (let i = 0; i < q.count; i++) {
          const z = q.getZ(i), f = z > 0.01 ? 1 - 0.38 * Math.pow(Math.min(1, (z - 0.01) / 0.115), 1.6) : z < -0.075 ? 1 - 0.16 * Math.min(1, (-0.075 - z) / 0.045) : 1;
          q.setX(i, q.getX(i) * f);
        }
        UPPER.computeVertexNormals();
      }
      const MOUTH = new THREE.CircleGeometry(1, 24).rotateX(-HALF), mouth = cloth('#141416');
      const laceM = cloth('#ece9e2'), laceW = cloth('#cfcac0');
      const shoe = (t, x, c) => {                                                   // mũi giày quay về +z (ra ngoài khay)
        if (MODEL) {                                // giày dựng trong Blender: vòm da, cổ giày khoét có lót, đế vát, dây buộc
          const ms = [[MODEL.shoe_upper, cloth(c)], [MODEL.shoe_lining, mouth], [MODEL.shoe_sole, soleM], [MODEL.shoe_lace, c === '#efece6' ? laceW : laceM]]
            .map(([g, m]) => at(new THREE.Mesh(g, m), x, 0.008, 0));
          ms[0].castShadow = ms[2].castShadow = true;
          for (const o of ms) o.receiveShadow = true;
          t.add(...ms);
          return;
        }
        const sole = at(new THREE.Mesh(SOLE, soleM), x, 0.008, 0), up = at(new THREE.Mesh(UPPER, cloth(c)), x, 0.02, 0);
        const m = at(new THREE.Mesh(MOUTH, mouth), x, 0.02 + 0.0795, -0.064);
        m.scale.set(0.024, 1, 0.04); m.rotation.x = 0.23;                           // theo độ dốc cổ giày
        for (const o of [sole, up]) o.castShadow = o.receiveShadow = true;
        t.add(sole, up, m);
      };
      for (let i = 0; i < 8; i++) {
        const side = i % 2 ? -1 : 1, arm = at(new THREE.Group(), 0, 0.2 + i * 0.25, 0);
        arm.rotation.y = side > 0 ? 0 : Math.PI;                                    // khay phía sau quay lưng lại
        const t = at(new THREE.Group(), 0, 0, 0.12);
        t.rotation.x = 0.24;                                                         // mép ngoài thấp, giày không trượt nhờ gờ chặn
        t.add(at(rbox(0.4, 0.016, 0.2, anth, 0.004), 0, 0, 0), at(rbox(0.37, 0.006, 0.18, leather, 0.003), 0, 0.01, 0));
        t.add(at(rbox(0.4, 0.03, 0.01, anth, 0.003), 0, 0.016, 0.098));
        for (const [x, k] of [[-0.1, 0], [0.1, 1]]) { const c = shoeCols[(i * 2 + k) % shoeCols.length]; shoe(t, x - 0.045, c); shoe(t, x + 0.045, c); }
        t.scale.set(1, 1, 0.78);                                                     // giày dài 0.25 m nằm vừa khay sâu 0.2 m (nhìn từ trước không thấy)
        arm.add(at(rbox(0.03, 0.02, 0.1, anth, 0.004), 0, -0.01, 0.05), t);
        tower.add(arm);
      }
      tower.position.set(cx, 0.1, 0.29);
      ward.add(tower);
      zone('shoe', {
        hit: [0.52, 0.1, SPLIT - 0.02, WH - 0.04, FZ],
        frame: [1.35, 2.45], tilt: 0.08, drop: 0.05, yaw: 0.45,                   // nhìn chéo: thấy dáng giày
        dur: 2.0, open: t => { tower.rotation.y = Math.PI * ease(t); },
      });
    }
    await rest();
    {
      shelf(0, 0.98); shelf(0, 2.08);
      ward.add(at(rbox(0.95, 0.02, 0.02, anth, 0.008), 0, 1.98, 0.28));
      ['#1f2128', '#8a7a66', '#3c4453', '#d9d2c4'].forEach((c, i) => {
        const sh = at(shirt(c, 0.26), -0.3 + i * 0.19, 1.98, 0.28);     // vạt áo dừng trên kệ 0.98 m
        sh.rotation.y = 1.1; ward.add(sh);
      });
      stack(-0.25, 2.09, 0.28, ['#e9e4d8', '#c7c0b2', '#9b8f7d', '#2b2d33']);
      stack(0.15, 2.09, 0.28, ['#2b2d33', '#5a6170', '#e9e4d8']);
    }
    const tray = (w, d, h) => {
      const g = new THREE.Group();
      g.add(at(rbox(w, 0.012, d, anth, 0.003), 0, 0.006, 0), at(rbox(w - 0.02, 0.004, d - 0.02, leather, 0.002), 0, 0.014, 0));
      for (const s of [-1, 1]) {
        g.add(at(rbox(0.014, h, d, anth, 0.004), s * (w / 2 - 0.007), h / 2, 0));
        g.add(at(rbox(w, h, 0.014, anth, 0.004), 0, h / 2, s * (d / 2 - 0.007)));
      }
      return g;
    };
    await rest();
    {
      const g = tray(0.9, 0.46, 0.065), golds = [], steels = [];
      for (let i = 1; i < 5; i++) g.add(at(rbox(0.008, 0.05, 0.44, anth, 0.002), -0.45 + i * 0.18, 0.04, 0));
      for (const z of [-0.075, 0.075]) g.add(at(rbox(0.88, 0.05, 0.008, anth, 0.002), 0, 0.04, z));
      const ring = new THREE.TorusGeometry(1, 0.22, 8, 24), disc = new THREE.CylinderGeometry(1, 1, 1, 24), straps = [], faces = [];
      const chain = new THREE.TorusGeometry(1, 0.045, 6, 48);
      for (let c = 0; c < 5; c++) for (let r = 0; r < 3; r++) {
        const x = -0.36 + c * 0.18, z = -0.15 + r * 0.15, n = c * 3 + r;
        if (n % 4 === 0) {                                                                                                        // đồng hồ
          straps.push(part(new THREE.TorusGeometry(1, 0.16, 8, 32), x, 0.022, z, { rx: HALF, s: [0.032, 0.032, 0.05] }));
          steels.push(part(disc, x, 0.034, z + 0.032, { s: [0.019, 0.01, 0.019] }), part(disc, x + 0.02, 0.034, z + 0.032, { rz: HALF, s: [0.003, 0.006, 0.003] }));
          faces.push(part(disc, x, 0.0392, z + 0.032, { s: [0.0155, 0.001, 0.0155], c: '#f3f1ea' }),
            part(G.box, x + 0.004, 0.0398, z + 0.032, { s: [0.009, 0.0008, 0.0012], c: '#1b1b1d' }),
            part(G.box, x, 0.0399, z + 0.027, { s: [0.001, 0.0008, 0.011], c: '#1b1b1d' }));
        }
        else if (n % 4 === 1) { golds.push(part(ring, x - 0.02, 0.02, z, { rx: HALF, s: 0.011 }), part(ring, x + 0.02, 0.02, z + 0.01, { rx: HALF, s: 0.011 })); }   // nhẫn
        else if (n % 4 === 2) golds.push(part(ring, x, 0.02, z, { rx: HALF, s: 0.034 }));                                                          // vòng tay
        else {                                                                                                                     // dây chuyền
          golds.push(part(chain, x, 0.0165, z - 0.008, { rx: HALF, s: [0.034, 0.045, 0.034] }), part(new THREE.SphereGeometry(1, 12, 10), x, 0.021, z + 0.04, { s: [0.008, 0.006, 0.011] }));
        }
      }
      g.add(merged(golds, gold), merged(steels, M.steel), merged(straps, leather), merged(faces, M.matte));
      g.position.set(-1, 0.98, 0.27);
      ward.add(g);
      zone('jewel', {
        hit: [-1.5, 0.95, -0.5, 1.18, FZ],
        frame: [1.2, 0.85], tilt: 0.6, drop: 0.05,
        open: t => { g.position.z = 0.27 + 0.4 * ease(t); },
      });
    }
    await rest();
    {
      const g = new THREE.Group();
      for (const s of [-1, 1]) g.add(at(rbox(0.02, 0.03, 0.46, anth, 0.004), s * 0.44, 0, 0));
      g.add(at(rbox(0.9, 0.03, 0.02, anth, 0.004), 0, 0, 0.22), at(rbox(0.9, 0.03, 0.02, anth, 0.004), 0, 0, -0.22));
      ['#2a2c31', '#4b5262', '#8b7f6c', '#1d2230', '#6e6a63', '#2a2c31', '#a59a86'].forEach((c, i) => {
        const x = -0.36 + i * 0.12;
        g.add(at(rbox(0.016, 0.016, 0.44, leather, 0.007), x, 0.004, 0));
        const m = cloth(c);
        if (MODEL) {                                // quần Blender: vải vắt qua thanh, tự rủ có nếp; hai mẫu xen kẽ
          const q = at(new THREE.Mesh(MODEL[i % 2 ? 'trouser_b' : 'trouser_a'], m), x, 0, 0.02);
          q.castShadow = q.receiveShadow = true; g.add(q);
          return;
        }
        const fold = at(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 12, 1, false, HALF, Math.PI), m), x, 0.004, 0.02);
        fold.rotation.set(HALF, 0, 0); fold.castShadow = true; g.add(fold);
        const a = at(rbox(0.01, 0.25, 0.3, m, 0.004), x - 0.012, -0.12, 0.02), b = at(rbox(0.01, 0.2, 0.3, m, 0.004), x + 0.012, -0.096, 0.02);
        a.rotation.z = -0.07; b.rotation.z = 0.06; g.add(a, b);
      });
      g.position.set(-1, 0.8, 0.27);
      ward.add(g);
      zone('trouser', {
        hit: [-1.5, 0.5, -0.5, 0.94, FZ],
        frame: [1.2, 0.9], tilt: 0.45,
        open: t => { g.position.z = 0.27 + 0.42 * ease(t); },
      });
    }
    await rest();
    {
      const g = tray(0.9, 0.46, 0.2);
      g.add(at(rbox(0.86, 0.18, 0.006, leather, 0.002), 0, 0.1, 0.215), at(rbox(0.86, 0.18, 0.006, leather, 0.002), 0, 0.1, -0.215));
      const k = [['#f1efe9', '#e7e2d8', '#d9d4c8'], ['#c7b9a3', '#8e8170', '#2c2e34']];
      k.forEach((cols, j) => cols.forEach((c, i) => {
        const f = at(folded(c, 0.25, 0.048, 0.3, 'fold_b'), (j ? 0.29 : -0.29) + (i % 2 ? 0.004 : -0.003), 0.045 + i * 0.048, (i - 1) * 0.004);
        f.rotation.y = (i - 1) * 0.02; g.add(f);
      }));
      const stripe = paint(64, 64, (c, w, h) => { c.fillStyle = '#ece8df'; c.fillRect(0, 0, w, h); c.fillStyle = '#9c9284'; c.fillRect(0, 26, w, 5); c.fillRect(0, 36, w, 2); });
      const towel = new THREE.MeshPhysicalMaterial({ map: stripe, roughness: 0.95, sheen: 1, sheenRoughness: 0.7, sheenColor: '#ffffff' });
      const roll = new THREE.CylinderGeometry(0.042, 0.042, 0.3, 24).rotateX(HALF);
      for (const [rx, ry] of [[-0.085, 0.056], [0, 0.056], [0.085, 0.056], [-0.0425, 0.13], [0.0425, 0.13]]) {
        const m = at(new THREE.Mesh(roll, towel), rx, ry, 0);
        m.castShadow = m.receiveShadow = true; g.add(m);
      }
      g.position.set(-1, 0.11, 0.27);
      ward.add(g);
      zone('basket', {
        hit: [-1.5, 0.1, -0.5, 0.48, FZ],
        frame: [1.25, 0.95], tilt: 0.5, drop: 0.08,
        open: t => { g.position.z = 0.27 + 0.42 * ease(t); },
      });
    }
    await rest();
    {
      const kx = (SPLIT + 1.5) / 2, kw = 1.5 - SPLIT - 0.025;
      [0.5, 0.98, 1.45, 1.8, 2.12].forEach(y => shelf(kx, y, kw));
      stack(kx, 0.1, 0.28, ['#8e8170', '#c7b9a3', '#e9e4d8', '#2b2d33'], 0.3);
      stack(kx, 0.51, 0.28, ['#2b2d33', '#4a5060', '#2b2d33'], 0.3);
      stack(kx, 1.46, 0.28, ['#e9e4d8', '#d1c7b5', '#f3f1ec', '#b4a58e'], 0.3);
      stack(kx, 1.81, 0.28, ['#f1efe9', '#dcd5c7', '#f1efe9', '#dcd5c7'], 0.3);
      ward.add(at(rbox(0.3, 0.18, 0.28, cloth('#e7e2d8'), 0.01), kx, 2.14 + 0.09, 0.28));
      if (MODEL) {                                  // túi da Blender: thân loe, viền chỉ nổi, quai cong gắn khoen, khoá kéo
        const trimM = leather.clone(); trimM.color.multiplyScalar(0.55);
        for (const [k, m] of [['bag_body', leather], ['bag_trim', trimM], ['bag_handle', leather], ['bag_metal', M.steel]]) {
          const o = at(new THREE.Mesh(MODEL[k], m), kx, 0.99, 0.3); o.castShadow = o.receiveShadow = true; ward.add(o);
        }
      } else ward.add(at(rbox(0.3, 0.22, 0.14, leather, 0.03), kx, 0.99 + 0.11, 0.3), at(new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.008, 8, 24, Math.PI), anth), kx, 1.21, 0.3));
      shelf(0, 0.5);
      ward.add(at(rbox(0.26, 0.2, 0.12, cloth('#1b1b1d'), 0.03), -0.2, 0.51 + 0.1, 0.3), at(rbox(0.3, 0.18, 0.28, cloth('#1f2023'), 0.01), 0.2, 0.51 + 0.09, 0.28));
      stack(-0.22, 0.1, 0.28, ['#e9e4d8', '#c7c0b2', '#9b8f7d']); stack(0.2, 0.1, 0.28, ['#2b2d33', '#5a6170', '#e9e4d8']);
    }
    await rest();
    {
      const cx = 0, y = 0.84, W = 0.42, D = 0.5, Y = 0.07;                         // Y: mặt dưới tấm cầu, cao hơn mặt ngăn
      ward.add(at(rbox(0.975, 0.02, WD - 0.03, M.front, 0.003), cx, y - 0.01, (WD - 0.03) / 2));
      const quilt = paint(128, 128, (g, w, h) => {
        g.fillStyle = '#ece6d9'; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(110,96,78,0.3)'; g.lineWidth = 2;
        for (const o of [-w, 0, w]) { g.beginPath(); g.moveTo(o, 0); g.lineTo(o + w, h); g.moveTo(o + w, 0); g.lineTo(o, h); g.stroke(); }
      }, { repeat: [24, 24] });
      const cover = new THREE.MeshPhysicalMaterial({ map: quilt, roughness: 0.9, bumpMap: quilt, bumpScale: 1.2,
        sheen: 1, sheenRoughness: 0.6, sheenColor: '#ffffff' });
      const mesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; return m; };
      const nose = (w, d, n, z0 = 0, r = 0.012) => {
        const p = new THREE.Shape();
        p.moveTo(-w / 2 + r, z0); p.lineTo(w / 2 - r, z0); p.quadraticCurveTo(w / 2, z0, w / 2, z0 + r); p.lineTo(w / 2, z0 + d - n);
        p.bezierCurveTo(w / 2, z0 + d - n * 0.3, w * 0.2, z0 + d, 0, z0 + d);
        p.bezierCurveTo(-w * 0.2, z0 + d, -w / 2, z0 + d - n * 0.3, -w / 2, z0 + d - n);
        p.lineTo(-w / 2, z0 + r); p.quadraticCurveTo(-w / 2, z0, -w / 2 + r, z0);
        return p;
      };
      const slide = new THREE.Group();
      slide.add(at(rbox(W, 0.01, D, anth, 0.003), 0, 0.005, -D / 2));
      for (const s of [-1, 1]) slide.add(at(rbox(0.012, 0.05, D, anth, 0.003), s * (W / 2 - 0.006), 0.025, -D / 2));
      const face = at(rbox(W, 0.055, 0.018, M.front, 0.004), 0, 0.0275, -0.009);
      face.add(at(rbox(0.16, 0.006, 0.012, M.steel, 0.003), 0, 0.008, 0.013));
      slide.add(face);
      slide.add(at(rbox(W - 0.06, 0.012, D - 0.02, anth, 0.004), 0, Y - 0.006, -D / 2),
        at(mesh(sheet(rrect(new THREE.Shape(), 0, -D / 2, W - 0.048, D - 0.008, 0.02), 0.012, 0.004, 12), cover), 0, Y, 0));
      const flap = at(new THREE.Group(), 0, Y + 0.02, 0);
      flap.add(at(mesh(sheet(nose(W - 0.048, D - 0.008, 0.16, 0.004), 0.012, 0.004, 16), cover), 0, -0.02, 0),
        at(mesh(sheet(nose(W - 0.07, D - 0.04, 0.14, 0.02), 0.012, 0, 16), anth), 0, -0.032, 0));
      slide.add(flap);
      for (const s of [-1, 1]) slide.add(at(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.04, 14).rotateZ(HALF), M.steel), s * (W / 2 - 0.06), Y + 0.02, 0));
      const Z0 = WD - 0.01, OUT = 0.42;
      slide.position.set(cx, y, Z0);
      ward.add(slide);
      const iron = at(new THREE.Group(), cx + 0.33, y, 0.3);
      const foot = [[0, 0.1], [0.012, 0.095], [0.035, 0.06], [0.052, 0], [0.056, -0.06], [0.055, -0.09], [0.048, -0.1], [0, -0.1]];
      const shell = new THREE.MeshPhysicalMaterial({ color: '#d9733a', roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.18 });
      const grip = new THREE.MeshPhysicalMaterial({ color: '#f1efea', roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3 });
      iron.add(mesh(sheet(sym(foot), 0.006, 0.002), M.steel),
        at(mesh(sheet(sym(foot.map(([a, b]) => [a * 0.7, b * 0.8 - 0.006])), 0.026, 0.014, 16), shell), 0, 0.008, 0),
        at(mesh(new THREE.TorusGeometry(0.052, 0.009, 10, 28, Math.PI).rotateY(HALF), grip), 0, 0.058, -0.012));
      iron.rotation.y = -0.5;
      ward.add(iron);
      const open = t => {
        const a = ease(clamp01(t / 0.5)), b = ease(clamp01((t - 0.38) / 0.62));
        slide.position.z = Z0 + OUT * a;
        flap.rotation.x = -Math.PI * (1 - b);                                    // gập úp về phía sau, mở ra trước
      };
      open(0);
      zone('iron', {
        hit: [cx - 0.5, 0.82, cx + 0.5, 0.97, FZ],
        frame: [1.9, 1.35], tilt: 0.5, drop: 0.1, dur: 1.8,
        open,
      });
    }
  }

  await rest();
  const inside = [];                                   // đồ nằm trong tủ kín: [{ of: các món mà mở ra thì thấy chúng, list: lưới }], xem tick()
  {
    const top = WARD ? scene : kitchen;
    const all = [], moved = new Set();
    const pose = o => [o.position.x, o.position.y, o.position.z, o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w, o.scale.x, o.scale.y, o.scale.z, o.visible];
    const same = (o, a) => o.position.x === a[0] && o.position.y === a[1] && o.position.z === a[2] && o.quaternion.x === a[3] && o.quaternion.y === a[4]
      && o.quaternion.z === a[5] && o.quaternion.w === a[6] && o.scale.x === a[7] && o.scale.y === a[8] && o.scale.z === a[9] && o.visible === a[10];
    for (const z of zones.values()) z.open(0);
    top.traverseVisible(o => all.push([o, pose(o)]));
    for (const z of zones.values()) {
      await rest();
      z.movers = new Set();
      for (const t of [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1]) { z.open(t); for (const [o, a] of all) if (!same(o, a)) { moved.add(o); z.movers.add(o); } }
      z.open(0);
    }
    top.updateMatrixWorld(true);
    const rootOf = o => { while (o !== top && !moved.has(o)) o = o.parent; return o; };
    const plain = o => o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !moved.has(o) && !Array.isArray(o.material) && (!o.material.transparent || o.material.userData.shade)
      && o.layers.mask === 1 && !o.morphTargetInfluences && o.geometry.drawRange.count === Infinity
      && o.onBeforeRender === THREE.Object3D.prototype.onBeforeRender;
    const keep = o => plain(o) && o.children.every(keep);                    // có con không gộp được thì để nguyên
    const sets = new Map();
    for (const [o] of all) {
      if (!keep(o)) continue;
      const r = rootOf(o), k = [r.id, o.material.id, o.castShadow, o.receiveShadow, o.renderOrder, Object.keys(o.geometry.attributes).sort()].join();
      if (!sets.has(k)) sets.set(k, { r, list: [] });
      sets.get(k).list.push(o);
    }
    const inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), dead = [];
    for (const { r, list } of sets.values()) {
      if (list.length < 2) continue;
      await rest();
      inv.copy(r.matrixWorld).invert();
      let nv = 0, ni = 0;
      for (const { geometry: g } of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
      const src = list[0].geometry.attributes, out = {}, idx = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
      for (const k in src) out[k] = new Float32Array(nv * src[k].itemSize);
      let v = 0, n = 0;
      for (const o of list) {
        const g = o.geometry.clone().applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld)), c = g.attributes.position.count;
        for (const k in out) out[k].set(g.attributes[k].array, v * src[k].itemSize);
        const a = g.index && g.index.array, m = a ? a.length : c, flip = rel.determinant() < 0;
        for (let i = 0; i < m; i++) { const j = flip ? i - i % 3 + 2 - i % 3 : i; idx[n + i] = v + (a ? a[j] : j); }
        v += c; n += m;
      }
      const geo = new THREE.BufferGeometry(), one = list[0];
      for (const k in out) geo.setAttribute(k, new THREE.BufferAttribute(out[k], src[k].itemSize, src[k].normalized));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      const m = new THREE.Mesh(geo, one.material);
      m.castShadow = one.castShadow; m.receiveShadow = one.receiveShadow; m.renderOrder = one.renderOrder;
      r.add(m); dead.push(...list);
    }
    const gone = new Set(dead);
    for (const o of dead) {
      const r = rootOf(o);
      for (const c of [...o.children]) if (!gone.has(c)) r.attach(c);        // con còn vẽ riêng (chỉ có một mình): dời sang, giữ nguyên chỗ
    }
    await rest();
    for (const o of dead) o.removeFromParent();
    if (!WARD) {
      const goods = new Set([M.gloss, M.matte, M.ware, M.china]), pair = { cutlery: 'pots', pots: 'cutlery' };
      for (const z of zones.values()) {
        const list = new Set();
        for (const m of z.movers) m.traverse(o => { if (o.isMesh && goods.has(o.material)) list.add(o); });
        if (list.size) inside.push({ of: [z, zones.get(pair[z.key])].filter(Boolean), list: [...list] });
      }
    }
  }

  await rest();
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

  const cardState = { t: 0, key: null, side: 0 };
  const TIP_GAP = 12, TIP_PAD = 10, TIP_TOP = 16;
  let tipW = 0, tipH = 0;
  const corner = new THREE.Vector3();
  const box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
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

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  const LOOK = WARD ? new THREE.Vector3(0, 1.22, 0.3) : new THREE.Vector3(0.3, 1.08, 0.3);
  const view = { yaw: 0, pitch: 0, dist: 8, goalYaw: 0, goalPitch: 0, intro: reduce ? 1 : 0, scroll: 0, scrollGoal: 0, narrow: false, focus: 0 };
  const NARROW = matchMedia('(max-width:809px)');           // cùng mốc với assets/css/pages/kitchen.css
  const look = new THREE.Vector3(), focusAt = new THREE.Vector3(), focusGoal = new THREE.Vector3();
  const focusDist = { cur: 0, goal: 0 }, focusYaw = { cur: 0, goal: 0 }, focusTilt = { cur: 0, goal: 0 };
  const TAN = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const size = { w: 0, h: 0, r: 0 };
  const ratioFor = sharp => {
    const moving = coarse ? Math.min(devicePixelRatio, 1.5) : 1.5;
    if (!sharp) return moving;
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
    const width = WARD ? 3.3 : 5.55, height = WARD ? 2.55 : 2.75;
    view.dist = Math.max(width / 2 / (TAN * camera.aspect), height / 2 / TAN) + 0.4;
    camera.updateProjectionMatrix();
    needs = true;
  };

  const ray = new THREE.Raycaster();
  ray.layers.set(1);
  const ndc = new THREE.Vector2();
  let active = null, needs = true, visible = true, drag = null, zoomed = false;   // zoomed: máy tính, khách đã bấm vào món, máy quay tiến tới món
  const linkOf = key => links.find(a => a.dataset.k === key);
  const pick = (cx, cy) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(hits, false)[0];
    return hit ? hit.object.userData.key : null;
  };
  const aim = z => {
    const w = z.frame ? z.frame[0] : THREE.MathUtils.clamp(z.w * 2.3, 1.9, 3.4), h = z.frame ? z.frame[1] : THREE.MathUtils.clamp(z.h * 1.7, 1.3, 2.6);
    focusDist.goal = Math.max(w / 2 / (TAN * camera.aspect), h / 2 / TAN);
    z.hit.getWorldPosition(focusGoal);
    focusGoal.y -= z.drop;
    focusYaw.goal = z.yaw ?? THREE.MathUtils.clamp((LOOK.x - focusGoal.x) * 0.18, -0.34, 0.34);
    focusTilt.goal = z.tilt;
    if (view.focus < 0.01) { focusAt.copy(focusGoal); focusDist.cur = focusDist.goal; focusYaw.cur = focusYaw.goal; focusTilt.cur = focusTilt.goal; }
  };
  const setActive = key => {
    if (key === active) return;
    if (active) zones.get(active).goal = 0;
    active = key && zones.has(key) ? key : null;
    zoomed = false;                                     // đổi món thì máy quay lùi về, rê chuột lại thấy nút kính lúp
    if (active) {
      zones.get(active).goal = 1;
      const a = linkOf(active);
      cardState.key = active;
      if (a) {                                          // lúc chụp hình (?render) không có nút món: không có nhãn
        tip.querySelector('b').textContent = a.querySelector('b').textContent;
        tip.querySelector('small').textContent = a.querySelector('small').textContent;
        tip.href = a.href;
      }
      tipW = tip.offsetWidth; tipH = tip.offsetHeight;  // đo một lần khi đổi chữ, không đo mỗi khung hình
      cardState.side = sideFor(zones.get(active));
      aim(zones.get(active));
    }
    links.forEach(l => l.classList.toggle('on', l.dataset.k === active));
    const on = view.narrow && active && linkOf(active), list = on && on.closest('.k3-zones');
    const center = () => { if (on.classList.contains('on')) list.scrollTo({ left: on.offsetLeft - (list.clientWidth - on.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' }); };
    if (list) center();
    canvas.style.cursor = active ? 'pointer' : '';
    root.classList.toggle('k3-has', !!active);
    needs = true;
    kick();
  };

  const TOUR = (WARD ? ['hang', 'shoe', 'trouser', 'jewel', 'basket', 'iron']
    : ['pantry', 'bowl', 'hood', 'hob', 'cutlery', 'pots', 'dish', 'sink', 'bottle', 'spice-up', 'spice', 'hinge', 'glass', 'bin', 'rice', 'corner']).filter(k => zones.has(k) && linkOf(k));
  const tour = { on: false, i: 0, timer: 0, done: reduce || still || !TOUR.length, touched: false };
  const tourStep = () => {
    tour.timer = 0;
    if (tour.done) return;
    if (!visible) { tour.timer = setTimeout(tourStep, 1500); return; }
    if (tour.i >= TOUR.length) { tour.done = true; tour.on = false; setActive(null); return; }
    tour.on = true;
    setActive(TOUR[tour.i++]);
    tour.timer = setTimeout(tourStep, 3800);          // máy quay mất gần một giây để tới món, rồi món mới mở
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
  root.addEventListener('pointerdown', () => { tour.touched = tour.on; tourStop(false); }, true);

  const zoomIn = () => { zoomed = true; needs = true; kick(); };
  const ours = el => el && (el === canvas || tip.contains(el));
  tip.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !ours(e.relatedTarget)) { setActive(null); tourWait(3500); } });
  addEventListener('keydown', e => { if (e.key === 'Escape' && zoomed) { zoomed = false; needs = true; kick(); } });
  const hover = e => { if (!zoomed) setActive(pick(e.clientX, e.clientY)); };
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' && !tour.done) tourHold();
    if (drag) {
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 6) drag.moved = true;
      if (!view.narrow) view.goalYaw = THREE.MathUtils.clamp(drag.yaw - dx * 0.0035, -0.5, 0.5);   // điện thoại: bếp đứng yên
      needs = true;
      return;
    }
    if (e.pointerType === 'mouse') hover(e);
  });
  canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !drag && !ours(e.relatedTarget)) { setActive(null); tourWait(3500); } });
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
    if (e.pointerType === 'mouse' && !view.narrow) { if (key === active && zoomed) location.href = linkOf(key).href; else { setActive(key); zoomIn(); } return; }
    if (e.pointerType === 'mouse' || (!toured && (key === active || key === was))) location.href = linkOf(key).href;
    else setActive(key);
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  links.forEach(a => a.addEventListener('focus', () => { tourStop(false); setActive(a.dataset.k); }));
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

  let last = performance.now(), frame = 0, power = -1, shownOnce = false;
  const approach = (cur, goal, k, dt) => cur + (goal - cur) * (1 - Math.exp(-k * dt));
  const tick = now => {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    let moving = false;

    if (view.intro < 1) { view.intro = Math.min(1, view.intro + dt / 2.6); moving = true; }
    const intro = 1 - Math.pow(1 - view.intro, 4);
    if (power !== view.intro) {
      power = view.intro;
      dimmers.forEach((set, i) => { const k = clamp01((power - 0.36 - i * 0.13) / 0.22); set(k * k * (3 - 2 * k)); });
    }
    for (const k of ['yaw', 'pitch']) {
      const g = k === 'yaw' ? view.goalYaw : view.goalPitch;
      view[k] = approach(view[k], g, drag ? 14 : 5, dt);
      if (Math.abs(view[k] - g) > 1e-4) moving = true;
    }
    if (Math.abs(view.scroll - view.scrollGoal) > 1e-4) { view.scroll = approach(view.scroll, view.scrollGoal, 7, dt); moving = true; }
    else view.scroll = view.scrollGoal;
    const sp = reduce || view.narrow ? 0 : view.scroll;       // điện thoại: không tiến theo cuộn, kẻo cắt mất hai đầu bếp
    const fGoal = active && (view.narrow || zoomed || tour.on) ? 1 : 0;      // máy tính: chỉ khi khách bấm, hay bếp tự giới thiệu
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
        const step = dt / (z.goal ? z.dur : z.dur * 0.65);                  // đóng nhanh hơn mở
        z.t = reduce ? z.goal : z.goal > z.t ? Math.min(z.goal, z.t + step) : Math.max(z.goal, z.t - step);
        moving = true;
        renderer.shadowMap.needsUpdate = true;
      } else z.t = z.goal;
      z.open(z.t);
    }
    for (const g of inside) { const on = !shownOnce || g.of.some(z => z.t > 0); for (const m of g.list) m.visible = on; }

    const goalCard = active ? 1 : 0;
    if (Math.abs(cardState.t - goalCard) > 1e-3) { cardState.t = approach(cardState.t, goalCard, active ? 7 : 12, dt); moving = true; }
    else cardState.t = goalCard;
    const shown = cardState.t > 0.01 && cardState.key;
    if (shown) {
      const r = canvas.getBoundingClientRect();
      const [x, y] = spot(cardState.side, outline(zones.get(cardState.key), r), r);
      const px = clamp(x, TIP_PAD, r.width - TIP_PAD - tipW);
      const py = clamp(y, TIP_TOP, r.height - TIP_PAD - tipH) + (1 - cardState.t) * 8;
      tip.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
      tip.style.opacity = active ? cardState.t : 0;
    }
    tip.style.visibility = shown ? 'visible' : 'hidden';

    if (setRatio(ratioFor(still && !moving)) || moving || needs) draw();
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

  await rest();
  root.classList.add('k3-on');
  fit();
  const want = still && new URLSearchParams(location.search).get('open');
  { const T = parseFloat(new URLSearchParams(location.search).get('t')), z = want && zones.get(want); if (z && T >= 0 && T < 1) { const o = z.open; z.open = tt => o(Math.min(tt, T)); } }
  const go = () => { live = true; kick(); tourWait(4200); if (want) setTimeout(() => { setActive(want); zoomIn(); }, 900); };   // ảnh soát: máy quay tiến tới món như khi bấm
  if (!view.narrow) mirror.warm();
  renderer.compileAsync(scene, camera).then(go, go);
}
