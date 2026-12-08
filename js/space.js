// ===== Animated space background =====
// A starfield drawn on a canvas behind the whole site.
//  * Opening: a short "warp" (stars streak past, then settle), like an intro video.
//  * Scrolling: stars stream towards you in proportion to scroll speed, so scrolling
//    feels like diving into space; the nebula glow (CSS) drifts with the scroll position.
//  * Calm by default: slow drift when nothing happens.
//  * Respects "reduce motion" (static stars), pauses when the tab is hidden,
//    uses fewer stars on phones.

(() => {
  const canvas = document.createElement('canvas');
  canvas.id = 'space';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Star colours from the site palette: white, lavender, periwinkle, cyan, a little pink
  const TINTS = ['255,255,255', '255,255,255', '221,214,254', '191,203,255', '165,243,252', '251,207,232'];
  const DEPTH = 1600;
  let w = 0, h = 0, dpr = 1, stars = [];
  let speed = reduce ? 0 : 60;          // start fast: the warp intro
  let target = 0.35;                    // calm cruising speed
  let lastScroll = window.scrollY;
  let running = true;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round(Math.min(520, (w * h) / (w < 700 ? 2600 : 2200)));
    stars = Array.from({ length: count }, () => newStar(true));
  }

  function newStar(anywhere) {
    return {
      x: (Math.random() - 0.5) * w * 2.2,
      y: (Math.random() - 0.5) * h * 2.2,
      z: anywhere ? Math.random() * DEPTH : DEPTH,
      tint: TINTS[Math.floor(Math.random() * TINTS.length)],
      size: Math.random() < 0.08 ? 1.9 : Math.random() * 1.1 + 0.4
    };
  }

  function project(s, z) {
    const k = 360 / z;
    return [w / 2 + s.x * k, h / 2 + s.y * k];
  }

  function frame() {
    if (!running) return;
    // Ease towards the cruising speed; scrolling pushes the target up
    speed += (target - speed) * 0.06;
    target += (0.35 - target) * 0.04;

    ctx.clearRect(0, 0, w, h);
    const streak = Math.min(speed * 2.2, 70);
    for (const s of stars) {
      const prevZ = s.z + streak;
      s.z -= speed;
      if (s.z < 1) { Object.assign(s, newStar(false)); continue; }
      const [x, y] = project(s, s.z);
      if (x < -50 || x > w + 50 || y < -50 || y > h + 50) { Object.assign(s, newStar(false)); continue; }
      const near = 1 - s.z / DEPTH;                 // 0 far .. 1 near
      const alpha = Math.min(1, 0.15 + near * 1.1);
      const r = s.size * (0.4 + near * 1.6);
      if (streak > 3) {
        const [px, py] = project(s, Math.min(prevZ, DEPTH));
        ctx.strokeStyle = `rgba(${s.tint},${alpha * 0.8})`;
        ctx.lineWidth = r;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(x, y);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(${s.tint},${alpha})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (!reduce) requestAnimationFrame(frame);
  }

  function onScroll() {
    const y = window.scrollY;
    const delta = Math.abs(y - lastScroll);
    lastScroll = y;
    if (!reduce) target = Math.min(28, target + delta * 0.09);
    // Nebula drift: CSS reads --scroll (0..1 over the page)
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    document.documentElement.style.setProperty('--scroll', (y / max).toFixed(3));
  }

  // A page switch inside the site feels like a short jump
  window.addEventListener('wall:navigate', () => { if (!reduce) target = 14; });

  document.addEventListener('visibilitychange', () => {
    const was = running;
    running = !document.hidden;
    if (running && !was && !reduce) requestAnimationFrame(frame);
  });
  window.addEventListener('resize', () => { resize(); if (reduce) frame(); });
  window.addEventListener('scroll', onScroll, { passive: true });

  resize();
  onScroll();
  frame();
})();
