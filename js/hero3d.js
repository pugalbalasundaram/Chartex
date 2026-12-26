/* Chartex hero — rotating 3D data orb: wireframe sphere + tilted orbit rings
   + orbiting data points. Canvas, dual-colour (ink / vivid orange on paper). */
(function () {
  'use strict';
  const canvas = document.getElementById('hero3d');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const INK = '23,20,16', ORANGE = '255,92,26';
  let W = 0, H = 0, t = 0, mx = 0, my = 0, raf = null, visible = true;

  // points on a sphere (fibonacci) — the "dataset"
  const N = 340, pts = [];
  const GA = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(Math.max(0, 1 - y * y)), th = GA * i;
    pts.push({ x: Math.cos(th) * r, y, z: Math.sin(th) * r, hot: (i * 37) % 23 === 0 });
  }
  // orbiters on tilted rings
  const orbiters = [];
  for (let i = 0; i < 26; i++) {
    orbiters.push({ ring: i % 3, a: (i / 26) * Math.PI * 2, sp: 0.35 + (i % 5) * 0.09, s: 2 + (i % 4) });
  }
  const RINGS = [
    { rx: 1.62, ry: 0.52, tilt: -0.32, col: ORANGE, alpha: 0.75, width: 2 },
    { rx: 1.38, ry: 0.44, tilt: 0.55, col: INK, alpha: 0.35, width: 1.4 },
    { rx: 1.86, ry: 0.60, tilt: -0.12, col: ORANGE, alpha: 0.30, width: 1.4 }
  ];

  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function ringPoint(ring, a, R, cx, cy) {
    const x = Math.cos(a) * ring.rx * R, y = Math.sin(a) * ring.ry * R;
    const c = Math.cos(ring.tilt), s = Math.sin(ring.tilt);
    return [cx + x * c - y * s, cy + x * s + y * c, Math.sin(a)];
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.30;
    const rotY = t * 0.22 + mx * 0.7, rotX = 0.42 + my * 0.45;
    const cyY = Math.cos(rotY), syY = Math.sin(rotY), cxX = Math.cos(rotX), sxX = Math.sin(rotX);

    // soft core glow
    const g = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.65);
    g.addColorStop(0, 'rgba(' + ORANGE + ',0.16)');
    g.addColorStop(0.55, 'rgba(' + ORANGE + ',0.07)');
    g.addColorStop(1, 'rgba(' + ORANGE + ',0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.65, 0, 7); ctx.fill();

    // back halves of rings
    RINGS.forEach(ring => {
      ctx.beginPath();
      for (let i = 0; i <= 90; i++) {
        const a = (i / 90) * Math.PI * 2, p = ringPoint(ring, a, R, cx, cy);
        if (p[2] < 0.15) { if (i === 0 || ringPoint(ring, a - 0.07, R, cx, cy)[2] >= 0.15) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); }
      }
      ctx.strokeStyle = 'rgba(' + ring.col + ',' + ring.alpha * 0.45 + ')';
      ctx.lineWidth = ring.width; ctx.stroke();
    });

    // sphere wireframe latitudes
    ctx.lineWidth = 1;
    for (let lat = -3; lat <= 3; lat++) {
      const phi = lat * 0.42, rr = Math.cos(phi) * R, yy = Math.sin(phi) * R;
      ctx.beginPath();
      ctx.ellipse(cx, cy + yy * cxX, rr, Math.abs(rr * sxX) + 0.1, 0, 0, 7);
      ctx.strokeStyle = 'rgba(' + INK + ',0.13)'; ctx.stroke();
    }
    // sphere points, depth-sorted
    const proj = pts.map(p => {
      const x1 = p.x * cyY + p.z * syY, z1 = -p.x * syY + p.z * cyY;
      const y2 = p.y * cxX - z1 * sxX, z2 = p.y * sxX + z1 * cxX;
      return { x: cx + x1 * R, y: cy + y2 * R, z: z2, hot: p.hot };
    }).sort((a, b) => a.z - b.z);
    proj.forEach(p => {
      const depth = (p.z + 1) / 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.hot ? 2.2 + depth * 2.4 : 1 + depth * 1.9, 0, 7);
      ctx.fillStyle = p.hot
        ? 'rgba(' + ORANGE + ',' + (0.35 + depth * 0.65) + ')'
        : 'rgba(' + INK + ',' + (0.10 + depth * 0.5) + ')';
      ctx.fill();
    });
    // core
    const cg = ctx.createRadialGradient(cx - R * 0.12, cy - R * 0.14, 2, cx, cy, R * 0.30);
    cg.addColorStop(0, '#ffb38f'); cg.addColorStop(0.6, '#ff5c1a'); cg.addColorStop(1, '#d6450d');
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.27, 0, 7); ctx.fillStyle = cg; ctx.fill();
    // ascending peak glyph on core (logo echo)
    ctx.beginPath();
    const s = R * 0.13;
    ctx.moveTo(cx - s, cy + s * 0.7); ctx.lineTo(cx - s * 0.3, cy - s * 0.2);
    ctx.lineTo(cx + s * 0.25, cy + s * 0.25); ctx.lineTo(cx + s, cy - s * 0.75);
    ctx.strokeStyle = '#fffdf8'; ctx.lineWidth = Math.max(2, R * 0.028);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();

    // front halves of rings + orbiters
    RINGS.forEach(ring => {
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * Math.PI * 2, p = ringPoint(ring, a, R, cx, cy);
        if (p[2] >= 0.15) { if (!pen) { ctx.moveTo(p[0], p[1]); pen = true; } else ctx.lineTo(p[0], p[1]); }
        else pen = false;
      }
      ctx.strokeStyle = 'rgba(' + ring.col + ',' + ring.alpha + ')';
      ctx.lineWidth = ring.width; ctx.stroke();
    });
    orbiters.forEach(o => {
      const ring = RINGS[o.ring];
      const p = ringPoint(ring, o.a + t * o.sp, R, cx, cy);
      const front = p[2] >= 0.15;
      ctx.beginPath(); ctx.arc(p[0], p[1], o.s * (front ? 1 : 0.65), 0, 7);
      ctx.fillStyle = o.ring === 1
        ? 'rgba(' + INK + ',' + (front ? 0.85 : 0.3) + ')'
        : 'rgba(' + ORANGE + ',' + (front ? 0.95 : 0.35) + ')';
      ctx.fill();
      if (front && o.s >= 4) {
        ctx.beginPath(); ctx.arc(p[0], p[1], o.s + 5, 0, 7);
        ctx.strokeStyle = 'rgba(' + ORANGE + ',0.35)'; ctx.lineWidth = 1.4; ctx.stroke();
      }
    });
  }
  function loop() {
    if (!visible) { raf = null; return; }
    t += 0.016; draw();
    raf = requestAnimationFrame(loop);
  }
  canvas.parentElement.addEventListener('pointermove', e => {
    const r = canvas.getBoundingClientRect();
    mx = (e.clientX - r.left) / r.width - 0.5;
    my = (e.clientY - r.top) / r.height - 0.5;
    if (reduced) draw();
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(en => {
      visible = en[0].isIntersecting;
      if (visible && !raf && !reduced) loop();
    }).observe(canvas);
  }
  window.addEventListener('resize', () => { resize(); draw(); });
  resize(); draw();
  if (!reduced) loop();
})();
