// Mercator Lab: on the left a globe inside a Mercator cylinder with the map projected onto it; on the right the
// wall map that cylinder makes, redrawn as either turns. Routes (great circle and rhumb line together) on all three.
const $ = id => document.getElementById(id);
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const COL = { earth: css("--earth"), cyl: css("--cyl"), seam: css("--seam"), b: css("--b"), a: css("--a"), bg: css("--bg"), gc: css("--gcl"), rh: css("--rhl"), ink: css("--ink") };

// ---------------- data ----------------
const COAST = topojson.mesh(WORLD, WORLD.objects.countries, (a, b) => a === b);
const LANDGEO = topojson.feature(WORLD, WORLD.objects.countries);

function densify(coords, maxDeg = 1.5) {
  const out = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i];
    const n = Math.max(1, Math.ceil(gcDist(a, b) / R_KM * 180 / Math.PI / maxDeg));
    for (let k = 1; k <= n; k++) out.push(k === n ? b : gcInterp(a, b, k / n));
  }
  return out;
}
const toVecs = lines => lines.map(l => densify(l).map(c => vec(c[0], c[1])));
function parallel(lat) { const o = []; for (let l = -180; l <= 180; l += 2) o.push([l, lat]); return o; }
function meridian(lon, a = -90, b = 90) { const o = []; for (let p = a; p <= b; p += 2) o.push([lon, p]); return o; }

const SRC = {
  coast: toVecs(COAST.coordinates),
  grat: toVecs([-60, -30, 30, 60].map(parallel).concat([-150, -120, -90, -60, -30, 30, 60, 90, 120, 150, 180].map(l => meridian(l)))),
  eq: toVecs([parallel(0), meridian(0)]),
};
// Distortion circles (Tissot's indicatrix): the same small circle, 4° across its radius, every 30° of longitude
// on five parallels. On the globe they are all alike; the map shows what Mercator does to each.
const TISSOT = { type: "MultiPolygon", coordinates: [-60, -30, 0, 30, 60].flatMap(lat => d3.range(-180, 180, 30).map(lon => d3.geoCircle().center([lon, lat]).radius(4).precision(4)().coordinates)) };
SRC.tissot = toVecs(TISSOT.coordinates.map(p => p[0]));
// ---------------- state ----------------
const S = {
  G: ident(),               // globe rotation, geo frame (each view's cylinder rotation is in panes)
  s: 1,                     // the projected map sits on the cylinder
  globeOpacity: 0.55, cylOpacity: 0.85,
  routes: [], from: null,   // from: {c, name} waiting for a To
  circles: false,           // distortion circles shown
};
let dirty = true, routesVer = 0;
// The live view: its cylinder, projection cache and map picture.
function mkPane(id) {
  const canvas = document.createElement("canvas"); canvas.width = 1024; canvas.height = Math.round(1024 * MAXH / Math.PI);
  const tex = new THREE.CanvasTexture(canvas); tex.anisotropy = 4;
  return { id, C: ident(), PB: null, PBkey: "", canvas, tex, mapKey: "", mapDrawn: 0, mapTimer: 0, rect: { x: 0, y: 0, w: 1, h: 1 } };
}
const panes = { b: mkPane("b") };
let cur = panes.b;                // the view being drawn or handled; S.C is its cylinder
Object.defineProperty(S, "C", { get: () => cur.C, set: v => { cur.C = v; } });
function withPane(p, f) { const prev = cur; cur = p; try { return f(); } finally { cur = prev; } }
const M = () => mmul(mT(S.C), S.G); // the globe in the cylinder's frame: all the map depends on

