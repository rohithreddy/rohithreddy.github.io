/*
 * window.sketch(id, factory, options): a tiny frame for the canvas sketches.
 *
 *   <div class="sketch" id="two-slits" data-height="420"></div>
 *
 * factory(api) sets the sketch up and returns
 *   frame(dt)  advance by dt seconds and draw
 *   draw()     repaint without advancing (after a resize)
 *   still()    draw one good frame, for readers who asked for reduced motion
 *   resize()   optional, the canvas has a new size; draw() follows
 *   recolour() optional, the page changed its colours
 *   onPlay()   optional, Play was pressed
 *
 * Animation runs only while the canvas is on screen and the tab is visible.
 */
(function () {
  'use strict';
  if (window.sketch) return;

  const CSS = `
.sketch canvas { display: block; width: 100%; touch-action: pan-y; }
.sketch-controls { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin-top: .6rem; }
.sketch-controls button, .sketch-controls label, .sketch-controls span {
  font: inherit; color: inherit; font-size: .875rem; line-height: 1.2; min-height: 40px; box-sizing: border-box; }
.sketch-controls button { margin: 0; padding: .4rem .8rem; background: none; cursor: pointer;
  border: 1px solid; border-color: color-mix(in srgb, currentColor 35%, transparent); border-radius: 4px; }
.sketch-controls button:hover { border-color: currentColor; }
.sketch-controls :focus-visible { outline: 2px solid var(--accent, #cf4a0a); outline-offset: 2px; }
.sketch-controls label, .sketch-controls span { display: inline-flex; align-items: center; gap: .6rem; }
.sketch-controls span { opacity: .75; font-variant-numeric: tabular-nums; }
.sketch-controls input { width: 9rem; height: 40px; margin: 0; accent-color: var(--accent, #cf4a0a); }`;

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const scheme = matchMedia('(prefers-color-scheme: dark)');

  function remembered() {
    try { return localStorage.getItem('sketches') === 'play'; } catch { return false; }
  }
  function remember(play) {
    try {
      if (play && motion.matches) localStorage.setItem('sketches', 'play');
      else localStorage.removeItem('sketches');
    } catch { /* private window: just don't remember */ }
  }

  function addStyles() {
    if (document.getElementById('sketch-styles')) return;
    const style = document.createElement('style');
    style.id = 'sketch-styles';
    style.textContent = CSS;
    // First in <head>, so the theme can override any of it.
    document.head.prepend(style);
  }

  function element(tag, props, parent) {
    const el = Object.assign(document.createElement(tag), props);
    if (parent) parent.append(el);
    return el;
  }

  // Any CSS colour, var() and light-dark() included, as [r, g, b].
  const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function resolveColour(host, value) {
    const probe = element('i', { hidden: true }, host);
    probe.style.transition = 'none';
    probe.style.color = value;
    pixel.fillStyle = getComputedStyle(probe).color;
    pixel.fillRect(0, 0, 1, 1);
    probe.remove();
    return Array.from(pixel.getImageData(0, 0, 1, 1).data.slice(0, 3));
  }

  function build(div, factory, options) {
    addStyles();
    const canvas = element('canvas', {}, div);
    const controls = element('div', { className: 'sketch-controls' }, div);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', div.dataset.label || options.label || 'Animated sketch');

    // Pressing Play is a yes for the other sketches too, whatever the system setting says.
    let playing = !motion.matches || remembered();
    let onScreen = false;
    let raf = 0;
    let last = 0;
    let instance = null;

    const api = {
      div, canvas,
      ctx: canvas.getContext('2d'),
      width: 0, height: 0, dpr: 1,
      colours: {}, font: 'sans-serif',
      get playing() { return playing; },
      get calm() { return motion.matches; },
      play() { playing = true; update(); },
      pause() { playing = false; update(); },
      button(text, onClick) {
        const el = element('button', { type: 'button', textContent: text }, controls);
        el.addEventListener('click', onClick);
        return el;
      },
      range(text, attributes, onInput) {
        const label = element('label', { textContent: text }, controls);
        const input = element('input', { type: 'range' }, label);
        for (const name in attributes) input.setAttribute(name, attributes[name]);
        input.addEventListener('input', () => onInput(+input.value));
        return input;
      },
      note() { return element('span', {}, controls); },
    };

    const toggle = api.button('Pause', () => {
      remember(!playing);
      if (playing) { api.pause(); return; }
      if (instance.onPlay) instance.onPlay();
      api.play();
    });

    function tick(now) {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      instance.frame(dt);
    }

    function update() {
      toggle.textContent = playing ? 'Pause' : 'Play';
      const run = playing && onScreen && !document.hidden;
      if (run && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      } else if (!run && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    }

    function measure() {
      const width = Math.round(div.clientWidth);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const full = +div.dataset.height || 420;
      const height = Math.round(Math.min(full, width * (options.ratio || 1)));
      if (!width || (width === api.width && height === api.height && dpr === api.dpr)) return false;
      Object.assign(api, { width, height, dpr });
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.height = height + 'px';
      return true;
    }

    function readTheme() {
      api.colours = {
        ink: resolveColour(div, 'var(--ink, currentColor)'),
        paper: resolveColour(div, 'var(--paper, Canvas)'),
        accent: resolveColour(div, 'var(--accent, #cf4a0a)'),
      };
      api.font = getComputedStyle(div).fontFamily;
      if (instance && instance.recolour) instance.recolour();
    }
    // Read again a little later: the page may fade between its colours.
    function themeChanged() {
      readTheme();
      setTimeout(readTheme, 400);
    }

    measure();
    readTheme();
    instance = factory(api);
    if (!playing) instance.still();

    function fit() {
      if (!measure()) return;
      if (instance.resize) instance.resize();
      instance.draw();
    }
    // In the next frame, as changing the height in here would call this again.
    new ResizeObserver(() => requestAnimationFrame(fit)).observe(div);
    // Zooming, or moving to another screen, can change the pixel ratio alone.
    (function watchRatio() {
      matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
        .addEventListener('change', () => { fit(); watchRatio(); }, { once: true });
    })();
    new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1].isIntersecting;
      update();
    }).observe(canvas);
    document.addEventListener('visibilitychange', update);
    motion.addEventListener('change', () => { if (motion.matches) api.pause(); });
    scheme.addEventListener('change', themeChanged);
    const watcher = new MutationObserver(themeChanged);
    for (const el of [document.documentElement, document.body]) {
      watcher.observe(el, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    }
    update();
    window.sketch.running[id(div)] = instance; // for a look from the console
  }

  const id = (div) => div.id;

  window.sketch = function (name, factory, options) {
    const start = () => {
      const div = document.getElementById(name);
      if (div && !div.querySelector('canvas')) build(div, factory, options || {});
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  };
  window.sketch.running = {};
})();
