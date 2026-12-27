// node --experimental-strip-types tests/chartData.mjs
import { strict as assert } from 'node:assert';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const source = new URL('../app/', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(source) && specifier.startsWith('.') && !/\.\w+$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  }
});
const { categorySlices, timeBuckets } = await import('../app/chartData.ts');
const { predicate, total } = await import('../app/book.ts');

const node = (id, name, ...children) => ({ id, name, children, icon: 0 });
const cats = [
  node('food', '饮食', node('meals', '日常三餐', node('lunch', '午餐', node('noon', '午间套餐')), node('morning', '早餐')), node('tea', '饮品')),
  node('fare', '出行', node('taxi', '打车')),
  node('other', '其他'),
  { ...node('pay', '兼职收入', node('tips', '其他')), income: true }
];
const row = (parent, child, amount, spent = '2026-12-01') => ({ parent, child, amount, spent });
const rows = [
  row('food', '', 101), row('food', 'meals', 202), row('food', 'lunch', 333),
  { ...row('food', 'noon', 444), extra: { tags: ['工作餐', '校园'], attrs: { 餐食来源: '食堂' }, project: '实习' } },
  row('food', 'tea', 15), row('fare', '', 123), row('pay', 'tips', 2345), row('pay', '', 12)
];
const summary = slices => slices.map(({ id, sum, count, canEnter }) => [id, sum, count, canEnter]);

test('expense and income roots stay separate, and an empty descendant hides its drilldown', () => {
  const root = categorySlices(cats, rows, false, '');
  assert.deepEqual(summary(root), [['food', 1095, 5, true], ['fare', 123, 1, false]]);
  assert.deepEqual(summary(categorySlices(cats, rows, true, '')), [['pay', 2357, 2, true]]);
  assert.deepEqual(categorySlices(cats, rows, false, 'missing'), root);
  assert.deepEqual(categorySlices(cats, rows, false, 'tips'), root);
  assert.deepEqual(categorySlices(cats, [], false, ''), []);
  assert.deepEqual(categorySlices(cats, rows, false, 'other'), []);
});

test('non-leaf direct entries are independent of nested entries and every slice agrees with details', () => {
  const walk = (id, income, expected) => {
    const slices = categorySlices(cats, rows, income, id);
    assert.equal(slices.reduce((n, s) => n + s.count, 0), expected.length);
    assert.equal(slices.reduce((n, s) => n + s.sum, 0), total(expected));
    const seen = new Set();
    for (const slice of slices) {
      const matched = rows.filter(predicate(cats, slice.scope));
      assert.equal(total(matched), slice.sum);
      assert.equal(matched.length, slice.count);
      for (const item of matched) {
        assert.ok(expected.includes(item) && !seen.has(item));
        seen.add(item);
      }
      if (slice.canEnter) walk(slice.id, income, matched);
    }
  };
  walk('', false, rows.filter(r => r.parent !== 'pay'));
  walk('', true, rows.filter(r => r.parent === 'pay'));
  assert.deepEqual(summary(categorySlices(cats, rows, false, 'food')), [
    ['meals', 979, 3, true], ['@direct', 101, 1, false], ['tea', 15, 1, false]
  ]);
  assert.deepEqual(summary(categorySlices(cats, rows, false, 'lunch')), [
    ['noon', 444, 1, false], ['@direct', 333, 1, false]
  ]);
});

const dec = { year: 2026, month: 12, mode: 'month' };
const now = '2026-12-04';
const dated = (...dates) => dates.map((spent, i) => row('food', '', i + 1, spent));

test('monthly series includes zero dates, exact cents, empty and leap months', () => {
  const input = dated('2026-12-03', '2026-12-01', '2026-12-03');
  const before = structuredClone(input);
  assert.deepEqual(timeBuckets(input, dec, now), [
    { id:'2026-12-01', label:'1日', sum:2, count:1 },
    { id:'2026-12-02', label:'2日', sum:0, count:0 },
    { id:'2026-12-03', label:'3日', sum:4, count:2 },
    { id:'2026-12-04', label:'4日', sum:0, count:0 }
  ]);
  assert.deepEqual(input, before);
  assert.equal(timeBuckets([], dec, now).length, 4);
  assert.equal(timeBuckets([], { ...dec, year:2024, month:2 }, now).length, 29);
  assert.equal(timeBuckets([], { ...dec, month:2 }, now).length, 28);
  assert.equal(timeBuckets(dated('2026-12-08'), dec, now).at(-1).id, '2026-12-08');
});

test('yearly series ends at the latest current month or record and includes all historical months', () => {
  const p = { ...dec, mode:'year' };
  const date = '2026-03-31';
  const first = timeBuckets(dated('2026-02-01', '2026-02-28'), p, date);
  assert.equal(first.length, 3);
  assert.deepEqual(first[1], { id:'2026-02', label:'2月', sum:3, count:2 });
  assert.equal(timeBuckets(dated('2026-04-01'), p, date).length, 4);
  assert.equal(timeBuckets([], { ...p, year:2025 }, date).length, 12);
});

test('all-time series spans the first through last recorded year and fills gaps without double-counting', () => {
  const p = { ...dec, mode:'all' };
  assert.deepEqual(timeBuckets([], p, now), []);
  assert.deepEqual(timeBuckets(dated('2025-12-31', '2023-01-01', '2025-01-01'), p, now), [
    { id:'2023', label:'2023年', sum:2, count:1 },
    { id:'2024', label:'2024年', sum:0, count:0 },
    { id:'2025', label:'2025年', sum:4, count:2 }
  ]);
});
