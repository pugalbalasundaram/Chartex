const test = require('node:test');
const assert = require('node:assert');
const Core = require('../js/core.js');

test('parseCSV handles quotes, commas inside fields and CRLF', () => {
  const { headers, rows } = Core.parseCSV('name,city,amount\r\n"Asha, K",Chennai,1200\r\nRavi,"New ""Delhi""",900\r\n');
  assert.deepStrictEqual(headers, ['name', 'city', 'amount']);
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].name, 'Asha, K');
  assert.strictEqual(rows[1].city, 'New "Delhi"');
});

test('parseCSV detects semicolon delimiter and dedupes headers', () => {
  const { headers, rows } = Core.parseCSV('a;a;b\n1;2;3\n4;5;6');
  assert.deepStrictEqual(headers, ['a', 'a_2', 'b']);
  assert.strictEqual(rows[1].b, '6');
});

test('toCSV round-trips through parseCSV', () => {
  const headers = ['x', 'y'];
  const rows = [{ x: 'a,b', y: '1' }, { x: 'c', y: '2' }];
  const back = Core.parseCSV(Core.toCSV(headers, rows));
  assert.deepStrictEqual(back.rows, rows);
});

test('inferType classifies number, date, category, boolean', () => {
  assert.strictEqual(Core.inferType(['1', '2.5', '3', '']), 'number');
  assert.strictEqual(Core.inferType(['2026-01-01', '2026-02-03']), 'date');
  assert.strictEqual(Core.inferType(['Chennai', 'Delhi', 'Chennai']), 'category');
  assert.strictEqual(Core.inferType(['true', 'false', 'true']), 'boolean');
});

test('stats computes mean, median, quartiles and outliers', () => {
  const s = Core.stats([1, 2, 3, 4, 5, 100]);
  assert.strictEqual(s.count, 6);
  assert.ok(Math.abs(s.mean - 115 / 6) < 1e-9);
  assert.strictEqual(s.median, 3.5);
  assert.strictEqual(s.outlierCount, 1);
  assert.strictEqual(s.min, 1); assert.strictEqual(s.max, 100);
});

test('correlation is 1 for linear, -1 for inverse', () => {
  assert.ok(Math.abs(Core.correlation([1, 2, 3, 4], [2, 4, 6, 8]) - 1) < 1e-9);
  assert.ok(Math.abs(Core.correlation([1, 2, 3, 4], [8, 6, 4, 2]) + 1) < 1e-9);
});

test('groupAggregate sums and averages by group, sorted desc', () => {
  const rows = [
    { city: 'Chennai', rev: '100' }, { city: 'Delhi', rev: '50' },
    { city: 'Chennai', rev: '300' }
  ];
  const sum = Core.groupAggregate(rows, 'city', 'rev', 'sum');
  assert.deepStrictEqual(sum[0], { group: 'Chennai', value: 400, n: 2 });
  const avg = Core.groupAggregate(rows, 'city', 'rev', 'mean');
  assert.strictEqual(avg[0].value, 200);
});

test('histogram bins cover all values', () => {
  const bins = Core.histogram([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5);
  assert.strictEqual(bins.reduce((a, b) => a + b.count, 0), 10);
});

test('profile reports missing, unique and stats', () => {
  const s = Core.samples.sales();
  const p = Core.profile(s.headers, s.rows);
  const rating = p.find(c => c.name === 'rating');
  assert.strictEqual(rating.type, 'number');
  assert.ok(rating.missing > 0);
  const region = p.find(c => c.name === 'region');
  assert.strictEqual(region.type, 'category');
  assert.strictEqual(region.unique, 6);
});

test('insights include shape, duplicates and a leader', () => {
  const s = Core.samples.sales();
  const ins = Core.insights(s.headers, s.rows);
  assert.ok(ins.length >= 4);
  assert.ok(ins.some(i => i.kind === 'quality' && /duplicate/.test(i.title)));
  assert.ok(ins.some(i => i.kind === 'leader'));
});

test('answerQuestion: top N by group', () => {
  const s = Core.samples.sales();
  const ans = Core.answerQuestion('Top 3 region by revenue', s.headers, s.rows);
  assert.strictEqual(ans.table.length, 3);
  assert.match(ans.text, /leads with/);
  assert.strictEqual(ans.chart.type, 'bar');
});

test('answerQuestion: average by group', () => {
  const s = Core.samples.sales();
  const ans = Core.answerQuestion('Average revenue by channel', s.headers, s.rows);
  assert.match(ans.title, /average revenue by channel/i);
  assert.strictEqual(ans.table.length, 3);
});

test('answerQuestion: trend over time', () => {
  const s = Core.samples.sales();
  const ans = Core.answerQuestion('revenue trend over time', s.headers, s.rows);
  assert.strictEqual(ans.chart.type, 'line');
  assert.ok(ans.table.length >= 3);
});

test('answerQuestion: correlation', () => {
  const s = Core.samples.sales();
  const ans = Core.answerQuestion('Correlation between revenue and profit', s.headers, s.rows);
  assert.match(ans.text, /r = /);
  assert.strictEqual(ans.chart.type, 'scatter');
});

test('answerQuestion: data quality', () => {
  const s = Core.samples.sales();
  const ans = Core.answerQuestion('Any missing values or duplicates?', s.headers, s.rows);
  assert.match(ans.text, /duplicate/);
});

test('clean dedupe removes exact duplicates only', () => {
  const s = Core.samples.sales();
  const before = s.rows.length;
  const { rows, note } = Core.clean(s.headers, s.rows, { type: 'dedupe' });
  assert.strictEqual(rows.length, before - 3);
  assert.match(note, /Removed 3/);
});

test('clean fillMissing fills every missing cell', () => {
  const s = Core.samples.sales();
  const { rows } = Core.clean(s.headers, s.rows, { type: 'fillMissing' });
  const missing = rows.reduce((a, r) =>
    a + s.headers.filter(h => Core.isMissing(r[h])).length, 0);
  assert.strictEqual(missing, 0);
});

test('clean filter keeps matching rows', () => {
  const s = Core.samples.sales();
  const { rows } = Core.clean(s.headers, s.rows,
    { type: 'filter', column: 'region', operator: '=', value: 'Chennai' });
  assert.ok(rows.length > 0 && rows.every(r => r.region === 'Chennai'));
  const big = Core.clean(s.headers, s.rows,
    { type: 'filter', column: 'units', operator: '>', value: '20' });
  assert.ok(big.rows.every(r => Number(r.units) > 20));
});

test('renameColumn renames and guards collisions', () => {
  const s = Core.samples.sales();
  const ok = Core.renameColumn(s.headers, s.rows, 'revenue', 'sales_amount');
  assert.ok(ok.headers.includes('sales_amount'));
  assert.ok(ok.rows[0].sales_amount !== undefined);
  const bad = Core.renameColumn(s.headers, s.rows, 'revenue', 'cost');
  assert.ok(bad.headers.includes('revenue'));
});

test('samples are deterministic and rich', () => {
  const a = Core.samples.sales(), b = Core.samples.sales();
  assert.deepStrictEqual(a.rows, b.rows);
  assert.ok(a.rows.length >= 240);
  assert.ok(Core.samples.marketing().rows.length >= 150);
  assert.ok(Core.samples.people().rows.length >= 150);
});

test('suggestQuestions references real columns', () => {
  const s = Core.samples.sales();
  const qs = Core.suggestQuestions(s.headers, s.rows);
  assert.ok(qs.length >= 3);
  assert.ok(qs.some(q => /region|revenue/.test(q)));
});
