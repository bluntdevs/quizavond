/* Quizavond – 3D-toren voor de Bordspelquiz (alleen op de laptop).
   De spellogica in host.js beslist alles (worp, wegduwen, effecten); deze module toont het enkel.
   Lukt iets niet (geen WebGL, laden mislukt, fout tijdens een animatie), dan valt host.js terug op het 2D-bord. */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

const GSAP_URL = 'https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js';
const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';

function loadScript(src) {
  return new Promise((ok, bad) => {
    if (window.gsap) return ok();
    const s = document.createElement('script');
    s.src = src; s.onload = () => ok(); s.onerror = () => bad(new Error('laden mislukt: ' + src));
    document.head.appendChild(s);
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- vorm van de toren: 4 verdiepingen, 64 vakjes (0 = start, 63 = finish) ---------- */
const LEVELS = [{ n: 24, r: 9.2 }, { n: 18, r: 7.0 }, { n: 13, r: 4.9 }, { n: 9, r: 2.9 }];
const TIER_H = 1.7;
const topY = (li) => (li + 1) * TIER_H;

const B3 = {
  ready: false, failed: false, api: null,
  async load(api) {
    this.api = api || {};
    try {
      const test = document.createElement('canvas');
      const gl = test.getContext('webgl2') || test.getContext('webgl');
      if (!gl) throw new Error('geen WebGL');
      await loadScript(GSAP_URL);
      if (!window.gsap) throw new Error('gsap ontbreekt');
      this.ready = true;
    } catch (e) { this.failed = true; console.warn('3D niet beschikbaar', e); }
    return this.ready;
  },
};
window.Board3D = B3;

/* ---------- alles wat maar één keer gebouwd hoeft te worden ---------- */
let R = null; // { renderer, scene, camera, canvas, tiles, ... }
let G = null; // gsap

function build(cfg) {
  G = window.gsap;
  G.ticker.lagSmoothing(0); // animaties volgen de echte tijd, ook als een frame even hapert
  const canvas = document.createElement('canvas');
  canvas.className = 'b3canvas';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); fail(new Error('WebGL-context verloren')); });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#141a45');
  scene.fog = new THREE.Fog('#141a45', 48, 95);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  scene.add(new THREE.HemisphereLight('#dfe8ff', '#3a2a1a', 0.95));
  const sun = new THREE.DirectionalLight('#fff4dd', 1.6);
  sun.position.set(14, 28, 10); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 70 });
  scene.add(sun);
  const table = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 0.6, 64), new THREE.MeshStandardMaterial({ color: '#8b5a2b', roughness: 0.8 }));
  table.position.y = -0.3; table.receiveShadow = true; scene.add(table);

  R = { canvas, renderer, scene, camera, sun, cfg, pawns: {}, arrested: new Set(), focus: null, focusPoint: null, camMode: 'orbit', orbitAng: 0.6,
    camPos: new THREE.Vector3(), camTarget: new THREE.Vector3(0, 3.2, 0) };
  buildBoard(cfg);
  { const o = orbitPose(R.orbitAng); R.camPos.copy(o.pos); }
  let last = performance.now();
  const tick = (now) => {
    requestAnimationFrame(tick);
    if (!canvas.isConnected || B3.failed) { last = now; return; }
    try {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      resizeIfNeeded();
      let want;
      if (R.focusPoint) want = pointPose(R.focusPoint);
      else if (R.focus && R.pawns[R.focus]) want = R.far ? pointPose(R.pawns[R.focus].grp.position) : followPose(R.pawns[R.focus].grp.position);
      else { R.orbitAng += dt * 0.1; want = orbitPose(R.orbitAng); }
      const k = 1 - Math.pow(0.03, dt);
      R.camPos.lerp(want.pos, k); R.camTarget.lerp(want.tgt, k);
      camera.position.copy(R.camPos); camera.lookAt(R.camTarget);
      renderer.render(scene, camera);
    } catch (e) { fail(e); }
  };
  requestAnimationFrame(tick);
}
function fail(e) {
  if (B3.failed) return;
  B3.failed = true;
  console.warn('3D uitgevallen', e);
  if (B3.api && B3.api.onFail) B3.api.onFail(e);
}
function resizeIfNeeded() {
  const el = R.canvas.parentElement;
  if (!el) return;
  const w = el.clientWidth, h = el.clientHeight;
  if (w && h && (w !== R.w || h !== R.h)) { R.w = w; R.h = h; R.renderer.setSize(w, h, false); R.camera.aspect = w / h; R.camera.updateProjectionMatrix(); }
}
function orbitPose(ang) {
  const d = R.camera.aspect < 1.2 ? 33 : 28;
  return { pos: new THREE.Vector3(Math.cos(ang) * d, 18, -Math.sin(ang) * d), tgt: new THREE.Vector3(0, 3.0, 0) };
}
function followPose(w) {
  const ang = Math.atan2(-w.z, w.x), rr = Math.hypot(w.x, w.z) + 11;
  return { pos: new THREE.Vector3(Math.cos(ang - 0.35) * rr, w.y + 7, -Math.sin(ang - 0.35) * rr), tgt: w.clone().add(new THREE.Vector3(0, 0.6, 0)) };
}
function pointPose(w) { // iets verder weg, voor sprongen en glijbanen
  const ang = Math.atan2(-w.z, w.x), rr = Math.hypot(w.x, w.z) + 15;
  return { pos: new THREE.Vector3(Math.cos(ang - 0.3) * rr, w.y + 9, -Math.sin(ang - 0.3) * rr), tgt: w.clone() };
}

/* ---------- bord ---------- */
function buildBoard(cfg) {
  const { scene } = R, SQ = cfg.squares, END = cfg.end, PRISON = cfg.prison;
  const WIDE = { [PRISON]: 2.2 };
  const TILES = [];
  let idx = 0;
  LEVELS.forEach((L, li) => {
    const ws = []; for (let k = 0; k < L.n; k++) ws.push(WIDE[idx + k] || 1);
    const W = ws.reduce((a, x) => a + x, 0);
    let cum = 0;
    for (let k = 0; k < L.n; k++, idx++) {
      const ang = ((cum + ws[k] / 2 - ws[0] / 2) / W) * Math.PI * 2;
      TILES.push({ i: idx, level: li, ang, r: L.r, y: topY(li), w: (2 * Math.PI * L.r) * ws[k] / W });
      cum += ws[k];
    }
  });
  R.TILES = TILES;
  // verdiepingen
  LEVELS.forEach((L, li) => {
    const h = topY(li);
    const tier = new THREE.Mesh(new THREE.CylinderGeometry(L.r + 0.75, L.r + 0.75, TIER_H, 64, 1, true),
      new THREE.MeshStandardMaterial({ color: li % 2 ? '#8e93a6' : '#9da2b5', roughness: 0.9, side: THREE.DoubleSide }));
    tier.position.y = h - TIER_H / 2; tier.castShadow = true; tier.receiveShadow = true; scene.add(tier);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(L.r + 0.75, L.r + 0.75, 0.12, 64), new THREE.MeshStandardMaterial({ color: '#6f7488', roughness: 0.9 }));
    top.position.y = h - 0.06; top.receiveShadow = true; scene.add(top);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(L.r - 0.95, L.r - 0.95, h, 48), new THREE.MeshStandardMaterial({ color: '#80859a' }));
    core.position.y = h / 2; scene.add(core);
  });
  // vakjes
  const COL = { fwd: '#c9f2c7', back: '#ffd0c4', tramp: '#bfe3ff', slide: '#ffd0c4', inn: '#f7c1b8', prison: '#d8dce8', maze: '#f7c1b8', again: '#e3d4ff', death: '#3a3a46' };
  const ICON = { inn: '🍺', again: '🎲', maze: '🌀', death: '💀', tramp: '🤸', slide: '🛝', prison: '' };
  const tex = (i) => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'), sq = SQ[i];
    g.fillStyle = i === 0 ? '#ffe27a' : i === END ? '#ffb020' : sq ? COL[sq.t] || '#f3e6c4' : (i % 2 ? '#f3e6c4' : '#ead7a8');
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 10; g.strokeRect(5, 5, 246, 246);
    g.fillStyle = sq && sq.t === 'death' ? '#eee' : '#4a3a1e';
    g.font = 'bold 62px system-ui,sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText(i === 0 ? 'Start' : String(i), 16, 10);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (sq && sq.step) {
      g.save(); g.translate(128, 150); if (sq.step < 0) g.scale(-1, 1);
      g.fillStyle = '#2f7de1'; g.strokeStyle = '#0c447c'; g.lineWidth = 6;
      for (const dx of [-38, 22]) { g.beginPath(); g.moveTo(dx - 30, -50); g.lineTo(dx + 30, 0); g.lineTo(dx - 30, 50); g.closePath(); g.fill(); g.stroke(); }
      g.restore();
      g.fillStyle = '#0c447c'; g.font = 'bold 46px system-ui'; g.fillText((sq.step > 0 ? '+' : '−') + Math.abs(sq.step), 205, 224);
    } else {
      const ic = i === 0 ? '🏁' : i === END ? '🏆' : sq ? ICON[sq.t] || '' : '';
      if (ic) { g.font = '120px ' + EMOJI_FONT; g.fillText(ic, 128, 150); }
      if (sq && sq.to !== undefined) { g.font = 'bold 42px system-ui'; g.fillText('→' + sq.to, 200, 226); }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  };
  const sideMat = new THREE.MeshStandardMaterial({ color: '#d9c48d', roughness: 0.8 });
  R.tileMesh = {};
  TILES.forEach((t) => {
    if (t.i === PRISON) { // het brede vakje krijgt een effen bovenkant; het nummer staat op een bordje
      const m = new THREE.Mesh(new THREE.BoxGeometry(t.w * 0.95, 0.32, 1.3), [sideMat, sideMat, new THREE.MeshStandardMaterial({ color: COL.prison }), sideMat, sideMat, sideMat]);
      placeTile(m, t); return;
    }
    const m = new THREE.Mesh(new THREE.BoxGeometry(t.w * 0.9, 0.32, 1.3), [sideMat, sideMat, new THREE.MeshStandardMaterial({ map: tex(t.i), roughness: 0.7 }), sideMat, sideMat, sideMat]);
    placeTile(m, t);
  });
  function placeTile(m, t) {
    m.position.set(Math.cos(t.ang) * t.r, t.y + 0.16, -Math.sin(t.ang) * t.r);
    m.rotation.y = t.ang + Math.PI / 2; // +x = looprichting (tegen de klok in), +z = naar buiten
    m.castShadow = true; m.receiveShadow = true; scene.add(m); R.tileMesh[t.i] = m;
  }
  // markering onder het vakje van wie aan de beurt is
  R.marker = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 10, 40), new THREE.MeshStandardMaterial({ color: '#ffc93c', emissive: '#ffc93c', emissiveIntensity: 0.6 }));
  R.marker.rotation.x = Math.PI / 2; R.marker.visible = false; scene.add(R.marker);
  buildTramps(cfg); buildSlides(cfg); buildJail(cfg);
  // dobbelstenen
  const FACE_VALUES = [1, 6, 2, 5, 3, 4];
  const faceMat = (v) => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#1a1a2e';
    const P = { 1: [[64, 64]], 2: [[34, 34], [94, 94]], 3: [[34, 34], [64, 64], [94, 94]], 4: [[34, 34], [94, 34], [34, 94], [94, 94]], 5: [[34, 34], [94, 34], [64, 64], [34, 94], [94, 94]], 6: [[34, 30], [94, 30], [34, 64], [94, 64], [34, 98], [94, 98]] }[v];
    for (const [x, y] of P) { g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 });
  };
  const mats = FACE_VALUES.map(faceMat);
  R.dice = [0, 1].map(() => { const d = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), mats); d.castShadow = true; d.visible = false; scene.add(d); return d; });
  R.FACE_VALUES = FACE_VALUES;
  R.FACE_NORMAL = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
}
const tilePos = (i) => { const t = R.TILES[i]; return new THREE.Vector3(Math.cos(t.ang) * t.r, t.y + 0.32, -Math.sin(t.ang) * t.r); };
function frame(i) { const t = R.TILES[i]; return { tan: new THREE.Vector3(-Math.sin(t.ang), 0, -Math.cos(t.ang)), out: new THREE.Vector3(Math.cos(t.ang), 0, -Math.sin(t.ang)) }; }

function buildTramps(cfg) {
  R.tramps = {};
  for (const [k, sq] of Object.entries(cfg.squares)) {
    if (sq.t !== 'tramp') continue;
    const i = Number(k), p = tilePos(i), grp = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 10, 40), new THREE.MeshStandardMaterial({ color: '#2f7de1', roughness: 0.5 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.32; grp.add(ring);
    const mat = new THREE.Mesh(new THREE.CircleGeometry(0.58, 40), new THREE.MeshStandardMaterial({ color: '#1a1a2e', roughness: 0.9, side: THREE.DoubleSide }));
    mat.rotation.x = -Math.PI / 2; mat.position.y = 0.3; grp.add(mat);
    for (let n = 0; n < 6; n++) {
      const a = (n / 6) * Math.PI * 2, leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 6), new THREE.MeshStandardMaterial({ color: '#cfd6e6' }));
      leg.position.set(Math.cos(a) * 0.6, 0.15, Math.sin(a) * 0.6); grp.add(leg);
    }
    grp.position.copy(p); grp.traverse((o) => { o.castShadow = true; }); R.scene.add(grp);
    R.tramps[i] = { mat };
  }
}
function buildSlides(cfg) {
  R.slides = {};
  const LANE = (li) => LEVELS[li].r + 0.75 + 0.38;
  for (const [k, sq] of Object.entries(cfg.squares)) {
    if (sq.t !== 'slide') continue;
    const from = Number(k), to = sq.to, A = R.TILES[from], B = R.TILES[to], a = A.level, b = B.level;
    let sweep = 0;
    for (let i = from; i > to; i--) { let d = R.TILES[i].ang - R.TILES[i - 1].ang; if (d < 0) d += Math.PI * 2; sweep += d; }
    const keys = [[0, A.r, topY(a) + 0.5], [0.05, LANE(a), topY(a) + 0.45]];
    const lanes = Math.max(1, a - b), span = 0.9 / lanes;
    for (let j = a - 1, n = 0; j >= b; j--, n++) {
      const s0 = 0.05 + n * span, s1 = s0 + span;
      keys.push([s0 + span * 0.1, LANE(j + 1), topY(j + 1) - 0.1]);
      keys.push([s1 - span * 0.12, LANE(j + 1), topY(j) + 0.62]);
      if (j > b) keys.push([s1, LANE(j), topY(j) + 0.62]);
    }
    keys.push([1, B.r, topY(b) + 0.5]);
    const at = (s) => { let q = 0; while (q < keys.length - 2 && keys[q + 1][0] < s) q++; const [s0, r0, h0] = keys[q], [s1, r1, h1] = keys[q + 1]; const f = s1 > s0 ? (s - s0) / (s1 - s0) : 0; return [r0 + (r1 - r0) * f, h0 + (h1 - h0) * f]; };
    const pts = [];
    for (let q = 0; q <= 120; q++) { const sv = q / 120, [r, h] = at(sv), ang = A.ang - sweep * sv; pts.push(new THREE.Vector3(Math.cos(ang) * r, h, -Math.sin(ang) * r)); }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 300, 0.22, 12, false), new THREE.MeshStandardMaterial({ color: '#ff6fd8', roughness: 0.3, metalness: 0.15 }));
    tube.castShadow = true; R.scene.add(tube);
    R.slides[from] = { curve };
  }
}
function buildJail(cfg) {
  const PRISON = cfg.prison, c = tilePos(PRISON), { tan, out } = frame(PRISON), w = R.TILES[PRISON].w;
  const grp = new THREE.Group(); R.scene.add(grp);
  const yaw = Math.atan2(-tan.z, tan.x);
  const at = (dx, dz, dy) => c.clone().add(tan.clone().multiplyScalar(dx)).add(out.clone().multiplyScalar(dz)).add(new THREE.Vector3(0, dy || 0, 0));
  const put = (mesh, dx, dz, dy) => { mesh.position.copy(at(dx, dz, dy)); mesh.rotation.y = yaw; mesh.castShadow = true; mesh.receiveShadow = true; grp.add(mesh); return mesh; };
  put(new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.25, 0.9), new THREE.MeshStandardMaterial({ color: '#e8e4da', roughness: 0.8 })), w * 0.22, -0.42, 0.62);
  const roof = put(new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.6, 4), new THREE.MeshStandardMaterial({ color: '#1e4fa8' })), w * 0.22, -0.42, 1.55);
  roof.rotation.y = yaw + Math.PI / 4; roof.scale.set(1, 1, 0.62);
  put(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.7, 0.04), new THREE.MeshStandardMaterial({ color: '#3a2a1a' })), w * 0.22, 0.04, 0.35);
  const sign = (txt, wdt, bg) => {
    const sc = document.createElement('canvas'); sc.width = 256; sc.height = 64; const sg = sc.getContext('2d');
    sg.fillStyle = bg; sg.fillRect(0, 0, 256, 64); sg.fillStyle = '#fff'; sg.font = 'bold 40px system-ui'; sg.textAlign = 'center'; sg.textBaseline = 'middle'; sg.fillText(txt, 128, 34);
    const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(wdt, wdt / 4), new THREE.MeshBasicMaterial({ map: st }));
  };
  put(sign('POLITIE', 0.9, '#1e4fa8'), w * 0.22, 0.04, 1.05);
  put(sign(String(PRISON), 0.5, '#4a3a1e'), w * 0.22 + 0.55, 0.66, 0.2).rotation.x = 0;
  const siren = put(new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), new THREE.MeshStandardMaterial({ color: '#3d8bff', emissive: '#3d8bff', emissiveIntensity: 0.5 })), w * 0.22, -0.42, 1.9);
  const steel = new THREE.MeshStandardMaterial({ color: '#7a7f8e', metalness: 0.6, roughness: 0.35 });
  const cellX = -w * 0.24, cellZ = -0.1;
  put(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 1.1), steel), cellX, cellZ, 1.12);
  for (const [dx, dz] of [[-0.72, -0.52], [0.72, -0.52], [-0.72, 0.52], [0.72, 0.52]]) put(new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.08), steel), cellX + dx, cellZ + dz, 0.56);
  const bar = (len) => new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 6), steel);
  for (let k = -3; k <= 3; k++) put(bar(1.05), cellX + k * 0.2, cellZ - 0.52, 0.56);
  for (const side of [-0.72, 0.72]) for (let k = -2; k <= 2; k++) put(bar(1.05), cellX + side, cellZ + k * 0.2, 0.56);
  const door = new THREE.Group(); grp.add(door);
  for (let k = -3; k <= 3; k++) { const b = bar(1.05); b.position.set(k * 0.2, 0, 0); door.add(b); }
  door.position.copy(at(cellX, cellZ + 0.52, 0.56)); door.rotation.y = yaw;
  const cop = new THREE.Group(); R.scene.add(cop);
  const blue = new THREE.MeshStandardMaterial({ color: '#1b2f6b', roughness: 0.6 }), skin = new THREE.MeshStandardMaterial({ color: '#f1c7a0' });
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.14), blue), legR = legL.clone();
  legL.position.set(-0.08, 0.21, 0); legR.position.set(0.08, 0.21, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.48, 0.22), blue); torso.position.y = 0.66;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), skin); head.position.y = 1.02;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.1, 16), blue); cap.position.y = 1.15;
  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.12), new THREE.MeshStandardMaterial({ color: '#111' })); brim.position.set(0, 1.11, 0.14);
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.4, 0.1), blue), armR = armL.clone();
  armL.position.set(-0.23, 0.68, 0); armR.position.set(0.23, 0.68, 0);
  [legL, legR, torso, head, cap, brim, armL, armR].forEach((m) => { m.castShadow = true; cop.add(m); });
  cop.scale.setScalar(1.15);
  const home = at(w * 0.22, 0.02, 0);
  cop.position.copy(home); cop.visible = false;
  R.jail = { cellCenter: at(cellX, cellZ, 0), cellDoor: at(cellX, cellZ + 0.85, 0), doorFront: at(w * 0.22, 0.4, 0), home, door, doorY: door.position.y, cop, legL, legR, armL, armR, siren, tan, out };
}

/* ---------- pionnen ---------- */
const pawnShape = () => new THREE.LatheGeometry([
  new THREE.Vector2(0, 0), new THREE.Vector2(0.36, 0), new THREE.Vector2(0.36, 0.1), new THREE.Vector2(0.24, 0.18), new THREE.Vector2(0.17, 0.55),
  new THREE.Vector2(0.24, 0.66), new THREE.Vector2(0.12, 0.72), new THREE.Vector2(0, 0.72)], 32);
function labelSprite(fig, name, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 200;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(13,16,48,.9)'; g.strokeStyle = color; g.lineWidth = 12;
  g.beginPath(); if (g.roundRect) g.roundRect(8, 30, 496, 140, 70); else g.rect(8, 30, 496, 140); g.fill(); g.stroke();
  g.font = '96px ' + EMOJI_FONT; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(fig, 36, 104);
  g.fillStyle = '#fff'; g.font = 'bold 76px system-ui,sans-serif';
  let nm = name; while (g.measureText(nm).width > 320 && nm.length > 3) nm = nm.slice(0, -1);
  if (nm !== name) nm = nm.slice(0, -1) + '…';
  g.fillText(nm, 156, 106);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false })); s.scale.set(2.3, 0.9, 1); s.renderOrder = 10; return s;
}
function makePawn(pl) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: pl.color, roughness: 0.35, metalness: 0.1 });
  const body = new THREE.Mesh(pawnShape(), mat); body.castShadow = true; grp.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), mat); head.position.y = 0.85; head.castShadow = true; grp.add(head);
  const label = labelSprite(pl.fig, pl.name, pl.color); label.position.y = 1.75; grp.add(label);
  R.scene.add(grp);
  return { pid: pl.pid, grp, label, key: pl.fig + pl.name + pl.color };
}
function syncPawns(players) {
  const keep = new Set(players.map((p) => p.pid));
  for (const [pid, pw] of Object.entries(R.pawns)) if (!keep.has(pid)) { R.scene.remove(pw.grp); delete R.pawns[pid]; }
  for (const pl of players) {
    const ex = R.pawns[pl.pid];
    if (ex && ex.key === pl.fig + pl.name + pl.color) continue;
    if (ex) R.scene.remove(ex.grp);
    R.pawns[pl.pid] = makePawn(pl);
  }
}
function slotOffset(pid, posMap) {
  const at = posMap[pid];
  const same = Object.keys(R.pawns).filter((q) => posMap[q] === at && !(at === R.cfg.prison && R.arrested.has(q))), k = same.indexOf(pid), m = same.length;
  if (m <= 1 || k < 0) return new THREE.Vector3();
  const a = (k / m) * Math.PI * 2, rr = m > 6 ? 0.62 : m > 3 ? 0.5 : 0.4;
  return new THREE.Vector3(Math.cos(a) * rr, 0, Math.sin(a) * rr);
}
function restPos(pid, posMap) {
  const at = posMap[pid];
  if (at === R.cfg.prison && R.arrested.has(pid)) {
    const inCell = Object.keys(R.pawns).filter((q) => posMap[q] === at && R.arrested.has(q)), k = inCell.indexOf(pid), J = R.jail;
    return J.cellCenter.clone().add(J.tan.clone().multiplyScalar(((k % 3) - 1) * 0.42)).add(J.out.clone().multiplyScalar((Math.floor(k / 3) - 0.5) * 0.4));
  }
  return tilePos(at).add(slotOffset(pid, posMap));
}
function placeAll(posMap, except) {
  R.lastPos = Object.assign({}, posMap);
  for (const pid of Object.keys(R.pawns)) if (pid !== except && posMap[pid] !== undefined) R.pawns[pid].grp.position.copy(restPos(pid, posMap));
}

/* ---------- melding (via host: groot bovenaan het scherm) ---------- */
function cap(text, good) { return B3.api && B3.api.caption ? B3.api.caption(text, good) : null; }
async function uncap(c) { if (c && B3.api && B3.api.hide) await B3.api.hide(c); }
function snd(k) { try { if (B3.api && B3.api.sound && B3.api.sound[k]) B3.api.sound[k](); } catch (e) { /* */ } }
// tween als promise; loopt de animatie vast (traag toestel, verborgen tab), dan springt ze na een tijd naar het einde
function tween(obj, vars) {
  return new Promise((r) => {
    let done = false;
    const fin = () => { if (!done) { done = true; r(); } };
    const tw = G.to(obj, Object.assign({}, vars, { onComplete: fin }));
    setTimeout(() => { if (!done) { tw.progress(1); tw.kill(); fin(); } }, ((vars.duration || 0) + (vars.delay || 0)) * 1000 + 1500);
  });
}

/* ---------- bewegingen ---------- */
// punt op een boog rond de toren: hoek en straal schuiven mee, hoogte = parabool met top 'lift' boven het hoogste punt
function arcAt(a, b, t, lift, dir) {
  const angA = Math.atan2(-a.z, a.x), angB = Math.atan2(-b.z, b.x);
  let d = angB - angA;
  if (dir > 0) { while (d < 0) d += Math.PI * 2; } else { while (d > 0) d -= Math.PI * 2; }
  const ra = Math.hypot(a.x, a.z), rb = Math.hypot(b.x, b.z);
  const ang = angA + d * t, r = ra + (rb - ra) * t + Math.sin(t * Math.PI) * 1.2;
  const peak = Math.max(a.y, b.y) + lift;
  const y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * peak + t * t * b.y;
  return new THREE.Vector3(Math.cos(ang) * r, y, -Math.sin(ang) * r);
}
async function hop(pid, from3, to3, dur, height) {
  const pw = R.pawns[pid]; if (!pw) return;
  const st = { t: 0 };
  await tween(st, { t: 1, duration: dur, ease: 'power1.inOut', onUpdate: () => { const q = from3.clone().lerp(to3, st.t); q.y += Math.sin(st.t * Math.PI) * (height || 0.9); pw.grp.position.copy(q); } });
  pw.grp.position.copy(to3);
}
async function walk(pid, from, to, stepMs) {
  const pw = R.pawns[pid]; if (!pw) return;
  const pos = Object.assign({}, R.lastPos || {}); const dir = to >= from ? 1 : -1;
  R.focus = pid;
  if (from === R.cfg.prison) R.arrested.delete(pid);
  for (let i = from + dir; dir > 0 ? i <= to : i >= to; i += dir) {
    pos[pid] = i;
    await hop(pid, pw.grp.position.clone(), restPos(pid, pos), (stepMs || 260) / 1000 * 1.05);
    snd('urgent');
  }
  placeAll(pos);
}
async function rollDice(pid, vals) {
  const pw = R.pawns[pid];
  R.focus = null; R.focusPoint = null;
  await wait(200);
  const up = new THREE.Vector3(0, 1, 0);
  const camDir = new THREE.Vector3(R.camPos.x, 0, R.camPos.z).normalize();
  const side = new THREE.Vector3(-camDir.z, 0, camDir.x);
  const runs = vals.map((v, k) => {
    const d = R.dice[k];
    const qFace = new THREE.Quaternion().setFromUnitVectors(R.FACE_NORMAL[R.FACE_VALUES.indexOf(v)], up);
    const qFinal = new THREE.Quaternion().setFromAxisAngle(up, Math.random() * Math.PI * 2).multiply(qFace);
    const end = camDir.clone().multiplyScalar(13.5).add(side.clone().multiplyScalar(vals.length > 1 ? (k ? 1.1 : -1.1) : 0)).add(new THREE.Vector3(0, 0.65, 0));
    const start = end.clone().add(side.clone().multiplyScalar(9 + k)).add(camDir.clone().multiplyScalar(3)).add(new THREE.Vector3(0, 4, 0));
    const axis = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
    d.visible = true; d.scale.set(1, 1, 1);
    const st = { t: 0 }, spin = Math.PI * 2 * (4 + k);
    return tween(st, { t: 1, duration: 1.8 + k * 0.15, ease: 'power2.out', onUpdate: () => {
      const t = st.t, p = start.clone().lerp(end, t);
      p.y = 0.65 + Math.abs(Math.sin(t * Math.PI * 3.2)) * 3.2 * (1 - t) * (1 - t);
      d.position.copy(p);
      d.quaternion.copy(qFinal).multiply(new THREE.Quaternion().setFromAxisAngle(axis, spin * (1 - t) * (1 - t)));
    } }).then(() => { d.position.copy(end); d.quaternion.copy(qFinal); });
  });
  const ticker = setInterval(() => snd('tick'), 140);
  await Promise.all(runs);
  clearInterval(ticker);
  snd('go');
  const c = cap('🎲 ' + (vals.length > 1 ? vals.join(' + ') + ' = ' + vals.reduce((a, x) => a + x, 0) : vals[0]), true);
  await wait(1200);
  await uncap(c);
  if (pw) R.focus = pid;
  await Promise.all(vals.map((v, k) => tween(R.dice[k].scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.3 })));
  R.dice.forEach((d) => { d.visible = false; d.scale.set(1, 1, 1); });
}
// testhulp: welk getal ligt boven op dobbelsteen k?
B3._topFace = (k) => { let best = -2, v = 0; R.FACE_NORMAL.forEach((n, i) => { const d = n.clone().applyQuaternion(R.dice[k || 0].quaternion).y; if (d > best) { best = d; v = R.FACE_VALUES[i]; } }); return v; };

/* ---------- effecten ---------- */
async function stepFx(pid, from, to, text, good) {
  R.focus = pid;
  const c = cap(text, good); snd(good ? 'go' : 'end');
  await wait(900);
  await walk(pid, from, to, 480);
  await wait(400); await uncap(c);
}
async function trampFx(pid, from, to, text) {
  const pw = R.pawns[pid], T = R.tramps[from]; if (!pw) return;
  const c = cap(text, true);
  R.focus = pid;
  const base = tilePos(from);
  for (const hgt of [0.9, 1.5]) {
    const st = { t: 0 };
    await tween(st, { t: 1, duration: 0.42, ease: 'none', onUpdate: () => {
      pw.grp.position.set(base.x, base.y + Math.sin(st.t * Math.PI) * hgt, base.z);
      if (T) T.mat.position.y = 0.3 - (st.t < 0.12 || st.t > 0.88 ? 0.12 : 0);
    } });
    snd('tick');
  }
  const a = base.clone(), pos = Object.assign({}, R.lastPos); pos[pid] = to; const b = restPos(pid, pos);
  R.far = true;
  snd('go');
  const st = { t: 0 };
  await tween(st, { t: 1, duration: 1.8, ease: 'power1.inOut', onUpdate: () => {
    pw.grp.position.copy(arcAt(a, b, st.t, 4, 1)); pw.grp.rotation.x = st.t * Math.PI * 2;
  } });
  pw.grp.rotation.x = 0; R.far = false; R.focus = pid;
  placeAll(pos); snd('urgent');
  await wait(500); await uncap(c);
}
async function slideFx(pid, from, to, text) {
  const pw = R.pawns[pid], S = R.slides[from]; if (!pw || !S) return;
  const c = cap(text, false); snd('end');
  R.focus = pid; R.far = true;
  await wait(400);
  const st = { t: 0 };
  await tween(st, { t: 1, duration: 3.2, ease: 'power1.in', onUpdate: () => {
    pw.grp.position.copy(S.curve.getPointAt(Math.min(1, st.t))).add(new THREE.Vector3(0, 0.05, 0)); pw.grp.rotation.y = st.t * Math.PI * 4;
  } });
  pw.grp.rotation.y = 0; R.far = false;
  const pos = Object.assign({}, R.lastPos); pos[pid] = to; placeAll(pos);
  await wait(500); await uncap(c);
}
function faceTo(obj, target) { const d = target.clone().sub(obj.position); obj.rotation.y = Math.atan2(d.x, d.z); }
async function copWalk(to, carry, dur) {
  const J = R.jail, a = J.cop.position.clone(), st = { t: 0 };
  faceTo(J.cop, to);
  await tween(st, { t: 1, duration: dur || 0.9, ease: 'none', onUpdate: () => {
    J.cop.position.copy(a.clone().lerp(to, st.t));
    const sw = Math.sin(st.t * Math.PI * 6) * 0.6;
    J.legL.rotation.x = sw; J.legR.rotation.x = -sw;
    if (!carry) { J.armL.rotation.x = -sw; J.armR.rotation.x = sw; }
    if (carry) carry.grp.position.copy(J.cop.position.clone().add(new THREE.Vector3(0, 0.55, 0)).add(to.clone().sub(a).normalize().multiplyScalar(0.32)));
  } });
  J.legL.rotation.x = J.legR.rotation.x = 0;
}
async function prisonFx(pid, at, text) {
  const pw = R.pawns[pid], J = R.jail; if (!pw) return;
  R.focus = null; R.focusPoint = R.TILES ? tilePos(at).add(new THREE.Vector3(0, 0.4, 0)) : null;
  const c = cap(text, false); snd('end');
  let blink = true; const siren = setInterval(() => { const col = blink ? '#ff3b3b' : '#3d8bff'; J.siren.material.color.set(col); J.siren.material.emissive.set(col); blink = !blink; }, 220);
  try {
    J.cop.position.copy(J.home); J.cop.visible = true;
    await copWalk(J.doorFront, null, 0.6);
    const pawnAt = pw.grp.position.clone().add(J.out.clone().multiplyScalar(0.35));
    await copWalk(new THREE.Vector3(pawnAt.x, J.home.y, pawnAt.z), null, 0.7);
    J.armL.rotation.x = J.armR.rotation.x = -1.3;
    await tween(pw.grp.position, { y: pw.grp.position.y + 0.25, duration: 0.25 });
    await tween(J.door.position, { y: J.doorY + 1.1, duration: 0.4 });
    await copWalk(J.cellDoor, pw, 1.0);
    R.arrested.add(pid);
    const pos = Object.assign({}, R.lastPos); pos[pid] = at;
    const target = restPos(pid, pos), from = pw.grp.position.clone(), st = { t: 0 };
    await tween(st, { t: 1, duration: 0.45, onUpdate: () => { const q = from.clone().lerp(target, st.t); q.y += Math.sin(st.t * Math.PI) * 0.3; pw.grp.position.copy(q); } });
    placeAll(pos);
    J.armL.rotation.x = J.armR.rotation.x = 0;
    await tween(J.door.position, { y: J.doorY, duration: 0.22, ease: 'power3.in' });
    snd('end');
    await wait(700);
    await copWalk(J.doorFront, null, 0.8);
    await copWalk(J.home, null, 0.4);
  } finally {
    J.cop.visible = false; J.door.position.y = J.doorY;
    clearInterval(siren); J.siren.material.color.set('#3d8bff'); J.siren.material.emissive.set('#3d8bff');
    R.focusPoint = null;
  }
  await wait(300); await uncap(c);
}
function emojiSprite(ch, size) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.font = '200px ' + EMOJI_FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 128, 140);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(size, size, 1); s.renderOrder = 12; R.scene.add(s); return s;
}
async function innFx(pid, at, text) {
  const pw = R.pawns[pid]; if (!pw) return;
  R.focus = pid;
  const c = cap(text, false); snd('end');
  const p = pw.grp.position.clone();
  const mug = emojiSprite('🍺', 0.1); mug.position.copy(p).add(new THREE.Vector3(0, 1.4, 0));
  await tween(mug.scale, { x: 1.8, y: 1.8, duration: 0.5, ease: 'back.out(2)' });
  const zs = [0, 1, 2].map(() => { const z = emojiSprite('💤', 0.6); z.position.copy(p).add(new THREE.Vector3(0.4, 1.0, 0)); z.material.opacity = 0; return z; });
  zs.forEach((z, k) => { G.to(z.position, { y: p.y + 2.6 + k * 0.3, x: p.x + 0.8 + k * 0.25, duration: 1.6, delay: k * 0.35, repeat: 1 }); G.to(z.material, { opacity: 1, duration: 0.4, delay: k * 0.35, yoyo: true, repeat: 3 }); });
  G.to(pw.grp.rotation, { z: 0.35, duration: 0.6, yoyo: true, repeat: 3 });
  await wait(2500);
  pw.grp.rotation.z = 0;
  [mug, ...zs].forEach((s) => R.scene.remove(s));
  await uncap(c);
}
async function mazeFx(pid, from, to, text) {
  const pw = R.pawns[pid]; if (!pw) return;
  R.focus = pid;
  const c = cap(text, false); snd('end');
  const p = tilePos(from);
  const vortex = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.12, 12, 48), new THREE.MeshStandardMaterial({ color: '#7a5cff', emissive: '#4a2cff', emissiveIntensity: 0.6, transparent: true, opacity: 0.9 }));
  vortex.rotation.x = Math.PI / 2; vortex.position.copy(p).add(new THREE.Vector3(0, 0.1, 0)); R.scene.add(vortex);
  const v2 = vortex.clone(); v2.scale.setScalar(0.6); v2.position.y += 0.35; R.scene.add(v2);
  const spin = G.to([vortex.rotation, v2.rotation], { z: Math.PI * 10, duration: 3.5, ease: 'none' });
  const st = { t: 0 }, a = pw.grp.position.clone();
  await tween(st, { t: 1, duration: 1.4, ease: 'power1.in', onUpdate: () => {
    const ang = st.t * Math.PI * 6, rr = 0.45 * (1 - st.t);
    pw.grp.position.set(a.x + Math.cos(ang) * rr, a.y + st.t * 1.6, a.z + Math.sin(ang) * rr); pw.grp.rotation.y = st.t * Math.PI * 8;
  } });
  const pos = Object.assign({}, R.lastPos); pos[pid] = to; const b = restPos(pid, pos), s0 = pw.grp.position.clone();
  R.far = true;
  snd('urgent');
  const st2 = { t: 0 };
  await tween(st2, { t: 1, duration: 1.6, ease: 'power1.inOut', onUpdate: () => {
    pw.grp.position.copy(arcAt(s0, b, st2.t, 3, -1)); pw.grp.rotation.y = st2.t * Math.PI * 6;
  } });
  spin.kill(); R.scene.remove(vortex); R.scene.remove(v2);
  pw.grp.rotation.y = 0; R.far = false; R.focus = pid; placeAll(pos);
  await wait(400); await uncap(c);
}
async function deathFx(pid, from, to, text) {
  const pw = R.pawns[pid]; if (!pw) return;
  R.focus = pid;
  const c = cap(text, false); snd('end');
  const a = pw.grp.position.clone();
  const sk = emojiSprite('💀', 0.1); sk.position.copy(a).add(new THREE.Vector3(0, 1.9, 0));
  await tween(sk.scale, { x: 2.4, y: 2.4, duration: 0.6, ease: 'back.out(2)' });
  const st = { t: 0 };
  await tween(st, { t: 1, duration: 0.9, ease: 'none', onUpdate: () => { pw.grp.position.set(a.x + Math.sin(st.t * 60) * 0.08, a.y, a.z + Math.cos(st.t * 55) * 0.08); } });
  const pos = Object.assign({}, R.lastPos); pos[pid] = to; const b = restPos(pid, pos);
  R.far = true;
  snd('end');
  const st2 = { t: 0 };
  await tween(st2, { t: 1, duration: 2.2, ease: 'power1.inOut', onUpdate: () => {
    pw.grp.position.copy(arcAt(a, b, st2.t, 3, -1)); pw.grp.rotation.z = st2.t * Math.PI * 4;
  } });
  R.scene.remove(sk); pw.grp.rotation.z = 0; R.far = false; R.focus = pid; placeAll(pos);
  await wait(400); await uncap(c);
}
async function againFx(pid, at, text) {
  const pw = R.pawns[pid]; if (!pw) return;
  R.focus = pid;
  const c = cap(text, true); snd('go');
  const d = R.dice[0]; const p = pw.grp.position.clone().add(new THREE.Vector3(0, 2.2, 0));
  d.visible = true; d.scale.set(0.01, 0.01, 0.01); d.position.copy(p);
  await tween(d.scale, { x: 1, y: 1, z: 1, duration: 0.4, ease: 'back.out(2)' });
  await tween(d.rotation, { x: d.rotation.x + Math.PI * 4, y: d.rotation.y + Math.PI * 3, duration: 1.2, ease: 'power2.out' });
  await tween(d.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.3 });
  d.visible = false; d.scale.set(1, 1, 1);
  await uncap(c);
}
async function bumpFx(pusher, pushed, at, back, text) {
  const pw = R.pawns[pushed]; if (!pw) return;
  R.focus = pushed;
  const c = cap(text, false); snd('end');
  await wait(500);
  R.arrested.delete(pushed);
  const pos = Object.assign({}, R.lastPos); pos[pushed] = back;
  const to = restPos(pushed, pos), from = pw.grp.position.clone(), st = { t: 0 };
  await tween(st, { t: 1, duration: 0.9, ease: 'power2.out', onUpdate: () => {
    const q = from.clone().lerp(to, st.t); q.y += Math.sin(st.t * Math.PI) * 1.4; pw.grp.position.copy(q); pw.grp.rotation.x = -st.t * Math.PI * 2;
  } });
  pw.grp.rotation.x = 0; placeAll(pos); snd('urgent');
  await wait(500); await uncap(c);
}
async function winFx(pid, text) {
  const pw = R.pawns[pid];
  R.focus = pid;
  const c = cap(text, true); snd('go');
  const p = pw ? pw.grp.position.clone() : tilePos(R.cfg.end);
  const cup = emojiSprite('🏆', 0.1); cup.position.copy(p).add(new THREE.Vector3(0, 2.4, 0));
  G.to(cup.scale, { x: 2.8, y: 2.8, duration: 0.8, ease: 'back.out(2)' });
  const cols = ['#ff5d6c', '#3d8bff', '#2ecc71', '#ffc93c', '#b06bff', '#ff6fd8'];
  const bits = [];
  for (let k = 0; k < 80; k++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.18), new THREE.MeshBasicMaterial({ color: cols[k % cols.length] }));
    m.position.copy(p).add(new THREE.Vector3(0, 1.5, 0)); R.scene.add(m); bits.push(m);
    const dir = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 5);
    G.to(m.position, { x: m.position.x + dir.x, z: m.position.z + dir.z, duration: 2.6, ease: 'power1.out' });
    G.to(m.position, { y: m.position.y + 3 + Math.random() * 2, duration: 0.8, ease: 'power2.out', yoyo: true, repeat: 1 });
    G.to(m.rotation, { x: Math.random() * 12, y: Math.random() * 12, duration: 2.6 });
  }
  if (pw) G.to(pw.grp.position, { y: pw.grp.position.y + 0.8, duration: 0.35, yoyo: true, repeat: 5 });
  await wait(3200);
  bits.forEach((m) => R.scene.remove(m)); R.scene.remove(cup);
  await uncap(c);
}

/* ---------- wat host.js aanroept ---------- */
Object.assign(B3, {
  // het canvas hangt in de container van het bordscherm (blijft bestaan tussen schermen)
  mount(container, cfg) {
    if (!this.ready) throw new Error('3D niet klaar');
    if (!R || R.gameId !== cfg.gameId) {
      if (R) { R.renderer.dispose(); R.canvas.remove(); }
      build(cfg); R.gameId = cfg.gameId;
    }
    container.appendChild(R.canvas);
    R.w = 0; resizeIfNeeded();
    syncPawns(cfg.players);
    // wie al op 52 stond bij een nieuwe render, zit in de cel
    for (const pl of cfg.players) if (cfg.pos[pl.pid] === cfg.prison && !R.arrested.has(pl.pid) && cfg.jailed && cfg.jailed.includes(pl.pid)) R.arrested.add(pl.pid);
    placeAll(cfg.pos);
  },
  place(posMap) { if (R) placeAll(posMap); },
  setTurn(pid) {
    if (!R) return;
    R.focus = pid || null; R.focusPoint = null; R.far = false;
    if (pid && R.pawns[pid]) { R.marker.visible = true; R.marker.position.copy(tilePos(R.lastPos[pid] || 0)).add(new THREE.Vector3(0, 0.02, 0)); } else R.marker.visible = false;
  },
  walk, // (pid, from, to, stepMs)
  fx: { dice: rollDice, step: stepFx, tramp: trampFx, slide: slideFx, prison: prisonFx, inn: innFx, maze: mazeFx, death: deathFx, again: againFx, bump: bumpFx, win: winFx },
  _R: () => R,
});
