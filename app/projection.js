// ---------------- projection geometry ----------------
const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// world position (three frame) of a cylinder-frame point at unroll amount u
function cylWorld(theta, h, u, Cg, out, o) {
  const p = u <= 0 ? cylPoint(theta, h) : u >= 1 ? flatPoint(theta, h) : lerp3(cylPoint(theta, h), flatPoint(theta, h), u);
  const w = mv(Cg, p);
  out[o] = w[1]; out[o + 1] = w[2]; out[o + 2] = w[0];
}
// project polylines with relative rotation Mr: segments [θ1,h1,θ2,h2,valid] + source vectors
function projectLines(lines, Mr) {
  const segs = [], src = [];
  for (const line of lines) {
    let prev = null, pv = null;
    for (const v of line) {
      const ll = lonlat(mv(Mr, v)), cur = [rad(ll[0]), ll[1]];
      if (prev) {
        const ok = Math.abs(prev[1]) <= MAXLAT && Math.abs(cur[1]) <= MAXLAT && Math.abs(prev[0] - cur[0]) < Math.PI;
        segs.push(prev[0], cylH(rad(prev[1])), cur[0], cylH(rad(cur[1])), ok ? 1 : 0);
        src.push(pv, v);
      }
      prev = cur; pv = v;
    }
  }
  return { segs, src };
}
// place segments at s: on the globe (0) → on the cylinder (1) → flat (2)
function placeLive(P, s, Gg, Cg, out) {
  let n = 0;
  const { segs, src } = P;
  for (let i = 0, j = 0; i < segs.length; i += 5, j += 2) {
    if (s > 0 && segs[i + 4] !== 1) continue;
    for (let e = 0; e < 2; e++) {
      const o = n * 3, th = segs[i + e * 2], h = segs[i + e * 2 + 1];
      const g = mv(Gg, src[j + e]), gx = g[1], gy = g[2], gz = g[0];
      if (s <= 0) { out[o] = gx * 1.004; out[o + 1] = gy * 1.004; out[o + 2] = gz * 1.004; }
      else if (s < 1) {
        cylWorld(th, h, 0, Cg, out, o); const k = ease(s);
        out[o] = gx + (out[o] - gx) * k; out[o + 1] = gy + (out[o + 1] - gy) * k; out[o + 2] = gz + (out[o + 2] - gz) * k;
      } else cylWorld(th, h, ease(Math.min(1, s - 1)), Cg, out, o);
      n++;
    }
  }
  return n;
}
// the cylinder's own grid lives on the cylinder
function placeOnCyl(segs, s, Cg, out) {
  let n = 0; const u = ease(Math.max(0, Math.min(1, s - 1)));
  for (let i = 0; i < segs.length; i += 5) {
    if (segs[i + 4] !== 1) continue;
    cylWorld(segs[i], segs[i + 1], u, Cg, out, n * 3); n++;
    cylWorld(segs[i + 2], segs[i + 3], u, Cg, out, n * 3); n++;
  }
  return n;
}
const WIRE = (() => {
  const w = [], hi = [], seam = [];
  const ring = (h, arr) => { for (let t = -180; t < 180; t += 5) arr.push(rad(t), h, rad(Math.min(180, t + 5)) - (t + 5 > 180 ? 1e-6 : 0), h, 1); };
  for (let lat = -75; lat <= 75; lat += 15) if (lat !== 0) ring(cylH(rad(lat)), w);
  ring(MAXH, w); ring(-MAXH, w); ring(0, hi);
  const vline = (t, arr) => { for (let k = 0; k < 24; k++) arr.push(t, -MAXH + 2 * MAXH * k / 24, t, -MAXH + 2 * MAXH * (k + 1) / 24, 1); };
  for (let t = -165; t <= 165; t += 15) if (t !== 0) vline(rad(t), w);
  vline(0, hi);
  vline(Math.PI - 1e-6, seam); vline(-Math.PI + 1e-6, seam);
  return { w, hi, seam };
})();

// one Earth point (geo vector) placed for the current s; null if it falls off the cylinder
function placePoint(v, s) {
  const g = mv(S.G, v), gw = [g[1] * 1.006, g[2] * 1.006, g[0] * 1.006];
  if (s <= 0) return gw;
  const ll = lonlat(mv(M(), v));
  if (Math.abs(ll[1]) > MAXLAT) return null;
  const c = new Float32Array(3);
  cylWorld(rad(ll[0]), cylH(rad(ll[1])), ease(Math.max(0, Math.min(1, s - 1))), S.C, c, 0);
  if (s >= 1) return [c[0], c[1], c[2]];
  const k = ease(s);
  return [gw[0] + (c[0] - gw[0]) * k, gw[1] + (c[1] - gw[1]) * k, gw[2] + (c[2] - gw[2]) * k];
}

