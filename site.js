// Map tooltips and the chart crosshair. Both are extras: the same information is in the
// project list under the map and the data table under the chart.
(() => {
  'use strict';

  // Show `tip` inside `box` near the box-relative point (x, y), flipping sides to stay inside.
  function place(tip, box, x, y) {
    tip.hidden = false;
    const bw = box.clientWidth, tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = x + 14;
    if (left + tw > bw) left = x - 14 - tw;
    if (left < 0) left = Math.max(0, Math.min(bw - tw, x - tw / 2));
    let top = y - th - 12;
    if (top < 0) top = y + 18;
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  // Show `tip` beside a vertical line at x, centred on y; used for the chart crosshair.
  // When neither side has room (narrow phones), drop it below the plot (`below`) rather than over the lines.
  function placeBeside(tip, box, x, y, below) {
    tip.hidden = false;
    const bw = box.clientWidth, bh = box.clientHeight, tw = tip.offsetWidth, th = tip.offsetHeight;
    let left, top;
    if (x + 16 + tw <= bw) left = x + 16;
    else if (x - 16 - tw >= 0) left = x - 16 - tw;
    if (left === undefined) {
      left = Math.min(Math.max(0, x - tw / 2), Math.max(0, bw - tw));
      top = below;
    } else {
      top = Math.min(Math.max(0, y - th / 2), Math.max(0, bh - th));
    }
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  const closers = [];
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closers.forEach((c) => c(null)); });
  document.addEventListener('pointerdown', (e) => closers.forEach((c) => c(e.target)));

  /* Map: which projects each highlighted country holds. */
  const map = document.querySelector('.atlas-map');
  if (map) {
    const tip = map.querySelector('.tip');
    let active = null;

    const show = (el, x, y) => {
      if (active !== el) {
        if (active) active.classList.remove('is-active');
        active = el;
        el.classList.add('is-active');
        const projects = el.dataset.projects.split('|');
        const list = make('ul');
        projects.forEach((p) => list.append(make('li', '', p)));
        const count = `${projects.length} project${projects.length === 1 ? '' : 's'}`;
        tip.replaceChildren(make('strong', '', el.dataset.name), make('span', 'tip-sub', count), list);
      }
      place(tip, map, x, y);
    };
    const hide = () => {
      if (active) active.classList.remove('is-active');
      active = null;
      tip.hidden = true;
    };
    const local = (e) => {
      const r = map.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };

    map.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const el = e.target.closest('.country');
      if (el) show(el, ...local(e));
      else hide();
    });
    map.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
    map.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      const el = e.target.closest('.country');
      if (el) show(el, ...local(e));
    });
    map.addEventListener('focusin', (e) => {
      const el = e.target.closest('.country');
      if (!el || el === active) return;
      const r = el.getBoundingClientRect(), m = map.getBoundingClientRect();
      show(el, r.left + r.width / 2 - m.left, r.top + r.height / 2 - m.top);
    });
    map.addEventListener('focusout', hide);
    closers.push((target) => { if (!target || !map.contains(target)) hide(); });
  }

  /* Chart: crosshair and tooltip, read from the chart's own data table. The plot is also a
     slider over the years, so screen readers hear each year's values as the arrow keys move it. */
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

    const cross = make('span', 'crosshair');
    const markers = series.map((s) => make('span', `marker ${s.key}`));
    [cross, ...markers].forEach((el) => { el.hidden = true; });
    plot.append(cross, ...markers);
    let current = rows.length - 1;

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

      const order = series.map((_, k) => k).sort((a, b) => row.values[b] - row.values[a]);
      const values = make('table');
      order.forEach((k) => {
        const tr = values.insertRow();
        tr.insertCell().append(make('i', series[k].key), series[k].name);
        tr.insertCell().textContent = fmt(row.values[k]);
      });
      tip.replaceChildren(make('strong', '', String(row.year)), values);

      const c = chart.getBoundingClientRect(), p = plot.getBoundingClientRect();
      const below = p.bottom - c.top + 32;
      placeBeside(tip, chart, p.left - c.left + (x / 100) * p.width, p.top - c.top + p.height * 0.5, below);

      plot.setAttribute('aria-valuenow', String(row.year));
      plot.setAttribute('aria-valuetext', `${row.year}: ${order.map((k) => `${series[k].name} ${fmt(row.values[k])}`).join(', ')} grams per kilowatt-hour`);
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
    closers.push((target) => { if (!target || !chart.contains(target)) clear(); });
  });
})();
