/* Chartex core — pure data logic: CSV parsing, profiling, statistics,
   insights, natural-language query engine, cleaning. No DOM. Testable. */
(function (root) {
  'use strict';

  /* ---------- CSV ---------- */
  function parseCSV(text) {
    if (!text) return { headers: [], rows: [] };
    text = text.replace(/^\uFEFF/, '');
    const firstLine = text.split(/\r?\n/)[0] || '';
    const delim = ['\t', ';', '|', ','].sort((a, b) =>
      firstLine.split(b).length - firstLine.split(a).length)[0];
    const records = [];
    let field = '', row = [], inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += c;
      } else if (c === '"') inQuotes = true;
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.length > 1 || row[0].trim() !== '') records.push(row);
        row = [];
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); records.push(row); }
    if (!records.length) return { headers: [], rows: [] };
    let headers = records[0].map((h, i) => h.trim() || ('column_' + (i + 1)));
    const seen = {};
    headers = headers.map(h => { if (seen[h]) { seen[h]++; return h + '_' + seen[h]; } seen[h] = 1; return h; });
    const rows = records.slice(1)
      .filter(r => r.some(v => String(v).trim() !== ''))
      .map(r => {
        const o = {};
        headers.forEach((h, i) => { o[h] = r[i] === undefined ? '' : String(r[i]).trim(); });
        return o;
      });
    return { headers, rows };
  }

  function toCSV(headers, rows) {
    const esc = v => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return [headers.map(esc).join(',')]
      .concat(rows.map(r => headers.map(h => esc(r[h])).join(','))).join('\n');
  }

  /* ---------- types & values ---------- */
  const isMissing = v => v === null || v === undefined || String(v).trim() === '' ||
    /^(na|n\/a|null|nan|none|-)$/i.test(String(v).trim());
  function toNum(v) {
    if (isMissing(v)) return null;
    const n = Number(String(v).replace(/[$₹€£,%\s]/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  function toDate(v) {
    if (isMissing(v)) return null;
    const s = String(v).trim();
    if (!/\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(s)) return null;
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  function inferType(values) {
    const present = values.filter(v => !isMissing(v));
    if (!present.length) return 'empty';
    const num = present.filter(v => toNum(v) !== null).length;
    const dat = present.filter(v => toDate(v) !== null).length;
    const bool = present.filter(v => /^(true|false|yes|no)$/i.test(String(v).trim())).length;
    if (dat / present.length >= 0.8) return 'date';
    if (num / present.length >= 0.8) return 'number';
    if (bool / present.length >= 0.9) return 'boolean';
    return 'category';
  }

  /* ---------- statistics ---------- */
  const nums = (rows, col) => rows.map(r => toNum(r[col])).filter(v => v !== null);
  function quantile(sorted, q) {
    if (!sorted.length) return null;
    const pos = (sorted.length - 1) * q, base = Math.floor(pos), rest = pos - base;
    return sorted[base + 1] !== undefined
      ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base];
  }
  function stats(values) {
    const s = [...values].sort((a, b) => a - b);
    if (!s.length) return null;
    const mean = s.reduce((a, b) => a + b, 0) / s.length;
    const variance = s.reduce((a, b) => a + (b - mean) ** 2, 0) / s.length;
    const q1 = quantile(s, 0.25), q3 = quantile(s, 0.75), iqr = q3 - q1;
    const outliers = s.filter(v => v < q1 - 1.5 * iqr || v > q3 + 1.5 * iqr);
    return {
      count: s.length, mean, median: quantile(s, 0.5), min: s[0], max: s[s.length - 1],
      sum: s.reduce((a, b) => a + b, 0), std: Math.sqrt(variance),
      q1, q3, iqr, outlierCount: outliers.length,
      p10: quantile(s, 0.1), p90: quantile(s, 0.9)
    };
  }
  function correlation(xs, ys) {
    const pairs = xs.map((x, i) => [x, ys[i]]).filter(([x, y]) => x !== null && y !== null);
    if (pairs.length < 3) return null;
    const mx = pairs.reduce((a, p) => a + p[0], 0) / pairs.length;
    const my = pairs.reduce((a, p) => a + p[1], 0) / pairs.length;
    let num = 0, dx = 0, dy = 0;
    pairs.forEach(([x, y]) => { num += (x - mx) * (y - my); dx += (x - mx) ** 2; dy += (y - my) ** 2; });
    if (!dx || !dy) return null;
    return num / Math.sqrt(dx * dy);
  }
  function valueCounts(rows, col, limit) {
    const map = new Map();
    rows.forEach(r => {
      if (isMissing(r[col])) return;
      const k = String(r[col]);
      map.set(k, (map.get(k) || 0) + 1);
    });
    return [...map.entries()].map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count).slice(0, limit || 1000);
  }
  function groupAggregate(rows, groupCol, valueCol, agg) {
    const map = new Map();
    rows.forEach(r => {
      if (isMissing(r[groupCol])) return;
      const k = String(r[groupCol]);
      if (!map.has(k)) map.set(k, []);
      if (valueCol) { const n = toNum(r[valueCol]); if (n !== null) map.get(k).push(n); }
      else map.get(k).push(1);
    });
    return [...map.entries()].map(([group, vals]) => {
      let value;
      if (!vals.length) value = 0;
      else if (agg === 'sum') value = vals.reduce((a, b) => a + b, 0);
      else if (agg === 'max') value = Math.max(...vals);
      else if (agg === 'min') value = Math.min(...vals);
      else if (agg === 'count') value = vals.length;
      else value = vals.reduce((a, b) => a + b, 0) / vals.length;
      return { group, value, n: vals.length };
    }).sort((a, b) => b.value - a.value);
  }
  function histogram(values, bins) {
    bins = bins || 12;
    if (!values.length) return [];
    const min = Math.min(...values), max = Math.max(...values);
    if (min === max) return [{ from: min, to: max, count: values.length }];
    const width = (max - min) / bins, out = [];
    for (let i = 0; i < bins; i++)
      out.push({ from: min + i * width, to: min + (i + 1) * width, count: 0 });
    values.forEach(v => {
      const idx = Math.min(bins - 1, Math.floor((v - min) / width));
      out[idx].count++;
    });
    return out;
  }
  function duplicateCount(rows, headers) {
    const seen = new Set(); let dup = 0;
    rows.forEach(r => {
      const key = headers.map(h => String(r[h])).join('\u0001');
      if (seen.has(key)) dup++; else seen.add(key);
    });
    return dup;
  }

  /* ---------- profiling & insights ---------- */
  function profile(headers, rows) {
    return headers.map(h => {
      const values = rows.map(r => r[h]);
      const type = inferType(values);
      const missing = values.filter(isMissing).length;
      const unique = new Set(values.filter(v => !isMissing(v)).map(String)).size;
      const p = {
        name: h, type, missing,
        missingPct: rows.length ? missing / rows.length * 100 : 0,
        unique
      };
      if (type === 'number') p.stats = stats(nums(rows, h));
      if (type === 'category' || type === 'boolean') p.top = valueCounts(rows, h, 5);
      if (type === 'date') {
        const ds = values.map(toDate).filter(Boolean).sort((a, b) => a - b);
        if (ds.length) { p.minDate = ds[0].toISOString().slice(0, 10); p.maxDate = ds[ds.length - 1].toISOString().slice(0, 10); }
      }
      return p;
    });
  }
  const fmt = n => {
    if (n === null || n === undefined || !Number.isFinite(n)) return '—';
    const a = Math.abs(n);
    if (a >= 1e7) return (n / 1e7).toFixed(2) + ' Cr';
    if (a >= 1e5) return (n / 1e5).toFixed(2) + ' L';
    if (a >= 10000) return n.toLocaleString('en-IN', { maximumFractionDigits: 0 });
    if (a >= 100) return n.toFixed(1).replace(/\.0$/, '');
    return n.toFixed(2).replace(/\.?0+$/, '');
  };
  function insights(headers, rows) {
    const prof = profile(headers, rows);
    const out = [];
    const dup = duplicateCount(rows, headers);
    const totalMissing = prof.reduce((a, p) => a + p.missing, 0);
    const cells = Math.max(1, headers.length * rows.length);
    out.push({
      kind: 'shape', title: rows.length.toLocaleString('en-IN') + ' rows × ' + headers.length + ' columns',
      body: prof.filter(p => p.type === 'number').length + ' numeric, ' +
        prof.filter(p => p.type === 'category').length + ' categorical, ' +
        prof.filter(p => p.type === 'date').length + ' date columns. Data completeness ' +
        (100 - totalMissing / cells * 100).toFixed(1) + '%.'
    });
    if (dup) out.push({ kind: 'quality', title: dup + ' duplicate rows found', body: 'Exact duplicate records inflate totals. Use Cleaning → Drop duplicates to remove them safely.' });
    prof.filter(p => p.missingPct > 5).forEach(p =>
      out.push({ kind: 'quality', title: p.name + ' is ' + p.missingPct.toFixed(1) + '% missing', body: p.missing + ' empty values. Filling with the ' + (p.type === 'number' ? 'median' : 'most common value') + ' keeps every row usable.' }));
    const numeric = prof.filter(p => p.type === 'number' && p.stats);
    numeric.slice(0, 3).forEach(p => {
      const s = p.stats;
      out.push({
        kind: 'stat', title: p.name + ': average ' + fmt(s.mean) + ', median ' + fmt(s.median),
        body: 'Range ' + fmt(s.min) + ' to ' + fmt(s.max) + ' (std dev ' + fmt(s.std) + ')' +
          (s.outlierCount ? '. ' + s.outlierCount + ' outlier values sit outside the typical range.' : '. No strong outliers.')
      });
    });
    let best = null;
    for (let i = 0; i < numeric.length; i++) for (let j = i + 1; j < numeric.length; j++) {
      const r = correlation(nums(rows, numeric[i].name), rows.map(r2 => toNum(r2[numeric[j].name])));
      if (r !== null && (!best || Math.abs(r) > Math.abs(best.r)))
        best = { a: numeric[i].name, b: numeric[j].name, r };
    }
    if (best && Math.abs(best.r) > 0.3)
      out.push({
        kind: 'correlation',
        title: best.a + ' and ' + best.b + ' move ' + (best.r > 0 ? 'together' : 'in opposite directions'),
        body: 'Correlation r = ' + best.r.toFixed(2) + ' (' + (Math.abs(best.r) > 0.7 ? 'strong' : Math.abs(best.r) > 0.5 ? 'moderate' : 'weak') +
          '). Correlation is not causation — check for a shared driver before acting on it.'
      });
    const cat = prof.find(p => p.type === 'category' && p.top && p.top.length > 1 && p.unique <= 30);
    const measure = numeric[0];
    if (cat && measure) {
      const groups = groupAggregate(rows, cat.name, measure.name, 'sum');
      if (groups.length > 1) {
        const total = groups.reduce((a, g) => a + g.value, 0) || 1;
        out.push({
          kind: 'leader', title: groups[0].group + ' leads ' + measure.name,
          body: groups[0].group + ' contributes ' + fmt(groups[0].value) + ' (' + (groups[0].value / total * 100).toFixed(1) +
            '% of total ' + measure.name + '), ahead of ' + groups[1].group + ' at ' + fmt(groups[1].value) + '.'
        });
      }
    }
    const dateCol = prof.find(p => p.type === 'date');
    if (dateCol && measure) {
      const byMonth = {};
      rows.forEach(r => {
        const d = toDate(r[dateCol.name]), n = toNum(r[measure.name]);
        if (d && n !== null) {
          const k = d.toISOString().slice(0, 7);
          byMonth[k] = (byMonth[k] || 0) + n;
        }
      });
      const months = Object.keys(byMonth).sort();
      if (months.length >= 3) {
        const first = byMonth[months[0]], last = byMonth[months[months.length - 1]];
        const change = first ? (last - first) / Math.abs(first) * 100 : 0;
        out.push({
          kind: 'trend', title: measure.name + ' is ' + (change >= 0 ? 'up' : 'down') + ' ' + Math.abs(change).toFixed(1) + '% over the period',
          body: 'From ' + fmt(first) + ' in ' + months[0] + ' to ' + fmt(last) + ' in ' + months[months.length - 1] + ' across ' + months.length + ' months.'
        });
      }
    }
    return out;
  }

  /* ---------- natural-language query engine ---------- */
  function findColumn(question, headers, types) {
    const q = ' ' + question.toLowerCase().replace(/[^a-z0-9 ]/g, ' ') + ' ';
    let best = null, bestScore = 0;
    headers.forEach(h => {
      if (types && !types.includes(inferTypeCache[h])) return;
      const words = h.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
      let score = 0;
      if (q.includes(' ' + h.toLowerCase().replace(/_/g, ' ') + ' ')) score += 10;
      words.forEach(w => { if (w.length > 2 && q.includes(' ' + w + ' ')) score += 3; if (w.length > 3 && q.includes(w.slice(0, -1))) score += 1; });
      if (score > bestScore) { bestScore = score; best = h; }
    });
    return bestScore > 0 ? best : null;
  }
  let inferTypeCache = {};
  function answerQuestion(question, headers, rows) {
    const prof = profile(headers, rows);
    inferTypeCache = {};
    prof.forEach(p => { inferTypeCache[p.name] = p.type; });
    const q = question.toLowerCase();
    const numericCols = prof.filter(p => p.type === 'number').map(p => p.name);
    const catCols = prof.filter(p => p.type === 'category' || p.type === 'boolean').map(p => p.name);
    const dateCols = prof.filter(p => p.type === 'date').map(p => p.name);
    const measure = findColumn(question, numericCols) || numericCols[0];
    const group = findColumn(question, catCols);
    const agg = /average|avg|mean|per /.test(q) ? 'mean'
      : /maximum|max|highest|largest|peak/.test(q) ? 'max'
      : /minimum|min|lowest|smallest/.test(q) ? 'min'
      : /how many|count|number of/.test(q) ? 'count' : 'sum';
    const aggLabel = { sum: 'total', mean: 'average', max: 'maximum', min: 'minimum', count: 'count' }[agg];

    if (/correlat|relationship|related/.test(q) && numericCols.length > 1) {
      const mentioned = numericCols.filter(c => findColumn(question, [c]));
      const a = mentioned[0] || numericCols[0];
      const b = mentioned.find(c => c !== a) || numericCols.find(c => c !== a);
      const r = correlation(rows.map(r2 => toNum(r2[a])), rows.map(r2 => toNum(r2[b])));
      return {
        title: a + ' vs ' + b,
        text: 'The correlation between ' + a + ' and ' + b + ' is r = ' + (r === null ? '—' : r.toFixed(2)) +
          ' — a ' + (Math.abs(r) > 0.7 ? 'strong' : Math.abs(r) > 0.4 ? 'moderate' : 'weak') + ' ' +
          (r >= 0 ? 'positive' : 'negative') + ' relationship across ' + rows.length + ' rows.',
        chart: { type: 'scatter', x: a, y: b }
      };
    }
    if (/trend|over time|monthly|growth|by month/.test(q) && dateCols.length && measure) {
      const byMonth = {};
      rows.forEach(r => {
        const d = toDate(r[dateCols[0]]), n = toNum(r[measure]);
        if (d && n !== null) { const k = d.toISOString().slice(0, 7); byMonth[k] = (byMonth[k] || 0) + n; }
      });
      const points = Object.keys(byMonth).sort().map(k => ({ group: k, value: byMonth[k] }));
      const first = points[0], last = points[points.length - 1];
      const change = first && first.value ? (last.value - first.value) / Math.abs(first.value) * 100 : 0;
      return {
        title: measure + ' trend',
        text: measure + ' moved from ' + fmt(first.value) + ' (' + first.group + ') to ' + fmt(last.value) +
          ' (' + last.group + '), a change of ' + (change >= 0 ? '+' : '') + change.toFixed(1) + '%.',
        table: points.map(p => [p.group, fmt(p.value)]), tableHead: ['Month', measure],
        chart: { type: 'line', points, yLabel: measure }
      };
    }
    if (/missing|empty|blank|quality|duplicate/.test(q)) {
      const dup = duplicateCount(rows, headers);
      const lines = prof.filter(p => p.missing).map(p => p.name + ': ' + p.missing + ' missing (' + p.missingPct.toFixed(1) + '%)');
      return {
        title: 'Data quality',
        text: (lines.length ? lines.join('. ') + '. ' : 'No missing values. ') +
          (dup ? dup + ' exact duplicate rows found.' : 'No duplicate rows.'),
        table: prof.map(p => [p.name, p.type, String(p.missing), String(p.unique)]),
        tableHead: ['Column', 'Type', 'Missing', 'Unique']
      };
    }
    if ((/top|best|highest|leading|rank/.test(q) || group) && (group || catCols.length) && measure) {
      const g = group || catCols[0];
      const topMatch = q.match(/top\s+(\d+)/);
      const limit = topMatch ? Math.min(20, Number(topMatch[1])) : 8;
      const groups = groupAggregate(rows, g, agg === 'count' ? null : measure, agg);
      const shown = groups.slice(0, limit);
      const total = groups.reduce((a, x) => a + x.value, 0) || 1;
      return {
        title: (aggLabel === 'count' ? 'Rows' : aggLabel + ' ' + measure) + ' by ' + g,
        text: shown[0].group + ' leads with ' + fmt(shown[0].value) + ' (' +
          (shown[0].value / total * 100).toFixed(1) + '% of the total)' +
          (shown[1] ? ', followed by ' + shown[1].group + ' at ' + fmt(shown[1].value) : '') + '.',
        table: shown.map(x => [x.group, fmt(x.value), (x.value / total * 100).toFixed(1) + '%']),
        tableHead: [g, aggLabel + ' ' + (agg === 'count' ? 'rows' : measure), 'Share'],
        chart: { type: 'bar', points: shown, yLabel: measure }
      };
    }
    if (measure && /average|avg|mean|total|sum|maximum|minimum|how much/.test(q)) {
      const s = stats(nums(rows, measure));
      return {
        title: measure + ' summary',
        text: 'Across ' + s.count + ' values, ' + measure + ' totals ' + fmt(s.sum) +
          ' with an average of ' + fmt(s.mean) + ' and a median of ' + fmt(s.median) +
          '. It ranges from ' + fmt(s.min) + ' to ' + fmt(s.max) + '.',
        chart: { type: 'histogram', column: measure }
      };
    }
    const top = insights(headers, rows).slice(0, 3);
    return {
      title: 'What the data says',
      text: top.map(i => i.title + ' — ' + i.body).join(' '),
      suggestions: suggestQuestions(headers, rows)
    };
  }
  function suggestQuestions(headers, rows) {
    const prof = profile(headers, rows);
    const num = prof.find(p => p.type === 'number');
    const cat = prof.find(p => p.type === 'category' && p.unique <= 30);
    const date = prof.find(p => p.type === 'date');
    const out = [];
    if (num && cat) out.push('Top 5 ' + cat.name + ' by ' + num.name);
    if (num && cat) out.push('Average ' + num.name + ' by ' + cat.name);
    if (num && date) out.push(num.name + ' trend over time');
    if (prof.filter(p => p.type === 'number').length > 1)
      out.push('Correlation between ' + prof.filter(p => p.type === 'number')[0].name + ' and ' + prof.filter(p => p.type === 'number')[1].name);
    out.push('Any missing values or duplicates?');
    if (num) out.push('What is the average ' + num.name + '?');
    return out.slice(0, 5);
  }

  /* ---------- cleaning ---------- */
  function clean(headers, rows, op) {
    let out = rows.map(r => ({ ...r }));
    let note = '';
    if (op.type === 'dedupe') {
      const seen = new Set(), before = out.length;
      out = out.filter(r => {
        const k = headers.map(h => String(r[h])).join('\u0001');
        if (seen.has(k)) return false; seen.add(k); return true;
      });
      note = 'Removed ' + (before - out.length) + ' duplicate rows.';
    } else if (op.type === 'fillMissing') {
      const prof = profile(headers, out);
      let filled = 0;
      prof.forEach(p => {
        if (!p.missing) return;
        let fill;
        if (p.type === 'number') fill = String(Math.round(p.stats.median * 100) / 100);
        else if (p.top && p.top.length) fill = p.top[0].value;
        else fill = 'Unknown';
        out.forEach(r => { if (isMissing(r[p.name])) { r[p.name] = fill; filled++; } });
      });
      note = 'Filled ' + filled + ' missing values (median for numbers, most common for categories).';
    } else if (op.type === 'dropMissing') {
      const before = out.length;
      out = out.filter(r => headers.every(h => !isMissing(r[h])));
      note = 'Dropped ' + (before - out.length) + ' rows containing missing values.';
    } else if (op.type === 'trim') {
      out.forEach(r => headers.forEach(h => { if (typeof r[h] === 'string') r[h] = r[h].trim().replace(/\s+/g, ' '); }));
      note = 'Trimmed whitespace in every cell.';
    } else if (op.type === 'filter') {
      const before = out.length;
      out = out.filter(r => {
        const raw = r[op.column], n = toNum(raw), target = toNum(op.value);
        if (n !== null && target !== null) {
          if (op.operator === '>') return n > target;
          if (op.operator === '<') return n < target;
          if (op.operator === '>=') return n >= target;
          if (op.operator === '<=') return n <= target;
          if (op.operator === '=') return n === target;
          if (op.operator === '!=') return n !== target;
        }
        const s = String(raw).toLowerCase(), t = String(op.value).toLowerCase();
        if (op.operator === 'contains') return s.includes(t);
        if (op.operator === '=') return s === t;
        if (op.operator === '!=') return s !== t;
        return true;
      });
      note = 'Filter kept ' + out.length + ' of ' + before + ' rows (' + op.column + ' ' + op.operator + ' ' + op.value + ').';
    }
    return { rows: out, note };
  }
  function renameColumn(headers, rows, oldName, newName) {
    const name = newName.trim();
    if (!name || headers.includes(name)) return { headers, rows, note: 'Rename skipped — name empty or already exists.' };
    return {
      headers: headers.map(h => h === oldName ? name : h),
      rows: rows.map(r => {
        const o = {};
        headers.forEach(h => { o[h === oldName ? name : h] = r[h]; });
        return o;
      }),
      note: 'Renamed ' + oldName + ' to ' + name + '.'
    };
  }

  /* ---------- sample datasets (seeded, deterministic) ---------- */
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function sampleSales() {
    const rand = rng(42);
    const regions = ['Chennai', 'Bengaluru', 'Hyderabad', 'Mumbai', 'Delhi', 'Pune'];
    const products = ['Aurora Phone', 'Nebula Laptop', 'Pulse Watch', 'Echo Buds', 'Orbit Tablet'];
    const channels = ['Online', 'Retail', 'Partner'];
    const base = { 'Aurora Phone': 24999, 'Nebula Laptop': 68999, 'Pulse Watch': 12999, 'Echo Buds': 4999, 'Orbit Tablet': 32999 };
    const rows = [];
    for (let i = 0; i < 240; i++) {
      const month = Math.floor(rand() * 12);
      const day = 1 + Math.floor(rand() * 28);
      const product = products[Math.floor(rand() * products.length)];
      const region = regions[Math.floor(rand() * regions.length)];
      const channel = channels[Math.floor(rand() * channels.length)];
      const season = 1 + 0.35 * Math.sin((month / 12) * Math.PI * 2) + (month >= 9 ? 0.45 : 0);
      const units = Math.max(1, Math.round((4 + rand() * 26) * season * (channel === 'Online' ? 1.3 : 1)));
      const discount = Math.round(rand() * 25);
      const revenue = Math.round(units * base[product] * (1 - discount / 100));
      const cost = Math.round(revenue * (0.55 + rand() * 0.25));
      rows.push({
        date: '2026-' + String(month + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0'),
        region, product, channel,
        units: String(units), revenue: String(revenue), cost: String(cost),
        profit: String(revenue - cost), discount_pct: String(discount),
        rating: rand() < 0.06 ? '' : (3.4 + rand() * 1.6).toFixed(1)
      });
    }
    rows.push({ ...rows[3] }, { ...rows[17] }, { ...rows[42] });
    rows.sort((a, b) => a.date.localeCompare(b.date));
    return {
      name: 'Retail Sales 2026 (sample)',
      headers: ['date', 'region', 'product', 'channel', 'units', 'revenue', 'cost', 'profit', 'discount_pct', 'rating'],
      rows
    };
  }
  function sampleMarketing() {
    const rand = rng(7);
    const campaigns = ['Diwali Sale', 'Monsoon Push', 'New Launch', 'Back to School', 'Festive Season', 'Clearance'];
    const platforms = ['Instagram', 'YouTube', 'Google Ads', 'LinkedIn'];
    const rows = [];
    for (let i = 0; i < 160; i++) {
      const month = Math.floor(rand() * 12);
      const platform = platforms[Math.floor(rand() * platforms.length)];
      const spend = Math.round(5000 + rand() * 95000);
      const ctr = 0.008 + rand() * 0.04;
      const impressions = Math.round(spend * (18 + rand() * 30));
      const clicks = Math.round(impressions * ctr);
      const conversions = Math.round(clicks * (0.02 + rand() * 0.09));
      rows.push({
        date: '2026-' + String(month + 1).padStart(2, '0') + '-' + String(1 + Math.floor(rand() * 28)).padStart(2, '0'),
        campaign: campaigns[Math.floor(rand() * campaigns.length)], platform,
        spend: String(spend), impressions: String(impressions), clicks: String(clicks),
        conversions: String(conversions),
        revenue: String(Math.round(conversions * (900 + rand() * 2400)))
      });
    }
    rows.sort((a, b) => a.date.localeCompare(b.date));
    return { name: 'Marketing Campaigns 2026 (sample)', headers: ['date', 'campaign', 'platform', 'spend', 'impressions', 'clicks', 'conversions', 'revenue'], rows };
  }
  function samplePeople() {
    const rand = rng(99);
    const depts = ['Engineering', 'Design', 'Sales', 'Support', 'Marketing', 'Operations'];
    const cities = ['Chennai', 'Bengaluru', 'Hyderabad', 'Remote'];
    const rows = [];
    for (let i = 0; i < 180; i++) {
      const dept = depts[Math.floor(rand() * depts.length)];
      const exp = Math.round(rand() * 14 * 10) / 10;
      const salary = Math.round((dept === 'Engineering' ? 650000 : 420000) + exp * 85000 + rand() * 180000);
      rows.push({
        employee_id: 'EMP' + String(1000 + i), department: dept,
        city: cities[Math.floor(rand() * cities.length)],
        experience_years: String(exp), salary: String(salary),
        performance: (2.6 + rand() * 2.4).toFixed(1),
        training_hours: rand() < 0.08 ? '' : String(Math.round(rand() * 60))
      });
    }
    return { name: 'People & Pay (sample)', headers: ['employee_id', 'department', 'city', 'experience_years', 'salary', 'performance', 'training_hours'], rows };
  }

  const api = {
    parseCSV, toCSV, isMissing, toNum, toDate, inferType, stats, correlation,
    valueCounts, groupAggregate, histogram, duplicateCount, profile, insights,
    answerQuestion, suggestQuestions, clean, renameColumn, fmt,
    samples: { sales: sampleSales, marketing: sampleMarketing, people: samplePeople }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChartexCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
