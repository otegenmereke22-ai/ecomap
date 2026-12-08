// EcoMap-бокс: үш бөлімді сұрыптау қорабының интерактивті 3D моделі (Three.js).
// Өлшем бірлігі — сантиметр. x — ені, y — биіктігі, z — тереңдігі (алдыңғы беті +z).
import * as THREE from '/vendor/three/three.module.js';

const canvas = document.getElementById('box-canvas');
const stage = canvas.parentElement;

// ---------- Сахна ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#eef3ec');
scene.fog = new THREE.Fog('#eef3ec', 500, 900);

const camera = new THREE.PerspectiveCamera(35, 1, 1, 2000);

scene.add(new THREE.HemisphereLight('#ffffff', '#b7c9b0', 1.4));
const sun = new THREE.DirectionalLight('#ffffff', 2.2);
sun.position.set(120, 220, 160);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 180, bottom: -60, near: 10, far: 600 });
sun.shadow.bias = -0.0005;
scene.add(sun);
const fill = new THREE.DirectionalLight('#dbeafe', 0.6);
fill.position.set(-160, 120, 80);
scene.add(fill);

const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 64), new THREE.MeshStandardMaterial({ color: '#dfe8db', roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// ---------- Көмекші функциялар ----------
const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...opts });

function box(w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function cylinder(r, h, material, x, y, z, seg = 32) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// Canvas-та сурет салып, оны текстура ретінде қолдану
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const FONT = '"Segoe UI", system-ui, Arial, sans-serif';

// ---------- Өлшемдер ----------
const W = 88;          // жалпы ені
const D = 36;          // тереңдігі
const PLINTH = 6;      // тұғыр
const BODY_TOP = 86;   // корпус жоғарғы шегі
const LID = 2;         // қақпақ қалыңдығы
const BOARD_H = 38;    // ақпарат тақтасы (+2 см жасыл жиегімен = 40)
const T = 1.5;         // қабырға қалыңдығы
const FRONT = D / 2;

const SECTIONS = [
  { key: 'plastic', name: 'ПЛАСТИК', icon: '🧴', color: '#2563eb', x0: -42.5, w: 31, note: 'Бөтелке · қақпақ · пакет' },
  { key: 'paper', name: 'ҚАҒАЗ', icon: '📦', color: '#ca8a04', x0: -10, w: 31, note: 'Картон · газет · қорап' },
  { key: 'battery', name: 'БАТАРЕЯ', icon: '🔋', color: '#dc2626', x0: 22.5, w: 20, note: 'Тек батарея!' },
];

const carcassMat = mat('#1d4d36', { roughness: 0.7 });
const darkMat = mat('#1f2421', { roughness: 0.9 });
const metalMat = mat('#c9d1d9', { metalness: 0.8, roughness: 0.3 });
const binMat = mat('#94a3b8', { roughness: 0.8 });

const model = new THREE.Group();
scene.add(model);

// Тұғыр
model.add(box(W - 4, PLINTH, D - 4, darkMat, 0, PLINTH / 2, 0));

// Корпус: бүйір қабырғалар, арты, асты, бөлгіштер
const bodyH = BODY_TOP - PLINTH;
const bodyY = PLINTH + bodyH / 2;
model.add(box(T, bodyH, D, carcassMat, -W / 2 + T / 2, bodyY, 0));
model.add(box(T, bodyH, D, carcassMat, W / 2 - T / 2, bodyY, 0));
model.add(box(W, bodyH, T, carcassMat, 0, bodyY, -D / 2 + T / 2));
model.add(box(W, T, D, carcassMat, 0, PLINTH + T / 2, 0));
model.add(box(T, bodyH, D, carcassMat, -10.75, bodyY, 0));
model.add(box(T, bodyH, D, carcassMat, 21.75, bodyY, 0));
// Батарея бөлімінің ішкі сөресі (жоғарғы — батарея, төменгі — электроника)
model.add(box(20, T, D - T, carcassMat, 32.5, 54, T / 2));

// ---------- Қақпақтар мен тесіктер ----------
for (const s of SECTIONS) {
  const cx = s.x0 + s.w / 2;
  const lid = box(s.w + T, LID, D, mat(s.color, { roughness: 0.45 }), cx, BODY_TOP + LID / 2, 0);
  model.add(lid);
  const topY = BODY_TOP + LID + 0.05;
  if (s.key === 'plastic') {
    model.add(cylinder(6.6, 0.3, metalMat, cx, topY, 2, 48));
    model.add(cylinder(6, 0.4, darkMat, cx, topY + 0.05, 2, 48));
  } else if (s.key === 'paper') {
    model.add(box(25.5, 0.3, 4.5, metalMat, cx, topY, 2));
    model.add(box(24, 0.4, 3, darkMat, cx, topY + 0.05, 2));
  } else {
    for (const dx of [-5, 0, 5]) {
      model.add(cylinder(1.9, 0.3, metalMat, cx + dx, topY, 2, 24));
      model.add(cylinder(1.5, 0.4, darkMat, cx + dx, topY + 0.05, 2, 24));
    }
  }
  // Қақпақтағы белгі
  const tex = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(w / 2, h / 2, 118, 0, Math.PI * 2); g.fill();
    g.font = `140px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(s.icon, w / 2, h / 2 + 8);
  });
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6 }));
  badge.rotation.x = -Math.PI / 2;
  badge.position.set(cx, topY + 0.1, FRONT - 6);
  model.add(badge);
}

// ---------- Есіктер (топсаның айналасында ашылады) ----------
const doors = [];

function doorTexture(s, h, variant = 'main') {
  const px = 40; // 1 см = 40 пиксель
  return canvasTexture(Math.round(s.w * px * 0.5), Math.round(h * px * 0.5), (g, w, hh) => {
    const color = variant === 'tech' ? '#475569' : s.color;
    g.fillStyle = color; g.fillRect(0, 0, w, hh);
    // Жиек
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 6; roundRect(g, 14, 14, w - 28, hh - 28, 22); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
    if (variant === 'tech') {
      for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(0,0,0,.25)'; roundRect(g, w * 0.2, hh * 0.25 + i * 26, w * 0.6, 10, 5); g.fill(); }
      g.fillStyle = '#ffffff'; g.font = `600 ${Math.round(w * 0.085)}px ${FONT}`;
      g.fillText('ҚЫЗМЕТТІК БӨЛІМ', w / 2, hh * 0.72);
      g.font = `${Math.round(w * 0.07)}px ${FONT}`; g.fillStyle = 'rgba(255,255,255,.8)';
      g.fillText('ESP32 · датчиктер', w / 2, hh * 0.8);
      return;
    }
    const r = Math.min(w, hh) * 0.26;
    const cy = variant === 'short' ? hh * 0.36 : hh * 0.3;
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(w / 2, cy, r, 0, Math.PI * 2); g.fill();
    g.font = `${Math.round(r * 1.15)}px ${FONT}`; g.fillText(s.icon, w / 2, cy + r * 0.08);
    // Мәтін есіктің еніне (екі жағынан 4 см, тұтқаға дейін) сыймаса, қаріпті кішірейтеміз
    const fit = (text, weight, size) => {
      let px = size;
      do { g.font = `${weight} ${Math.round(px)}px ${FONT}`; px *= 0.94; } while (g.measureText(text).width > w * (1 - 9 / s.w) && px > 8);
    };
    g.fillStyle = '#ffffff'; fit(s.name, 800, w * 0.13);
    g.fillText(s.name, w / 2, cy + r + hh * 0.1);
    fit(s.note, 500, w * 0.06); g.fillStyle = 'rgba(255,255,255,.88)';
    g.fillText(s.note, w / 2, cy + r + hh * 0.17);
    if (variant !== 'short') {
      g.font = `700 ${Math.round(w * 0.075)}px ${FONT}`; g.fillStyle = 'rgba(255,255,255,.75)';
      g.fillText('♻ EcoMap', w / 2, hh * 0.9);
    }
  });
}

function addDoor(s, yBottom, height, variant) {
  const w = s.w - 0.4;
  const pivot = new THREE.Group();
  pivot.position.set(s.x0 + 0.2, yBottom + height / 2, FRONT + 0.6);
  const face = new THREE.MeshStandardMaterial({ map: doorTexture(s, height, variant), roughness: 0.5 });
  const side = mat(variant === 'tech' ? '#334155' : s.color);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(w, height, 1.2), [side, side, side, side, face, side]);
  panel.position.x = w / 2;
  panel.castShadow = true;
  panel.receiveShadow = true;
  pivot.add(panel);
  // Тұтқа мен құлып
  const hx = w - 2; // тұтқа есіктің шетіне жақын, жазуды жаппасын
  pivot.add(box(1.2, Math.min(14, height * 0.3), 1.6, metalMat, hx, 0, 1.2));
  pivot.add(cylinder(0.7, 0.6, metalMat, hx, height * 0.3, 0.9).rotateX(Math.PI / 2));
  model.add(pivot);
  doors.push({ pivot, angle: 0 });
}

addDoor(SECTIONS[0], PLINTH + 2, bodyH - 4, 'main');
addDoor(SECTIONS[1], PLINTH + 2, bodyH - 4, 'main');
addDoor(SECTIONS[2], 55, BODY_TOP - 57, 'short');
addDoor(SECTIONS[2], PLINTH + 2, 46, 'tech');

// ---------- Ішкі контейнерлер (есік ашылғанда көрінеді) ----------
function bin(cx, w, h, d, y, color) {
  const g = new THREE.Group();
  const m = mat(color, { roughness: 0.8 });
  g.add(box(w, 0.8, d, m, 0, 0.4, 0));
  g.add(box(0.8, h, d, m, -w / 2 + 0.4, h / 2, 0));
  g.add(box(0.8, h, d, m, w / 2 - 0.4, h / 2, 0));
  g.add(box(w, h, 0.8, m, 0, h / 2, -d / 2 + 0.4));
  g.add(box(w, h, 0.8, m, 0, h / 2, d / 2 - 0.4));
  g.position.set(cx, y, 1);
  return g;
}
model.add(bin(-27, 28, 65, 30, PLINTH + T + 0.2, '#93c5fd'));
model.add(bin(5.5, 28, 65, 30, PLINTH + T + 0.2, '#fde68a'));
// Батарея үшін жабық металл қорап
model.add(box(15, 25, 15, mat('#b91c1c', { metalness: 0.6, roughness: 0.35 }), 32.5, 55 + 13.5, 0));
// Электроника: ESP32 тақтасы мен қуат блогы
const esp = new THREE.Group();
esp.add(box(5.5, 0.4, 2.8, mat('#065f46'), 0, 0, 0));
esp.add(box(1.8, 0.5, 1.8, metalMat, 0.6, 0.4, 0));
esp.add(box(8, 4, 5, darkMat, 0, -2.4, -6));
esp.position.set(32.5, PLINTH + 20, 4);
model.add(esp);

// ---------- Ақпарат тақтасы және QR ----------
const boardY = BODY_TOP + LID + BOARD_H / 2;
const boardFace = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });
const boardSide = mat('#1d4d36');
const board = new THREE.Mesh(new THREE.BoxGeometry(W, BOARD_H, 2), [boardSide, boardSide, boardSide, boardSide, boardFace, boardSide]);
board.position.set(0, boardY, -D / 2 + 1);
board.castShadow = true;
model.add(board);
model.add(box(W + 1, 2, 3, mat('#16a34a'), 0, BODY_TOP + LID + BOARD_H + 1, -D / 2 + 1));

function drawBoard(qrImage) {
  boardFace.map = canvasTexture(1760, 800, (g, w, h) => {
    g.fillStyle = '#fbfdf9'; g.fillRect(0, 0, w, h);
    // Түрлі түсті жолақ
    const cols = ['#2563eb', '#ca8a04', '#dc2626'];
    cols.forEach((c, i) => { g.fillStyle = c; g.fillRect((w / 3) * i, h - 36, w / 3, 36); });
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#15803d'; g.font = `800 160px ${FONT}`; g.fillText('♻ EcoMap', 80, 250);
    g.fillStyle = '#0f2a1e'; g.font = `700 74px ${FONT}`; g.fillText('Қалдықты дұрыс өткіз', 88, 380);
    g.fillStyle = '#475569'; g.font = `500 52px ${FONT}`;
    g.fillText('Пластик · Қағаз · Батарея', 88, 470);
    g.fillText('Толып қалды ма? — QR-ды сканерле', 88, 560);
    g.fillStyle = '#64748b'; g.font = `500 44px ${FONT}`; g.fillText('Пункт № 7 · ecomap · Ақтау', 88, 680);
    // QR
    const size = 600;
    const qx = w - size - 90;
    const qy = (h - 36 - size) / 2;
    g.fillStyle = '#ffffff'; roundRect(g, qx - 24, qy - 24, size + 48, size + 48, 28); g.fill();
    g.strokeStyle = '#15803d'; g.lineWidth = 8; g.stroke();
    if (qrImage) {
      g.imageSmoothingEnabled = false;
      g.drawImage(qrImage, qx, qy, size, size);
    } else {
      g.fillStyle = '#94a3b8'; g.font = `500 48px ${FONT}`; g.textAlign = 'center';
      g.fillText('QR', qx + size / 2, qy + size / 2);
    }
  });
  boardFace.color.set('#ffffff');
  boardFace.needsUpdate = true;
}
drawBoard(null);

// Нақты QR-кодты серверден аламыз — 3D модельдегі QR сканерленеді
const qrImg = new Image();
qrImg.onload = () => drawBoard(qrImg);
qrImg.src = '/api/points/7/qr.svg';

// ---------- Датчиктер (толу деңгейін өлшейтін ультрадыбыстық HC-SR04) ----------
const sensors = new THREE.Group();
sensors.visible = false;
const sensorMat = mat('#1d4ed8');
const beamMat = new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.18, depthWrite: false });
for (const s of SECTIONS) {
  const cx = s.x0 + s.w / 2;
  const isBattery = s.key === 'battery';
  const y = BODY_TOP - 2;
  sensors.add(box(4.6, 1, 2.2, sensorMat, cx, y, -4));
  sensors.add(cylinder(0.8, 1.2, metalMat, cx - 1.2, y - 1, -4, 16));
  sensors.add(cylinder(0.8, 1.2, metalMat, cx + 1.2, y - 1, -4, 16));
  const len = isBattery ? 26 : 66;
  const beam = new THREE.Mesh(new THREE.ConeGeometry(isBattery ? 5 : 11, len, 32, 1, true), beamMat);
  beam.position.set(cx, y - 1.5 - len / 2, -4);
  sensors.add(beam);
}
// Wi-Fi белгісі (ESP32 → EcoMap API)
const wifi = new THREE.Group();
for (let i = 1; i <= 3; i++) {
  const arc = new THREE.Mesh(new THREE.TorusGeometry(i * 3, 0.45, 8, 32, Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#16a34a' }));
  arc.rotation.z = Math.PI / 4;
  wifi.add(arc);
}
wifi.position.set(32.5, BODY_TOP + LID + BOARD_H + 8, -D / 2 + 1);
sensors.add(wifi);
model.add(sensors);

// ---------- Өлшем сызықтары ----------
const dims = new THREE.Group();
dims.visible = false;
const dimMat = new THREE.LineBasicMaterial({ color: '#0f172a' });

function label(text) {
  const tex = canvasTexture(256, 96, (g, w, h) => {
    g.fillStyle = '#0f172a'; roundRect(g, 4, 4, w - 8, h - 8, 40); g.fill();
    g.fillStyle = '#ffffff'; g.font = `700 54px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2);
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sp.scale.set(16, 6, 1);
  sp.renderOrder = 10;
  return sp;
}

function dimension(a, b, text, tick = new THREE.Vector3(0, 2, 0)) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const pts = [A, B, A.clone().add(tick), A.clone().sub(tick), B.clone().add(tick), B.clone().sub(tick)];
  const geo = new THREE.BufferGeometry().setFromPoints([pts[0], pts[1], pts[2], pts[3], pts[4], pts[5]]);
  dims.add(new THREE.LineSegments(geo, dimMat));
  const sp = label(text);
  sp.position.copy(A).add(B).multiplyScalar(0.5);
  dims.add(sp);
}

const H_TOTAL = BODY_TOP + LID + BOARD_H + 2;
dimension([-W / 2, 0.5, FRONT + 10], [W / 2, 0.5, FRONT + 10], `${W} см`, new THREE.Vector3(0, 0, 2));
dimension([W / 2 + 10, 0, -D / 2], [W / 2 + 10, H_TOTAL, -D / 2], `${H_TOTAL} см`, new THREE.Vector3(2, 0, 0));
dimension([W / 2 + 10, 0.5, -D / 2], [W / 2 + 10, 0.5, D / 2], `${D} см`, new THREE.Vector3(2, 0, 0));
dimension([-W / 2 - 10, 0, FRONT], [-W / 2 - 10, BODY_TOP + LID, FRONT], `${BODY_TOP + LID} см`, new THREE.Vector3(2, 0, 0));
for (const s of SECTIONS) {
  dimension([s.x0, BODY_TOP + LID + 6, FRONT + 2], [s.x0 + s.w, BODY_TOP + LID + 6, FRONT + 2], `${s.w} см`);
}
model.add(dims);

// ---------- Камераны басқару (айналдыру және жақындату) ----------
const view = { theta: 0.62, phi: 1.12, radius: 330, target: new THREE.Vector3(0, 58, 0) };
const HOME = { ...view, target: view.target.clone() };
let autoRotate = true;
let dragging = null;

function updateCamera() {
  const { theta, phi, radius, target } = view;
  camera.position.set(
    target.x + radius * Math.sin(phi) * Math.sin(theta),
    target.y + radius * Math.cos(phi),
    target.z + radius * Math.sin(phi) * Math.cos(theta),
  );
  camera.lookAt(target);
}

canvas.addEventListener('pointerdown', (e) => {
  dragging = { x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
  setAutoRotate(false);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  view.theta -= (e.clientX - dragging.x) * 0.008;
  view.phi = Math.min(1.5, Math.max(0.2, view.phi - (e.clientY - dragging.y) * 0.006));
  dragging = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerup', () => { dragging = null; });
canvas.addEventListener('pointercancel', () => { dragging = null; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  view.radius = Math.min(600, Math.max(130, view.radius * (1 + e.deltaY * 0.001)));
}, { passive: false });

// ---------- Батырмалар ----------
let doorsOpen = false;
const toggle = (id, fn) => {
  const btn = document.getElementById(id);
  btn.addEventListener('click', () => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(on));
    fn(on);
  });
  return btn;
};
toggle('t-doors', (on) => {
  doorsOpen = on;
  document.getElementById('t-doors').textContent = on ? '🚪 Есіктерді жабу' : '🚪 Есіктерді ашу';
});
toggle('t-dims', (on) => { dims.visible = on; });
toggle('t-sensors', (on) => { sensors.visible = on; });
const rotateBtn = toggle('t-rotate', (on) => { autoRotate = on; });
function setAutoRotate(on) {
  autoRotate = on;
  rotateBtn.setAttribute('aria-pressed', String(on));
}
document.getElementById('t-reset').addEventListener('click', () => {
  Object.assign(view, { theta: HOME.theta, phi: HOME.phi, radius: HOME.radius });
  view.target.copy(HOME.target);
});
document.getElementById('t-shot').addEventListener('click', () => {
  renderer.render(scene, camera);
  canvas.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ecomap-box.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, 'image/png');
});

// URL арқылы көріністі бөлісу: /box3d.html?doors=1&dims=1&sensors=1&rotate=0
const params = new URLSearchParams(location.search);
for (const [key, id] of [['doors', 't-doors'], ['dims', 't-dims'], ['sensors', 't-sensors']]) {
  if (params.get(key) === '1') document.getElementById(id).click();
}
if (params.get('rotate') === '0') setAutoRotate(false);

// ---------- Өлшемді бейімдеу және анимация ----------
function resize() {
  const { clientWidth: w, clientHeight: h } = stage;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);
resize();
// Тар экранда (телефон) модель толық сыйсын деп камераны алыстатамыз
if (camera.aspect < 1) {
  HOME.radius = Math.min(600, 330 / Math.max(camera.aspect, 0.55) * 0.8);
  view.radius = HOME.radius;
}

const OPEN_ANGLE = -1.85; // ~105°, сыртқа қарай
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (autoRotate) view.theta += dt * 0.25;
  doors.forEach((d, i) => {
    const goal = doorsOpen ? OPEN_ANGLE : 0;
    const speed = doorsOpen ? 4 - i * 0.4 : 5;
    d.angle += (goal - d.angle) * Math.min(1, dt * speed);
    d.pivot.rotation.y = d.angle;
  });
  wifi.children.forEach((arc, i) => { arc.material.opacity = 0.35 + 0.65 * Math.abs(Math.sin(now / 400 - i * 0.6)); arc.material.transparent = true; });
  updateCamera();
  renderer.render(scene, camera);
});
