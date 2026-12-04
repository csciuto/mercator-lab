// ---------------- animation ----------------
// Each channel runs one animation at a time; starting a new one stops the old one.
const anims = { orient: 0, "orient-b": 0, camera: 0 };
let running = 0;
function tween(ms, f, channel = "orient") {
  const gen = ++anims[channel];
  if (REDUCED || ms <= 0) { f(1); dirty = true; return Promise.resolve(); }
  running++;
  return new Promise(res => {
    const t0 = performance.now();
    const step = now => {
      if (anims[channel] !== gen) { running--; res(); return; }
      const k = Math.min(1, (now - t0) / ms); f(k); dirty = true;
      if (k < 1) requestAnimationFrame(step); else { running--; res(); }
    };
    requestAnimationFrame(step);
  });
}
function cameraTo(to, up, ms = 900) {
  const from = { ...cam }, u0 = baseUp.clone(), u1 = new THREE.Vector3(...up);
  let dy = to.yaw - from.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  return tween(ms, k => { const e = ease(k); cam.yaw = from.yaw + dy * e; cam.pitch = from.pitch + (to.pitch - from.pitch) * e; cam.dist = from.dist + (to.dist - from.dist) * e; baseUp.copy(u0).lerp(u1, e).normalize(); placeCamera(); }, "camera");
}
// turn the globe to Gt and a view's cylinder to Ct together
async function animateTo(Gt, Ct, ms = 1000, pane = panes.b) {
  const G0 = S.G, C0 = pane.C, ch = "orient-" + pane.id;
  const qG = new THREE.Quaternion(), qGt = new THREE.Quaternion(), qC = new THREE.Quaternion(), qCt = new THREE.Quaternion(), tmp = new THREE.Quaternion();
  const toQ = (R, q) => { const m = matToThree(R); q.setFromRotationMatrix(new THREE.Matrix4().set(m[0][0], m[0][1], m[0][2], 0, m[1][0], m[1][1], m[1][2], 0, m[2][0], m[2][1], m[2][2], 0, 0, 0, 0, 1)); };
  const fromQ = q => { const e = new THREE.Matrix4().makeRotationFromQuaternion(q).elements; return matFromThree([[e[0], e[4], e[8]], [e[1], e[5], e[9]], [e[2], e[6], e[10]]]); };
  toQ(G0, qG); toQ(Gt, qGt); toQ(C0, qC); toQ(Ct, qCt);
  const gen = anims[ch] + 1;
  await tween(ms, k => { const e = ease(k); S.G = fromQ(tmp.copy(qG).slerp(qGt, e)); pane.C = fromQ(tmp.copy(qC).slerp(qCt, e)); }, ch);
  if (anims[ch] === gen) { S.G = Gt; pane.C = Ct; dirty = true; }
}

// ---------------- views ----------------
function paneCamera() { placeCamera(); camera.updateMatrixWorld(); }
function layout() {
  const r = bench.getBoundingClientRect();
  panes.b.rect = { x: 0, y: 0, w: r.width, h: r.height };
  camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix();
  dirty = true;
}
const turnCylinder = Ct => animateTo(S.G, Ct, 1000, panes.b);

