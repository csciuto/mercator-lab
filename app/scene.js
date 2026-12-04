// ---------------- three.js scene ----------------
const bench = $("live");   // the 3D view (the wall map sits beside it)
// Colors are used exactly as written (in the page's CSS and the map's canvases), with no conversion on the way in
// or out. That was the only behavior when this was written against three.js r128; newer versions convert by default.
THREE.ColorManagement.enabled = false;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setClearColor(new THREE.Color(COL.bg), 1);
bench.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(new THREE.Color(COL.bg), 6, 16);
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
const cam = { yaw: 0.55, pitch: 0.22, dist: 14 };
const baseUp = new THREE.Vector3(0, 1, 0);
const CAMCYL = 14;                                     // room for the cylinder
const CAM0 = { yaw: 0.55, pitch: 0.22, dist: CAMCYL };
Object.assign(cam, CAM0);
function placeCamera() {
  camera.position.set(cam.dist * Math.sin(cam.yaw) * Math.cos(cam.pitch), cam.dist * Math.sin(cam.pitch), cam.dist * Math.cos(cam.yaw) * Math.cos(cam.pitch));
  camera.up.copy(baseUp);
  camera.lookAt(0, 0, 0);
  scene.fog.near = cam.dist - 2; scene.fog.far = cam.dist + 6;
}
function setObjMatrix(obj, Rgeo) {
  const R = matToThree(Rgeo);
  obj.matrix.set(R[0][0], R[0][1], R[0][2], 0, R[1][0], R[1][1], R[1][2], 0, R[2][0], R[2][1], R[2][2], 0, 0, 0, 0, 1);
  obj.matrixWorldNeedsUpdate = true;
}
const lineMat = (color, opacity = 1) => new THREE.LineBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity, depthWrite: false, fog: true });
function tube(points, color, r = 0.012, closed = false, opacity = 1) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(64, points.length * 2), r, 6, closed),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity, depthWrite: false, fog: true }));
}
function label(text, color, scale = 0.5) {
  const c = document.createElement("canvas"), g0 = c.getContext("2d");
  const font = "600 34px IBM Plex Sans, system-ui, sans-serif";
  g0.font = font;
  c.width = Math.ceil(g0.measureText(text).width + 28); c.height = 64;
  const g = c.getContext("2d");
  g.font = font; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 8; g.strokeStyle = "rgba(12,19,23,.9)"; g.strokeText(text, c.width / 2, 32);
  g.fillStyle = color; g.fillText(text, c.width / 2, 32);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, depthTest: false }));
  s.scale.set(scale * c.width / 64, scale, 1);
  s.userData.base = [s.scale.x, s.scale.y];
  s.renderOrder = 7;
  return s;
}

// globe ----
const globe = new THREE.Group(); globe.matrixAutoUpdate = false; scene.add(globe);
// The land drawn on the globe. Painted once from the coarse shapes, and again, larger, if the finer set loads.
function paintGlobe(canvas, land, borders, w) {
  canvas.width = w; canvas.height = w / 2;
  const g = canvas.getContext("2d");
  g.fillStyle = "#2a5463"; g.fillRect(0, 0, w, w / 2);
  const path = d3.geoPath(d3.geoEquirectangular().scale(w / 2 / Math.PI).translate([w / 2, w / 4]), g);
  g.beginPath(); path(land); g.fillStyle = "#d9cfb4"; g.fill();
  g.beginPath(); path(borders); g.strokeStyle = "rgba(40,40,30,0.5)"; g.lineWidth = 1.2 * w / 2048; g.stroke();
}
const tex = (() => {
  const c = document.createElement("canvas");
  paintGlobe(c, LANDGEO, topojson.mesh(WORLD, WORLD.objects.countries, (a, b) => a !== b), 2048);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
})();
const globeMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
const globeMesh = (() => {
  const geo = new THREE.BufferGeometry(), pos = [], uv = [], idx = [], NL = 128, NP = 64;
  for (let i = 0; i <= NP; i++) for (let j = 0; j <= NL; j++) {
    const lat = -90 + 180 * i / NP, lon = -180 + 360 * j / NL;
    pos.push(...toThree(vec(lon, lat))); uv.push(j / NL, i / NP);
  }
  for (let i = 0; i < NP; i++) for (let j = 0; j < NL; j++) {
    const a = i * (NL + 1) + j, b = a + NL + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, globeMat); globe.add(m); return m;
})();
const globeLines = [];
let earthN = null;
(() => {
  const gl = new THREE.BufferGeometry(), arr = [];
  for (const line of SRC.grat) for (let i = 1; i < line.length; i++) arr.push(...toThree(line[i - 1]).map(x => x * 1.002), ...toThree(line[i]).map(x => x * 1.002));
  gl.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
  const grat = new THREE.LineSegments(gl, lineMat(COL.earth, 0.22)); globe.add(grat); globeLines.push(grat);
  const eq = tube(parallel(0).map(c => toThree(vec(...c)).map(x => x * 1.004)), COL.earth, 0.011, true); globe.add(eq); globeLines.push(eq);
  const pm = tube(meridian(0).map(c => toThree(vec(...c)).map(x => x * 1.004)), COL.earth, 0.011); globe.add(pm); globeLines.push(pm);
  const n = label("Earth N", COL.earth, 0.42); n.position.set(0, 1.25, 0); globe.add(n); globeLines.push(n); earthN = n;
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(COL.earth) }));
  dot.position.set(0, 1.0, 0); globe.add(dot); globeLines.push(dot);
})();

// cylinder (static parts ride along in the group) ----
const cyl = new THREE.Group(); cyl.matrixAutoUpdate = false; scene.add(cyl);
const cylSurface = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2 * MAXH, 72, 1, true),
  new THREE.MeshBasicMaterial({ color: new THREE.Color(COL.cyl), transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false, fog: false }));
cyl.add(cylSurface);
const cylStatics = [cylSurface];
(() => {
  const ring = []; for (let t = 0; t <= 360; t += 4) ring.push([Math.sin(rad(t)) * 1.004, 0, Math.cos(rad(t)) * 1.004]);
  const eq = tube(ring, COL.cyl, 0.013, true); cyl.add(eq); cylStatics.push(eq);
  const front = tube([[0, -MAXH, 1.004], [0, 0, 1.004], [0, MAXH, 1.004]], COL.cyl, 0.01); cyl.add(front); cylStatics.push(front);
  const axis = tube([[0, -MAXH - 0.6, 0], [0, 0, 0], [0, MAXH + 0.6, 0]], COL.cyl, 0.006, false, 0.7); cyl.add(axis); cylStatics.push(axis);
  const n = label("Map N", COL.cyl, 0.42); n.position.set(0, MAXH + 0.85, 0); cyl.add(n); cylStatics.push(n);
  const s = label("seam", COL.seam, 0.36); s.position.set(0, MAXH + 0.2, -1); cyl.add(s); cylStatics.push(s);
  const m = label("map center", COL.cyl, 0.36); m.position.set(0, MAXH + 0.2, 1); cyl.add(m); cylStatics.push(m);
})();

// filled map on the cylinder and the wall map: a Mercator picture of the map as it sits now, redrawn when it changes
const BORDERS = topojson.mesh(WORLD, WORLD.objects.countries, (a, b) => a !== b);
const mapMat = new THREE.MeshBasicMaterial({ map: panes.b.tex, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false });
const MAPN = [96, 32]; // grid of the sheet in θ and h

