/*
 * A lotus, computed. Each petal is a curve swung round the stem by the golden angle, about
 * 137.5 degrees, which is how many real plants space their leaves and seeds: no two ever line up.
 * Opening it changes how far each petal leans and bends. The seeds in the middle use the same angle.
 * Every flower gets new numbers, so none comes back.
 */
window.sketch('lotus', (api) => {
  'use strict';
  const { ctx, canvas } = api;
  const TAU = Math.PI * 2;
  const GOLDEN = Math.PI * (3 - Math.sqrt(5));
  const TILT = 0.86;            // how far we look down on it, in radians from the side
  const OPENING = 6, OPEN = 11, CLOSING = 2.6; // seconds
  const STEPS = 14;             // points along a petal
  const VEINS = [-0.66, -0.33, 0, 0.33, 0.66];

  const mix = (a, b, t) => a + (b - a) * t;
  const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  const css = (c, a = 1) => `rgba(${c.map(Math.round).join()},${a})`;
  const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
  const between = (a, b) => a + Math.random() * (b - a);

  const TIPS = [[226, 74, 32], [222, 62, 92], [238, 112, 38], [206, 70, 140]];
  const CREAM = [255, 246, 232];

  let flower, age, closing, time = 0, turn = Math.random() * TAU;

  function sow() {
    flower = {
      petals: Math.round(between(26, 46)),
      width: between(0.2, 0.28),
      belly: between(0.95, 1.4),   // where a petal is widest
      point: between(0.8, 1.05),  // how sharp its tip is
      cup: between(0.28, 0.5),
      lean: between(1.12, 1.36),   // how far the outermost petals open
      seeds: Math.round(between(16, 30)),
      tip: TIPS[Math.floor(Math.random() * TIPS.length)],
    };
    age = 0;
    closing = -1;
  }

  // How open the flower is: 0 is a bud, 1 is full bloom.
  function bloom() {
    if (closing >= 0) return 1 - smooth(closing / CLOSING);
    return smooth(age / OPENING);
  }

  let scale = 1, cx = 0, cy = 0;
  const sinT = Math.sin(TILT), cosT = Math.cos(TILT);
  // Flower coordinates (x, y on the water, z up) to the canvas, plus the distance towards us.
  const place = (x, y, z) => [cx + x * scale, cy + (y * sinT - z * cosT) * scale, y * cosT + z * sinT];

  function petal(i, open) {
    const f = flower;
    const t = i / (f.petals - 1);                       // 0 innermost, 1 outermost
    const swing = GOLDEN + 0.004 * Math.sin(time * 0.23);
    const phi = turn + i * swing;
    const own = smooth(open * 1.5 - (1 - t) * 0.5);       // the outer ones open first
    const breath = 0.03 * Math.sin(time * 0.9 - t * 2.4);
    const lean = mix(0.1 + 0.12 * t, mix(0.62, f.lean, Math.pow(t, 0.8)), own) + breath * open;
    const bend = mix(0.62, f.cup, own);
    const length = mix(0.58, 1, Math.pow(t, 0.7));
    const half = f.width * mix(0.85, 1.05, t);
    const peak = f.belly / (f.belly + f.point);
    const top = Math.pow(peak, f.belly) * Math.pow(1 - peak, f.point);
    const cos = Math.cos(phi), sin = Math.sin(phi);

    let r = 0.05 + 0.07 * t, z = 0;
    const rows = [];
    for (let k = 0; k <= STEPS; k++) {
      const s = Math.sin(k / STEPS * Math.PI / 2);     // more points near the tip
      const step = Math.sin(Math.min(1, (k + 1) / STEPS) * Math.PI / 2) - s;
      const angle = lean + bend * (1 - 2 * s);
      const w = half * Math.pow(s, f.belly) * Math.pow(1 - s, f.point) / top;
      rows.push([r, z, w, angle]);
      r += Math.sin(angle) * length * step;
      z += Math.cos(angle) * length * step;
    }
    // v runs across the petal, from one edge (-1) to the other (1). The edges curl inwards.
    const at = (row, v) => {
      const [pr, pz, w, angle] = row;
      const lift = w * v * v * 0.55;
      const radial = pr - Math.cos(angle) * lift;
      const side = w * v;
      return place(radial * cos - side * sin, radial * sin + side * cos, pz + Math.sin(angle) * lift);
    };
    const mid = rows[Math.round(STEPS * 0.4)];
    // Do we see its inside, or its back?
    const facing = -Math.cos(mid[3]) * sin * cosT + Math.sin(mid[3]) * sinT;
    return { t, rows, at, facing, depth: at(mid, 0)[2] };
  }

  function drawPetal(p) {
    const tip = flower.tip;
    const { rows, at } = p;
    const base = at(rows[0], 0), end = at(rows[STEPS], 0);
    const inside = smooth(p.facing * 1.2 + 0.5);
    const deep = blend(blend(tip, [120, 20, 40], 0.22), tip, inside);
    const g = ctx.createLinearGradient(base[0], base[1], end[0], end[1] + 0.01);
    g.addColorStop(0, css(blend(CREAM, [255, 205, 120], 0.55)));
    g.addColorStop(0.3, css(blend(CREAM, deep, mix(0.3, 0.08, inside))));
    g.addColorStop(0.72, css(blend(CREAM, deep, mix(0.72, 0.42, inside))));
    g.addColorStop(1, css(blend(CREAM, deep, mix(1, 0.9, inside))));

    ctx.beginPath();
    rows.forEach((row, k) => { const q = at(row, -1); if (k) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
    for (let k = STEPS; k >= 0; k--) { const q = at(rows[k], 1); ctx.lineTo(q[0], q[1]); }
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = css(blend(deep, [110, 20, 30], 0.25), 0.7);
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.beginPath();
    for (const v of VEINS) {
      for (let k = 1; k < STEPS; k++) {
        const q = at(rows[k], v);
        if (k > 1) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);
      }
    }
    ctx.strokeStyle = css(deep, 0.2);
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  function drawHeart(open) {
    const show = smooth(open * 2 - 0.9);
    if (show <= 0) return;
    const f = flower;
    const floor = place(0, 0, 0.03);
    ctx.fillStyle = css(blend(CREAM, [255, 205, 120], 0.6));
    ctx.beginPath();
    ctx.ellipse(floor[0], floor[1], 0.15 * scale * show, 0.15 * scale * show * sinT, 0, 0, TAU);
    ctx.fill();
    // Stamens: a ring of threads with bright ends.
    const n = 44;
    for (let i = 0; i < n; i++) {
      const phi = turn + i * TAU / n;
      const lean = 0.5 + 0.18 * Math.sin(i * 2.4) + 0.05 * Math.sin(time * 1.3 + i);
      const len = 0.27 * show * (0.85 + 0.15 * Math.sin(i * 5.1));
      const r = 0.13 + Math.sin(lean) * len;
      const a = place(0.12 * Math.cos(phi), 0.12 * Math.sin(phi), 0.06);
      const b = place(r * Math.cos(phi), r * Math.sin(phi), 0.06 + Math.cos(lean) * len);
      ctx.strokeStyle = 'rgba(236,160,40,0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.fillStyle = 'rgb(255,205,84)';
      ctx.beginPath();
      ctx.arc(b[0], b[1], Math.max(1, scale * 0.013), 0, TAU);
      ctx.fill();
    }
    // The seed head, with its seeds on the golden spiral.
    const top = 0.2 * show, wide = 0.155;
    const c = place(0, 0, top), foot = place(0, 0, 0.02);
    ctx.fillStyle = 'rgb(196,168,58)';
    ctx.beginPath();
    ctx.ellipse(c[0], c[1], wide * scale, wide * scale * sinT, 0, 0, Math.PI);
    ctx.lineTo(foot[0] - 0.08 * scale, foot[1]);
    ctx.lineTo(foot[0] + 0.08 * scale, foot[1]);
    ctx.fill();
    ctx.fillStyle = 'rgb(232,206,96)';
    ctx.beginPath();
    ctx.ellipse(c[0], c[1], wide * scale, wide * scale * sinT, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgb(122,98,30)';
    for (let i = 0; i < f.seeds; i++) {
      const r = wide * 0.86 * Math.sqrt((i + 0.5) / f.seeds);
      const phi = turn + i * GOLDEN;
      const q = place(r * Math.cos(phi), r * Math.sin(phi), top);
      ctx.beginPath();
      ctx.ellipse(q[0], q[1], scale * 0.013, scale * 0.013 * sinT, 0, 0, TAU);
      ctx.fill();
    }
  }

  function drawWater() {
    const ink = api.colours.accent;
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      const p = ((time * 0.05 + i / 5) % 1);
      const r = mix(0.3, 1.1, p) * scale;
      ctx.strokeStyle = css(ink, 0.3 * Math.sin(Math.PI * p));
      ctx.beginPath();
      ctx.ellipse(cx, cy + 0.06 * scale, r, r * sinT, 0, 0, TAU);
      ctx.stroke();
    }
  }

  function draw() {
    const { width: w, height: h } = api;
    scale = Math.min(w / 2.2, h / 1.95);
    cx = w / 2;
    cy = h * 0.56;
    ctx.setTransform(api.dpr, 0, 0, api.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineJoin = 'round';
    drawWater();
    const open = bloom();
    const petals = Array.from({ length: flower.petals }, (_, i) => petal(i, open));
    petals.sort((a, b) => a.depth - b.depth);
    // Far petals, then the heart, then the ones in front of it.
    const heart = open > 0.4 ? 0.2 : Infinity;
    for (const p of petals) if (p.depth <= heart) drawPetal(p);
    if (open > 0.4) drawHeart(open);
    for (const p of petals) if (p.depth > heart) drawPetal(p);
  }

  function frame(dt) {
    time += dt;
    turn += dt * 0.05;
    age += dt;
    if (closing >= 0) {
      closing += dt;
      if (closing > CLOSING) sow();
    } else if (age > OPENING + OPEN) closing = 0;
    draw();
  }

  function still() {
    age = OPENING;
    closing = -1;
    draw();
  }

  function another() {
    if (api.playing) { if (closing < 0) closing = CLOSING * (1 - Math.min(1, age / OPENING)); return; }
    sow();
    still();
  }

  canvas.style.cursor = 'pointer';
  canvas.addEventListener('click', another);
  api.button('Another lotus', another);
  sow();

  return { frame, draw, still };
}, {
  ratio: 1,
  label: 'A lotus drawn by a formula, slowly opening from a bud, closing, and opening again as a different flower.',
});
