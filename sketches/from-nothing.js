// Eternal inflation, drawn from the point of view of someone standing in the dark.
//
// Space between universes grows exponentially: everything drifts away from the centre by
// e^(t). A bubble starts at a point and its wall moves at the speed of light, which in this
// expanding picture gives a radius of L * (e^age - 1), L being the horizon distance. So a bubble
// that starts farther away than L never reaches the centre, and one that starts nearer always
// does. That rule isn't an effect, it falls out of the two formulas.
//
// The inside of such a bubble is an endless, negatively curved universe. Seen from outside, all
// of it fits in a circle, so its galaxies crowd towards the rim (as in Escher's Circle Limit).
window.sketch('from-nothing', (api) => {
  function multiverse(random) {
      const SPEED = 0.27; // horizon times per second
      const RATE = 0.24; // births per horizon area per horizon time
      const COLOURS = [[255, 138, 64], [120, 190, 255], [196, 140, 255], [255, 196, 110], [110, 224, 214], [255, 128, 150]];
      const FATES = {
          stars: 'This one got stars.',
          empty: 'This one grew too fast. Nothing had time to form.',
          crunch: 'This one falls back in on itself.'
      };
      let w = 1;
      let h = 1;
      let L = 100;
      let bubbles = [];
      let foam = [];
      let message = 'Nothing yet. Touch it.';
      let messageAge = 0;
      let inside = null; // the universe that has swallowed the view
      let births = 0;
      let sky = [];
      let nebula = [];

      const say = text => {
          message = text;
          messageAge = 0;
      };

      function galaxies(fate) {
          const list = [];
          const n = fate === 'empty' ? 30 : 420;
          const knots = Array.from({ length: 16 }, () => [Math.acosh(1 + random() * 14), random() * 2 * Math.PI]);
          for (let i = 0; i < n; i++) {
              // Uniform per hyperbolic area, half of them gathered around a few knots.
              let eta = Math.acosh(1 + random() * 34);
              let angle = random() * 2 * Math.PI;
              if (i % 4) {
                  const knot = knots[i % knots.length];
                  eta = Math.abs(knot[0] + (random() + random() - 1) * 0.42);
                  angle = knot[1] + (random() + random() - 1) * 0.5 / Math.max(0.6, Math.sinh(eta));
              }
              const rho = Math.tanh(eta / 2);
              list.push({ x: rho * Math.cos(angle),
                  y: rho * Math.sin(angle),
                  size: (1 - rho * rho) * (0.5 + 2.2 * Math.pow(random(), 5)),
                  warm: random() < 0.35,
                  twinkle: random() * 6.28 });
          }
          return list;
      }

      function radius(b) {
          const grown = L * (Math.exp(b.age) - 1);
          if (b.fate !== 'crunch' || b.age < 1) return grown;
          const left = 1 - (b.age - 1) / 0.9; // turns round and comes back
          return left > 0 ? L * (Math.E - 1) * Math.sqrt(left) * (1 + (b.age - 1) * 0.35) : 0;
      }

      function born(x, y, byHand) {
          const dice = random();
          // One that will swallow the view always gets stars, or its sky would contradict it.
          const swallows = Math.hypot(x, y) < L;
          const fate = swallows || dice < 0.6 ? 'stars' : dice < 0.82 ? 'empty' : 'crunch';
          births++;
          bubbles.push({ x,
              y,
              age: 0.02,
              fate,
              byHand,
              told: false,
              colour: COLOURS[Math.floor(random() * COLOURS.length)],
              galaxies: galaxies(fate),
              r: 0 });
      }

      // A soft round glow, drawn once per colour and then stamped.
      const glows = {};
      function glow(ctx, colour, x, y, size, alpha) {
          const key = colour.join();
          if (!glows[key]) {
              const c = document.createElement('canvas');
              c.width = c.height = 128;
              const g = c.getContext('2d');
              const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
              f.addColorStop(0, `rgba(${key},1)`);
              f.addColorStop(0.25, `rgba(${key},0.42)`);
              f.addColorStop(0.55, `rgba(${key},0.11)`);
              f.addColorStop(1, `rgba(${key},0)`);
              g.fillStyle = f;
              g.fillRect(0, 0, 128, 128);
              glows[key] = c;
          }
          ctx.globalAlpha = alpha;
          ctx.drawImage(glows[key], x - size, y - size, size * 2, size * 2);
          ctx.globalAlpha = 1;
      }
      const WARM = [255, 170, 90];
      const COOL = [130, 170, 255];

      const covered = (x, y) => bubbles.some(b => Math.hypot(x - b.x, y - b.y) < b.r);

      return {
          resize(width, height) {
              w = width;
              h = height;
              L = Math.max(46, Math.min(w, h) * 0.17);
          },
          reset() {
              bubbles = [];
              foam = [];
              inside = null;
              births = 0;
              say('Nothing yet. Touch it.');
          },
          // x, y from the top left corner of the canvas.
          touch(x, y) {
              if (inside) return;
              const px = x - w / 2;
              const py = y - h / 2;
              if (covered(px, py)) {
                  say('There is already a universe there.');
                  return;
              }
              born(px, py, true);
              say(Math.hypot(px, py) < L ? 'Very close. Its wall will reach you.' : 'Something, from nothing.');
          },
          step(seconds) {
              const dt = Math.min(seconds, 0.05) * SPEED;
              const stretch = Math.exp(dt);
              messageAge += seconds;
              for (const b of bubbles) {
                  b.x *= stretch;
                  b.y *= stretch;
                  b.age += dt;
                  b.r = radius(b);
                  if (b.byHand && !b.told && b.age > 0.9) {
                      b.told = true;
                      say(FATES[b.fate]);
                  }
              }
              const corner = Math.hypot(w, h) / 2;
              if (!inside) {
                  inside = bubbles.find(b => b.fate !== 'crunch' && b.r - Math.hypot(b.x, b.y) > corner) || null;
                  if (inside) {
                      inside.since = 0;
                      nebula = Array.from({ length: 9 }, (_, i) => ({ x: (random() - 0.5) * 0.9,
                          y: (random() - 0.5) * 0.7,
                          size: 0.12 + random() * 0.3,
                          alpha: 0.1 + random() * 0.16,
                          own: i % 3 > 0,
                          colour: COLOURS[Math.floor(random() * COLOURS.length)] }));
                      sky = Array.from({ length: Math.round(w * h / 260) }, (_, i) => {
                          // Points strung loosely along a few wandering threads.
                          const thread = i % 14;
                          const u = random() * 2 - 1;
                          const wave = Math.sin(thread * 2.4 + u * (2 + thread % 4)) * 0.45 + ((thread * 0.37) % 1 - 0.5) * 1.5;
                          const loose = i % 5 ? 0.09 : 0.9;
                          const p = [u * 1.1, wave + (random() + random() - 1) * loose];
                          return { x: (thread % 2 ? p[0] : p[1]) * w * 0.6,
                              y: (thread % 2 ? p[1] : p[0]) * h * 0.6,
                              size: 0.5 + 2 * Math.pow(random(), 7),
                              warm: random() < 0.35,
                              twinkle: random() * 6.28 };
                      });
                      say('Now you are inside one. From in here it looks like all there is.');
                  }
              } else {
                  inside.since += seconds;
                  if (inside.since > 10) this.reset();
              }
              bubbles = bubbles.filter(b => b === inside || (b.r > 0 && Math.hypot(b.x, b.y) - b.r < corner + 5));

              // Births, anywhere it is still dark. Never within the horizon: that's left to the reader.
              if (!inside && random() < RATE * dt * (w * h) / (L * L)) {
                  const x = (random() - 0.5) * w;
                  const y = (random() - 0.5) * h;
                  if (Math.hypot(x, y) > L * 1.12 && !covered(x, y)) born(x, y, false);
              }

              // Quantum foam: the many that flicker and don't make it.
              if (foam.length < 80 && random() < 0.6) {
                  foam.push({ x: (random() - 0.5) * w,
                      y: (random() - 0.5) * h,
                      age: 0,
                      life: 0.4 + random() * 1.2,
                      size: 1 + random() * 4 });
              }
              for (const f of foam) {
                  f.x *= stretch;
                  f.y *= stretch;
                  f.age += seconds;
              }
              foam = foam.filter(f => f.age < f.life);
          },
          draw(ctx, time) {
              ctx.globalCompositeOperation = 'source-over';
              ctx.fillStyle = '#05070d';
              ctx.fillRect(0, 0, w, h);
              ctx.save();
              ctx.translate(w / 2, h / 2);
              ctx.lineWidth = 1;
              for (const f of foam) {
                  if (covered(f.x, f.y)) continue;
                  const s = Math.sin(Math.PI * f.age / f.life);
                  ctx.strokeStyle = `rgba(120,160,255,${0.42 * s})`;
                  ctx.beginPath();
                  ctx.arc(f.x, f.y, f.size * s + 0.3, 0, 7);
                  ctx.stroke();
              }
              ctx.globalCompositeOperation = 'lighter';
              for (const b of bubbles) {
                  if (b.r < 0.5) continue;
                  const [r, g, bl] = b.colour;
                  const dying = b.fate === 'crunch' && b.age > 1 ? (b.age - 1) / 0.9 : 0;
                  const fade = b === inside ? Math.min(1, Math.max(0, (10 - b.since) / 2)) : 1;
                  const haze = (b.fate === 'empty' ? 0.14 : 0.3) + dying * 0.45;
                  const fill = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
                  fill.addColorStop(0, `rgba(${r},${g},${bl},${haze * 0.9 * fade})`);
                  fill.addColorStop(0.6, `rgba(${r},${g},${bl},${haze * 0.34 * fade})`);
                  fill.addColorStop(0.97, `rgba(${r},${g},${bl},${haze * 1.5 * fade})`);
                  fill.addColorStop(1, `rgba(${r},${g},${bl},${0.75 * fade})`);
                  ctx.fillStyle = fill;
                  ctx.beginPath();
                  ctx.arc(b.x, b.y, b.r, 0, 7);
                  ctx.fill();
                  ctx.strokeStyle = `rgba(${r},${g},${bl},${0.9 * fade})`;
                  ctx.lineWidth = 1.2;
                  ctx.stroke();

                  // Galaxies light up as the universe cools; an empty one loses them again.
                  let light = Math.min(1, Math.max(0, (b.age - 0.25) * 1.8)) * fade;
                  if (b.fate === 'empty') light *= Math.max(0.12, 1.4 - b.age * 0.6);
                  if (light <= 0) continue;
                  for (const s of b.galaxies) {
                      const x = b.x + s.x * b.r;
                      const y = b.y + s.y * b.r;
                      if (Math.abs(x) > w / 2 + 4 || Math.abs(y) > h / 2 + 4) continue;
                      const size = Math.min(3.2, Math.max(0.45, s.size * b.r * 0.012));
                      const a = light * (0.55 + 0.45 * Math.sin(time * 1.7 + s.twinkle));
                      ctx.fillStyle = s.warm ? `rgba(255,214,170,${a})` : `rgba(225,236,255,${a})`;
                      if (size < 1) {
                          ctx.fillRect(x - size, y - size, size * 2, size * 2);
                          continue;
                      }
                      ctx.beginPath();
                      ctx.arc(x, y, size, 0, 7);
                      ctx.fill();
                      glow(ctx, s.warm ? WARM : COOL, x, y, size * 6, a * 0.5);
                  }
              }
              if (inside) {
                  const light = Math.min(1, inside.since / 2.5, Math.max(0, (10 - inside.since) / 2));
                  const zoom = 1 + inside.since * 0.03;
                  for (const n of nebula) glow(ctx, n.own ? inside.colour : n.colour, n.x * w * zoom, n.y * h * zoom, n.size * w, n.alpha * light);
                  for (const s of sky) {
                      const a = light * (0.6 + 0.4 * Math.sin(time * 1.3 + s.twinkle));
                      ctx.fillStyle = s.warm ? `rgba(255,205,150,${a})` : `rgba(220,232,255,${a})`;
                      ctx.beginPath();
                      ctx.arc(s.x * zoom, s.y * zoom, s.size, 0, 7);
                      ctx.fill();
                      if (s.size < 1.3) continue;
                      glow(ctx, s.warm ? WARM : COOL, s.x * zoom, s.y * zoom, s.size * 7, a * 0.6);
                  }
              }
              ctx.restore();
              ctx.globalCompositeOperation = 'source-over';
          },
          get message() {
              return messageAge < 7 || !births || inside ? message : '';
          },
          get horizon() {
              return L;
          },
          get count() {
              return births;
          }
      };
  }

  const universe = multiverse(Math.random);
  const { canvas, ctx } = api;
  let time = 0;

  function draw() {
    ctx.setTransform(api.dpr, 0, 0, api.dpr, 0, 0);
    universe.draw(ctx, time);
  }

  function tell() {
    if (note.textContent !== universe.message) note.textContent = universe.message;
  }

  function frame(dt) {
    time += dt;
    universe.step(dt);
    draw();
    tell();
  }

  // Readers who asked for less motion get a few universes, already grown.
  function still() {
    universe.reset();
    // Where each begins, in horizons from the middle, and how long it then grows.
    for (const [x, y, steps] of [[-1.2, -0.3, 44], [1.5, 0.5, 33], [0.55, -1.03, 55]]) {
      universe.touch(api.width / 2 + x * universe.horizon, api.height / 2 + y * universe.horizon);
      for (let i = 0; i < steps; i++) universe.step(1 / 30);
    }
    draw();
    note.textContent = 'Press Play, or touch the dark.';
  }

  function touch(x, y) {
    universe.touch(x, y);
    if (api.calm && !api.playing) for (let i = 0; i < 45; i++) universe.step(1 / 30);
    else api.play();
    draw();
    tell();
  }

  canvas.style.cursor = 'pointer';
  canvas.addEventListener('click', (event) => {
    const box = canvas.getBoundingClientRect();
    touch((event.clientX - box.left) * api.width / box.width, (event.clientY - box.top) * api.height / box.height);
  });
  api.button('Make a universe', () => {
    touch(api.width * (0.15 + 0.7 * Math.random()), api.height * (0.15 + 0.7 * Math.random()));
  });
  api.button('Start over', () => {
    universe.reset();
    draw();
    tell();
  });
  const note = api.note();
  note.setAttribute('role', 'status');

  universe.resize(api.width, api.height);

  return {
    frame, draw, still,
    resize() { universe.resize(api.width, api.height); },
  };
}, {
  label: 'Universes appearing as bubbles in the dark, growing, filling with galaxies or collapsing. '
    + 'Touch the dark to start one.',
});
