/*
 * Every path.
 *
 * Feynman's sum over histories. To get from one point to another a particle takes
 * every path at once. Each path carries an arrow of length one, turned by an angle
 * S/ħ, where S is the action of that path. Add the arrows tip to tail: near the
 * straight path they all point the same way and add up, far from it they spin and
 * cancel. What survives is the path we see.
 */
sketch('every-path', function (api) {
  'use strict';
  const { ctx, div } = api;
  const FROM = div.dataset.from || 'Physics';
  const TO = div.dataset.to || 'Here';
  const POINTS = 72;
  const MODES = 5;
  const LIFE = 18;         // seconds a path stays, give or take

  let count;               // how many paths live at once
  let paths = [];
  let hbar;
  let slider;
  let clock = 0;           // paths still to be added, as a fraction
  let nextSlot = 0;
  let layout;

  // --- the paths --------------------------------------------------------------

  // A path is the straight line plus a few sine waves that vanish at both ends.
  // `wild` runs from -1 to 1. We scale the path so that its action is wild²: the
  // sum over paths then becomes ∫ exp(i wild² / ħ) d(wild), a Fresnel integral,
  // and its arrows trace a Cornu spiral.
  function makePath(wild) {
    const modes = [Math.sign(wild) || 1];
    for (let n = 2; n <= MODES; n++) modes.push((Math.random() * 2 - 1) * 1.5 / n ** 1.35);
    const y = new Float32Array(POINTS + 1);
    for (let i = 0; i <= POINTS; i++) {
      const s = i / POINTS;
      for (let n = 1; n <= MODES; n++) y[i] += modes[n - 1] * Math.sin(n * Math.PI * s);
    }
    // Free particle: S = ½ m Σ (Δy)² / Δt, beyond what the straight path has.
    let action = 0;
    for (let i = 0; i < POINTS; i++) action += 0.5 * (y[i + 1] - y[i]) ** 2 * POINTS;
    const scale = Math.abs(wild) / Math.sqrt(action);
    for (let i = 0; i <= POINTS; i++) y[i] *= scale;
    return { wild, y, action: wild * wild, age: 0, life: LIFE * (0.7 + 0.6 * Math.random()), weight: 0, trust: 0 };
  }

  // Visit the range of wildness evenly but out of order (golden ratio steps).
  function add(age) {
    nextSlot = (nextSlot + 0.6180339887498949) % 1;
    const path = makePath(nextSlot * 2 - 1);
    path.age = age;
    // Kept in order of wildness. The sum does not care about the order.
    let i = paths.length;
    while (i > 0 && paths[i - 1].wild > path.wild) i--;
    paths.splice(i, 0, path);
  }

  function grow(dt) {
    clock += dt * count / LIFE * (paths.length < count / 2 ? 2 : 1); // quicker at the start
    while (clock >= 1) { clock--; add(0); }
    for (const p of paths) p.age += dt;
    paths = paths.filter((p) => p.age < p.life);
  }

  const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

  // How well a path agrees with its neighbours: the length of the average arrow of
  // all paths about as wild, 1 when they point one way and near 0 when they cancel.
  // The phase wild²/ħ changes by 2 wild/ħ per unit of wildness, so averaging over
  // a (triangular) neighbourhood gives a sinc².
  function weigh() {
    const reach = 0.12;
    for (const p of paths) {
      p.weight = smooth(p.age / 1.6) * smooth((p.life - p.age) / 4);
      p.angle = p.action / hbar;
      const z = Math.abs(p.wild) * reach / hbar;
      p.trust = z < 1e-3 ? 1 : (Math.sin(z) / z) ** 2;
    }
  }

  // --- pictures ---------------------------------------------------------------

  function place() {
    const { width, height } = api;
    const phone = width < 520;
    count = phone ? 110 : 170;
    const side = phone ? 0 : Math.min(230, width * 0.25);
    layout = {
      phone,
      x0: 10,
      x1: width - side - 10,
      y: phone ? height * 0.4 : height * 0.5,
      swing: phone ? height * 0.56 : height * 0.74,
      spiral: phone
        ? { x: width * 0.5, y: height * 0.835, size: height * 0.28 }
        : { x: width - side / 2 + 6, y: height * 0.5, size: Math.min(side * 0.82, height * 0.62) },
    };
  }

  const rgba = (c, a) => `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${a})`;
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

  function draw() {
    const { width, height, dpr } = api;
    const { ink, accent } = api.colours;
    const { x0, x1, y: mid, swing, spiral } = layout;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    weigh();
    ctx.lineJoin = ctx.lineCap = 'round';

    // The more paths agree, the lighter each line, so many make a haze, not a slab.
    const agreed = paths.reduce((sum, p) => sum + p.weight * p.trust ** 4, 0);
    const haze = Math.min(1, Math.sqrt(22 / (agreed + 1)));

    // Paths. A new one is traced from left to right, like a history unfolding.
    for (const p of paths) {
      const keep = p.trust ** 4;
      const alpha = p.weight * (0.06 + 0.55 * keep * haze);
      const told = smooth(p.age / 1.6) * POINTS;
      ctx.strokeStyle = rgba(mix(ink, accent, smooth((p.trust - 0.45) / 0.5)), alpha);
      ctx.lineWidth = 0.6 + 0.5 * keep;
      ctx.beginPath();
      ctx.moveTo(x0, mid);
      for (let i = 1; i <= told; i++) {
        ctx.lineTo(x0 + (x1 - x0) * i / POINTS, mid - p.y[i] * swing);
      }
      ctx.stroke();
    }

    drawSpiral(spiral, ink, accent);

    // The two fixed points.
    ctx.fillStyle = rgba(ink, 1);
    for (const x of [x0, x1]) {
      ctx.beginPath();
      ctx.arc(x, mid, 3.5, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.font = `500 15px ${api.font}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(FROM, x0 - 4, mid + 14);
    ctx.textAlign = 'right';
    ctx.fillText(TO, x1 + 4, mid + 14);
  }

  // All the arrows tip to tail, and in accent the one arrow they add up to.
  function drawSpiral(place, ink, accent) {
    const xs = [0];
    const ys = [0];
    let total = 0;
    for (const p of paths) {
      const n = xs.length - 1;
      xs.push(xs[n] + p.weight * Math.cos(p.angle));
      ys.push(ys[n] - p.weight * Math.sin(p.angle));
      total += p.weight;
    }
    if (total < 1) return;
    const n = xs.length - 1;
    // Zoomed to fit, but never closer than a fixed limit: the first few arrows
    // should look like a few arrows.
    const low = Math.min(...xs), high = Math.max(...xs);
    const up = Math.min(...ys), down = Math.max(...ys);
    const step = place.size / Math.max(high - low, down - up, count * 0.12);
    const left = place.x - (low + high) / 2 * step;
    const top = place.y - (up + down) / 2 * step;
    ctx.lineCap = 'butt';
    paths.forEach((p, i) => {
      ctx.strokeStyle = rgba(mix(ink, accent, smooth((p.trust - 0.45) / 0.5)), 0.25 + 0.6 * p.trust);
      ctx.lineWidth = 0.8 + 0.5 * p.trust;
      ctx.beginPath();
      ctx.moveTo(left + xs[i] * step, top + ys[i] * step);
      ctx.lineTo(left + xs[i + 1] * step, top + ys[i + 1] * step);
      ctx.stroke();
    });
    arrow(left, top, left + xs[n] * step, top + ys[n] * step, rgba(accent, 0.9));
  }

  function arrow(ax, ay, bx, by, colour) {
    const length = Math.hypot(bx - ax, by - ay);
    if (length < 6) return;
    const ux = (bx - ax) / length;
    const uy = (by - ay) / length;
    ctx.strokeStyle = ctx.fillStyle = colour;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx - ux * 6, by - uy * 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx - ux * 9 - uy * 3.5, by - uy * 9 + ux * 3.5);
    ctx.lineTo(bx - ux * 9 + uy * 3.5, by - uy * 9 - ux * 3.5);
    ctx.fill();
  }

  // --- running ----------------------------------------------------------------

  // Quantumness 0..1 sets ħ on a logarithmic scale.
  const setHbar = (q) => { hbar = 0.02 * 36 ** q; };

  // A full set of paths of all ages, as after a long wait.
  function fill() {
    paths = [];
    for (let i = 0; i < count; i++) add(0.6 * LIFE * (i + 0.5) / count);
  }

  slider = api.range('Quantumness', { min: 0, max: 1, step: 0.01, value: 0.4 }, (q) => {
    setHbar(q);
    draw();
  });
  setHbar(+slider.value);
  place();

  return {
    draw,
    recolour: draw,
    frame(dt) { grow(dt); draw(); },
    still() { fill(); draw(); },
    resize() { place(); if (!api.playing) fill(); },
  };
}, {
  ratio: 0.86,
  label: 'Many paths drawn between two points. Those close to the straight line '
    + 'agree with each other and stay visible, the wild ones cancel and fade.',
});
