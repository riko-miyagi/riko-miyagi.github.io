// Small enhancements; the page works fully without them.
// 1. The header is clear over the night sky and turns solid once the page scrolls. On
//    phones the section links fold into a menu.
// 2. Motion: the mountains drift at different speeds as the page scrolls, the experience
//    timeline fills in as you read, and blocks fade up as they come into view. The hero gets
//    stars and falling snow, and the projects banner a slowly shifting contour map.
//    With Reduce Motion on, all of it holds still.
// 3. The header nav marks the section in view, and the language switch opens that same
//    section in the other language.
// 4. The grid carbon chart gets a crosshair and tooltip, read from its own data table.
// 5. The snow chart's dots get a tooltip, also read from its own data table.
(() => {
  'use strict';

  const root = document.documentElement;
  // Tells the page's inline fallback that this script ran (otherwise it shows everything).
  root.classList.add('site-ready');
  const onChange = (query, fn) => (query.addEventListener ? query.addEventListener('change', fn) : query.addListener(fn));
  // Reduce Motion. The setting is read only here and in its change listener; everything
  // else checks `calm`. (In Chrome, reading .matches between a settings change and the
  // change event, as an animation loop would every frame, swallows the event.)
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let calm = reduce.matches;
  const onCalmChange = [];
  onChange(reduce, () => {
    calm = reduce.matches;
    onCalmChange.forEach((fn) => fn());
  });

  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  // mulberry32: a small seeded random generator, so the stars and contours come out the
  // same on every visit.
  const seeded = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /* ---------- Header and phone menu ---------- */

  const header = document.querySelector('.site-header');
  const toggle = document.querySelector('.nav-toggle');
  const nav = document.getElementById('site-nav');
  const narrow = window.matchMedia('(max-width: 47.99rem)');
  let menuOpen = false;

  const paintHeader = () => {
    if (header) header.classList.toggle('is-solid', menuOpen || window.scrollY > 8);
  };

  const setMenu = (open) => {
    menuOpen = open;
    header.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    paintHeader();
  };

  if (header && toggle && nav) {
    toggle.hidden = false;
    toggle.addEventListener('click', () => setMenu(!menuOpen));
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !menuOpen) return;
      const inside = header.contains(document.activeElement);
      setMenu(false);
      if (inside) toggle.focus();
    });
    document.addEventListener('pointerdown', (e) => { if (menuOpen && !header.contains(e.target)) setMenu(false); });
    onChange(narrow, () => { if (!narrow.matches && menuOpen) setMenu(false); });
  }

  /* ---------- Scroll: parallax mountains, the timeline's fill ---------- */

  // data-depth is the share of the scroll each layer lags behind, so the far ridge, with
  // the largest, seems to move slowest.
  const hero = document.querySelector('.hero');
  const layers = [...document.querySelectorAll('.hero [data-depth]')].map((el) => ({ el, depth: +el.dataset.depth || 0 }));
  const timeline = document.querySelector('.timeline');
  const stops = timeline ? [...timeline.querySelectorAll('.tl-entry')] : [];

  let ticking = false;
  const onScroll = () => {
    ticking = false;
    const y = window.scrollY;
    paintHeader();

    if (calm) {
      layers.forEach(({ el }) => el.style.removeProperty('--par'));
    } else if (hero && y <= hero.offsetHeight) {
      layers.forEach(({ el, depth }) => el.style.setProperty('--par', (y * depth).toFixed(1)));
    }

    if (timeline) {
      // The line fills down to 60% of the way down the screen, and each dot lights up as the
      // fill reaches it. With Reduce Motion on, the line is simply full.
      const mark = window.innerHeight * 0.6;
      const box = timeline.getBoundingClientRect();
      const inset = 14; // the line starts at the first dot, 0.9rem below the list's top
      const progress = calm ? 1 : Math.min(1, Math.max(0, (mark - box.top - inset) / Math.max(1, box.height - inset)));
      timeline.style.setProperty('--progress', progress.toFixed(4));
      stops.forEach((li) => li.classList.toggle('is-reached', calm || li.getBoundingClientRect().top + 19 <= mark));
    }
  };
  const requestScroll = () => {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  };
  window.addEventListener('scroll', requestScroll, { passive: true });
  window.addEventListener('resize', requestScroll);
  onCalmChange.push(requestScroll);
  onScroll();

  /* ---------- Scroll-in reveals ---------- */

  // Blocks marked data-reveal start hidden (in CSS, only when motion is allowed) and fade up
  // as they come into view. Once one has landed its data-reveal is removed, so the card's
  // own hover transitions take over again.
  const reveals = [...document.querySelectorAll('[data-reveal]')];
  if (!('IntersectionObserver' in window)) {
    root.classList.add('reveal-all');
  } else if (reveals.length) {
    const land = (el) => {
      if (el.classList.contains('is-in')) return;
      el.classList.add('is-in');
      const delay = 90 * (parseFloat(el.style.getPropertyValue('--i')) || 0);
      setTimeout(() => { el.removeAttribute('data-reveal'); el.classList.remove('is-in'); }, 1100 + delay);
    };
    const seen = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        // The photo strip scrolls sideways on phones, so its photos come in together.
        const group = entry.target.closest('.photos');
        (group ? [...group.querySelectorAll('[data-reveal]')] : [entry.target]).forEach((el) => { land(el); seen.unobserve(el); });
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    reveals.forEach((el) => seen.observe(el));
  }

  /* ---------- Canvas scenes: the night sky, the contour map ---------- */

  // Runs a scene's draw(seconds) about `fps` times a second while `target` is on screen and
  // the tab is visible. With Reduce Motion on it draws one still frame instead.
  function run(target, fps, scene) {
    let visible = false, raf = 0, last = -Infinity;
    const loop = (now) => {
      raf = 0;
      if (!visible || document.hidden || calm) return;
      if (now - last >= 1000 / fps - 4) { last = now; scene.draw(now / 1000); }
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (calm) scene.still();
      else if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    scene.resize();
    scene.still();
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; start(); }).observe(target);
    document.addEventListener('visibilitychange', start);
    onCalmChange.push(start);
    if ('ResizeObserver' in window) {
      let size = `${target.clientWidth}x${target.clientHeight}`;
      new ResizeObserver(() => {
        const next = `${target.clientWidth}x${target.clientHeight}`;
        if (next === size) return;
        size = next;
        scene.resize();
        if (calm || !visible) scene.still();
        else scene.draw(performance.now() / 1000);
      }).observe(target);
    }
  }

  const fitCanvas = (canvas, ctx, w, h) => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  // The night sky: stars twinkle behind the mountains, and snow drifts down in front of the
  // far ridges, behind the nearest one.
  function sky() {
    const holder = hero && hero.querySelector('.hero-sky');
    if (!holder) return;
    const back = make('canvas', 'stars'), front = make('canvas', 'snow-front');
    const bc = back.getContext('2d'), fc = front.getContext('2d');
    if (!bc || !fc) return;
    holder.prepend(back);
    holder.append(front);
    let w = 0, h = 0, stars = [], flakes = [], prev = 0, frame = 0;

    const flake = (anywhere) => {
      const r = 0.6 + Math.random() ** 2.2 * 1.9;
      return {
        x: Math.random() * w,
        y: anywhere ? Math.random() * h : -4,
        r,
        fall: 9 + r * 13,
        sway: 4 + Math.random() * 14,
        freq: 0.25 + Math.random() * 0.6,
        phase: Math.random() * 6.283,
        a: 0.3 + Math.random() * 0.5,
      };
    };

    const drawStars = (t, still) => {
      bc.clearRect(0, 0, w, h);
      for (const s of stars) {
        bc.globalAlpha = s.a * (still ? 1 : 0.68 + 0.32 * Math.sin(t * s.speed + s.phase));
        bc.fillStyle = s.warm ? '#ffd9c4' : '#e8f0ff';
        bc.beginPath();
        bc.arc(s.x, s.y, s.r, 0, 6.283);
        bc.fill();
      }
      bc.globalAlpha = 1;
    };

    const drawSnow = (t, still) => {
      const dt = still ? 0 : Math.min(0.1, Math.max(0, t - prev));
      prev = t;
      fc.clearRect(0, 0, w, h);
      fc.fillStyle = '#f2f6ff';
      for (const f of flakes) {
        f.y += f.fall * dt;
        f.x += 5 * dt; // a light wind
        if (f.y > h + 4) Object.assign(f, flake(false));
        if (f.x > w + 20) f.x -= w + 40;
        fc.globalAlpha = f.a;
        fc.beginPath();
        fc.arc(f.x + (still ? 0 : Math.sin(t * f.freq + f.phase) * f.sway), f.y, f.r, 0, 6.283);
        fc.fill();
      }
      fc.globalAlpha = 1;
    };

    run(hero, 30, {
      resize() {
        w = holder.clientWidth;
        h = holder.clientHeight;
        fitCanvas(back, bc, w, h);
        fitCanvas(front, fc, w, h);
        const rand = seeded(11);
        stars = Array.from({ length: Math.min(420, Math.round((w * h) / 3200)) }, () => ({
          x: rand() * w,
          y: h * 0.72 * rand() ** 1.5, // thicker near the top of the sky
          r: 0.35 + rand() ** 3 * 1.2,
          a: 0.35 + rand() * 0.6,
          speed: 0.6 + rand() * 1.8,
          phase: rand() * 6.283,
          warm: rand() < 0.12,
        }));
        flakes = Array.from({ length: Math.min(240, Math.round((w * h) / 6500)) }, () => flake(true));
      },
      draw(t) {
        drawSnow(t, false);
        if (frame++ % 3 === 0) drawStars(t, false); // stars change slowly; 10 frames a second is plenty
      },
      still() {
        drawSnow(0, true);
        drawStars(0, true);
      },
    });
  }

  // Improved Perlin noise in three dimensions (two for the map, one for time).
  function perlin(rand) {
    const order = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const p = new Uint8Array(512);
    for (let i = 0; i < 512; i++) p[i] = order[i & 255];
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const lerp = (a, b, t) => a + t * (b - a);
    const grad = (hash, x, y, z) => {
      const g = hash & 15, u = g < 8 ? x : y, v = g < 4 ? y : g === 12 || g === 14 ? x : z;
      return (g & 1 ? -u : u) + (g & 2 ? -v : v);
    };
    return (x, y, z) => {
      const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
      const X = fx & 255, Y = fy & 255, Z = fz & 255;
      x -= fx; y -= fy; z -= fz;
      const u = fade(x), v = fade(y), w = fade(z);
      const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
      return lerp(
        lerp(lerp(grad(p[AA], x, y, z), grad(p[BA], x - 1, y, z), u), lerp(grad(p[AB], x, y - 1, z), grad(p[BB], x - 1, y - 1, z), u), v),
        lerp(lerp(grad(p[AA + 1], x, y, z - 1), grad(p[BA + 1], x - 1, y, z - 1), u), lerp(grad(p[AB + 1], x, y - 1, z - 1), grad(p[BB + 1], x - 1, y - 1, z - 1), u), v),
        w,
      );
    };
  }

  // The projects banner: contour lines of a noise "terrain" that slowly reshapes itself,
  // traced with marching squares. Every fourth line is brighter, like index contours.
  function contours() {
    const banner = document.querySelector('.banner');
    if (!banner) return;
    const canvas = make('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof Path2D !== 'function') return;
    canvas.setAttribute('aria-hidden', 'true');
    banner.prepend(canvas);
    const noise = perlin(seeded(5));
    const FREQ = 1 / 300, LO = -0.56, STEP = 0.08, LEVELS = 15;
    // Which cell edges each corner pattern's line crosses: 0 top, 1 right, 2 bottom, 3 left.
    const SEGS = [[], [3, 2], [2, 1], [3, 1], [0, 1], [3, 0, 2, 1], [0, 2], [3, 0], [3, 0], [0, 2], [0, 1, 3, 2], [0, 1], [3, 1], [2, 1], [3, 2], []];
    let w = 0, h = 0, cell = 8, cols = 0, rows = 0, field = new Float32Array(0);

    const draw = (t) => {
      const z = t * 0.035;
      const span = cols + 1;
      for (let j = 0; j <= rows; j++) {
        for (let i = 0; i <= cols; i++) {
          const x = i * cell * FREQ, y = j * cell * FREQ;
          field[j * span + i] = (noise(x, y, z) + 0.5 * noise(2 * x + 5.2, 2 * y + 1.3, z * 1.6) + 0.25 * noise(4 * x + 9.7, 4 * y + 3.1, z * 2.3)) / 1.75;
        }
      }
      const faint = new Path2D(), bright = new Path2D();
      for (let j = 0; j < rows; j++) {
        const y0 = j * cell;
        for (let i = 0; i < cols; i++) {
          const x0 = i * cell;
          const a = field[j * span + i], b = field[j * span + i + 1], c = field[(j + 1) * span + i + 1], d = field[(j + 1) * span + i];
          const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
          const k0 = Math.max(0, Math.ceil((lo - LO) / STEP)), k1 = Math.min(LEVELS - 1, Math.floor((hi - LO) / STEP));
          for (let k = k0; k <= k1; k++) {
            const L = LO + k * STEP;
            const segs = SEGS[(a > L ? 8 : 0) | (b > L ? 4 : 0) | (c > L ? 2 : 0) | (d > L ? 1 : 0)];
            const path = k % 4 === 0 ? bright : faint;
            for (let s = 0; s < segs.length; s += 2) {
              for (let e = 0; e < 2; e++) {
                const edge = segs[s + e];
                const px = edge === 0 ? x0 + ((L - a) / (b - a)) * cell : edge === 1 ? x0 + cell : edge === 2 ? x0 + ((L - d) / (c - d)) * cell : x0;
                const py = edge === 0 ? y0 : edge === 1 ? y0 + ((L - b) / (c - b)) * cell : edge === 2 ? y0 + cell : y0 + ((L - a) / (d - a)) * cell;
                if (e === 0) path.moveTo(px, py);
                else path.lineTo(px, py);
              }
            }
          }
        }
      }
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(156, 203, 255, 0.12)';
      ctx.stroke(faint);
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = 'rgba(156, 203, 255, 0.28)';
      ctx.stroke(bright);
      banner.classList.add('has-topo');
    };

    run(banner, 20, {
      resize() {
        w = banner.clientWidth;
        h = banner.clientHeight;
        cell = w < 700 ? 12 : 8;
        cols = Math.ceil(w / cell);
        rows = Math.ceil(h / cell);
        field = new Float32Array((cols + 1) * (rows + 1));
        fitCanvas(canvas, ctx, w, h);
      },
      draw,
      still() { draw(40); },
    });
  }

  if ('IntersectionObserver' in window && document.createElement('canvas').getContext) {
    sky();
    contours();
  }

  /* ---------- Nav: the section in view ---------- */

  // aria-current on the link for the section crossing the middle of the viewport. Every
  // section is watched, so the hero, which has no nav link, clears the mark.
  const links = [...document.querySelectorAll('.site-nav a[href^="#"]')];
  const linkFor = new Map(links.map((a) => [a.hash.slice(1), a]));
  const watched = [...document.querySelectorAll('main > section[id]')];
  const swap = document.querySelector('.lang-switch');
  const swapBase = swap ? swap.getAttribute('href').split('#')[0] : '';
  if ('IntersectionObserver' in window && watched.length) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const id = entry.target.id;
        links.forEach((a) => a.removeAttribute('aria-current'));
        const link = linkFor.get(id);
        if (link) link.setAttribute('aria-current', 'true');
        // Both pages share section ids, so switching language keeps the reader's place.
        if (swap) swap.setAttribute('href', id === 'top' ? swapBase : `${swapBase}#${id}`);
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    watched.forEach((el) => observer.observe(el));
  }

  /* ---------- Charts ---------- */

  // The chart's spoken and tooltip text, in the page's language.
  const TEXT = root.lang === 'ja'
    ? {
      label: '年別の電力のCO2排出係数',
      year: (y) => `${y}年`,
      values: (y, list) => `${y}年：${list.join('、')}（発電量1キロワット時あたりのグラム数）`,
    }
    : {
      label: 'Grid carbon intensity by year',
      year: (y) => String(y),
      values: (y, list) => `${y}: ${list.join(', ')} grams per kilowatt-hour`,
    };

  // The same for the snow chart: one spring at a time.
  const SNOW = root.lang === 'ja'
    ? {
      label: '新潟県の冬の積雪と春の水力発電量（年別）',
      year: (y) => `${y}年の春`,
      snow: '前の冬の最深積雪', hydro: '3〜5月の水力発電量',
      snowValue: (v) => `例年の${v}%`, hydroValue: (v) => `${v}GWh`,
      values: (y, s, h) => `${y}年の春：前の冬の最深積雪は例年の${s}%、3〜5月の水力発電量は${h}GWh`,
    }
    : {
      label: 'Niigata’s winter snow and spring hydro, by year',
      year: (y) => `Spring ${y}`,
      snow: 'Deepest snow', hydro: 'Hydro, Mar–May',
      snowValue: (v) => `${v}% of typical`, hydroValue: (v) => `${v} GWh`,
      values: (y, s, h) => `Spring ${y}: deepest snow the winter before ${s}% of typical, hydro generation ${h} GWh`,
    };

  const KEYS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5, Home: -Infinity, End: Infinity };

  // Show `tip` beside a vertical line at x, centred on y. When neither side has room
  // (narrow phones), lift it above the plot, whose top edge is `plotTop`. There it covers
  // the caption, not the lines, the controls under the chart or the text after it.
  function placeBeside(tip, box, x, y, plotTop) {
    tip.hidden = false;
    const bw = box.clientWidth, bh = box.clientHeight, tw = tip.offsetWidth, th = tip.offsetHeight;
    let left, top;
    if (x + 16 + tw <= bw) left = x + 16;
    else if (x - 16 - tw >= 0) left = x - 16 - tw;
    if (left === undefined) {
      left = Math.min(Math.max(0, x - tw / 2), Math.max(0, bw - tw));
      top = Math.max(0, plotTop - th - 8);
    } else {
      top = Math.min(Math.max(0, y - th / 2), Math.max(0, bh - th));
    }
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  /* Line chart: the plot is also a slider over the years, so screen readers hear each
     year's values as the arrow keys move it. It only becomes one here, so without this
     script it isn't a focusable control that ignores its keys. */
  document.querySelectorAll('[data-chart]').forEach((chart) => {
    const plot = chart.querySelector('.chart-plot');
    const tip = chart.querySelector('.tip');
    const table = chart.querySelector('table');
    if (!plot || !tip || !table) return;
    const y0 = +plot.dataset.y0, y1 = +plot.dataset.y1, vmax = +plot.dataset.vmax;
    const series = [...table.tHead.rows[0].cells].slice(1).map((th) => ({ name: th.textContent, key: th.dataset.key }));
    const rows = [...table.tBodies[0].rows].map((tr) => ({
      year: +tr.cells[0].textContent,
      values: [...tr.cells].slice(1).map((td) => +(td.dataset.v || td.textContent)),
    }));
    const fmt = (v) => Math.round(v).toLocaleString('en-US');
    // A year's series, largest value first, as both the tooltip and the slider read them.
    const ranked = (row) => series.map((_, k) => k).sort((a, b) => row.values[b] - row.values[a]);

    const cross = make('span', 'crosshair');
    const markers = series.map((s) => make('span', `marker ${s.key}`));
    [cross, ...markers].forEach((el) => { el.hidden = true; });
    plot.append(cross, ...markers);
    let current = rows.length - 1;

    const announce = (i) => {
      const row = rows[i];
      plot.setAttribute('aria-valuenow', String(row.year));
      plot.setAttribute('aria-valuetext', TEXT.values(row.year, ranked(row).map((k) => `${series[k].name} ${fmt(row.values[k])}`)));
    };
    Object.entries({ role: 'slider', tabindex: 0, 'aria-label': TEXT.label, 'aria-orientation': 'horizontal', 'aria-valuemin': y0, 'aria-valuemax': y1 })
      .forEach(([name, value]) => plot.setAttribute(name, String(value)));
    announce(current);

    const render = (i) => {
      current = i;
      const row = rows[i];
      const x = ((row.year - y0) / (y1 - y0)) * 100;
      cross.hidden = false;
      cross.style.left = `${x}%`;
      markers.forEach((m, k) => {
        m.hidden = false;
        m.style.left = `${x}%`;
        m.style.top = `${100 - (row.values[k] / vmax) * 100}%`;
      });

      const values = make('table');
      ranked(row).forEach((k) => {
        const tr = values.insertRow();
        tr.insertCell().append(make('i', series[k].key), series[k].name);
        tr.insertCell().textContent = fmt(row.values[k]);
      });
      tip.replaceChildren(make('strong', '', TEXT.year(row.year)), values);

      const c = chart.getBoundingClientRect(), p = plot.getBoundingClientRect();
      placeBeside(tip, chart, p.left - c.left + (x / 100) * p.width, p.top - c.top + p.height * 0.5, p.top - c.top);
      announce(i);
    };
    const clear = () => {
      [cross, ...markers].forEach((el) => { el.hidden = true; });
      tip.hidden = true;
    };
    const at = (e) => {
      const p = plot.getBoundingClientRect();
      const f = Math.min(1, Math.max(0, (e.clientX - p.left) / p.width));
      return Math.round(f * (rows.length - 1));
    };

    plot.addEventListener('pointermove', (e) => render(at(e)));
    plot.addEventListener('pointerdown', (e) => render(at(e)));
    plot.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') clear(); });
    plot.addEventListener('focus', () => { if (plot.matches(':focus-visible')) render(current); });
    plot.addEventListener('blur', clear);
    plot.addEventListener('keydown', (e) => {
      const step = KEYS[e.key];
      if (step === undefined) return;
      e.preventDefault();
      render(Math.min(rows.length - 1, Math.max(0, current + step)));
    });
    // Escape, or a tap anywhere outside the chart, closes the tooltip.
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') clear(); });
    document.addEventListener('pointerdown', (e) => { if (!chart.contains(e.target)) clear(); });
  });

  /* Snow chart: pointing near a dot shows that spring, so the pointer only has to be
     closest, within 24px for a mouse and 40px for a finger. The plot is also a slider over
     the springs in year order, like the line chart's. */
  document.querySelectorAll('[data-scatter]').forEach((chart) => {
    const plot = chart.querySelector('.chart-plot');
    const tip = chart.querySelector('.tip');
    const table = chart.querySelector('table');
    const dots = [...chart.querySelectorAll('.dot')];
    if (!plot || !tip || !table) return;
    const rows = [...table.tBodies[0].rows].map((tr) => ({
      year: +tr.cells[0].textContent,
      snow: +tr.cells[1].dataset.v,
      hydro: +tr.cells[2].dataset.v,
    }));
    if (!rows.length || rows.length !== dots.length) return;
    const fmt = (v) => Math.round(v).toLocaleString('en-US');
    let current = rows.length - 1;

    const announce = (i) => {
      const row = rows[i];
      plot.setAttribute('aria-valuenow', String(row.year));
      plot.setAttribute('aria-valuetext', SNOW.values(row.year, fmt(row.snow), fmt(row.hydro)));
    };
    Object.entries({ role: 'slider', tabindex: 0, 'aria-label': SNOW.label, 'aria-orientation': 'horizontal', 'aria-valuemin': rows[0].year, 'aria-valuemax': rows.at(-1).year })
      .forEach(([name, value]) => plot.setAttribute(name, String(value)));
    announce(current);

    const render = (i) => {
      current = i;
      const row = rows[i];
      dots.forEach((d, k) => d.classList.toggle('is-on', k === i));
      const values = make('table');
      [[SNOW.snow, SNOW.snowValue(fmt(row.snow))], [SNOW.hydro, SNOW.hydroValue(fmt(row.hydro))]].forEach(([name, value]) => {
        const tr = values.insertRow();
        tr.insertCell().textContent = name;
        tr.insertCell().textContent = value;
      });
      tip.replaceChildren(make('strong', '', SNOW.year(row.year)), values);
      const c = chart.getBoundingClientRect(), d = dots[i].getBoundingClientRect(), p = plot.getBoundingClientRect();
      placeBeside(tip, chart, d.left + d.width / 2 - c.left, d.top + d.height / 2 - c.top, p.top - c.top);
      announce(i);
    };
    const clear = () => {
      dots.forEach((d) => d.classList.remove('is-on'));
      tip.hidden = true;
    };
    const nearest = (e) => {
      let best = -1, reach = e.pointerType === 'mouse' ? 24 : 40;
      dots.forEach((d, k) => {
        const b = d.getBoundingClientRect();
        const away = Math.hypot(e.clientX - (b.left + b.width / 2), e.clientY - (b.top + b.height / 2));
        if (away <= reach) { best = k; reach = away; }
      });
      return best;
    };
    const point = (e) => { const i = nearest(e); if (i >= 0) render(i); else clear(); };

    plot.addEventListener('pointermove', point);
    plot.addEventListener('pointerdown', point);
    plot.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') clear(); });
    plot.addEventListener('focus', () => { if (plot.matches(':focus-visible')) render(current); });
    plot.addEventListener('blur', clear);
    plot.addEventListener('keydown', (e) => {
      const step = KEYS[e.key];
      if (step === undefined) return;
      e.preventDefault();
      render(Math.min(rows.length - 1, Math.max(0, current + step)));
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') clear(); });
    document.addEventListener('pointerdown', (e) => { if (!chart.contains(e.target)) clear(); });
  });
})();
