// ---------------- panel tabs ----------------
const tabs = [...document.querySelectorAll('#side [role="tab"]')];
function showTab(t, focus) {
  for (const b of tabs) {
    const on = b === t;
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
    $(b.getAttribute("aria-controls")).hidden = !on;
  }
  if (focus) t.focus();
}
for (const b of tabs) {
  b.addEventListener("click", () => showTab(b));
  b.addEventListener("keydown", e => {
    const i = tabs.indexOf(b), n = tabs.length;
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1 + n, Home: 0, End: n - 1 }[e.key];
    if (j === undefined) return;
    e.preventDefault(); showTab(tabs[j % n], true);
  });
}

// ---------------- input ----------------
const HINT1 = "Drag the globe or cylinder to turn it · Shift-drag: both · Right-drag: look around · Click: add a point";
const HOVER_HINT = {
  globe: "Drag: turn the globe · Click: add a point · Shift-drag: turn both",
  cyl: "Drag: turn the cylinder · Shift-drag: turn both",
  view: "Drag: look around · Double-click: reset the view",
};
let hoverTarget = null;
$("dragHint").textContent = HINT1;
function setHover(t, force) {
  if (t === hoverTarget && !force) return;
  hoverTarget = t; dirty = true;
  cv.style.cursor = t === "view" || !t ? "default" : "grab";
  $("dragHint").textContent = t ? HOVER_HINT[t] : HINT1;
}

const cv = renderer.domElement;
cv.addEventListener("contextmenu", e => e.preventDefault());
cv.addEventListener("dblclick", e => { if (hitTest(e.clientX, e.clientY).target === "view") cameraTo(CAM0, [0, 1, 0], 600); });
let drag = null, pinch = null;
const pointers = new Map();
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
// what's under the pointer: the globe, then the cylinder around it
function hitTest(x, y) {
  const r = cv.getBoundingClientRect(), pane = panes.b;
  return withPane(pane, () => Object.assign(hitPane(x - r.left, y - r.top, pane), { pane }));
}
function hitPane(px, py, pane) {
  const pr = pane.rect;
  ndc.set(((px - pr.x) / pr.w) * 2 - 1, -((py - pr.y) / pr.h) * 2 + 1);
  paneCamera(); scene.updateMatrixWorld(); ray.setFromCamera(ndc, camera);
  const hg = ray.intersectObject(globeMesh, false)[0];
  if (hg) return { target: "globe", point: hg.point };
  const hc = ray.intersectObject(cylSurface, false)[0]; if (hc) return { target: "cyl" };
  return { target: "view" };
}
// a click at cylinder lon/lat t
function clickAt(t) {
  const c = lonlat(mv(mT(M()), vec(...t)));
  pickPoint(c, clickName(c));
}
cv.addEventListener("pointerdown", e => {
  cv.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 2) { // two fingers: pinch to zoom
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), dist: cam.dist }; drag = null; return;
  }
  const hit = hitTest(e.clientX, e.clientY);
  const target = e.button === 2 ? "view" : e.shiftKey ? "both" : hit.target;
  drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, target, hit, button: e.button, moved: false };
  if (target !== "view") cv.style.cursor = "grabbing";
});
cv.addEventListener("pointermove", e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    cam.dist = Math.max(4, Math.min(24, pinch.dist * pinch.d / Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1]))));
    placeCamera(); dirty = true; return;
  }
  if (!drag) { if (e.pointerType === "mouse") setHover(hitTest(e.clientX, e.clientY).target); return; }
  if (!drag.moved) { // a small wobble is still a click
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
    drag.moved = true;
  }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  if (drag.target === "view") { cam.yaw -= dx * 0.008; cam.pitch = Math.max(-1.45, Math.min(1.45, cam.pitch + dy * 0.008)); placeCamera(); dirty = true; return; }

  paneCamera();
  const e2 = camera.matrixWorld.elements;
  const right = fromThree([e2[0], e2[1], e2[2]]), up = fromThree([e2[4], e2[5], e2[6]]);
  const R = mmul(axisAngle(up, dx * 0.008), axisAngle(right, dy * 0.008));
  if (drag.target === "globe" || drag.target === "both") S.G = orthonormalize(mmul(R, S.G));
  if (drag.target === "cyl" || drag.target === "both") drag.hit.pane.C = orthonormalize(mmul(R, drag.hit.pane.C));
  dirty = true;
});
cv.addEventListener("pointerup", e => {
  if (drag && !drag.moved && drag.button === 0 && !e.shiftKey) {
    withPane(drag.hit.pane, () => {
      if (drag.hit.target === "globe") { const p = drag.hit.point; clickAt(lonlat(mv(mT(S.C), fromThree([p.x, p.y, p.z])))); }
    });
  }
  if (drag && drag.target !== "view") cv.style.cursor = "grab";
});
cv.addEventListener("pointerleave", () => { if (!drag) setHover(null); });
const endPointer = e => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch = null; if (!pointers.size) drag = null; };
cv.addEventListener("pointerup", endPointer);
cv.addEventListener("pointercancel", endPointer);
cv.addEventListener("wheel", e => { e.preventDefault(); cam.dist = Math.max(4, Math.min(24, cam.dist * Math.exp(e.deltaY * 0.001))); placeCamera(); dirty = true; }, { passive: false });  // dirty: tube width follows zoom

// controls
for (const p of ["g", "c"]) for (let i = 0; i < 3; i++) $(p + i).addEventListener("input", () => {
  const v = [0, 1, 2].map(j => +$(p + j).value);
  if (p === "g") S.G = d3R(...v); else panes.b.C = d3R(...v);
  dirty = true;
});
$("pr-normal").onclick = () => turnCylinder(ident());
$("pr-trans").onclick = () => turnCylinder(d3R(0, 0, -90));
$("pr-obl").onclick = () => turnCylinder(d3R(0, 0, -45));
$("cylOpacity").addEventListener("input", e => { S.cylOpacity = +e.target.value / 100; $("cylo").textContent = e.target.value + "%"; dirty = true; });
$("opacity").addEventListener("input", e => { S.globeOpacity = +e.target.value / 100; $("opo").textContent = e.target.value + "%"; dirty = true; });
$("circles").addEventListener("change", e => { S.circles = e.target.checked; dirty = true; });
$("clearRoutes").onclick = () => { S.routes = []; S.from = null; $("from").value = ""; $("to").value = ""; routesChanged(); };
// Reset: globe, cylinder, view and opacity back to the start; routes stay
$("reset").onclick = () => {
  S.from = null; $("from").value = ""; $("to").value = "";
  S.globeOpacity = 0.55; $("opacity").value = 55; $("opo").textContent = "55%";
  S.cylOpacity = 0.85; $("cylOpacity").value = 85; $("cylo").textContent = "85%";
  animateTo(ident(), ident(), 700, panes.b); cameraTo(CAM0, [0, 1, 0], 700);
};
window.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if (S.from && !(e.target.closest && e.target.closest("input"))) { S.from = null; $("from").value = ""; dirty = true; }
});

