// ---------------- loop ----------------
function resize() {
  const r = bench.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  layout();
}
new ResizeObserver(resize).observe(bench);
function frame() {
  // draw only when something changed (the canvas keeps its last picture)
  if (dirty) {
    dirty = false;
    checkDetail();
    cur = panes.b; paneCamera(); rebuild();
    const r = panes.b.rect;
    renderer.setViewport(0, 0, r.w, r.h);
    renderer.render(scene, camera);
    drawWall();
    updateReadout();
    clearTimeout(saveTimer); saveTimer = setTimeout(saveView, 300);   // once a turn or a drag has settled
  }
  requestAnimationFrame(frame);
}
(routesFromHash(location.hash) || []).forEach(r => S.routes.push({ a: r.a, b: r.b, an: nameOf(r.a), bn: nameOf(r.b) }));
{ // the rest of a shared view: how the globe and cylinder were turned, and the circles
  const g = turnFromHash(location.hash, "g"), c = turnFromHash(location.hash, "c");
  if (g) S.G = d3R(...g);
  if (c) panes.b.C = d3R(...c);
  S.circles = circlesFromHash(location.hash); $("circles").checked = S.circles;
}
routesChanged();
// Draw order. Nearly everything here is see-through and centered on the same point, so which layer is drawn over
// which is decided by order alone. That order is the order the layers were added above (map sheet first, then the
// globe, the cylinder, the line layers), with routes, points and labels on top by their own numbers. It is fixed
// here so it doesn't depend on how a three.js version breaks ties between objects at the same distance.
{ let n = 0; scene.traverse(o => { if (o.renderOrder === 0 && (o.isMesh || o.isLine || o.isPoints)) o.renderOrder = ++n / 1000; }); }
placeCamera(); resize();
window.addEventListener("DOMContentLoaded", () => requestAnimationFrame(frame)); // search.js loads after this file

// hooks for tests
window.__lab = { S, M, globe: () => ({ opacity: globeMat.opacity, depthWrite: globeMat.depthWrite }),
  screenOf: p => { scene.updateMatrixWorld(); const v = new THREE.Vector3(...p).project(camera), r = cv.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; },
  idle: () => running === 0 && !dirty, detail: () => DETAIL.now, animateTo, panes, alongRoute, wall: () => wmProj, wallZoom: () => ({ ...wz }),
  map: () => ({ visible: mapMesh.visible, opacity: mapMat.opacity }),
  counts: () => Object.assign(Object.fromEntries(Object.entries(L).map(([k, o]) => [k, o.geometry.drawRange.count])), { routes: routeGroup.children.length }) };
