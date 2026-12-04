// ---------------- detail ----------------
// Shapes come in two sizes. The coarse set (Natural Earth 110m, inlined in world.js) is what the page opens
// with and what the wall map uses until it is zoomed in 3× or more. Zoomed in on the 3D view its corners show, so the medium set (50m,
// world-50m.json, about 240 KB over the wire) is fetched the first time you zoom in and used while you stay
// close: the coastlines, the land on the globe and the map on the cylinder. It has twelve times the points
// and costs that much more per redraw, so zooming back out returns to the coarse set.
const DETAIL = {
  now: "lo", loading: false, failed: false,
  lo: { land: LANDGEO, borders: BORDERS, coast: SRC.coast },
  hi: null,
  NEAR: 9, FAR: 10.5,          // camera distance: finer inside NEAR, coarse again beyond FAR
};
function useDetail(which) {
  if (which === DETAIL.now || !DETAIL[which]) return;
  DETAIL.now = which;
  const d = DETAIL[which];
  SRC.coast = d.coast;
  tex.dispose(); paintGlobe(tex.image, d.land, d.borders, which === "hi" ? 4096 : 2048); tex.needsUpdate = true;
  for (const p of Object.values(panes)) { p.PBkey = ""; p.mapKey = ""; }
  dirty = true;
}
function checkDetail() {
  if (cam.dist > DETAIL.FAR) return useDetail("lo");
  if (cam.dist >= DETAIL.NEAR) return;
  if (DETAIL.hi) return useDetail("hi");
  loadHi();
}
function loadHi() {
  if (DETAIL.hi || DETAIL.loading || DETAIL.failed) return;
  DETAIL.loading = true;
  fetch("world-50m.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(w => {
    DETAIL.hi = {
      land: topojson.feature(w, w.objects.countries),
      borders: topojson.mesh(w, w.objects.countries, (a, b) => a !== b),
      coast: toVecs(topojson.mesh(w, w.objects.countries, (a, b) => a === b).coordinates),
    };
    DETAIL.loading = false; dirty = true; checkDetail();
  }).catch(() => { DETAIL.loading = false; DETAIL.failed = true; });     // offline or blocked: the coarse set stays
}
const mapGeo = (() => {
  const g = new THREE.BufferGeometry(), uv = [], idx = [], [NT, NH] = MAPN;
  for (let j = 0; j <= NH; j++) for (let i = 0; i <= NT; i++) uv.push(i / NT, j / NH);
  for (let j = 0; j < NH; j++) for (let i = 0; i < NT; i++) { const a = j * (NT + 1) + i, b = a + NT + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((NT + 1) * (NH + 1) * 3), 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
})();
const mapMesh = new THREE.Mesh(mapGeo, mapMat); mapMesh.frustumCulled = false; mapMesh.renderOrder = -1; scene.add(mapMesh);
function drawMap(force) {
  const base = M(), key = JSON.stringify(base);
  const p = cur;
  if (key === p.mapKey) return;
  const now = performance.now();
  if (!force && now - p.mapDrawn < 120) { clearTimeout(p.mapTimer); p.mapTimer = setTimeout(() => { withPane(p, () => drawMap(true)); dirty = true; }, 130); return; } // at most ~8 redraws a second while dragging
  p.mapKey = key; p.mapDrawn = now;
  const W = p.canvas.width, H = p.canvas.height, g = p.canvas.getContext("2d");
  const proj = R => d3.geoMercator().rotate(euler(R)).scale(W / (2 * Math.PI)).translate([W / 2, H / 2]).precision(0.5).clipExtent([[0, 0], [W, H]]);
  g.fillStyle = "#1f4552"; g.fillRect(0, 0, W, H);
  const path = d3.geoPath(proj(base), g);
  g.beginPath(); path(DETAIL[DETAIL.now].land); g.fillStyle = "#d9cfb4"; g.fill();
  g.beginPath(); path(DETAIL[DETAIL.now].borders); g.strokeStyle = "rgba(40,40,30,0.45)"; g.lineWidth = 0.8; g.stroke();
  p.tex.needsUpdate = true;
}
function placeMap(s) {
  const a = mapGeo.attributes.position.array, [NT, NH] = MAPN, u = ease(Math.max(0, Math.min(1, s - 1)));
  for (let j = 0, o = 0; j <= NH; j++) for (let i = 0; i <= NT; i++, o += 3) cylWorld(-Math.PI + 2 * Math.PI * i / NT, -MAXH + 2 * MAXH * j / NH, u, S.C, a, o);
  mapGeo.attributes.position.needsUpdate = true;
}


// dynamic line layers ----
function dynLines(color, opacity, max = 120000) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max * 6), 3));
  g.setDrawRange(0, 0);
  const l = new THREE.LineSegments(g, lineMat(color, opacity)); l.frustumCulled = false; scene.add(l);
  return l;
}
const L = {
  wire: dynLines(COL.cyl, 0.26, 20000), wireHi: dynLines(COL.cyl, 0.95, 4000), seam: dynLines(COL.seam, 0.9, 2000),
  coast: dynLines(COL.b, 0.9), grat: dynLines(COL.earth, 0.3, 30000), eq: dynLines(COL.earth, 1, 4000),
  tissot: dynLines(COL.a, 1, 12000),
};
// the circles on the globe itself ride with it
const tissotGlobe = (() => {
  const g = new THREE.BufferGeometry(), arr = [];
  for (const line of SRC.tissot) for (let i = 1; i < line.length; i++) arr.push(...toThree(line[i - 1]).map(x => x * 1.005), ...toThree(line[i]).map(x => x * 1.005));
  g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
  const l = new THREE.LineSegments(g, lineMat(COL.a, 1)); l.visible = false; globe.add(l); return l;
})();
// routes are drawn as tubes so they stay visible on the busy cylinder; rebuilt whenever the scene changes
const routeGroup = new THREE.Group(); scene.add(routeGroup);
const routeMat = c => new THREE.MeshBasicMaterial({ color: new THREE.Color(c), depthWrite: false, transparent: true });
const routeMats = [{ gc: routeMat(COL.gc), rh: routeMat(COL.rh) }, { gc: routeMat(COL.gc), rh: routeMat(COL.rh) }]; // on the globe, on the cylinder
// s 0: on the globe; 1: on the cylinder
function drawRoutes(s) {
  const mats = routeMats[s], RVs = routeVecs(), radius = 0.014 * Math.max(1, cam.dist / 8);
  for (const kind of ["gc", "rh"]) for (const line of RVs[kind]) {
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        const curve = new THREE.CatmullRomCurve3(run.map(p => new THREE.Vector3(...p)));
        const m = new THREE.Mesh(new THREE.TubeGeometry(curve, run.length * 2, radius, 6, false), mats[kind]);
        m.renderOrder = 4; m.frustumCulled = false; routeGroup.add(m);
      }
      run = [];
    };
    for (const v of line) {
      const w = placePoint(v, s);
      if (!w) { flush(); continue; }
      const last = run[run.length - 1];
      if (last && Math.hypot(w[0] - last[0], w[1] - last[1], w[2] - last[2]) > 0.6) flush(); // crossed the seam
      run.push(w);
    }
    flush();
  }
}
const ptsGeo = new THREE.BufferGeometry();
ptsGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(600 * 3), 3));
const pts = new THREE.Points(ptsGeo, new THREE.PointsMaterial({ color: new THREE.Color(COL.ink), size: 7, sizeAttenuation: false, depthTest: false, transparent: true }));
pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
const pts2Geo = new THREE.BufferGeometry();
pts2Geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(600 * 3), 3));
const pts2 = new THREE.Points(pts2Geo, new THREE.PointsMaterial({ color: new THREE.Color(COL.ink), size: 6, sizeAttenuation: false, depthTest: false, transparent: true }));
pts2.frustumCulled = false; pts2.renderOrder = 5; scene.add(pts2);
function writeLines(obj, arr, n) {
  const a = obj.geometry.attributes.position;
  a.array.set(arr.subarray(0, n * 3));
  a.needsUpdate = true;
  obj.geometry.setDrawRange(0, n);
}
const scratch = new Float32Array(120000 * 6);

