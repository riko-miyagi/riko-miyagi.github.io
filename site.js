// Small enhancements; the page works fully without them.
// 1. The header nav marks the section currently in view, and the language switch opens
//    that same section in the other language.
// 2. The grid carbon chart gets a crosshair and tooltip, read from its own data table.
// 3. The snow chart's dots get a tooltip, also read from its own data table.
// 4. So do the snow stripes, one winter per stripe.
// 5. The snow project's typical year plays once when it comes into view, with a button to
//    pause and play it again, and its rows become a slider over the days.
// 6. The snow card's three charts get tabs, so one shows at a time.
(() => {
  'use strict';

  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  // The chart's spoken and tooltip text, in the page's language.
  const TEXT = document.documentElement.lang === 'ja'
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
  const SNOW = document.documentElement.lang === 'ja'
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

  // And for the snow stripes: one winter at a time, named by its two years.
  const yy = (y) => String(y + 1).slice(2);
  const STRIPES = document.documentElement.lang === 'ja'
    ? {
      label: '冬ごとの降雪量（例年との比較）',
      winter: (y) => `${y}/${yy(y)}年の冬`,
      snow: '降雪量', value: (v) => `例年の${v}%`,
      values: (y, v, n) => `${y}/${yy(y)}年の冬：降雪量は例年の${v}%（${n}か所の平均）`,
    }
    : {
      label: 'Snowfall each winter, compared with a typical winter',
      winter: (y) => `Winter ${y}–${yy(y)}`,
      snow: 'Snowfall', value: (v) => `${v}% of typical`,
      values: (y, v, n) => `Winter ${y}–${yy(y)}: ${v}% of a typical winter’s snowfall, averaged over ${n} stations`,
    };

  // And for the typical year: one day at a time, from October to September.
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const POWER = document.documentElement.lang === 'ja'
    ? {
      label: '新潟県の平均的な1年（日ごと）',
      play: '1年を再生', again: 'もう一度再生', pause: '一時停止', resume: '再開',
      month: (m) => `${m}月`,
      date: (m, d) => `${m}月${d}日`,
      snow: (v) => `${v}cm`, flow: (v) => `${v}m³/s`, power: (m, v) => `${m}月：${v}GWh`,
      values: (m, d, s, f, p) => `${m}月${d}日：積雪${s}cm、川の流量${f}m³/s、${m}月の水力発電量${p}GWh`,
    }
    : {
      label: 'A typical year in Niigata, day by day',
      play: 'Play the year', again: 'Play again', pause: 'Pause', resume: 'Resume',
      month: (m) => MONTHS[m - 1].slice(0, 3),
      date: (m, d) => `${d} ${MONTHS[m - 1].slice(0, 3)}`,
      snow: (v) => `${v} cm`, flow: (v) => `${v} m³/s`, power: (m, v) => `${MONTHS[m - 1]}: ${v} GWh`,
      values: (m, d, s, f, p) => `${d} ${MONTHS[m - 1]}: snow on the ground ${s} cm, river flow ${f} m³/s; hydropower in ${MONTHS[m - 1]} ${p} GWh`,
    };

  const KEYS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5, Home: -Infinity, End: Infinity };

  /* Nav: aria-current on the link for the section crossing the middle of the viewport.
     Every section is watched, so one without a nav link (Skills) clears the mark. */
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

  /* Chart: the plot is also a slider over the years, so screen readers hear each year's
     values as the arrow keys move it. It only becomes one here, so without this script
     it isn't a focusable control that ignores its keys. */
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

  /* Snow stripes: the pointer anywhere over the stripes picks the winter under it, gaps
     included, so even thin stripes on a phone are easy to hit. The plot is also a slider
     over the winters, like the other charts. */
  document.querySelectorAll('[data-stripes]').forEach((chart) => {
    const plot = chart.querySelector('.chart-plot');
    const tip = chart.querySelector('.tip');
    const table = chart.querySelector('table');
    const stripes = [...chart.querySelectorAll('.stripe')];
    if (!plot || !tip || !table) return;
    const rows = [...table.tBodies[0].rows].map((tr) => ({
      year: +tr.cells[0].dataset.year,
      pct: Math.round(+tr.cells[1].dataset.v),
      stations: +tr.cells[2].textContent,
    }));
    if (!rows.length || rows.length !== stripes.length) return;
    let current = rows.length - 1;

    const announce = (i) => {
      const row = rows[i];
      plot.setAttribute('aria-valuenow', String(row.year));
      plot.setAttribute('aria-valuetext', STRIPES.values(row.year, row.pct, row.stations));
    };
    Object.entries({ role: 'slider', tabindex: 0, 'aria-label': STRIPES.label, 'aria-orientation': 'horizontal', 'aria-valuemin': rows[0].year, 'aria-valuemax': rows.at(-1).year })
      .forEach(([name, value]) => plot.setAttribute(name, String(value)));
    announce(current);

    const render = (i) => {
      current = i;
      const row = rows[i];
      stripes.forEach((s, k) => s.classList.toggle('is-on', k === i));
      const values = make('table');
      const tr = values.insertRow();
      tr.insertCell().textContent = STRIPES.snow;
      tr.insertCell().textContent = STRIPES.value(row.pct);
      tip.replaceChildren(make('strong', '', STRIPES.winter(row.year)), values);
      const c = chart.getBoundingClientRect(), s = stripes[i].getBoundingClientRect(), p = plot.getBoundingClientRect();
      placeBeside(tip, chart, s.left + s.width / 2 - c.left, p.top + p.height / 2 - c.top, p.top - c.top);
      announce(i);
    };
    const clear = () => {
      stripes.forEach((s) => s.classList.remove('is-on'));
      tip.hidden = true;
    };
    const at = (e) => {
      const p = plot.getBoundingClientRect();
      const f = Math.min(1, Math.max(0, (e.clientX - p.left) / p.width));
      return Math.min(rows.length - 1, Math.floor(f * rows.length));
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
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') clear(); });
    document.addEventListener('pointerdown', (e) => { if (!chart.contains(e.target)) clear(); });
  });

  /* Typical year: it plays once when its rows come into view, unless the reader prefers
     less motion or has already used the chart, and the button pauses, resumes and plays it
     again. As in the README's animation, the line slows down for winter and spring. At rest
     the rows are a slider over the days: the mouse, a tap or a sideways drag, and the arrow
     keys show one day's values, and doing so stops the playing year. A scroll that starts
     on the chart doesn't. */
  const LENGTHS = [31, 30, 31, 31, 28, 31, 30, 31, 30, 31, 31, 30];
  const STARTS = LENGTHS.map((_, k) => LENGTHS.slice(0, k).reduce((a, b) => a + b, 0));
  const MONTH_MS = [800, 800, 2000, 2000, 2000, 2000, 2000, 1800, 800, 800, 800, 800];
  const YEAR_MS = MONTH_MS.reduce((a, b) => a + b, 0);
  const HOLD_MS = 1000; // the whole year stays a moment before the peaks and summary return
  const DAYS = 365;
  const monthOf = (i) => { let k = 0; while (k < 11 && STARTS[k + 1] <= i) k += 1; return k; };
  const calendar = (k) => ((k + 9) % 12) + 1; // month 0 is October
  // How far into the year, in days from October 1, the line is after ms of playing.
  const dayAt = (ms) => {
    let k = 0, start = 0;
    while (k < 11 && ms >= start + MONTH_MS[k]) { start += MONTH_MS[k]; k += 1; }
    return Math.min(DAYS, STARTS[k] + Math.min(1, (ms - start) / MONTH_MS[k]) * LENGTHS[k]);
  };
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');

  document.querySelectorAll('[data-power]').forEach((chart) => {
    const plot = chart.querySelector('.power-plot');
    const button = chart.querySelector('.power-play');
    const stack = chart.querySelector('.power-captions');
    const months = chart.querySelector('.power-months');
    const rows = ['snow', 'flow', 'power'].map((key) => chart.querySelector(`[data-row="${key}"]`));
    if (!plot || !button || !stack || !months || rows.includes(null)) return;
    const plots = rows.map((r) => r.querySelector('.row-plot'));
    const values = rows.map((r) => r.querySelector('.row-value'));
    if (plots.includes(null) || values.includes(null)) return;
    const series = plots.slice(0, 2).map((p) => ({ top: +p.dataset.top, values: (p.dataset.values || '').split(',').map(Number) }));
    const bars = [...rows[2].querySelectorAll('.bar')];
    const gwh = bars.map((b) => +b.dataset.v);
    if (series.some((s) => !(s.top > 0) || s.values.length !== DAYS || !s.values.every(Number.isFinite)) || gwh.length !== 12) return;
    const captions = [...stack.children];
    const summary = captions.find((p) => !p.dataset.day);
    const seasons = captions.filter((p) => p.dataset.day).map((p) => ({ el: p, day: +p.dataset.day }));
    if (!summary || !seasons.length) return;
    const fmt = (v) => Math.round(v).toLocaleString('en-US');

    // The moving parts: a line through each row, a marker on each curve, the date under the
    // line, each readout's day, and the slider over the rows.
    const live = values.map((v) => {
      const s = make('span', 'live');
      s.setAttribute('aria-hidden', 'true');
      v.append(s);
      return s;
    });
    plots.forEach((p) => p.append(make('span', 'crosshair')));
    const markers = plots.slice(0, 2).map((p) => p.appendChild(make('span', 'marker')));
    const tab = months.appendChild(make('span', 'power-date'));
    const scrub = plot.appendChild(make('div', 'power-scrub'));

    // The captions share one grid cell, so only the current one shows.
    captions.forEach((p) => { p.hidden = false; });
    stack.classList.add('is-stacked');
    let shown = null;
    const showCaption = (el) => {
      if (el === shown) return;
      shown = el;
      captions.forEach((p) => p.classList.toggle('is-on', p === el));
    };
    showCaption(summary);
    const seasonAt = (u) => seasons.filter((s) => s.day <= u).pop() || seasons[0];

    // The button: a play or pause icon and its four labels, which share one cell too.
    const SVG = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(SVG, 'svg');
    icon.setAttribute('viewBox', '0 0 12 12');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('focusable', 'false');
    const shape = icon.appendChild(document.createElementNS(SVG, 'path'));
    const words = make('span', 'power-labels');
    const labels = {};
    ['play', 'again', 'pause', 'resume'].forEach((k) => { labels[k] = words.appendChild(make('span', '', POWER[k])); });
    button.replaceChildren(icon, words);
    const label = (k) => {
      Object.entries(labels).forEach(([name, s]) => s.classList.toggle('is-on', name === k));
      shape.setAttribute('d', k === 'pause' ? 'M2.5 1.5h2.5v9h-2.5zM7 1.5h2.5v9h-2.5z' : 'M3 1.2v9.6l7.8-4.8z');
    };
    label('play');
    button.hidden = false;

    let state = 'rest'; // or 'playing' or 'paused'
    let played = false, touched = false;
    let t = 0, last = 0, frame = 0, day = -1;
    let current = 0; // the slider's day, 0 for October 1
    const grown = bars.map(() => 1);

    const sweep = (fraction) => chart.style.setProperty('--sweep', `${(fraction * 100).toFixed(3)}%`);
    const lift = (m, s, v) => m.style.setProperty('--y', `${(100 - (v / series[s].top) * 100).toFixed(2)}%`);
    // The date sits over the month names, and hides any it would partly cover.
    const names = [...months.children].filter((s) => s !== tab);
    const placeTab = (text, fraction) => {
      if (tab.textContent !== text) tab.textContent = text;
      const w = months.clientWidth, tw = tab.offsetWidth;
      const x = Math.round(Math.min(Math.max(0, fraction * w - tw / 2), Math.max(0, w - tw)));
      tab.style.transform = `translateX(${x}px)`;
      names.forEach((s) => s.classList.toggle('is-under', s.offsetLeft + s.offsetWidth > x - 4 && s.offsetLeft < x + tw + 4));
    };
    const readout = (i) => {
      const k = monthOf(i);
      live[0].textContent = POWER.snow(fmt(series[0].values[i]));
      live[1].textContent = POWER.flow(fmt(series[1].values[i]));
      live[2].textContent = POWER.power(calendar(k), fmt(gwh[k]));
    };
    // A curve's height between two days, so its marker stays on the line.
    const valueAt = (s, u) => {
      const v = series[s].values;
      const p = Math.min(DAYS - 1, Math.max(0, u - 0.5)), i = Math.floor(p);
      return i >= DAYS - 1 ? v[DAYS - 1] : v[i] + (v[i + 1] - v[i]) * (p - i);
    };

    // One frame of the playing year, u days in.
    const frameAt = (u) => {
      sweep(u / DAYS);
      markers.forEach((m, s) => lift(m, s, valueAt(s, u)));
      // Each month's bar rises over the first third of its month.
      bars.forEach((b, k) => {
        const g = Math.min(1, Math.max(0, (u - STARTS[k]) / (LENGTHS[k] / 3)));
        const e = 1 - (1 - g) ** 3;
        if (e === grown[k]) return;
        grown[k] = e;
        // The extra pixels keep a hidden bar's top edge from showing on the baseline.
        b.style.transform = e === 1 ? '' : `translateY(calc(${((1 - e) * 100).toFixed(2)}% + ${((1 - e) * 3).toFixed(2)}px))`;
      });
      const i = Math.min(DAYS - 1, Math.floor(u));
      if (i !== day) { day = i; readout(i); }
      placeTab(POWER.month(calendar(monthOf(i))), u / DAYS);
      showCaption(seasonAt(u).el);
    };
    const tick = (now) => {
      t += Math.min(100, Math.max(0, now - last)); // a background tab resumes where it was
      last = now;
      if (t >= YEAR_MS + HOLD_MS) { toRest(); return; }
      frameAt(dayAt(t));
      frame = requestAnimationFrame(tick);
    };
    const play = (byReader) => {
      if (state === 'rest') {
        t = 0;
        day = -1;
        bars.forEach((b) => b.classList.remove('is-on'));
      }
      state = 'playing';
      played = true;
      chart.classList.add('is-playing', 'is-live');
      // The seasons are read out only when the reader started the year.
      stack.setAttribute('aria-live', byReader ? 'polite' : 'off');
      label('pause');
      frameAt(dayAt(t));
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const pause = () => {
      cancelAnimationFrame(frame);
      state = 'paused';
      label('resume');
    };
    // Back to the whole year, with its peaks and the summary.
    const toRest = () => {
      cancelAnimationFrame(frame);
      state = 'rest';
      chart.classList.remove('is-playing', 'is-live');
      bars.forEach((b, k) => { b.style.transform = ''; b.classList.remove('is-on'); grown[k] = 1; });
      showCaption(summary);
      label(played ? 'again' : 'play');
    };

    const announce = (i) => {
      const k = monthOf(i);
      scrub.setAttribute('aria-valuenow', String(i + 1));
      scrub.setAttribute('aria-valuetext', POWER.values(calendar(k), i - STARTS[k] + 1, fmt(series[0].values[i]), fmt(series[1].values[i]), fmt(gwh[k])));
    };
    Object.entries({ role: 'slider', tabindex: 0, 'aria-label': POWER.label, 'aria-orientation': 'horizontal', 'aria-valuemin': 1, 'aria-valuemax': DAYS })
      .forEach(([name, value]) => scrub.setAttribute(name, String(value)));
    announce(current);

    // One day, under the pointer or the keys: its values, its month's bar and its season.
    const render = (i) => {
      if (state !== 'rest') toRest();
      current = i;
      const k = monthOf(i);
      chart.classList.add('is-live');
      stack.setAttribute('aria-live', 'off');
      sweep((i + 0.5) / DAYS);
      markers.forEach((m, s) => lift(m, s, series[s].values[i]));
      bars.forEach((b, m) => b.classList.toggle('is-on', m === k));
      readout(i);
      placeTab(POWER.date(calendar(k), i - STARTS[k] + 1), (i + 0.5) / DAYS);
      showCaption(seasonAt(i).el);
      announce(i);
    };
    const clear = () => {
      if (state !== 'rest') return;
      chart.classList.remove('is-live');
      bars.forEach((b) => b.classList.remove('is-on'));
      showCaption(summary);
    };
    const at = (e) => {
      const p = plots[0].getBoundingClientRect();
      return Math.min(DAYS - 1, Math.max(0, Math.floor(((e.clientX - p.left) / p.width) * DAYS)));
    };

    // A finger shows the day it taps, or drags sideways across; one that scrolls the page
    // leaves the year alone.
    let press = null;
    scrub.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') { touched = true; render(at(e)); }
      else press = { x: e.clientX, y: e.clientY, drag: false };
    });
    scrub.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') { if (state === 'rest') render(at(e)); return; }
      if (!press) return;
      const dx = Math.abs(e.clientX - press.x), dy = Math.abs(e.clientY - press.y);
      if (!press.drag && dx > 8 && dx > dy) press.drag = true;
      if (press.drag) { touched = true; render(at(e)); }
    });
    scrub.addEventListener('pointerup', (e) => {
      if (press && !press.drag) { touched = true; render(at(e)); }
      press = null;
    });
    scrub.addEventListener('pointercancel', () => { press = null; });
    scrub.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') clear(); });
    scrub.addEventListener('focus', () => { if (state === 'rest' && scrub.matches(':focus-visible')) render(current); });
    scrub.addEventListener('blur', clear);
    // Arrows move a day, Page Up and Page Down a month, Home and End to the ends of the year.
    scrub.addEventListener('keydown', (e) => {
      const step = KEYS[e.key];
      if (step === undefined) return;
      e.preventDefault();
      touched = true;
      let i = state === 'rest' ? current : Math.min(DAYS - 1, Math.floor(dayAt(t)));
      const k = monthOf(i);
      if (e.key === 'PageUp') i = k < 11 ? STARTS[k + 1] : DAYS - 1;
      else if (e.key === 'PageDown') i = i > STARTS[k] ? STARTS[k] : STARTS[Math.max(0, k - 1)];
      else i += step;
      render(Math.min(DAYS - 1, Math.max(0, i)));
    });
    button.addEventListener('click', () => {
      touched = true;
      if (state === 'playing') pause();
      else play(true);
    });
    // Escape stops the year, or closes the day; a tap anywhere else closes the day.
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (state === 'rest') clear();
      else toRest();
    });
    document.addEventListener('pointerdown', (e) => { if (!chart.contains(e.target)) clear(); });
    window.addEventListener('beforeprint', () => { toRest(); clear(); });
    // Its tab closed while it plays: back to rest, rather than playing out of sight.
    const panel = chart.closest('[data-tab]');
    if (panel) panel.addEventListener('panel-hide', () => { toRest(); clear(); });
    // The date under the line is placed in pixels, so it follows the chart's width.
    if ('ResizeObserver' in window) {
      new ResizeObserver(() => {
        if (!chart.classList.contains('is-live')) return;
        if (state === 'rest') render(current);
        else frameAt(dayAt(t));
      }).observe(months);
    }

    if ('IntersectionObserver' in window) {
      const view = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        view.disconnect();
        if (!still.matches && !touched && state === 'rest') play(false);
      }, { threshold: 0.6 });
      view.observe(plot);
    }
  });

  /* Chart tabs: a card's charts, one at a time. Each panel's data-tab names its tab, and the
     list is named by data-tabs. Clicking a tab shows its chart; the arrow keys, Home and End
     move between the tabs, as in the ARIA tabs pattern. A typical year opened for the first
     time plays then, once in view, as it would have on the page. */
  document.querySelectorAll('[data-tabs]').forEach((box, n) => {
    const panels = [...box.children].filter((p) => p.dataset.tab);
    if (panels.length < 2) return;
    const base = (box.closest('[id]') || {}).id || `charts-${n}`;
    const list = make('div', 'chart-tabs');
    list.setAttribute('role', 'tablist');
    list.setAttribute('aria-label', box.dataset.tabs);
    const tabs = panels.map((p, k) => {
      const tab = list.appendChild(make('button', '', p.dataset.tab));
      tab.type = 'button';
      tab.id = `${base}-tab-${k}`;
      if (!p.id) p.id = `${base}-panel-${k}`;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', p.id);
      p.setAttribute('role', 'tabpanel');
      p.setAttribute('aria-labelledby', tab.id);
      return tab;
    });
    const show = (k) => {
      tabs.forEach((t, i) => {
        t.setAttribute('aria-selected', String(i === k));
        t.tabIndex = i === k ? 0 : -1;
        if (panels[i].hidden === (i !== k)) return;
        panels[i].hidden = i !== k;
        if (i !== k) panels[i].dispatchEvent(new Event('panel-hide'));
      });
    };
    const STEPS = { ArrowLeft: -1, ArrowRight: 1 };
    tabs.forEach((t, k) => {
      t.addEventListener('click', () => show(k));
      t.addEventListener('keydown', (e) => {
        let i;
        if (e.key === 'Home') i = 0;
        else if (e.key === 'End') i = tabs.length - 1;
        else if (STEPS[e.key]) i = (k + STEPS[e.key] + tabs.length) % tabs.length;
        else return;
        e.preventDefault();
        show(i);
        tabs[i].focus();
      });
    });
    box.prepend(list);
    show(0);
  });
})();
