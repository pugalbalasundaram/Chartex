/* Chartex app — state, rendering, interactions. */
(function () {
  'use strict';
  const Core = window.ChartexCore, Charts = window.ChartexCharts;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = Core.fmt;

  const state = {
    name: '', headers: [], rows: [], original: null,
    page: 0, pageSize: 12, search: '', log: [],
    sampleKey: 'sales'
  };

  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3200);
  }
  function download(filename, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }));
    a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const prof = () => Core.profile(state.headers, state.rows);
  const numericCols = () => prof().filter(p => p.type === 'number').map(p => p.name);
  const catCols = () => prof().filter(p => (p.type === 'category' || p.type === 'boolean') && p.unique <= 40).map(p => p.name);

  /* ---------- dataset loading ---------- */
  function setDataset(name, headers, rows, sampleKey, silent) {
    state.name = name; state.headers = headers; state.rows = rows;
    state.original = { headers: [...headers], rows: rows.map(r => ({ ...r })) };
    state.page = 0; state.search = ''; state.log = [];
    state.sampleKey = sampleKey || null;
    $('tableSearch').value = '';
    renderSamples(); renderAll(); resetAsk();
    if (!silent) toast(name + ' loaded — ' + rows.length + ' rows');
  }
  function loadSample(key) {
    const s = Core.samples[key]();
    setDataset(s.name, s.headers, s.rows, key, key === 'sales' && !state.name);
  }
  function renderSamples() {
    const labels = { sales: 'Retail sales', marketing: 'Marketing', people: 'People & pay' };
    $('sampleRow').innerHTML = '<span class="lbl">Try a sample</span>' + Object.keys(labels).map(k =>
      '<button class="sample-chip' + (state.sampleKey === k ? ' active' : '') + '" data-sample="' + k + '">' + labels[k] + '</button>').join('');
    document.querySelectorAll('[data-sample]').forEach(b =>
      b.addEventListener('click', () => loadSample(b.dataset.sample)));
  }
  function handleFile(file) {
    if (!file) return;
    file.text().then(text => {
      const parsed = Core.parseCSV(text);
      if (!parsed.headers.length || !parsed.rows.length) { toast('Could not parse that file — is it a CSV with a header row?'); return; }
      setDataset(file.name.replace(/\.[^.]+$/, ''), parsed.headers, parsed.rows, null);
      switchView('overview');
    }).catch(() => toast('Could not read that file.'));
  }

  /* ---------- rendering ---------- */
  function quality() {
    const p = prof();
    const missing = p.reduce((a, x) => a + x.missing, 0);
    const cells = Math.max(1, state.headers.length * state.rows.length);
    return {
      missing, completeness: 100 - missing / cells * 100,
      duplicates: Core.duplicateCount(state.rows, state.headers)
    };
  }
  function renderHeader() {
    const q = quality();
    const ins = Core.insights(state.headers, state.rows);
    $('sideDatasetName').textContent = state.name;
    $('sideDatasetMeta').textContent = state.rows.length.toLocaleString('en-IN') + ' rows · ' + state.headers.length + ' columns';
    $('fcRows').textContent = state.rows.length.toLocaleString('en-IN');
    $('fcComplete').textContent = q.completeness.toFixed(1) + '%';
    $('fcInsights').textContent = ins.length;
    const nums = numericCols();
    const measure = nums.find(c => /revenue|sales|amount|salary|profit|spend/i.test(c)) || nums[0];
    const ms = measure ? Core.stats(Core.groupAggregate(state.rows, state.headers[0], measure, 'sum').map(g => g.value)) : null;
    const measureTotal = measure ? state.rows.reduce((a, r) => a + (Core.toNum(r[measure]) || 0), 0) : null;
    void ms;
    $('kpiRow').innerHTML = [
      ['Rows', state.rows.length.toLocaleString('en-IN'), state.headers.length + ' columns'],
      ['Completeness', q.completeness.toFixed(1) + '%', q.missing + ' missing cells'],
      ['Duplicates', q.duplicates, q.duplicates ? 'cleaning can fix this' : 'no exact duplicates'],
      [measure ? 'Total ' + measure : 'Numeric columns', measure ? fmt(measureTotal) : nums.length,
        measure ? 'across all rows' : 'ready to chart']
    ].map(k => '<div class="kpi"><span>' + esc(k[0]) + '</span><strong>' + esc(k[1]) + '</strong><em>' + esc(k[2]) + '</em></div>').join('');
  }
  function headlineChart() {
    const cats = catCols(), nums = numericCols();
    const measure = nums.find(c => /revenue|sales|amount|salary|profit/i.test(c)) || nums[0];
    if (cats.length && measure) {
      const points = Core.groupAggregate(state.rows, cats[0], measure, 'sum').slice(0, 8);
      $('overviewChartTitle').textContent = 'Total ' + measure + ' by ' + cats[0];
      $('overviewChart').innerHTML = Charts.bar(points, { yLabel: measure, title: 'Total ' + measure + ' by ' + cats[0] });
    } else if (measure) {
      $('overviewChartTitle').textContent = measure + ' distribution';
      const values = state.rows.map(r => Core.toNum(r[measure])).filter(v => v !== null);
      $('overviewChart').innerHTML = Charts.histogram(Core.histogram(values), { yLabel: 'rows' });
    } else {
      $('overviewChart').innerHTML = '<p class="dim">Add a numeric column to see charts.</p>';
    }
  }
  function renderOverview() {
    headlineChart();
    $('columnHealth').innerHTML = prof().map(p => {
      const health = 100 - p.missingPct;
      return '<div class="health-row"><span>' + esc(p.name) + ' <span class="type-tag">' + p.type + '</span></span>' +
        '<span class="dim">' + p.unique + ' unique · ' + p.missing + ' missing</span>' +
        '<div class="health-bar"><i style="width:' + health + '%"></i></div></div>';
    }).join('');
    $('insightGrid').innerHTML = Core.insights(state.headers, state.rows).map(i =>
      '<article class="insight"><span class="kind">' + esc(i.kind) + '</span><h4>' + esc(i.title) + '</h4><p>' + esc(i.body) + '</p></article>').join('');
  }
  function filteredRows() {
    if (!state.search) return state.rows;
    const q = state.search.toLowerCase();
    return state.rows.filter(r => state.headers.some(h => String(r[h]).toLowerCase().includes(q)));
  }
  function renderTable() {
    const rows = filteredRows();
    const pages = Math.max(1, Math.ceil(rows.length / state.pageSize));
    state.page = Math.min(state.page, pages - 1);
    const slice = rows.slice(state.page * state.pageSize, (state.page + 1) * state.pageSize);
    const types = {}; prof().forEach(p => { types[p.name] = p.type; });
    $('tableTitle').textContent = state.name;
    $('tableMeta').textContent = rows.length.toLocaleString('en-IN') + ' rows';
    $('dataTable').innerHTML = '<thead><tr>' + state.headers.map(h =>
      '<th>' + esc(h) + '<span class="type-tag">' + types[h] + '</span></th>').join('') + '</tr></thead><tbody>' +
      slice.map(r => '<tr>' + state.headers.map(h =>
        Core.isMissing(r[h]) ? '<td class="missing">missing</td>' : '<td>' + esc(r[h]) + '</td>').join('') + '</tr>').join('') +
      '</tbody>';
    $('pageInfo').textContent = 'Page ' + (state.page + 1) + ' of ' + pages;
  }
  function renderProfiles() {
    $('profileGrid').innerHTML = prof().map(p => {
      let rows = '<dt>Missing</dt><dd>' + p.missing + ' (' + p.missingPct.toFixed(1) + '%)</dd>' +
        '<dt>Unique</dt><dd>' + p.unique + '</dd>';
      if (p.stats) rows += '<dt>Mean</dt><dd>' + fmt(p.stats.mean) + '</dd><dt>Median</dt><dd>' + fmt(p.stats.median) +
        '</dd><dt>Range</dt><dd>' + fmt(p.stats.min) + ' – ' + fmt(p.stats.max) + '</dd>' +
        '<dt>Outliers</dt><dd>' + p.stats.outlierCount + '</dd>';
      if (p.top) rows += p.top.slice(0, 3).map(t => '<dt>' + esc(t.value) + '</dt><dd>' + t.count + '</dd>').join('');
      if (p.minDate) rows += '<dt>From</dt><dd>' + p.minDate + '</dd><dt>To</dt><dd>' + p.maxDate + '</dd>';
      return '<div class="profile"><h4>' + esc(p.name) + '<span class="type-tag">' + p.type + '</span></h4><dl>' + rows + '</dl></div>';
    }).join('');
  }
  function fillSelect(el, options, value) {
    el.innerHTML = options.map(o => '<option value="' + esc(o) + '">' + esc(o) + '</option>').join('');
    if (value && options.includes(value)) el.value = value;
  }
  function renderChartControls() {
    const cats = catCols(), nums = numericCols();
    const dates = prof().filter(p => p.type === 'date').map(p => p.name);
    fillSelect($('chartX'), [...cats, ...dates, ...nums], $('chartX').value || cats[0] || dates[0]);
    fillSelect($('chartY'), nums.length ? nums : state.headers,
      $('chartY').value || nums.find(c => /revenue|sales|salary|profit/i.test(c)) || nums[0]);
    fillSelect($('filterCol'), state.headers, $('filterCol').value);
    fillSelect($('renameCol'), state.headers, $('renameCol').value);
  }
  function renderBuilder() {
    const type = $('chartType').value, x = $('chartX').value, y = $('chartY').value, agg = $('chartAgg').value;
    const box = $('builderChart'), note = $('builderNote');
    if (!x || !y) { box.innerHTML = '<p class="dim">This dataset needs a numeric column for charts.</p>'; return; }
    if (type === 'scatter') {
      const pairs = state.rows.map(r => [Core.toNum(r[x]), Core.toNum(r[y])]).filter(p => p[0] !== null && p[1] !== null);
      const r = Core.correlation(pairs.map(p => p[0]), pairs.map(p => p[1]));
      box.innerHTML = pairs.length ? Charts.scatter(pairs, { xLabel: x, yLabel: y }) : '<p class="dim">Pick two numeric columns for a scatter plot.</p>';
      note.textContent = r === null ? '' : 'Correlation r = ' + r.toFixed(2) + ' across ' + pairs.length + ' points.';
      return;
    }
    if (type === 'histogram') {
      const values = state.rows.map(r => Core.toNum(r[y])).filter(v => v !== null);
      box.innerHTML = Charts.histogram(Core.histogram(values), { yLabel: 'rows' });
      const s = Core.stats(values);
      note.textContent = y + ': mean ' + fmt(s.mean) + ', median ' + fmt(s.median) + ', std dev ' + fmt(s.std) + '.';
      return;
    }
    let points;
    const xType = prof().find(p => p.name === x);
    if (xType && xType.type === 'date') {
      const byMonth = {};
      state.rows.forEach(r => {
        const d = Core.toDate(r[x]), n = Core.toNum(r[y]);
        if (d && n !== null) { const k = d.toISOString().slice(0, 7); (byMonth[k] = byMonth[k] || []).push(n); }
      });
      points = Object.keys(byMonth).sort().map(k => {
        const vals = byMonth[k];
        const value = agg === 'mean' ? vals.reduce((a, b) => a + b, 0) / vals.length
          : agg === 'count' ? vals.length : agg === 'max' ? Math.max(...vals)
          : agg === 'min' ? Math.min(...vals) : vals.reduce((a, b) => a + b, 0);
        return { group: k, value };
      });
    } else {
      points = Core.groupAggregate(state.rows, x, agg === 'count' ? null : y, agg).slice(0, type === 'donut' ? 7 : 10);
    }
    box.innerHTML = Charts[type](points, { yLabel: y, title: y + ' by ' + x });
    note.textContent = points.length && points[0]
      ? points[0].group + ' is highest at ' + fmt(Math.max(...points.map(p => p.value))) + ' (' + agg + ' of ' + y + ').'
      : '';
  }
  function renderSideCharts() {
    const nums = numericCols();
    if (nums.length) {
      const values = state.rows.map(r => Core.toNum(r[nums[0]])).filter(v => v !== null);
      $('distChart').innerHTML = Charts.histogram(Core.histogram(values), { yLabel: 'rows' });
    }
    if (nums.length > 1) {
      const pairs = state.rows.map(r => [Core.toNum(r[nums[0]]), Core.toNum(r[nums[1]])]).filter(p => p[0] !== null && p[1] !== null);
      $('scatterChart').innerHTML = Charts.scatter(pairs, { xLabel: nums[0], yLabel: nums[1] });
      const r = Core.correlation(pairs.map(p => p[0]), pairs.map(p => p[1]));
      $('scatterNote').textContent = nums[0] + ' vs ' + nums[1] + ': r = ' + (r === null ? '—' : r.toFixed(2)) + '.';
    } else {
      $('scatterChart').innerHTML = '<p class="dim">Needs two numeric columns.</p>';
      $('scatterNote').textContent = '';
    }
  }
  function renderClean() {
    const before = state.original
      ? (() => {
          const keepH = state.headers, keepR = state.rows;
          state.headers = state.original.headers; state.rows = state.original.rows;
          const q = quality(); state.headers = keepH; state.rows = keepR; return q;
        })()
      : quality();
    const after = quality();
    $('qualityPanel').innerHTML = '<div class="quality-compare">' +
      '<div class="q"><strong>' + before.completeness.toFixed(1) + '%</strong><span>original completeness<br>' + before.missing + ' missing · ' + before.duplicates + ' duplicates</span></div>' +
      '<div class="arrow">→</div>' +
      '<div class="q"><strong>' + after.completeness.toFixed(1) + '%</strong><span>current completeness<br>' + after.missing + ' missing · ' + after.duplicates + ' duplicates</span></div></div>' +
      '<p class="chart-note">' + state.rows.length.toLocaleString('en-IN') + ' rows now' +
      (state.original && state.rows.length !== state.original.rows.length
        ? ' (was ' + state.original.rows.length.toLocaleString('en-IN') + ')' : '') + '.</p>';
    $('changeLog').innerHTML = state.log.length
      ? state.log.map(l => '<li>' + esc(l) + '</li>').join('')
      : '<li class="dim">No changes yet.</li>';
  }
  function reportMarkdown() {
    const p = prof(), q = quality();
    const lines = ['# Chartex analysis — ' + state.name, '',
      'Generated ' + new Date().toISOString().slice(0, 10) + ' · ' + state.rows.length + ' rows × ' +
      state.headers.length + ' columns · completeness ' + q.completeness.toFixed(1) + '% · ' + q.duplicates + ' duplicate rows',
      '', '## Insights', ''];
    Core.insights(state.headers, state.rows).forEach(i => lines.push('- **' + i.title + '** — ' + i.body));
    lines.push('', '## Column profiles', '', '| Column | Type | Missing | Unique | Mean | Median | Range |',
      '|---|---|---|---|---|---|---|');
    p.forEach(c => lines.push('| ' + c.name + ' | ' + c.type + ' | ' + c.missing + ' | ' + c.unique + ' | ' +
      (c.stats ? fmt(c.stats.mean) : '—') + ' | ' + (c.stats ? fmt(c.stats.median) : '—') + ' | ' +
      (c.stats ? fmt(c.stats.min) + ' – ' + fmt(c.stats.max) : '—') + ' |'));
    if (state.log.length) { lines.push('', '## Cleaning applied', ''); state.log.forEach(l => lines.push('- ' + l)); }
    lines.push('', '---', 'Made with Chartex — AI data analysis studio by Pugal B.');
    return lines.join('\n');
  }
  function renderReport() { $('reportPreview').textContent = reportMarkdown(); renderSaved(); }
  function renderSaved() {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem('chartex.saved') || '[]'); } catch (e) { saved = []; }
    $('savedList').innerHTML = saved.length ? saved.map((s, i) =>
      '<div class="saved-item"><div><strong>' + esc(s.label) + '</strong><small>' + esc(s.name) + ' · ' +
      s.rows.length + ' rows · ' + esc(s.savedAt) + '</small></div><div class="ops">' +
      '<button class="btn btn-ghost btn-sm" data-load="' + i + '">Load</button>' +
      '<button class="btn btn-ghost btn-sm" data-del="' + i + '">Delete</button></div></div>').join('')
      : '<p class="dim">Nothing saved yet. Save this analysis to reopen it later.</p>';
    document.querySelectorAll('[data-load]').forEach(b => b.addEventListener('click', () => {
      const s = saved[Number(b.dataset.load)];
      setDataset(s.name, s.headers, s.rows, null); switchView('overview');
    }));
    document.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
      saved.splice(Number(b.dataset.del), 1);
      localStorage.setItem('chartex.saved', JSON.stringify(saved)); renderSaved(); toast('Deleted saved analysis');
    }));
  }
  function renderAll() {
    renderHeader(); renderOverview(); renderTable(); renderProfiles();
    renderChartControls(); renderBuilder(); renderSideCharts(); renderClean(); renderReport();
  }

  /* ---------- ask ---------- */
  function geminiKey() { return localStorage.getItem('chartex.geminiKey') || ''; }
  function renderMode() {
    const has = !!geminiKey();
    $('modeBanner').innerHTML = has
      ? '<strong>Gemini mode is on.</strong> Ask-your-data answers are written by ' + esc($('geminiModel').value) + ' from computed statistics, with Demo fallback.'
      : '<strong>Demo Mode.</strong> Answers are computed locally by the Chartex query engine — no key, no network, fully offline.';
    $('askModeNote').textContent = has
      ? 'Gemini writes the answer from Chartex-computed statistics. Charts and tables are always computed locally.'
      : 'Demo engine answers from computed values. Add a Gemini key in Settings for AI-written answers.';
  }
  function answerHTML(ans, modeLabel) {
    let html = '<div class="who">Chartex · ' + esc(modeLabel) + '</div><h4>' + esc(ans.title) + '</h4><p>' + esc(ans.text) + '</p>';
    if (ans.table) {
      html += '<div class="table-wrap" style="max-height:none"><table><thead><tr>' +
        ans.tableHead.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
        ans.table.map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') +
        '</tbody></table></div>';
    }
    if (ans.chart) {
      let chart = '';
      if (ans.chart.type === 'bar') chart = Charts.bar(ans.chart.points, { yLabel: ans.chart.yLabel });
      else if (ans.chart.type === 'line') chart = Charts.line(ans.chart.points, { yLabel: ans.chart.yLabel });
      else if (ans.chart.type === 'scatter') {
        const pairs = state.rows.map(r => [Core.toNum(r[ans.chart.x]), Core.toNum(r[ans.chart.y])])
          .filter(p => p[0] !== null && p[1] !== null);
        chart = Charts.scatter(pairs, { xLabel: ans.chart.x, yLabel: ans.chart.y });
      } else if (ans.chart.type === 'histogram') {
        const values = state.rows.map(r => Core.toNum(r[ans.chart.column])).filter(v => v !== null);
        chart = Charts.histogram(Core.histogram(values), { yLabel: 'rows' });
      }
      if (chart) html += '<div class="chartbox">' + chart + '</div>';
    }
    return html;
  }
  function addMsg(cls, html) {
    const div = document.createElement('div');
    div.className = 'msg ' + cls; div.innerHTML = html;
    $('askThread').appendChild(div);
    $('askThread').scrollTop = $('askThread').scrollHeight;
    return div;
  }
  function resetAsk() {
    $('askThread').innerHTML = '';
    addMsg('bot', '<div class="who">Chartex</div><h4>Loaded ' + esc(state.name) + '</h4><p>' +
      state.rows.length.toLocaleString('en-IN') + ' rows, ' + state.headers.length +
      ' columns. Ask me anything — or tap a suggestion.</p>');
    $('suggestionRow').innerHTML = Core.suggestQuestions(state.headers, state.rows).map(q =>
      '<button class="sample-chip" data-q="' + esc(q) + '">' + esc(q) + '</button>').join('');
    document.querySelectorAll('[data-q]').forEach(b =>
      b.addEventListener('click', () => { $('askInput').value = b.dataset.q; $('askForm').requestSubmit(); }));
  }
  async function askGemini(question, localAns) {
    const key = geminiKey(), model = $('geminiModel').value;
    const summary = prof().map(p => p.name + ' (' + p.type + (p.stats
      ? ', mean ' + fmt(p.stats.mean) + ', median ' + fmt(p.stats.median) + ', range ' + fmt(p.stats.min) + '-' + fmt(p.stats.max)
      : '') + ', missing ' + p.missing + ')').join('; ');
    const prompt = 'You are Chartex, a data analyst. Dataset "' + state.name + '" has ' + state.rows.length +
      ' rows. Columns: ' + summary + '. Chartex computed this answer locally: "' + localAns.title + ' — ' +
      localAns.text + '". The user asked: "' + question + '". Write a clear, friendly answer in under 120 words, ' +
      'using only the computed numbers above. Do not invent figures.';
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
    });
    if (!res.ok) throw new Error('Gemini ' + res.status);
    const data = await res.json();
    const text = data.candidates && data.candidates[0] && data.candidates[0].content &&
      data.candidates[0].content.parts.map(p => p.text || '').join('');
    if (!text) throw new Error('Empty Gemini response');
    return text.trim();
  }

  /* ---------- navigation ---------- */
  function switchView(view) {
    if (!document.getElementById('view-' + view)) view = 'overview';
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
    // Hero + KPI strip belong to Overview only; hiding them elsewhere puts the
    // chosen section at the top immediately instead of below the hero.
    document.querySelectorAll('.overview-only').forEach(el => { el.hidden = view !== 'overview'; });
    document.body.dataset.view = view;
    document.querySelectorAll('#nav button, #mobileNav button').forEach(b => {
      const on = b.dataset.view === view;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /* ---------- events ---------- */
  document.querySelectorAll('#nav button, #mobileNav button').forEach(b =>
    b.addEventListener('click', () => switchView(b.dataset.view)));
  document.querySelector('.brand').addEventListener('click', e => { e.preventDefault(); switchView('overview'); });
  $('heroAskBtn').addEventListener('click', () => { switchView('ask'); if (window.innerWidth > 768) $('askInput').focus(); });
  $('fileInput').addEventListener('change', e => handleFile(e.target.files[0]));
  const dz = $('dropzone');
  dz.addEventListener('click', () => $('fileInput').click());
  dz.addEventListener('keydown', e => { if (e.key === 'Enter') $('fileInput').click(); });
  ['dragover', 'dragenter'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drag'); }));
  dz.addEventListener('drop', e => handleFile(e.dataTransfer.files[0]));
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); });

  $('tableSearch').addEventListener('input', e => { state.search = e.target.value; state.page = 0; renderTable(); });
  $('prevPage').addEventListener('click', () => { state.page = Math.max(0, state.page - 1); renderTable(); });
  $('nextPage').addEventListener('click', () => { state.page++; renderTable(); });
  ['chartType', 'chartX', 'chartY', 'chartAgg'].forEach(id =>
    $(id).addEventListener('change', renderBuilder));

  $('askForm').addEventListener('submit', async e => {
    e.preventDefault();
    const q = $('askInput').value.trim();
    if (!q) return;
    $('askInput').value = '';
    addMsg('user', esc(q));
    const local = Core.answerQuestion(q, state.headers, state.rows);
    if (geminiKey()) {
      const pending = addMsg('bot', '<div class="who">Chartex · Gemini</div><p>Thinking with your data…</p>');
      try {
        const text = await askGemini(q, local);
        pending.innerHTML = answerHTML({ title: local.title, text, table: local.table, tableHead: local.tableHead, chart: local.chart }, 'Gemini');
      } catch (err) {
        pending.innerHTML = answerHTML(local, 'Demo fallback — Gemini unreachable');
      }
      $('askThread').scrollTop = $('askThread').scrollHeight;
    } else {
      addMsg('bot', answerHTML(local, 'Demo engine'));
    }
  });

  document.querySelectorAll('[data-clean]').forEach(b => b.addEventListener('click', () => {
    const res = Core.clean(state.headers, state.rows, { type: b.dataset.clean });
    state.rows = res.rows; state.log.push(res.note); state.page = 0;
    renderAll(); toast(res.note);
  }));
  $('applyFilter').addEventListener('click', () => {
    const res = Core.clean(state.headers, state.rows, {
      type: 'filter', column: $('filterCol').value,
      operator: $('filterOp').value, value: $('filterVal').value
    });
    state.rows = res.rows; state.log.push(res.note); state.page = 0;
    renderAll(); toast(res.note);
  });
  $('applyRename').addEventListener('click', () => {
    const res = Core.renameColumn(state.headers, state.rows, $('renameCol').value, $('renameVal').value);
    state.headers = res.headers; state.rows = res.rows; state.log.push(res.note);
    $('renameVal').value = ''; renderAll(); toast(res.note);
  });
  $('exportCsv').addEventListener('click', () => {
    download(state.name.replace(/[^\w-]+/g, '-').toLowerCase() + '-cleaned.csv',
      Core.toCSV(state.headers, state.rows), 'text/csv');
    toast('Cleaned CSV downloaded');
  });
  $('resetData').addEventListener('click', () => {
    if (!state.original) return;
    state.headers = [...state.original.headers];
    state.rows = state.original.rows.map(r => ({ ...r }));
    state.log = []; state.page = 0; renderAll(); toast('Reset to original dataset');
  });
  $('downloadReport').addEventListener('click', () => {
    download(state.name.replace(/[^\w-]+/g, '-').toLowerCase() + '-report.md', reportMarkdown(), 'text/markdown');
    toast('Report downloaded');
  });
  $('copyReport').addEventListener('click', () => {
    navigator.clipboard.writeText(reportMarkdown()).then(() => toast('Report copied'));
  });
  $('saveAnalysis').addEventListener('click', () => {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem('chartex.saved') || '[]'); } catch (e) { saved = []; }
    const label = $('saveName').value.trim() || state.name;
    saved.unshift({
      label, name: state.name, headers: state.headers, rows: state.rows,
      savedAt: new Date().toISOString().slice(0, 10)
    });
    try {
      localStorage.setItem('chartex.saved', JSON.stringify(saved.slice(0, 12)));
      $('saveName').value = ''; renderSaved(); toast('Analysis saved');
    } catch (e) { toast('Dataset too large for browser storage'); }
  });
  $('saveKey').addEventListener('click', () => {
    const key = $('geminiKey').value.trim();
    if (!key) { toast('Paste a key first'); return; }
    localStorage.setItem('chartex.geminiKey', key);
    localStorage.setItem('chartex.geminiModel', $('geminiModel').value);
    $('geminiKey').value = ''; renderMode(); toast('Gemini key saved on this device');
  });
  $('clearKey').addEventListener('click', () => {
    localStorage.removeItem('chartex.geminiKey'); renderMode(); toast('Key removed — Demo Mode');
  });
  $('geminiModel').addEventListener('change', () => {
    localStorage.setItem('chartex.geminiModel', $('geminiModel').value); renderMode();
  });

  /* ---------- init ---------- */
  const savedModel = localStorage.getItem('chartex.geminiModel');
  if (savedModel) $('geminiModel').value = savedModel;
  renderMode();
  loadSample('sales');
  const params = new URLSearchParams(location.search);
  if (params.get('view')) switchView(params.get('view'));
  if (params.get('q')) {
    switchView('ask');
    $('askInput').value = params.get('q');
    $('askForm').requestSubmit();
  }
})();
