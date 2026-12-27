/*
 * The universe rolls dice.
 *
 * One particle at a time, sent at a wall with two slits. Between the source and
 * the screen it is a wave: we solve the time-dependent Schrödinger equation
 *     i dψ/dt = -½ ∇²ψ + V ψ        (ħ = m = 1, lengths in grid cells)
 * At the screen it is a dot, in one place, drawn at random from the wave.
 */
sketch('two-slits', function (api) {
  'use strict';
  const { ctx } = api;
  const BACK = [7, 11, 20];
  const DT = 0.3;          // leapfrog is stable below 2 / E_max = 0.5 on this grid
  const PAD = 24;          // hidden cells around the picture, where the wave is absorbed
  const WALL = 3;          // thickness of the wall in cells
  const RUN_SECONDS = 5;   // how long one flight takes on screen

  let grid;                // sizes and arrays of the simulation
  let slits = 2;
  let arrivals = null;     // cumulative arrival distribution, known after one flight
  let landings = [];       // [height 0..1, sideways jitter 0..1], one per particle
  let forgotten = 0;       // the oldest dots go once there are thousands, to keep drawing fast
  let waiting = [];        // landings drawn from the dice but not shown yet
  let owed = 0;            // landings asked for before the distribution was known
  let again = false;       // "Send one" pressed during the first flight
  let step = 0;
  let fade = 0;            // 1 to 0: the wave is gone once the particle has landed
  let flash = 0;
  let layout;

  // --- the wave ---------------------------------------------------------------

  function makeGrid() {
    const phone = api.width < 520;
    const strip = phone ? 26 : 44;
    const chart = phone ? 40 : 84;
    layout = { strip, chart, wave: api.width - strip - chart };
    const rows = phone ? 112 : Math.min(160, Math.round(Math.sqrt(36000 * api.height / layout.wave)));
    const cols = Math.round(rows * layout.wave / api.height);
    const w = cols + 2 * PAD;
    const h = rows + 2 * PAD;
    const wavelength = phone ? 7 : 8;
    const wall = PAD + Math.round(cols * 0.4);
    const flight = PAD + cols - wall;
    // Far-field optics: fringes are λL/d apart, and one slit alone makes a hump
    // of half width λL/a. Choose d and a for five fringes that fill the screen.
    const gap = Math.round(wavelength * flight / (rows * 0.19));
    const slit = Math.round(gap / 3.2);
    const n = w * h;
    grid = {
      rows, cols, w, h, wall, gap, slit, wavelength,
      re: new Float32Array(n), im: new Float32Array(n), edges: [], damp: [],
      flux: new Float64Array(rows),
      image: new ImageData(cols, rows),
      canvas: document.createElement('canvas'),
    };
    grid.canvas.width = cols;
    grid.canvas.height = rows;
    grid.pixels = new Uint32Array(grid.image.data.buffer);

    // Absorbing edge: gentle at first, so the wave is not reflected by it.
    const edge = (i, size) => Math.max(0, PAD - i, i - (size - 1 - PAD)) / PAD;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const s = Math.min(1, Math.hypot(edge(x, w), edge(y, h)));
        if (!s) continue;
        grid.edges.push(y * w + x);
        grid.damp.push(Math.exp(-DT * 0.55 * s * s * s));
      }
    }
    grid.edges = Int32Array.from(grid.edges);
    grid.damp = Float32Array.from(grid.damp);
    grid.speed = Math.sin(2 * Math.PI / wavelength); // group velocity on the lattice
    grid.start = PAD + Math.round(cols * 0.15);
    grid.long = phone ? 9 : 15;                      // packet length and width (σ of |ψ|²)
    grid.wide = rows * 0.19;
    const distance = PAD + cols - grid.start + 3.6 * grid.long;
    grid.steps = Math.ceil(distance / grid.speed / DT * 1.12);
    grid.best = Math.round(grid.steps * 0.6);        // the moment that makes the best still
  }

  function isOpen(y) {
    const { h, gap, slit } = grid;
    const from = (centre) => Math.abs(y - (h - 1) / 2 - centre) < slit / 2;
    return from(-gap / 2) || (slits === 2 && from(gap / 2));
  }

  function launch() {
    const { w, h, re, im, start, long, wide, wavelength } = grid;
    const k = 2 * Math.PI / wavelength;
    let norm = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - start;
        const dy = y - (h - 1) / 2;
        const a = Math.exp(-dx * dx / (4 * long * long) - dy * dy / (4 * wide * wide));
        re[y * w + x] = a * Math.cos(k * dx);
        im[y * w + x] = a * Math.sin(k * dx);
        norm += a * a;
      }
    }
    const scale = 1 / Math.sqrt(norm);
    for (let i = 0; i < re.length; i++) { re[i] *= scale; im[i] *= scale; }
    grid.peak = scale;
    kick(im, re, -DT / 2);  // Visscher: im lives half a step ahead of re
    closeWall();
    grid.flux.fill(0);
    step = 0;
    fade = 1;
  }

  // target += amount * H source, with H = -½∇² on a five-point stencil.
  function kick(target, source, amount) {
    const { w, h } = grid;
    const centre = 2 * amount;
    const side = -0.5 * amount;
    for (let y = 1; y < h - 1; y++) {
      let i = y * w + 1;
      let left = source[i - 1];
      let here = source[i];
      for (const end = i + w - 2; i < end; i++) {
        const right = source[i + 1];
        target[i] += centre * here + side * (left + right + source[i - w] + source[i + w]);
        left = here;
        here = right;
      }
    }
  }

  // An infinitely high potential: ψ is zero inside the wall.
  function closeWall() {
    const { w, h, wall, re, im } = grid;
    for (let y = 0; y < h; y++) {
      if (isOpen(y)) continue;
      for (let i = y * w + wall, end = i + WALL; i < end; i++) re[i] = im[i] = 0;
    }
  }

  function advance() {
    const { w, cols, rows, re, im, edges, damp, flux } = grid;
    kick(re, im, DT);
    closeWall();
    kick(im, re, -DT);
    closeWall();
    for (let e = 0; e < edges.length; e++) {
      const i = edges[e];
      re[i] *= damp[e];
      im[i] *= damp[e];
    }
    // Probability current through the screen, j = Im(ψ* dψ/dx), summed over time.
    for (let y = 0, i = PAD * w + PAD + cols - 1; y < rows; y++, i += w) {
      flux[y] += DT * (re[i] * im[i + 1] - im[i] * re[i + 1]);
    }
    step++;
    if (step === grid.best) grid.snapshot = [re.slice(), im.slice(), flux.slice()];
  }

  // --- the dice ---------------------------------------------------------------

  // The flux that went through each row is the chance to land there. Particles
  // that hit the wall never reach the screen and are not counted.
  function finishFlight() {
    let sum = 0;
    const cumulative = [0];
    for (const f of grid.flux) cumulative.push(sum += Math.max(0, f));
    arrivals = cumulative.map((c) => c / sum);
    waiting.push(roll());
    while (owed > 0) { waiting.push(roll()); owed--; }
  }

  function roll() {
    const dice = Math.random();
    let lo = 0;
    let hi = arrivals.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (arrivals[mid] <= dice) lo = mid; else hi = mid;
    }
    const inside = (dice - arrivals[lo]) / (arrivals[hi] - arrivals[lo]);
    return [(lo + inside) / grid.rows, Math.random()];
  }

  function land(list) {
    landings = landings.concat(list);
    const extra = landings.length - 8000;
    if (extra > 0) {
      landings.splice(0, extra);
      forgotten += extra;
    }
  }

  function settle() {
    land(waiting);
    waiting = [];
  }

  function count() {
    note.textContent = 'particles: ' + (forgotten + landings.length);
  }

  // --- pictures ---------------------------------------------------------------

  // Hue is the phase of ψ, on a loop: burnt orange, magenta, deep blue, pale cyan.
  // Brightness is |ψ|. One table of 128 brightnesses by 256 phases.
  const SHADES = 128;
  const table = new Uint32Array(SHADES * 256);
  (function () {
    const stops = [[240, 98, 24], [176, 32, 104], [26, 38, 132], [150, 222, 236]];
    for (let p = 0; p < 256; p++) {
      const at = p / 64;
      const a = stops[at | 0];
      const b = stops[((at | 0) + 1) % 4];
      const t = 0.5 - 0.5 * Math.cos(Math.PI * (at % 1));
      for (let s = 0; s < SHADES; s++) {
        const light = s / (SHADES - 1);
        const white = 0.35 * light ** 4;
        const [r, g, bl] = [0, 1, 2].map((c) => {
          const hue = a[c] + (b[c] - a[c]) * t;
          return BACK[c] + (hue + (255 - hue) * white - BACK[c]) * light;
        });
        table[s * 256 + p] = (255 << 24) | (bl << 16) | (g << 8) | r;
      }
    }
  })();

  function paintWave() {
    const { w, cols, rows, re, im, pixels, peak } = grid;
    // Exposure follows the brightest point, like an eye getting used to the dark,
    // so the faint wave behind the wall can be seen once the bright one has left.
    let top = 0;
    for (let y = PAD; y < PAD + rows; y += 2) {
      for (let i = y * w + PAD, end = i + cols; i < end; i += 2) {
        top = Math.max(top, re[i] * re[i] + im[i] * im[i]);
      }
    }
    const appear = Math.min(1, step / (0.06 * grid.steps));
    const gain = appear * fade / Math.max(Math.sqrt(top), peak * 0.12);
    const turn = 128 / Math.PI;
    for (let y = 0, o = 0; y < rows; y++) {
      for (let i = (y + PAD) * w + PAD, end = i + cols; i < end; i++, o++) {
        const a = re[i] * gain;
        const b = im[i] * gain;
        // |ψ| to the power ½, so that faint fringes still show.
        const shade = Math.min(SHADES - 1, 122 * Math.sqrt(Math.sqrt(a * a + b * b))) | 0;
        pixels[o] = table[shade * 256 + ((Math.atan2(b, a) * turn + 256) & 255)];
      }
    }
    grid.canvas.getContext('2d').putImageData(grid.image, 0, 0);
  }

  function draw() {
    const { width, height, dpr } = api;
    const { wave, strip, chart } = layout;
    const cell = height / grid.rows;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgb(${BACK})`;
    ctx.fillRect(0, 0, width, height);

    paintWave();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(grid.canvas, 0, 0, wave, height);

    ctx.fillStyle = 'rgb(196, 208, 224)';
    const wallX = (grid.wall - PAD) * cell;
    let top = 0;
    for (let y = 0; y <= grid.rows; y++) {
      const open = y === grid.rows || isOpen(y + PAD);
      if (open && y > top) ctx.fillRect(wallX, top * cell, WALL * cell, (y - top) * cell);
      if (open) top = y + 1;
    }

    // The screen.
    ctx.fillStyle = 'rgb(14, 20, 34)';
    ctx.fillRect(wave, 0, strip, height);
    ctx.fillStyle = 'rgba(196, 208, 224, 0.35)';
    ctx.fillRect(wave, 0, 1, height);

    const bins = Math.round(height / 7);
    const counts = new Array(bins).fill(0);
    // The first few dots are drawn larger, or nobody would notice them.
    const radius = (width < 520 ? 0.9 : 1.15) * (1 + Math.exp(-landings.length / 40));
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255, 176, 120, ${landings.length > 1500 ? 0.55 : 0.85})`;
    for (const [at, side] of landings) {
      counts[Math.min(bins - 1, at * bins | 0)]++;
      const x = wave + 4 + side * (strip - 8);
      if (landings.length > 200) {
        ctx.fillRect(x - radius, at * height - radius, 2 * radius, 2 * radius);
      } else {
        ctx.beginPath();
        ctx.arc(x, at * height, radius * 1.15, 0, 2 * Math.PI);
        ctx.fill();
      }
    }

    // Histogram of the landings.
    const left = wave + strip + 6;
    const room = chart - 12;
    const top5 = Math.max(6, ...counts);
    const bar = height / bins;
    ctx.fillStyle = 'rgb(226, 92, 26)';
    counts.forEach((c, i) => {
      if (c) ctx.fillRect(left, i * bar + 0.5, room * c / top5, bar - 1);
    });

    // The odds the wave gave, as a thin line that appears once there are enough dots.
    if (arrivals && landings.length > 60) {
      const scale = room * landings.length / bins / top5 * grid.rows;
      ctx.strokeStyle = `rgba(190, 226, 240, ${Math.min(0.7, landings.length / 700)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let y = 0; y < grid.rows; y++) {
        const odds = arrivals[y + 1] - arrivals[y];
        ctx.lineTo(left + Math.min(room + 4, odds * scale), (y + 0.5) * cell);
      }
      ctx.stroke();
    }

    // The newest particle: a flash where the wave turned into a dot.
    if (flash > 0 && landings.length) {
      const [at, side] = landings[landings.length - 1];
      const x = wave + 4 + side * (strip - 8);
      const glow = ctx.createRadialGradient(x, at * height, 0, x, at * height, 26);
      glow.addColorStop(0, `rgba(255, 226, 196, ${flash})`);
      glow.addColorStop(0.2, `rgba(255, 140, 60, ${0.6 * flash})`);
      glow.addColorStop(1, 'rgba(255, 110, 30, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 26, at * height - 26, 52, 52);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // --- running ----------------------------------------------------------------

  function frame(dt) {
    if (step < grid.steps) {
      let todo = Math.max(1, Math.round(dt * grid.steps / RUN_SECONDS));
      if (owed || again) todo *= 4;
      while (todo-- && step < grid.steps) advance();
      if (step === grid.steps) finishFlight();
    } else {
      fade = Math.max(0, fade - dt * 2.5);
      if (!waiting.length && fade === 0 && flash < 0.3) { again = false; launch(); }
    }
    flash = Math.max(0, flash - dt * 0.9);
    if (waiting.length) {
      land(waiting.splice(0, Math.ceil(waiting.length * 0.05)));
      if (!waiting.length) flash = 1;
      count();
    }
    draw();
  }

  // For a paused sketch: compute the flight in short bursts, so the page stays
  // responsive, then show the moment when the wave is about to reach the screen.
  let burst = 0;
  function still() {
    clearTimeout(burst);
    if (api.playing) return; // frame() carries on from here
    if (step < grid.steps && !arrivals) {
      const until = performance.now() + 10;
      while (step < grid.steps && performance.now() < until) advance();
      burst = setTimeout(still, 0);
      return;
    }
    if (!arrivals) finishFlight();
    if (grid.snapshot) {
      const [re, im, flux] = grid.snapshot;
      grid.re.set(re);
      grid.im.set(im);
      grid.flux.set(flux);
      step = grid.best;
      fade = 1;
    }
    if (landings.length + waiting.length < 2) {
      for (let i = 0; i < 400; i++) waiting.push(roll());
    }
    settle();
    count();
    draw();
  }

  function send(n) {
    if (!api.playing) {
      if (!arrivals) { owed += n; still(); return; }
      for (let i = 0; i < n; i++) waiting.push(roll());
      settle();
      flash = 1;
      count();
      draw();
    } else if (!arrivals) {
      if (n === 1 && !again) again = true; else owed += n;
    } else if (n === 1) {
      // The one in flight lands now, and the next one leaves.
      if (step < grid.steps) waiting.push(roll());
      launch();
    } else {
      for (let i = 0; i < n; i++) waiting.push(roll());
    }
  }

  function restart() {
    arrivals = null;
    landings = [];
    forgotten = 0;
    waiting = [];
    owed = 0;
    again = false;
    flash = 0;
    launch();
    count();
  }

  api.button('Send one', () => send(1));
  api.button('Send 500', () => send(500));
  const door = api.button('Close one slit', () => {
    slits = 3 - slits;
    door.textContent = slits === 2 ? 'Close one slit' : 'Open both';
    restart();
    draw();
    still();
  });
  api.button('Clear', () => { landings = []; forgotten = 0; waiting = []; owed = 0; flash = 0; count(); draw(); });
  const note = api.note();

  makeGrid();
  restart();

  return {
    frame, draw, still,
    resize() {
      // Landings are kept as fractions of the screen height, so they survive.
      const kept = landings;
      const before = forgotten;
      makeGrid();
      restart();
      landings = kept;
      forgotten = before;
      count();
      still();
    },
    get grid() { return grid; },
    get landings() { return landings; },
    advance, launch,
  };
}, {
  ratio: 0.72,
  label: 'Simulation of one quantum particle at a time passing a wall with two slits. '
    + 'The wave spreads and interferes, then each particle lands as a single dot. '
    + 'Many dots build up bright and dark bands.',
});
