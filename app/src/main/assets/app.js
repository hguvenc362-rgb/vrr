import * as THREE from './lib/three.module.js';
import { PANOS } from './panos.js';

/* =====================================================================
   VRBox El  -  tek dosyalik uygulama
   Bolumler: 1) Sabitler  2) Gorunum/mercek  3) UI  4) Sensor  5) Kamera+El
             6) Sahneler (ev, oyun, 360)  7) Etkilesim  8) Ana dongu
   ===================================================================== */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const A = typeof Android !== 'undefined' ? Android : null;
const D2R = Math.PI / 180;

const st = {
  mode: 'menu',          // menu | game | pano
  tab: 'house',          // house | apps | wonders
  passthrough: false,    // gercek ortam (kamera)
  win: null,             // tarayici penceresi {x,y,w,h,title}
  status: 'Baslatiliyor...',
};

/* ---------------------------------------------------------------- 2) Gorunum */
const DISP = 6;                       // UI goz farki (css px)
let W = innerWidth, H = innerHeight, S = Math.min(W / 2, H), K = S / 1000;

const renderer = new THREE.WebGLRenderer({
  canvas: document.getElementById('gl'),
  antialias: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.autoClear = false;

let rt = null;
function makeRT() {
  const size = Math.round(clamp(S * Math.min(devicePixelRatio || 1, 2) * 0.85, 384, 900));
  if (rt) rt.dispose();
  rt = new THREE.WebGLRenderTarget(size, size, { samples: 2, depthBuffer: true });
}

// Mercek bozulmasi (barrel) + yuvarlak maske. Gercek ortamda kamera goruntusu altta.
const quadMat = new THREE.ShaderMaterial({
  uniforms: {
    tScene: { value: null }, tVideo: { value: null },
    uPass: { value: 0 }, uK: { value: 0.24 }, uVid: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
  fragmentShader: `
    uniform sampler2D tScene, tVideo; uniform float uPass, uK; uniform vec2 uVid;
    varying vec2 vUv;
    void main(){
      vec2 p = vUv * 2. - 1.;
      float r2 = dot(p, p);
      if (r2 > 1.) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
      vec2 s = p * (1. + uK * r2) / (1. + uK);
      vec4 sc = texture2D(tScene, s * .5 + .5);
      vec3 col = sc.rgb;
      if (uPass > .5) {
        vec3 v = texture2D(tVideo, (s * uVid) * .5 + .5).rgb;
        col = mix(v, sc.rgb, sc.a);
      }
      gl_FragColor = vec4(col, 1.);
      #include <colorspace_fragment>
    }`,
  depthTest: false, depthWrite: false,
});
const quadScene = new THREE.Scene();
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), quadMat);
quad.frustumCulled = false;
quadScene.add(quad);
const quadCam = new THREE.Camera();

/* ---------------------------------------------------------------- 3) UI (DOM) */
const eyes = [0, 1].map(() => {
  const el = document.createElement('div');
  el.className = 'eye';
  const ui = document.createElement('div');
  ui.className = 'ui';
  el.appendChild(ui);
  document.body.appendChild(el);
  return { el, ui, x: 0, y: 0 };
});

function uiHtml() {
  const wcards = PANOS.map((p, i) =>
    `<div class="wcard" data-a="pano:${i}" style="background-image:url('${p.thumb}')">
       <div class="cap">${p.name}<small>${p.country}</small></div></div>`).join('');
  return `
  <div class="bar" data-k="bar">
    <div class="btn" data-a="tab:house" data-k="tab-house">🏠 Ev</div>
    <div class="btn" data-a="tab:apps" data-k="tab-apps">📱 Uygulamalar</div>
    <div class="btn" data-a="tab:wonders" data-k="tab-wonders">🌍 Harikalar</div>
    <div class="btn sm" data-a="toggle" data-k="tg">👁 Sanal</div>
    <div class="btn sm" data-a="recenter">⌖</div>
  </div>
  <div class="hint" data-k="hint">Elini kameranın önünde tut.<br>İşaret + baş parmağı birleştir = tıkla / sürükle.<br>👁 ile gerçek ortam ↔ sanal ortam.</div>
  <div class="sec apps" data-k="secApps">
    <div class="card" data-a="app:youtube"><div class="ic">▶️</div>YouTube</div>
    <div class="card" data-a="app:google"><div class="ic">🔍</div>Google</div>
    <div class="card" data-a="game:sword"><div class="ic">⚔️</div>Kılıç Oyunu<small>Yumruk yap, küpleri kes</small></div>
    <div class="card" data-a="game:balloon"><div class="ic">🎈</div>Balon Patlat<small>Parmağınla dokun</small></div>
  </div>
  <div class="sec wonders" data-k="secWonders">${wcards}</div>
  <div class="hud" data-k="hudGame"><div class="btn" data-a="exit">✕ Çık</div><div class="score" data-k="score">Skor 0</div></div>
  <div class="hud" data-k="hudPano"><div class="btn" data-a="exit">← Geri</div><div class="score" data-k="ptitle" style="font-size:30px"></div></div>
  <div class="frame" data-k="frame">
    <div class="title" data-k="wdrag"><span data-k="wtitle"></span></div>
    <div class="xbtn" data-k="wclose">✕</div>
    <div class="bk" data-k="wback">←</div>
    <div class="rz" data-k="wresize">⤡</div>
  </div>
  <div class="status" data-k="status"></div>`;
}
eyes.forEach(e => { e.ui.innerHTML = uiHtml(); });

// data-k -> [solGoz, sagGoz]
const E = {};
for (const k of new Set([...eyes[0].ui.querySelectorAll('[data-k]')].map(n => n.dataset.k))) {
  E[k] = eyes.map(e => e.ui.querySelector(`[data-k="${k}"]`));
}
const showDisplay = { bar: 'flex', secApps: 'grid', secWonders: 'grid', hudGame: 'flex', hudPano: 'flex', frame: 'block', hint: 'block' };
function show(k, on) { E[k].forEach(n => { n.style.display = on ? (showDisplay[k] || 'block') : 'none'; }); }
function setText(k, t) { E[k].forEach(n => { if (n.textContent !== t) n.textContent = t; }); }
function setCls(k, c, on) { E[k].forEach(n => n.classList.toggle(c, on)); }

function layout() {
  W = innerWidth; H = innerHeight; S = Math.min(W / 2, H); K = S / 1000;
  renderer.setSize(W, H, false);
  makeRT();
  eyes.forEach((e, i) => {
    e.x = W * (i ? 0.75 : 0.25) - S / 2;
    e.y = (H - S) / 2;
    e.el.style.cssText = `left:${e.x}px;top:${e.y}px;width:${S}px;height:${S}px`;
    e.ui.style.transform = `translate(${i ? -DISP : DISP}px,0) scale(${K})`;
  });
  rebuildRects();
  sendWin();
}

/* ---------------------------------------------------------------- 4) Sensor */
const head = new THREE.Group();
const camL = new THREE.PerspectiveCamera(90, 1, 0.05, 200);
const camR = new THREE.PerspectiveCamera(90, 1, 0.05, 200);
camL.position.x = -0.032; camR.position.x = 0.032;
head.add(camL, camR);
const handRoot = new THREE.Group();   // el iskeleti (kafaya gore)
const swordRoot = new THREE.Group();  // kilic (kafaya gore)
head.add(handRoot, swordRoot);

const _e = new THREE.Euler(), _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
const _z = new THREE.Vector3(0, 0, 1), _y = new THREE.Vector3(0, 1, 0);
const sensorQ = new THREE.Quaternion(), yawQ = new THREE.Quaternion();
let gotSensor = false;
const screenAngle = () => ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * D2R;

addEventListener('deviceorientation', ev => {
  if (ev.alpha === null || ev.alpha === undefined) return;
  _e.set(ev.beta * D2R, ev.alpha * D2R, -ev.gamma * D2R, 'YXZ');
  sensorQ.setFromEuler(_e);
  sensorQ.multiply(_q1);
  sensorQ.multiply(_q0.setFromAxisAngle(_z, -screenAngle()));
  if (!gotSensor) { gotSensor = true; recenter(); }
});
function recenter() {
  _e.setFromQuaternion(sensorQ, 'YXZ');
  yawQ.setFromAxisAngle(_y, -_e.y);
}
function setFov(f) { camL.fov = camR.fov = f; camL.updateProjectionMatrix(); camR.updateProjectionMatrix(); }

/* ---------------------------------------------------------------- 5) Kamera + El takibi */
let video = null, vtex = null, videoReady = false, hl = null;
let vidAR = 4 / 3, lastDetect = 0, lastVT = -1;

async function initCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
      audio: false,
    });
    video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.muted = true;
    video.srcObject = stream;
    video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
    document.body.appendChild(video);
    await video.play();
    vtex = new THREE.VideoTexture(video);
    vtex.colorSpace = THREE.SRGBColorSpace;
    vtex.minFilter = vtex.magFilter = THREE.LinearFilter;
    vtex.generateMipmaps = false;
    quadMat.uniforms.tVideo.value = vtex;
    videoReady = true;
  } catch (err) {
    st.status = 'Kamera açılamadı: ' + (err && err.name ? err.name : err) + ' (izin ver)';
  }
}

async function initHands() {
  try {
    const { FilesetResolver, HandLandmarker } = await import('./lib/vision_bundle.mjs');
    const base = new URL('./lib/', location.href).href;
    const fs = await FilesetResolver.forVisionTasks(base + 'wasm');
    const make = delegate => HandLandmarker.createFromOptions(fs, {
      baseOptions: { modelAssetPath: base + 'hand_landmarker.task', delegate },
      runningMode: 'VIDEO', numHands: 2,
      minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { hl = await make('GPU'); } catch (e) { hl = await make('CPU'); }
  } catch (err) {
    st.status = 'El modeli yüklenemedi: ' + (err && err.message ? err.message : err);
  }
}

// El yuvalari (en fazla 2 el)
const newHand = () => ({
  has: false, seen: 0,
  t: new Float32Array(63), sm: new Float32Array(63),   // hedef / yumusatilmis (goruntu 0..1)
  loc: new Float32Array(63),                            // kafaya gore 3D konum
  size: 0.2, pinch: false, fist: false, vx: 500, vy: 500,
});
const hands = [newHand(), newHand()];

function detect(now) {
  if (!hl || !videoReady || video.readyState < 2) return;
  if (now - lastDetect < 30) return;
  if (video.currentTime === lastVT) return;
  lastVT = video.currentTime; lastDetect = now;
  if (video.videoWidth) vidAR = video.videoWidth / video.videoHeight;
  let res;
  try { res = hl.detectForVideo(video, now); } catch (e) { return; }
  const used = [false, false];
  for (const lm of res.landmarks || []) {
    let best = -1, bd = 1e9;
    for (let s = 0; s < 2; s++) {
      if (used[s]) continue;
      const h = hands[s];
      const d = h.has ? Math.hypot(h.t[0] - lm[0].x, h.t[1] - lm[0].y) : 0.5;
      if (d < bd) { bd = d; best = s; }
    }
    if (best < 0) continue;
    used[best] = true;
    const h = hands[best];
    for (let i = 0; i < 21; i++) { h.t[i * 3] = lm[i].x; h.t[i * 3 + 1] = lm[i].y; h.t[i * 3 + 2] = lm[i].z; }
    if (!h.has) h.sm.set(h.t);
    h.has = true; h.seen = now;
  }
}

const CURLS = [[8, 6], [12, 10], [16, 14], [20, 18]];
function updateHands(dt, now) {
  const a = 1 - Math.exp(-dt * 30);
  for (const h of hands) {
    if (h.has && now - h.seen > 300) h.has = false;
    if (!h.has) continue;
    const t = h.sm, g = h.t;
    for (let i = 0; i < 63; i++) t[i] += (g[i] - t[i]) * a;
    const d = (p, q) => Math.hypot((t[p * 3] - t[q * 3]) * vidAR, t[p * 3 + 1] - t[q * 3 + 1]);
    h.size = Math.max(d(0, 9), 0.03);
    const pr = d(4, 8) / h.size;
    if (h.pinch) { if (pr > 0.5) h.pinch = false; } else if (pr < 0.3) h.pinch = true;
    let curled = 0;
    for (const [tip, pip] of CURLS) if (d(tip, 0) < d(pip, 0)) curled++;
    h.fist = curled >= 3;
    // 3B konum (kamera = kafa)
    const z = -clamp(0.105 / h.size, 0.3, 1.2);
    for (let i = 0; i < 21; i++) {
      h.loc[i * 3] = (t[i * 3] - 0.5) * 2 * 0.64 * -z;
      h.loc[i * 3 + 1] = (0.5 - t[i * 3 + 1]) * 2 * 0.48 * -z;
      h.loc[i * 3 + 2] = z;
    }
    // UI imleci (isaret parmagi ucu)
    h.vx = clamp(500 + (t[24] - 0.5) * 1000 * 1.6, 0, 1000);
    h.vy = clamp(500 + (t[25] - 0.58) * 1000 * 1.8, 0, 1000);
  }
}

// El iskeleti gorseli
const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const handViz = hands.map((_, hi) => {
  const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.009, 8, 6),
    new THREE.MeshBasicMaterial({ color: hi ? 0xffc27a : 0x7ad7ff }), 21);
  inst.frustumCulled = false;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BONES.length * 6), 3));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: hi ? 0xffe0b0 : 0xb8ecff }));
  lines.frustumCulled = false;
  const grp = new THREE.Group();
  grp.add(inst, lines);
  grp.visible = false;
  handRoot.add(grp);
  return { grp, inst, geo };
});
const _m = new THREE.Matrix4();
function updateHandViz() {
  hands.forEach((h, i) => {
    const v = handViz[i];
    v.grp.visible = h.has;
    if (!h.has) return;
    for (let k = 0; k < 21; k++) {
      _m.makeTranslation(h.loc[k * 3], h.loc[k * 3 + 1], h.loc[k * 3 + 2]);
      v.inst.setMatrixAt(k, _m);
    }
    v.inst.instanceMatrix.needsUpdate = true;
    const p = v.geo.attributes.position.array;
    BONES.forEach(([a, b], j) => {
      p[j * 6] = h.loc[a * 3]; p[j * 6 + 1] = h.loc[a * 3 + 1]; p[j * 6 + 2] = h.loc[a * 3 + 2];
      p[j * 6 + 3] = h.loc[b * 3]; p[j * 6 + 4] = h.loc[b * 3 + 1]; p[j * 6 + 5] = h.loc[b * 3 + 2];
    });
    v.geo.attributes.position.needsUpdate = true;
  });
}

/* ---------------------------------------------------------------- 6) Sahneler */
const lam = c => new THREE.MeshLambertMaterial({ color: c });

/* ---- 6a) Ev ---- */
const sceneH = new THREE.Scene();
const houseGroup = new THREE.Group();
sceneH.add(houseGroup);
sceneH.fog = new THREE.FogExp2(0x0a0f18, 0.03);
const hemi = new THREE.HemisphereLight(0x6f8fb8, 0x2a1c10, 0.75);
sceneH.add(hemi);
{
  const g = houseGroup;
  const box = (w, h, d, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); g.add(m); return m;
  };
  const wall = lam(0xcdbfa6), wood = lam(0x6b4a2f), dark = lam(0x2b2118);
  box(6, 0.1, 6, 0, -0.05, 0, wood);                 // zemin
  box(6, 0.1, 6, 0, 2.85, 0, lam(0xe0dac9));         // tavan
  box(6.2, 2.8, 0.1, 0, 1.4, 3.05, wall);            // arka duvar
  box(0.1, 2.8, 6, -3.05, 1.4, 0, wall);             // sol duvar
  // on duvar (z=-3): 4m genis pencere
  box(6.2, 0.9, 0.1, 0, 0.45, -3.05, wall);
  box(6.2, 0.4, 0.1, 0, 2.6, -3.05, wall);
  box(1, 1.5, 0.1, -2.6, 1.65, -3.05, wall);
  box(1, 1.5, 0.1, 2.6, 1.65, -3.05, wall);
  box(0.07, 1.5, 0.08, 0, 1.65, -3.0, dark);         // orta dikme
  box(4.2, 0.06, 0.08, 0, 1.65, -3.0, dark);         // yatay dikme
  box(4.2, 0.08, 0.1, 0, 0.92, -3.0, dark);
  // sag duvar (x=3): 3m pencere
  box(0.1, 0.9, 6.2, 3.05, 0.45, 0, wall);
  box(0.1, 0.4, 6.2, 3.05, 2.6, 0, wall);
  box(0.1, 1.5, 1.5, 3.05, 1.65, -2.25, wall);
  box(0.1, 1.5, 1.5, 3.05, 1.65, 2.25, wall);
  box(0.08, 1.5, 0.07, 3.0, 1.65, 0, dark);
  const glassMat = new THREE.MeshBasicMaterial({ color: 0x9fc0ff, transparent: true, opacity: 0.10, depthWrite: false });
  const g1 = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.5), glassMat); g1.position.set(0, 1.65, -3.0); g.add(g1);
  const g2 = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), glassMat); g2.position.set(3.0, 1.65, 0); g2.rotation.y = -Math.PI / 2; g.add(g2);

  // mobilya
  const rug = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.02, 40), lam(0x8a3b3b)); rug.position.set(0, 0.01, 0.1); g.add(rug);
  box(1.3, 0.06, 0.8, 0, 0.45, 0.1, lam(0x8b6a43));
  for (const [x, z] of [[-0.55, -0.3], [0.55, -0.3], [-0.55, 0.5], [0.55, 0.5]]) box(0.06, 0.42, 0.06, x, 0.21, z, dark);
  box(0.12, 0.1, 0.12, 0.3, 0.53, 0.0, lam(0xeeeeee));   // fincan
  const sofa = lam(0x3a4f6e);
  box(2.3, 0.4, 0.95, 0, 0.2, 2.3, sofa);
  box(2.3, 0.65, 0.22, 0, 0.72, 2.75, sofa);
  box(0.25, 0.6, 0.95, -1.18, 0.4, 2.3, sofa);
  box(0.25, 0.6, 0.95, 1.18, 0.4, 2.3, sofa);
  box(0.45, 0.2, 0.15, -0.6, 0.6, 2.55, lam(0xc9a45a));
  // kitaplik
  box(0.4, 2.1, 1.7, -2.78, 1.05, -0.6, lam(0x5a3d22));
  const bookCols = [0xb23a3a, 0x3a6cb2, 0x3ab26b, 0xb2a23a, 0x8a3ab2];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) {
    box(0.3, 0.28, 0.12, -2.7, 0.35 + r * 0.5, -1.35 + c * 0.17, lam(bookCols[(r + c) % 5]));
  }
  // lamba
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 8), dark); pole.position.set(-2.3, 0.8, 2.0); g.add(pole);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.05, 16), dark); base.position.set(-2.3, 0.03, 2.0); g.add(base);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.35, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, side: THREE.DoubleSide })); shade.position.set(-2.3, 1.7, 2.0); g.add(shade);
  const lampLight = new THREE.PointLight(0xffb060, 1.7, 9, 1.6); lampLight.position.set(-2.3, 1.6, 2.0); g.add(lampLight);
  const ceilLight = new THREE.PointLight(0xffe2b8, 0.8, 8, 1.8); ceilLight.position.set(0, 2.6, 0); g.add(ceilLight);
  // bitki
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.35, 12), lam(0x9a5a3a)); pot.position.set(2.4, 0.18, 2.3); g.add(pot);
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), lam(0x2f7a3a)); leaf.position.set(2.4, 0.7, 2.3); g.add(leaf);

  // dis dunya
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), lam(0x1d2a1f));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.12; g.add(ground);
  const trunkM = lam(0x3a2a1c), leafM = lam(0x1f4a2a);
  for (let i = 0; i < 46; i++) {
    const ang = Math.random() * Math.PI * 2, dist = 9 + Math.random() * 28;
    const x = Math.cos(ang) * dist, z = Math.sin(ang) * dist;
    if (Math.abs(x) < 6 && Math.abs(z) < 6) continue;
    const s = 0.8 + Math.random() * 1.2;
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * s, 0.2 * s, 1.6 * s, 6), trunkM); tr.position.set(x, 0.8 * s, z); g.add(tr);
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.1 * s, 2.4 * s, 8), leafM); c1.position.set(x, 2.4 * s, z); g.add(c1);
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.85 * s, 2.0 * s, 8), leafM); c2.position.set(x, 3.5 * s, z); g.add(c2);
  }
  const fence = lam(0x4a3a2a);   // bahce citi
  for (let i = -8; i <= 8; i++) box(0.08, 0.9, 0.08, i * 0.8, 0.45, -9, fence);
  box(13, 0.07, 0.07, 0, 0.75, -9, fence);
}

// Yagmur: tamamen GPU'da (CPU maliyeti yok)
const rain = (() => {
  const N = 3200, pos = [], spd = [], end = [];
  for (let i = 0; i < N; i++) {
    let x, z;
    do { x = (Math.random() - 0.5) * 30; z = -24 + Math.random() * 38; } while (Math.abs(x) < 3.3 && Math.abs(z) < 3.3);
    const y = Math.random() * 12, s = 9 + Math.random() * 4;
    pos.push(x, y, z, x, y, z); spd.push(s, s); end.push(0, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aSpeed', new THREE.Float32BufferAttribute(spd, 1));
  geo.setAttribute('aEnd', new THREE.Float32BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute float aSpeed; attribute float aEnd; uniform float uTime; varying float vA;
      void main(){ vec3 p = position; p.y = mod(p.y - uTime * aSpeed, 12.); p.y += aEnd * .5; p.x += aEnd * .05;
        vA = .25 + .45 * aEnd; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
    fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(.72, .82, 1., vA); }`,
    transparent: true, depthWrite: false,
  });
  const m = new THREE.LineSegments(geo, mat);
  m.frustumCulled = false;
  sceneH.add(m);
  return m;
})();
let lightning = { next: 6, v: 0 };

// Yagmur sesi (WebAudio gurultusu)
let actx = null, rainGain = null;
function rainSound(on) {
  try {
    if (on && !actx) {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      const len = actx.sampleRate * 2, buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = last * 3 + w * 0.12; }
      const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600;
      rainGain = actx.createGain(); rainGain.gain.value = 0;
      src.connect(f); f.connect(rainGain); rainGain.connect(actx.destination); src.start();
    }
    if (!actx) return;
    if (on) actx.resume();
    rainGain.gain.setTargetAtTime(on ? 0.3 : 0, actx.currentTime, 0.4);
  } catch (e) { /* ses yoksa sessiz devam */ }
}

/* ---- 6b) Oyun sahnesi ---- */
const sceneG = new THREE.Scene();
const arena = new THREE.Group();
sceneG.add(arena);
sceneG.add(new THREE.AmbientLight(0xffffff, 1.0));
const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(2, 5, 3); sceneG.add(sun);
{
  const grid = new THREE.GridHelper(40, 40, 0x335588, 0x1a2848); arena.add(grid);
  const starGeo = new THREE.BufferGeometry(), sp = [];
  for (let i = 0; i < 400; i++) {
    const a = Math.random() * Math.PI * 2, b = Math.random() * 1.4 - 0.1, r = 40;
    sp.push(Math.cos(a) * Math.cos(b) * r, 1.5 + Math.sin(b) * r, Math.sin(a) * Math.cos(b) * r);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  arena.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xaac4ff, size: 0.12 })));
}
const gameGroup = new THREE.Group(); sceneG.add(gameGroup);
const GCOLS = [0xff4466, 0x44ddff, 0xffd34a, 0x6dff7a, 0xb06cff, 0xff8a3d].map(c => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.25 }));
const cubeGeo = new THREE.BoxGeometry(0.3, 0.3, 0.3);
const ballGeo = new THREE.SphereGeometry(0.14, 14, 10);

// Parcaciklar
const parts = [];
const partGeo = new THREE.BoxGeometry(0.045, 0.045, 0.045);
for (let i = 0; i < 90; i++) {
  const m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  m.visible = false; gameGroup.add(m); parts.push({ m, v: new THREE.Vector3(), life: 0 });
}
function burst(pos, color) {
  let n = 0;
  for (const p of parts) {
    if (p.life > 0) continue;
    p.m.position.copy(pos); p.m.material.color.setHex(color); p.m.visible = true; p.life = 0.7;
    p.v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(2.6);
    if (++n >= 12) break;
  }
}

// Kilic (her el icin)
const swords = [0, 1].map(() => {
  const g = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.012, 0.9), new THREE.MeshBasicMaterial({ color: 0x6af0ff }));
  blade.position.z = -0.5; g.add(blade);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.9), new THREE.MeshBasicMaterial({ color: 0x2aa8ff, transparent: true, opacity: 0.35, depthWrite: false }));
  glow.position.z = -0.5; g.add(glow);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.03), new THREE.MeshBasicMaterial({ color: 0xffd34a }));
  g.add(guard);
  const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.12), new THREE.MeshBasicMaterial({ color: 0x884422 }));
  hilt.position.z = 0.07; g.add(hilt);
  g.visible = false; swordRoot.add(g);
  return g;
});

const G = { type: null, items: [], score: 0, miss: 0, t: 0 };
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _fwd = new THREE.Vector3(0, 0, -1), _qq = new THREE.Quaternion();

function clearGame() {
  G.items.forEach(o => gameGroup.remove(o.m));
  G.items = []; G.score = 0; G.miss = 0; G.t = 0;
  swords.forEach(s => { s.visible = false; });
}
function spawnCube() {
  const m = new THREE.Mesh(cubeGeo, GCOLS[(Math.random() * GCOLS.length) | 0]);
  m.position.set((Math.random() - 0.5) * 3.2, 1.2 + Math.random() * 1.0, head.position.z - 6.5);
  gameGroup.add(m); G.items.push({ m, color: m.material.color.getHex() });
}
function spawnBalloon() {
  const m = new THREE.Mesh(ballGeo, GCOLS[(Math.random() * GCOLS.length) | 0]);
  m.scale.set(1, 1.25, 1);
  const a = (Math.random() - 0.5) * 1.8, dist = 0.6 + Math.random() * 0.6;
  m.position.set(head.position.x + Math.sin(a) * dist, head.position.y - 0.45 + Math.random() * 0.6, head.position.z - Math.cos(a) * dist);
  gameGroup.add(m); G.items.push({ m, color: m.material.color.getHex(), ph: Math.random() * 6 });
}
function addScore() { G.score++; setText('score', 'Skor ' + G.score); }

function updateGame(dt) {
  // parcaciklar
  for (const p of parts) {
    if (p.life <= 0) continue;
    p.life -= dt; p.m.position.addScaledVector(p.v, dt); p.v.y -= 4 * dt;
    p.m.scale.setScalar(Math.max(p.life / 0.7, 0.01));
    if (p.life <= 0) p.m.visible = false;
  }
  if (st.mode !== 'game') return;

  // kilic pozlari: yumruk = kilic
  const active = [];
  hands.forEach((h, i) => {
    const s = swords[i];
    const on = h.has && h.fist;
    s.visible = on;
    if (!on) return;
    _v.set(h.loc[27], h.loc[28], h.loc[29]);               // avuc ici (9. nokta)
    s.position.lerp(_v, 0.6);
    const dx = (h.sm[27] - h.sm[0]) * vidAR, dy = -(h.sm[28] - h.sm[1]);
    _d.set(dx, dy, -0.35);
    if (_d.lengthSq() < 1e-4) _d.set(0, 1, -0.3);
    _d.normalize();
    _qq.setFromUnitVectors(_fwd, _d);
    s.quaternion.slerp(_qq, 0.5);
    active.push(s);
  });
  head.updateMatrixWorld(true);

  G.t += dt;
  if (G.type === 'sword') {
    if (G.t > Math.max(0.55, 1.1 - G.score * 0.01)) { G.t = 0; spawnCube(); }
    const sp = Math.min(3.2, 1.6 + G.score * 0.02);
    for (let k = G.items.length - 1; k >= 0; k--) {
      const o = G.items[k];
      o.m.position.z += sp * dt; o.m.rotation.x += dt * 1.4; o.m.rotation.y += dt * 1.9;
      if (o.m.position.z > head.position.z + 0.7) { gameGroup.remove(o.m); G.items.splice(k, 1); G.miss++; continue; }
      let hit = false;
      for (const s of active) {
        for (let t = 0.1; t <= 1.0 && !hit; t += 0.15) {
          _v.set(0, 0, -t); s.localToWorld(_v);
          if (_v.distanceToSquared(o.m.position) < 0.05) hit = true;
        }
        if (hit) break;
      }
      if (hit) { burst(o.m.position, o.color); gameGroup.remove(o.m); G.items.splice(k, 1); addScore(); }
    }
  } else if (G.type === 'balloon') {
    if (G.t > 0.8 && G.items.length < 9) { G.t = 0; spawnBalloon(); }
    for (let k = G.items.length - 1; k >= 0; k--) {
      const o = G.items[k];
      o.m.position.y += 0.2 * dt; o.ph += dt; o.m.position.x += Math.sin(o.ph * 1.5) * 0.12 * dt;
      if (o.m.position.y > head.position.y + 1.8) { gameGroup.remove(o.m); G.items.splice(k, 1); continue; }
      let hit = false;
      for (const h of hands) {
        if (!h.has || hit) continue;
        for (const idx of [4, 8, 12, 16, 20]) {
          _v.set(h.loc[idx * 3], h.loc[idx * 3 + 1], h.loc[idx * 3 + 2]); handRoot.localToWorld(_v);
          if (_v.distanceToSquared(o.m.position) < 0.04) { hit = true; break; }
        }
      }
      if (hit) { burst(o.m.position, o.color); gameGroup.remove(o.m); G.items.splice(k, 1); addScore(); }
    }
  }
}

/* ---- 6c) 360 panorama ---- */
const sceneP = new THREE.Scene();
let panoMesh = null;
function openPano(i) {
  const p = PANOS[i];
  st.mode = 'pano'; st.pano = i;
  disposePano();
  setFov(90); recenter();
  setText('ptitle', p.name + ' – yükleniyor…');
  refresh();
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  loader.load(p.full, tex => {
    if (st.mode !== 'pano' || st.pano !== i) { tex.dispose(); return; }
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    const aspect = tex.image.width / tex.image.height;
    const phiLen = (p.type === 'equirect' ? 360 : p.hfov) * D2R;
    const thetaLen = p.type === 'equirect' ? Math.PI : clamp((p.hfov / aspect) * D2R, 0.3, Math.PI * 0.95);
    const geo = new THREE.SphereGeometry(50, 64, 40, 1.5 * Math.PI - phiLen / 2, phiLen, Math.PI / 2 - thetaLen / 2, thetaLen);
    geo.scale(-1, 1, 1);
    panoMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex }));
    sceneP.add(panoMesh);
    setText('ptitle', p.name + (p.type === 'equirect' ? ' • 360°' : ' • geniş panorama'));
  }, undefined, () => setText('ptitle', 'Resim yüklenemedi (internet?)'));
}
function disposePano() {
  if (!panoMesh) return;
  sceneP.remove(panoMesh);
  panoMesh.material.map.dispose(); panoMesh.material.dispose(); panoMesh.geometry.dispose();
  panoMesh = null;
}

/* ---------------------------------------------------------------- 7) Etkilesim */
let activeScene = null;
const ptActive = () => st.passthrough && st.mode !== 'pano' && videoReady;
const CLEAR = { house: 0x0a0f18, game: 0x070914, pano: 0x000000 };
let clearHex = CLEAR.house;

function applyScene() {
  const sc = st.mode === 'pano' ? sceneP : st.mode === 'game' ? sceneG : sceneH;
  if (sc !== activeScene) { activeScene = sc; sc.add(head); }
  head.position.set(0, sc === sceneP ? 0 : 1.5, sc === sceneH ? 1.0 : 0);
  const pt = ptActive();
  houseGroup.visible = !pt; rain.visible = !pt; arena.visible = !pt;
  handRoot.visible = !pt;
  clearHex = sc === sceneP ? CLEAR.pano : sc === sceneG ? CLEAR.game : CLEAR.house;
  rainSound(sc === sceneH && !pt);
}

function refresh() {
  const menu = st.mode === 'menu';
  show('bar', menu);
  show('hint', menu && st.tab === 'house');
  show('secApps', menu && st.tab === 'apps' && !st.win);
  show('secWonders', menu && st.tab === 'wonders');
  show('frame', menu && !!st.win);
  show('hudGame', st.mode === 'game');
  show('hudPano', st.mode === 'pano');
  ['house', 'apps', 'wonders'].forEach(t => setCls('tab-' + t, 'on', st.tab === t));
  setText('tg', st.passthrough ? '👁 Gerçek' : '👁 Sanal');
  setCls('tg', 'on', st.passthrough);
  applyScene();
  rebuildRects();
}

const URLS = { youtube: ['YouTube', 'https://www.youtube.com'], google: ['Google', 'https://www.google.com'] };
function openApp(id) {
  const [title, url] = URLS[id];
  st.win = { x: 180, y: 330, w: 640, h: 360, title };
  setText('wtitle', title);
  refresh(); layoutWin();
  if (A) A.browserOpen(url);
}
function closeWin() {
  st.win = null;
  if (A) A.browserClose();
  refresh();
}
function layoutWin() {
  const w = st.win; if (!w) return;
  E.frame.forEach(n => {
    n.style.left = (w.x - 12) + 'px'; n.style.top = (w.y - 60) + 'px';
    n.style.width = (w.w + 24) + 'px'; n.style.height = (w.h + 108) + 'px';
  });
  sendWin();
}
function sendWin() {
  const w = st.win; if (!w || !A) return;
  A.browserRect(eyes[0].x + DISP + w.x * K, eyes[0].y + w.y * K,
    eyes[1].x - DISP + w.x * K, eyes[1].y + w.y * K, w.w * K, w.h * K);
}
function clampWin() {
  const w = st.win;
  w.w = clamp(w.w, 320, 760); w.h = w.w * 9 / 16;
  w.x = clamp(w.x, 110, 890 - w.w);
  w.y = clamp(w.y, 190, 830 - w.h - 48);
}

function startGame(type) {
  clearGame();
  G.type = type; st.mode = 'game';
  setFov(100); recenter();
  setText('score', 'Skor 0');
  refresh();
}
function exitMode() {
  if (st.mode === 'game') { clearGame(); setFov(90); swords.forEach(s => { s.visible = false; }); }
  if (st.mode === 'pano') disposePano();
  st.mode = 'menu';
  refresh();
}
window.onNativeBack = () => {
  if (st.win) closeWin();
  else if (st.mode !== 'menu') exitMode();
};

function act(a) {
  const [t, p] = a.split(':');
  if (t === 'tab') { if (st.win) closeWin(); st.tab = p; refresh(); }
  else if (t === 'toggle') { st.passthrough = !st.passthrough; refresh(); }
  else if (t === 'recenter') recenter();
  else if (t === 'app') openApp(p);
  else if (t === 'game') startGame(p);
  else if (t === 'pano') openPano(+p);
  else if (t === 'exit') exitMode();
  else if (t === 'wclose') closeWin();
  else if (t === 'wback') { if (A) A.browserBack(); }
}

// Tiklanabilir alanlar (sanal 1000x1000 koordinat)
let staticRects = [];
function rebuildRects() {
  staticRects = [];
  const ur = eyes[0].ui.getBoundingClientRect();
  const l = [...eyes[0].ui.querySelectorAll('[data-a]')];
  const r = [...eyes[1].ui.querySelectorAll('[data-a]')];
  l.forEach((el, i) => {
    const b = el.getBoundingClientRect();
    if (b.width < 2) return;
    staticRects.push({ a: el.dataset.a, els: [el, r[i]], x: (b.left - ur.left) / K, y: (b.top - ur.top) / K, w: b.width / K, h: b.height / K });
  });
}
function currentRects() {
  const w = st.win;
  if (st.mode !== 'menu' || !w) return staticRects;
  return [
    { a: 'wclose', els: E.wclose, x: w.x + w.w - 48, y: w.y - 58, w: 60, h: 56 },
    { a: 'wresize', els: E.wresize, x: w.x + w.w - 78, y: w.y + w.h + 2, w: 90, h: 46 },
    { a: 'wback', els: E.wback, x: w.x - 4, y: w.y + w.h + 2, w: 90, h: 46 },
    { a: 'wdrag', els: E.wdrag, x: w.x - 12, y: w.y - 60, w: w.w - 36, h: 58 },
    ...staticRects,
    { a: 'wcontent', els: [], x: w.x, y: w.y, w: w.w, h: w.h },
  ];
}

let hoverR = null, drag = null, pinchPrev = false, curHand = -1;
function setHover(r) {
  if (hoverR === r) return;
  if (hoverR) hoverR.els.forEach(n => n && n.classList.remove('hover'));
  hoverR = r;
  if (r && r.a !== 'wcontent') r.els.forEach(n => n && n.classList.add('hover'));
}

function interact() {
  // imlec eli: onceki eli tercih et
  let ci = -1;
  if (curHand >= 0 && hands[curHand].has) ci = curHand;
  else ci = hands[0].has ? 0 : hands[1].has ? 1 : -1;
  curHand = ci;
  if (ci < 0) {
    setHover(null); drag = null; pinchPrev = false;
    if (A) A.cursor(0, 0, 0, 0, 0);
    return;
  }
  const h = hands[ci];
  const vx = h.vx, vy = h.vy, pin = h.pinch && !h.fist;
  if (A) {
    A.cursor(eyes[0].x + DISP + vx * K, eyes[0].y + vy * K, eyes[1].x - DISP + vx * K, eyes[1].y + vy * K, pin ? 2 : 1);
  }
  let hov = null;
  if (!drag) {
    for (const r of currentRects()) {
      if (vx >= r.x && vx <= r.x + r.w && vy >= r.y && vy <= r.y + r.h) { hov = r; break; }
    }
    setHover(hov);
  }
  const w = st.win;
  if (pin && !pinchPrev) {
    if (hoverR) {
      const a = hoverR.a;
      if (a === 'wdrag') drag = { t: 'move', ox: vx - w.x, oy: vy - w.y };
      else if (a === 'wresize') drag = { t: 'size', sx: vx, sw: w.w };
      else if (a === 'wcontent') drag = { t: 'content', x0: vx, y0: vy, ly: vy, moved: false };
      else act(a);
    }
  } else if (pin && drag && w) {
    if (drag.t === 'move') { w.x = vx - drag.ox; w.y = vy - drag.oy; clampWin(); layoutWin(); }
    else if (drag.t === 'size') { w.w = drag.sw + (vx - drag.sx) * 1.2; clampWin(); layoutWin(); }
    else if (drag.t === 'content') {
      if (!drag.moved && Math.hypot(vx - drag.x0, vy - drag.y0) > 30) drag.moved = true;
      if (drag.moved) { if (A) A.browserScroll(-(vy - drag.ly) * 2.5); drag.ly = vy; }
    }
  } else if (!pin && pinchPrev && drag) {
    if (drag.t === 'content' && !drag.moved && w && A) {
      A.browserTap(clamp((drag.x0 - w.x) / w.w, 0, 1), clamp((drag.y0 - w.y) / w.h, 0, 1));
    }
    drag = null;
  }
  pinchPrev = pin;
}

/* ---------------------------------------------------------------- 8) Ana dongu */
function drawEye(i, now) {
  const cam = i ? camR : camL;
  const pt = ptActive();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(clearHex, pt ? 0 : 1);
  renderer.clear();
  renderer.render(activeScene, cam);
  renderer.setRenderTarget(null);
  const e = eyes[i];
  renderer.setViewport(e.x, H - (e.y + S), S, S);
  quadMat.uniforms.tScene.value = rt.texture;
  renderer.render(quadScene, quadCam);
}

let last = performance.now(), fpsN = 0, fpsT = 0, fps = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.1); last = now;

  head.quaternion.copy(yawQ).multiply(sensorQ);
  detect(now);
  updateHands(dt, now);
  updateHandViz();
  interact();
  updateGame(dt);

  rain.material.uniforms.uTime.value = now / 1000;
  if (activeScene === sceneH) {   // simsek
    lightning.next -= dt;
    if (lightning.next < 0) { lightning.v = 2.4; lightning.next = 7 + Math.random() * 9; }
    lightning.v = Math.max(0, lightning.v - dt * 7);
    hemi.intensity = 0.75 + lightning.v;
  }

  const pt = ptActive();
  quadMat.uniforms.uPass.value = pt ? 1 : 0;
  if (pt && video.videoWidth) {
    const ar = video.videoWidth / video.videoHeight;
    quadMat.uniforms.uVid.value.set(ar > 1 ? 1 / ar : 1, ar > 1 ? 1 : ar);
  }

  renderer.setRenderTarget(null);
  renderer.setViewport(0, 0, W, H);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  drawEye(0, now);
  drawEye(1, now);

  fpsN++; fpsT += dt;
  if (fpsT >= 0.5) {
    fps = Math.round(fpsN / fpsT); fpsN = 0; fpsT = 0;
    const n = hands.filter(h => h.has).length;
    const base = !hl ? 'El modeli yükleniyor…' : !videoReady ? 'Kamera bekleniyor…' : `El: ${n}`;
    setText('status', (st.status && (!hl || !videoReady) ? st.status : base) + ' • ' + fps + ' FPS');
  }
}

addEventListener('resize', layout);
layout();
refresh();
requestAnimationFrame(frame);
initCamera();
initHands();
