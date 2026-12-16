// Small enhancements; the page works fully without them.
// 1. The header nav marks the section currently in view, and the language switch opens
//    that same section in the other language.
// 2. The grid carbon chart gets a crosshair and tooltip, read from its own data table.
// 3. The snow chart's dots get a tooltip, also read from its own data table.
// 4. So do the snow stripes, one winter per stripe.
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
})();
