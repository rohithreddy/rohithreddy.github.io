/*
 * A universe from ripples.
 *
 * The Zel'dovich approximation (1970): the early universe is almost uniform, with
 * tiny random ripples in density. Each speck of matter keeps moving the way the
 * ripples first pushed it, so at growth factor D it sits at
 *     x = q + D ψ(q),     ψ = -∇φ,     ∇²φ = δ
 * where q is where it began and δ is the first ripple field. That one line is
 * enough to make walls, filaments, knots and voids.
 */
sketch('cosmic-web', function (api) {
  'use strict';
  const { ctx } = api;
  const TODAY = 13.8;      // billion years
  const FIRST = 0.1;
  const SECONDS = 16;      // time on screen from the first ripples to today
  const SETS = 10;         // the specks are drawn in turns, one set a frame

  let seed = 1 + Math.floor(Math.random() * 9999);
  let field;               // displacement field, periodic
  let specks;              // q and ψ of every speck, in canvas-independent cells
  let buffer;              // light gathered per pixel
  let age = FIRST;
  let turn = 0;
  let rest = 0;            // frames since the age last changed

  // --- the first ripples ------------------------------------------------------

  // Small seeded generator (mulberry32), so a seed always gives the same universe.
  function random(a) {
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // In-place radix-2 FFT of n values that start at `from`, `stride` apart.
  function fft(re, im, from, stride, n, sign) {
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        const a = from + i * stride;
        const b = from + j * stride;
        let t = re[a]; re[a] = re[b]; re[b] = t;
        t = im[a]; im[a] = im[b]; im[b] = t;
      }
    }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2;
      const angle = sign * 2 * Math.PI / size;
      for (let k = 0; k < half; k++) {
        const c = Math.cos(angle * k);
        const s = Math.sin(angle * k);
        for (let i = k; i < n; i += size) {
          const a = from + i * stride;
          const b = a + half * stride;
          const r = re[b] * c - im[b] * s;
          const m = re[b] * s + im[b] * c;
          re[b] = re[a] - r; im[b] = im[a] - m;
          re[a] += r; im[a] += m;
        }
      }
    }
  }

  function fft2(re, im, w, h, sign) {
    for (let y = 0; y < h; y++) fft(re, im, y * w, 1, w, sign);
    for (let x = 0; x < w; x++) fft(re, im, x, w, h, sign);
  }

  // Cold dark matter: P(k) ~ k T(k)², with the transfer function of Bardeen, Bond,
  // Kaiser and Szalay (1986). The last factor smooths away the smallest ripples,
  // which would have collapsed long ago and only blur a Zel'dovich picture.
  const CELL = 0.8;       // size of a grid cell in Mpc/h
  const SHAPE = 0.2;       // Ω h
  const SMOOTH = 1.5;      // Mpc/h
  function power(k) {
    const q = k / SHAPE;
    const t = Math.log(1 + 2.34 * q) / (2.34 * q)
      * (1 + 3.89 * q + (16.1 * q) ** 2 + (5.46 * q) ** 3 + (6.71 * q) ** 4) ** -0.25;
    return k * t * t * Math.exp(-k * k * SMOOTH * SMOOTH);
  }

  function makeField(w, h) {
    const rand = random(seed);
    const n = w * h;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    // White noise, coloured in Fourier space by the square root of the power.
    for (let i = 0; i < n; i += 2) {
      const r = Math.sqrt(-2 * Math.log(1 - rand()));
      const a = 2 * Math.PI * rand();
      re[i] = r * Math.cos(a);
      re[i + 1] = r * Math.sin(a);
    }
    fft2(re, im, w, h, -1);
    let variance = 0;
    for (let y = 0; y < h; y++) {
      const ky = 2 * Math.PI * (y < h / 2 ? y : y - h) / h;
      for (let x = 0; x < w; x++) {
        const kx = 2 * Math.PI * (x < w / 2 ? x : x - w) / w;
        const i = y * w + x;
        const k2 = kx * kx + ky * ky;
        if (!k2) { re[i] = im[i] = 0; continue; }
        const amp = Math.sqrt(power(Math.sqrt(k2) / CELL));
        const a = re[i] * amp;
        const b = im[i] * amp;
        variance += a * a + b * b;
        // ψ = i k δ / k². Both parts travel in one transform, as ψx + i ψy.
        re[i] = (-kx * b - ky * a) / k2;
        im[i] = (kx * a - ky * b) / k2;
      }
    }
    fft2(re, im, w, h, 1);
    // Scale so that the ripples have contrast σ today (in linear theory).
    const scale = SIGMA / Math.sqrt(variance);
    const x = Float32Array.from(re, (v) => v * scale);
    const y = Float32Array.from(im, (v) => v * scale);
    field = { w, h, x, y };
  }
  const SIGMA = 1.02;      // more, and matter that has crossed smears the filaments

  // Specks start evenly spread (the R2 sequence, shaken a little so that it leaves
  // no pattern of its own), as random clumps would hide the first faint ripples.
  function scatter() {
    const each = api.width < 520 ? 40000 : 85000;
    specks = { each, sets: [] };
  }

  // One set of specks, made when it is first needed.
  function makeSet(number) {
    const { w, h } = field;
    const { each } = specks;
    const data = new Float32Array(each * 4);
    const rand = random(seed + number + 1);
    const shake = 0.7 * Math.sqrt(w * h / each);
    for (let n = 0; n < each; n++) {
      const i = number * each + n;
      const qx = ((0.5 + i * 0.7548776662466927) % 1 * w + rand() * shake) % w;
      const qy = ((0.5 + i * 0.5698402909980532) % 1 * h + rand() * shake) % h;
      const x0 = qx | 0;
      const y0 = qy | 0;
      const fx = qx - x0;
      const fy = qy - y0;
      const x1 = (x0 + 1) % w;
      const y1 = ((y0 + 1) % h) * w;
      const a = y0 * w + x0, b = y0 * w + x1, c = y1 + x0, d = y1 + x1;
      const wa = (1 - fx) * (1 - fy), wb = fx * (1 - fy), wc = (1 - fx) * fy, wd = fx * fy;
      data[n * 4] = qx;
      data[n * 4 + 1] = qy;
      data[n * 4 + 2] = wa * field.x[a] + wb * field.x[b] + wc * field.x[c] + wd * field.x[d];
      data[n * 4 + 3] = wa * field.y[a] + wb * field.y[b] + wc * field.y[c] + wd * field.y[d];
    }
    return data;
  }

  // Growth factor at a given age in a flat universe with 30% matter, 1 today.
  // Ripples grow as t^(2/3) at first; dark energy slows them down later.
  function growth(t) {
    const matter = 0.3;
    const a = (matter / (1 - matter)) ** (1 / 3)
      * Math.sinh(1.5 * Math.sqrt(1 - matter) * t / 14.35) ** (2 / 3);
    const at = (s) => {
      const om = matter / (matter + (1 - matter) * s ** 3);
      const ol = 1 - om;
      return s * 2.5 * om / (om ** (4 / 7) - ol + (1 + om / 2) * (1 + ol / 70));
    };
    return at(a) / at(1);
  }

  // --- light ------------------------------------------------------------------

  // Colour of a pixel by its density: blue-black voids, blue-white filaments.
  const LEVELS = 4096;
  const BRIGHTEST = 24;    // times the mean density
  const table = new Uint32Array(LEVELS);
  (function () {
    const stops = [
      [0, 7, 11, 20], [0.16, 13, 26, 52], [0.36, 36, 74, 128],
      [0.6, 120, 168, 216], [0.8, 214, 228, 240], [1, 255, 246, 232],
    ];
    for (let i = 0; i < LEVELS; i++) {
      const rho = i / LEVELS * BRIGHTEST;
      const v = Math.log1p(rho * 0.9) / Math.log1p(BRIGHTEST * 0.9);
      let s = 1;
      while (s < stops.length - 1 && stops[s][0] < v) s++;
      const a = stops[s - 1];
      const b = stops[s];
      const t = (v - a[0]) / (b[0] - a[0]);
      const [r, g, bl] = [1, 2, 3].map((c) => a[c] + (b[c] - a[c]) * t);
      table[i] = (255 << 24) | (bl << 16) | (g << 8) | r;
    }
  })();

  const COARSE = 6;        // the warm glow of the knots lives on a coarser grid
  function makeBuffer() {
    const { width, height, dpr } = api;
    const scale = Math.min(dpr, Math.sqrt(640000 / (width * height)));
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    const gw = Math.ceil(w / COARSE) + 1;
    const gh = Math.ceil(h / COARSE) + 1;
    const layer = (cw, ch) => {
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const image = new ImageData(cw, ch);
      return { canvas, image, pixels: new Uint32Array(image.data.buffer) };
    };
    buffer = {
      w, h, gw, gh, weight: 0,
      light: new Float32Array((w + 2) * (h + 2)), // one spare pixel all round
      glow: new Float32Array(gw * gh),
      blur: new Float32Array(gw * gh),
      main: layer(w, h),
      warm: layer(gw, gh),
    };
  }

  // Add one set of specks to the light gathered so far. Older light fades, so the
  // picture sharpens when the universe holds still and never lags when it moves.
  function gather(keep) {
    const { w, h, gw, light, glow } = buffer;
    const data = specks.sets[turn] || (specks.sets[turn] = makeSet(turn));
    const D = growth(age);
    const fw = field.w;
    const fh = field.h;
    // The canvas shows a window onto the periodic box, without stretching it.
    const zoom = Math.max(w / fw, h / fh);
    const row = w + 2;
    if (keep < 1) {
      for (let i = 0; i < light.length; i++) light[i] *= keep;
      for (let i = 0; i < glow.length; i++) glow[i] *= keep;
    }
    buffer.weight = buffer.weight * keep + 1;
    for (let i = 0; i < data.length; i += 4) {
      let x = data[i] + D * data[i + 2];
      let y = data[i + 1] + D * data[i + 3];
      if (x < 0) x += fw; else if (x >= fw) x -= fw;
      if (y < 0) y += fh; else if (y >= fh) y -= fh;
      x *= zoom;
      y *= zoom;
      if (x >= w || y >= h) continue;
      // Share each speck between its four nearest pixels.
      const x0 = x | 0;
      const y0 = y | 0;
      const fx = x - x0;
      const fy = y - y0;
      const p = (y0 + 1) * row + x0 + 1;
      light[p] += (1 - fx) * (1 - fy);
      light[p + 1] += fx * (1 - fy);
      light[p + row] += (1 - fx) * fy;
      light[p + row + 1] += fx * fy;
      glow[((y0 / COARSE) | 0) * gw + ((x0 / COARSE) | 0)]++;
    }
    turn = (turn + 1) % SETS;
  }

  function paint() {
    const { w, h, gw, gh, light, glow, blur, main, warm, weight } = buffer;
    const zoom = Math.max(w / field.w, h / field.h);
    const mean = weight * specks.each / (field.w * field.h * zoom * zoom);
    const gain = LEVELS / BRIGHTEST / mean;
    // Where specks are few, average over 3 x 3 pixels, or their graininess would
    // look like structure. Dense places keep every detail.
    const row = w + 2;
    const sharp = 1 / (9 * 2.5 * mean);
    for (let y = 0, o = 0; y < h; y++) {
      const from = (y + 1) * row + 1;
      let before = light[from - 1 - row] + light[from - 1] + light[from - 1 + row];
      let here = light[from - row] + light[from] + light[from + row];
      for (let i = from, end = from + w; i < end; i++, o++) {
        const after = light[i + 1 - row] + light[i + 1] + light[i + 1 + row];
        const box = before + here + after;
        before = here;
        here = after;
        const t = Math.min(1, box * sharp);
        const level = (box / 9 + (light[i] - box / 9) * t * t) * gain;
        main.pixels[o] = table[level < LEVELS ? level | 0 : LEVELS - 1];
      }
    }
    main.canvas.getContext('2d').putImageData(main.image, 0, 0);

    // Knots: where the density averaged over a small patch is high, matter has
    // fallen in from every side. They glow burnt orange.
    const patch = 1 / (mean * COARSE * COARSE);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        let sum = 0;
        let parts = 0;
        for (let v = Math.max(0, y - 1); v <= Math.min(gh - 1, y + 1); v++) {
          for (let u = Math.max(0, x - 1); u <= Math.min(gw - 1, x + 1); u++) {
            const share = (u === x ? 2 : 1) * (v === y ? 2 : 1);
            sum += share * glow[v * gw + u];
            parts += share;
          }
        }
        blur[y * gw + x] = sum / parts * patch;
      }
    }
    for (let i = 0; i < blur.length; i++) {
      const heat = Math.min(1, Math.max(0, (blur[i] - KNOT) / (2.2 * KNOT)));
      warm.pixels[i] = ((255 * Math.sqrt(heat)) << 24) | (44 << 16) | (122 << 8) | 250;
    }
    warm.canvas.getContext('2d').putImageData(warm.image, 0, 0);

    const { canvas } = api;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(main.canvas, 0, 0, canvas.width, canvas.height);
    const s = canvas.width / w * COARSE;
    // Tint the filaments, then let a little of the warmth spill over.
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(warm.canvas, 0, 0, gw * s, gh * s);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.22;
    ctx.drawImage(warm.canvas, 0, 0, gw * s, gh * s);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  const KNOT = 3;

  // --- running ----------------------------------------------------------------

  // The whole picture at the current age, at once. Fewer sets are quicker but coarser.
  function draw(sets = SETS) {
    buffer.light.fill(0);
    buffer.glow.fill(0);
    buffer.weight = 0;
    for (let i = 0; i < sets; i++) gather(1);
    paint();
  }

  function frame(dt) {
    if (age < TODAY) {
      // Ease out: the last billion years go by slowly.
      const left = 1 - age / TODAY;
      age = Math.min(TODAY, age + dt * TODAY / SECONDS * Math.min(1, 0.12 + 3 * left));
      rest = 0;
      slider.value = age;
      count();
    } else if (++rest > 90) {
      api.pause();         // nothing more to add: let the reader's machine rest
      return;
    }
    gather(rest ? 0.98 : 0.9);
    paint();
  }

  function count() {
    note.textContent = `${age.toFixed(1)} billion years, seed ${seed}`;
  }

  function makeUniverse() {
    const wide = api.width / api.height > 1.3;
    makeField(wide ? 512 : 256, 256);
    scatter();
  }

  function begin() {
    age = FIRST;
    rest = 0;
    slider.value = age;
    count();
    draw(api.calm ? SETS : 2);
  }

  api.button('New universe', () => {
    seed = 1 + Math.floor(Math.random() * 9999);
    makeUniverse();
    if (api.calm && !api.playing) still();
    else if (api.playing || age >= TODAY) { begin(); api.play(); }
    else { count(); draw(); }
  });
  const slider = api.range('Age', { min: FIRST, max: TODAY, step: 0.05 }, (value) => {
    api.pause();
    age = value;
    count();
    draw();
  });
  const note = api.note();

  function still() {
    age = TODAY;
    slider.value = age;
    count();
    draw();
  }

  makeUniverse();
  makeBuffer();
  begin();

  return {
    frame, draw, still,
    onPlay() { if (age >= TODAY) begin(); },
    resize() {
      const wide = api.width / api.height > 1.3;
      if ((field.w === 512) !== wide) makeUniverse();
      makeBuffer();
    },
  };
}, {
  ratio: 1,
  label: 'Simulation of matter in the universe gathering from faint ripples '
    + 'into a web of filaments, bright knots and dark voids.',
});
