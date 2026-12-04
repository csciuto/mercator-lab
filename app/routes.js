// ---------------- routes ----------------
const routesShown = () => S.routes;
const nameOf = c => cityAt(c, PLACES) || fmtLL(c);
let RV = null, RVver = -1;
function routeVecs() {
  if (RVver !== routesVer) {
    RV = { gc: [], rh: [] };
    for (const r of routesShown()) {
      RV.gc.push(densify([r.a, r.b], 1).map(c => vec(...c)));
      RV.rh.push(rhumbPoints(r.a, r.b, 160).map(c => vec(...c)));
    }
    RVver = routesVer;
  }
  return RV;
}
// text sprites: endpoint names and distances; rebuilt only when the routes change
let sprites = [], spritesVer = -1;
function syncSprites() {
  const key = routesVer + "|" + (S.from ? S.from.name : "");
  if (spritesVer === key) return;
  sprites.forEach(sp => { scene.remove(sp); sp.material.map.dispose(); sp.material.dispose(); });
  sprites = [];
  const add = (text, color, at, size, lift) => { const sp = label(text, color, size); Object.assign(sp.userData, { at, lift }); scene.add(sp); sprites.push(sp); };
  for (const r of routesShown()) {
    const st = routeStats(r.a, r.b);
    add(r.an, COL.ink, vec(...r.a), 0.3, 0.14); add(r.bn, COL.ink, vec(...r.b), 0.3, 0.14);
    add(fmtNum(st.gc, st.gc) + " km", COL.gc, vec(...gcInterp(r.a, r.b, 0.5)), 0.28, 0.12);
    add(fmtNum(st.rh, st.rh) + " km", COL.rh, vec(...rhumbAt(r.a, r.b, 0.5)), 0.28, -0.12);
  }
  if (S.from) add(S.from.name, COL.ink, vec(...S.from.c), 0.3, 0.14);
  spritesVer = key;
}
// The address follows the view: routes, the globe's and cylinder's turns, and the circles (lines.js viewHash)
function saveView() {
  const hash = viewHash(S.routes, euler(S.G), euler(panes.b.C), S.circles);
  if (hash !== location.hash) history.replaceState(null, "", hash || location.pathname + location.search);
}
let saveTimer = 0;
function routesChanged() {
  routesVer++;
  saveView();
  renderRoutes(); dirty = true;
}
function renderRoutes() {
  const ul = $("routes"); ul.innerHTML = "";
  const note = t => { const li = document.createElement("li"); li.className = "empty"; li.textContent = t; ul.append(li); };
  if (!S.routes.length) return note("No routes yet");
  for (const r of S.routes) {
    const st = routeStats(r.a, r.b), li = document.createElement("li");
    const both = km => `${fmtNum(km, km)} km · ${fmtNum(km * KM_MI, km)} mi`;
    li.innerHTML = `<span class="mbar"></span><div class="meta"><b></b><br><span class="g">Great circle ${both(st.gc)}</span><br><span class="r">Rhumb ${both(st.rh)}</span> <span class="x2">+${st.extraPct.toFixed(st.extraPct < 10 ? 1 : 0)}%</span><br><button class="along" title="Turn the cylinder to touch the globe along this route: its great circle becomes a straight line">Cylinder along this route</button></div><button class="x" aria-label="Remove route">×</button>`;
    li.querySelector("b").textContent = `${r.an} → ${r.bn}`;
    li.querySelector(".along").onclick = () => { const C = alongRoute(S.G, r.a, r.b); if (C) turnCylinder(C); };
    li.querySelector(".x").onclick = () => { S.routes = S.routes.filter(x => x !== r); routesChanged(); };
    ul.append(li);
  }
}
// a point picked by search or click: fills From, then To (which makes the route)
function pickPoint(c, name) {
  name = name || nameOf(c);
  if (!S.from) { S.from = { c, name }; $("from").value = name; dirty = true; spritesVer = -1; return; }
  if (gcDist(S.from.c, c) < 0.5) return;
  S.routes.push({ a: S.from.c, b: c, an: S.from.name, bn: name });
  S.from = null; $("from").value = ""; $("to").value = "";
  routesChanged();
}
function clickName(c) { const p = nearestPlace(PLACES, c, 50); return p ? p[0] : fmtLL(c); }

// ---------------- draw ----------------
function rebuild() {
  const Mr = M();
  const key = JSON.stringify(Mr);
  if (key !== cur.PBkey) {
    cur.PB = { coast: projectLines(SRC.coast, Mr), grat: projectLines(SRC.grat, Mr), eq: projectLines(SRC.eq, Mr), tissot: projectLines(SRC.tissot, Mr) };
    cur.PBkey = key;
  }
  const PB = cur.PB;
  const s = S.s, Gg = S.G, Cg = S.C;
  setObjMatrix(globe, Gg); setObjMatrix(cyl, Cg);

  const gop = S.globeOpacity, k = S.cylOpacity;
  globeMat.opacity = gop;
  const solid = gop > 0.97;
  if (globeMat.depthWrite !== solid) { globeMat.depthWrite = solid; globeMat.side = solid ? THREE.FrontSide : THREE.DoubleSide; globeMat.needsUpdate = true; }
  cylSurface.material.opacity = hoverTarget === "cyl" ? 0.12 : 0.045;
  // the slider fades the filled map only; outlines, grid and routes on the cylinder stay
  const fill = k > 0.005;
  mapMesh.visible = fill; mapMat.opacity = k;
  if (fill) { drawMap(); placeMap(s); mapMat.map = cur.tex; }
  writeLines(L.wire, scratch, placeOnCyl(WIRE.w, s, Cg, scratch));
  writeLines(L.wireHi, scratch, placeOnCyl(WIRE.hi, s, Cg, scratch));
  writeLines(L.seam, scratch, placeOnCyl(WIRE.seam, s, Cg, scratch));

  writeLines(L.coast, scratch, placeLive(PB.coast, s, Gg, Cg, scratch));
  writeLines(L.grat, scratch, placeLive(PB.grat, s, Gg, Cg, scratch));
  writeLines(L.eq, scratch, placeLive(PB.eq, s, Gg, Cg, scratch));
  writeLines(L.tissot, scratch, S.circles ? placeLive(PB.tissot, s, Gg, Cg, scratch) : 0);
  tissotGlobe.visible = S.circles;
  routeGroup.children.forEach(m => m.geometry.dispose());
  routeGroup.clear();
  drawRoutes(0); drawRoutes(1);


  // endpoints (on the globe and the cylinder) and labels (on the globe)
  const ends = routesShown().flatMap(r => [r.a, r.b]).concat(S.from ? [S.from.c] : []);
  for (const [geo, at] of [[ptsGeo, 0], [pts2Geo, 1]]) {
    const pa = geo.attributes.position.array; let np = 0;
    for (const c of ends) { const w = placePoint(vec(...c), at); if (w && np < 600) { pa.set(w, np * 3); np++; } }
    geo.attributes.position.needsUpdate = true; geo.setDrawRange(0, np);
  }
  syncSprites();
  // labels sit just off the globe
  const zoom = Math.min(1, cam.dist / CAMCYL); // labels keep about the same size on screen as you zoom in
  earthN.scale.set(earthN.userData.base[0] * zoom, earthN.userData.base[1] * zoom, 1);
  earthN.position.set(0, 1 + 0.25 * zoom, 0);
  for (const sp of sprites) {
    sp.scale.set(sp.userData.base[0] * zoom, sp.userData.base[1] * zoom, 1);
    const lift = sp.userData.lift * zoom;
    const w = placePoint(sp.userData.at, 0);
    const up = [0, 1, 0], out = (n => [w[0] / n, w[1] / n, w[2] / n])(Math.hypot(...w) || 1);
    sp.position.set(w[0] + out[0] * 0.1 * zoom + up[0] * lift, w[1] + out[1] * 0.1 * zoom + up[1] * lift, w[2] + out[2] * 0.1 * zoom + up[2] * lift);
  }
}

// ---------------- readouts ----------------
// where a view's cylinder touches the globe; names the route when it runs along one
function touchText(p) {
  return withPane(p, () => {
    const Mm = M(), r = S.routes.find(r => onCylEquator(Mm, r.a, r.b));
    return r ? `Along ${r.an} → ${r.bn} · touches the route` : touchLabel(Mm);
  });
}
function updateReadout() {
  $("touch").textContent = touchText(panes.b);
  for (const [p, R] of [["g", S.G], ["c", panes.b.C]]) {
    euler(R).forEach((v, i) => { const el = $(p + i); if (document.activeElement !== el) el.value = v.toFixed(1); $(p + i + "o").textContent = v.toFixed(1) + "°"; });
  }
}

