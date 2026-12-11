// Small enhancements; the page works fully without them.
// 1. The header nav marks the section currently in view, and the language switch opens
//    that same section in the other language.
// 2. The grid carbon chart gets a crosshair and tooltip, read from its own data table.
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
    const KEYS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5, Home: -Infinity, End: Infinity };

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
})();
