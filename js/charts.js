/* Chartex charts — hand-built SVG, dual-colour palette only. */
(function (root) {
  'use strict';
  const C = {
    accent: '#ff5c1a', accentSoft: '#ff8a50', accentPale: '#ffb38f',
    ink: '#171410', paper: '#faf6ee', dim: '#8a8474', grid: 'rgba(23,20,16,0.09)'
  };
  const SHADES = ['#ff5c1a', '#171410', '#ff8a50', '#ffb38f', '#d6450d', '#6f6a5e', '#ffd9c7', '#3d382e'];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = root.ChartexCore ? root.ChartexCore.fmt : (n => String(Math.round(n)));

  function frame(w, h, inner, title) {
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(title || 'chart') +
      '" preserveAspectRatio="xMidYMid meet" style="width:100%;height:auto;display:block">' + inner + '</svg>';
  }
  function axes(w, h, pad, maxV, yLabel) {
    let s = '';
    for (let i = 0; i <= 4; i++) {
      const y = pad.t + (h - pad.t - pad.b) * (1 - i / 4);
      s += '<line x1="' + pad.l + '" y1="' + y + '" x2="' + (w - pad.r) + '" y2="' + y + '" stroke="' + C.grid + '"/>' +
        '<text x="' + (pad.l - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="' + C.dim + '" font-family="Poppins">' + fmt(maxV * i / 4) + '</text>';
    }
    if (yLabel) s += '<text x="' + pad.l + '" y="16" font-size="11" fill="' + C.dim + '" font-family="Poppins">' + esc(yLabel) + '</text>';
    return s;
  }
  function bar(points, opts) {
    opts = opts || {};
    const w = 720, h = 360, pad = { l: 64, r: 16, t: 28, b: 56 };
    const maxV = Math.max(...points.map(p => p.value), 1) * 1.12;
    const bw = (w - pad.l - pad.r) / Math.max(1, points.length);
    let s = axes(w, h, pad, maxV, opts.yLabel);
    points.forEach((p, i) => {
      const bh = (h - pad.t - pad.b) * (p.value / maxV);
      const x = pad.l + i * bw + bw * 0.16, y = h - pad.b - bh;
      s += '<rect class="chart-bar" x="' + x + '" y="' + y + '" width="' + bw * 0.68 + '" height="' + bh +
        '" rx="9" fill="' + (i === 0 ? C.accent : SHADES[i % SHADES.length]) + '" opacity="' + (i === 0 ? 1 : 0.82) + '">' +
        '<title>' + esc(p.group) + ': ' + fmt(p.value) + '</title></rect>' +
        '<text x="' + (x + bw * 0.34) + '" y="' + (y - 7) + '" text-anchor="middle" font-size="11.5" font-weight="600" fill="' + C.ink + '" font-family="Poppins">' + fmt(p.value) + '</text>' +
        '<text x="' + (x + bw * 0.34) + '" y="' + (h - pad.b + 20) + '" text-anchor="middle" font-size="11" fill="' + C.dim + '" font-family="Poppins">' +
        esc(String(p.group).length > 14 ? String(p.group).slice(0, 13) + '…' : p.group) + '</text>';
    });
    return frame(w, h, s, opts.title);
  }
  function line(points, opts) {
    opts = opts || {};
    const w = 720, h = 360, pad = { l: 64, r: 20, t: 28, b: 48 };
    const maxV = Math.max(...points.map(p => p.value), 1) * 1.15;
    const minV = Math.min(0, ...points.map(p => p.value));
    const X = i => pad.l + (w - pad.l - pad.r) * (points.length === 1 ? 0.5 : i / (points.length - 1));
    const Y = v => pad.t + (h - pad.t - pad.b) * (1 - (v - minV) / (maxV - minV || 1));
    let s = axes(w, h, pad, maxV, opts.yLabel);
    const path = points.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.value).toFixed(1)).join(' ');
    s += '<path d="' + path + ' L' + X(points.length - 1) + ' ' + (h - pad.b) + ' L' + X(0) + ' ' + (h - pad.b) +
      ' Z" fill="' + C.accent + '" opacity="0.16"/>' +
      '<path class="chart-line" d="' + path + '" fill="none" stroke="' + C.accent + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';
    points.forEach((p, i) => {
      s += '<circle cx="' + X(i) + '" cy="' + Y(p.value) + '" r="4.5" fill="' + C.paper + '" stroke="' + C.accent + '" stroke-width="2.5"><title>' +
        esc(p.group) + ': ' + fmt(p.value) + '</title></circle>';
      if (points.length <= 14 || i % Math.ceil(points.length / 12) === 0)
        s += '<text x="' + X(i) + '" y="' + (h - pad.b + 20) + '" text-anchor="middle" font-size="10.5" fill="' + C.dim + '" font-family="Poppins">' + esc(p.group) + '</text>';
    });
    return frame(w, h, s, opts.title);
  }
  function scatter(pairs, opts) {
    opts = opts || {};
    const w = 720, h = 380, pad = { l: 64, r: 20, t: 28, b: 52 };
    const xs = pairs.map(p => p[0]), ys = pairs.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const X = v => pad.l + (w - pad.l - pad.r) * ((v - minX) / (maxX - minX || 1));
    const Y = v => pad.t + (h - pad.t - pad.b) * (1 - (v - minY) / (maxY - minY || 1));
    let s = axes(w, h, pad, maxY, opts.yLabel);
    pairs.slice(0, 600).forEach(p => {
      s += '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="4" fill="' + C.accentSoft + '" opacity="0.65"/>';
    });
    s += '<text x="' + (w / 2) + '" y="' + (h - 8) + '" text-anchor="middle" font-size="11.5" fill="' + C.dim + '" font-family="Poppins">' + esc(opts.xLabel || '') + '</text>';
    return frame(w, h, s, opts.title);
  }
  function donut(points, opts) {
    opts = opts || {};
    const w = 720, h = 360, cx = 220, cy = 180, r = 128, ir = 74;
    const total = points.reduce((a, p) => a + p.value, 0) || 1;
    let angle = -Math.PI / 2, s = '';
    points.forEach((p, i) => {
      const frac = p.value / total, sweep = frac * Math.PI * 2;
      const x1 = cx + r * Math.cos(angle), y1 = cy + r * Math.sin(angle);
      const x2 = cx + r * Math.cos(angle + sweep), y2 = cy + r * Math.sin(angle + sweep);
      const xi2 = cx + ir * Math.cos(angle + sweep), yi2 = cy + ir * Math.sin(angle + sweep);
      const xi1 = cx + ir * Math.cos(angle), yi1 = cy + ir * Math.sin(angle);
      const large = sweep > Math.PI ? 1 : 0;
      s += '<path d="M' + x1 + ' ' + y1 + ' A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + x2 + ' ' + y2 +
        ' L' + xi2 + ' ' + yi2 + ' A' + ir + ' ' + ir + ' 0 ' + large + ' 0 ' + xi1 + ' ' + yi1 +
        ' Z" fill="' + SHADES[i % SHADES.length] + '"><title>' + esc(p.group) + ': ' + fmt(p.value) + ' (' + (frac * 100).toFixed(1) + '%)</title></path>';
      const ly = 66 + i * 34;
      s += '<rect x="420" y="' + (ly - 12) + '" width="14" height="14" rx="4" fill="' + SHADES[i % SHADES.length] + '"/>' +
        '<text x="446" y="' + ly + '" font-size="13.5" fill="' + C.ink + '" font-family="Poppins">' + esc(p.group) + '</text>' +
        '<text x="690" y="' + ly + '" text-anchor="end" font-size="13" fill="' + C.dim + '" font-family="Poppins">' + (frac * 100).toFixed(1) + '%</text>';
      angle += sweep;
    });
    s += '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="24" font-weight="700" fill="' + C.ink + '" font-family="Poppins">' + fmt(total) + '</text>' +
      '<text x="' + cx + '" y="' + (cy + 24) + '" text-anchor="middle" font-size="11.5" fill="' + C.dim + '" font-family="Poppins">' + esc(opts.yLabel || 'total') + '</text>';
    return frame(w, h, s, opts.title);
  }
  function histogram(bins, opts) {
    const points = bins.map(b => ({ group: fmt(b.from), value: b.count }));
    return bar(points, Object.assign({}, opts, { yLabel: (opts && opts.yLabel) || 'rows' }));
  }
  root.ChartexCharts = { bar, line, scatter, donut, histogram, colors: C };
})(typeof window !== 'undefined' ? window : globalThis);
