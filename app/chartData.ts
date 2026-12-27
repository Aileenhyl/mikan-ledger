import { calc, monthOf, pad, pathTo, scopeFor, type Category, type Expense, type Period, type Scope, type Stat } from './book';

export type Slice = Stat & { id: string; name: string; scope: Scope; canEnter: boolean };
export type Bucket = Stat & { id: string; label: string };

/** Split a level into disjoint groups using the same scopes as the ledger's detail view. */
export function categorySlices(cats: Category[], rows: Expense[], income: boolean, focusId: string): Slice[] {
  const roots = cats.filter(c => !!c.income === income);
  const path = focusId ? pathTo(roots, focusId) : [];
  const here = path.at(-1);
  const stat = calc(rows, roots);
  const result: Slice[] = [];
  for (const c of here?.children ?? roots) {
    const group = stat(c.id);
    if (!group.count) continue;
    result.push({
      id: c.id, name: c.name, ...group, scope: scopeFor([...path, c]),
      canEnter: group.count > stat(c.id, true).count
    });
  }
  if (here) {
    const direct = stat(here.id, true);
    if (direct.count) {
      result.push({ id: '@direct', name: '本级直属', ...direct, scope: scopeFor(path, true), canEnter: false });
    }
  }
  return result.sort((a, b) => b.sum - a.sum);
}

/** Input is already filtered by period, category and direction. Keep empty intervals on the axis. */
export function timeBuckets(rows: Expense[], period: Period, today: string): Bucket[] {
  const { mode, year, month } = period;
  const size = mode === 'month' ? 10 : mode === 'year' ? 7 : 4;
  const stats = new Map<string, Stat>();
  let first = '', last = '';
  for (const { spent, amount } of rows) {
    const id = spent.slice(0, size);
    if (!first || id < first) first = id;
    if (id > last) last = id;
    const value = stats.get(id) ?? { sum: 0, count: 0 };
    value.sum += amount;
    value.count++;
    stats.set(id, value);
  }

  const result: Bucket[] = [];
  function add(id: string, label: string) {
    result.push({ id, label, ...(stats.get(id) ?? { sum: 0, count: 0 }) });
  }
  if (mode === 'all') {
    if (first) for (let y = Number(first); y <= Number(last); y++) add(String(y), y + '年');
  } else {
    const prefix = (mode === 'month' ? monthOf(period) : String(year)) + '-';
    let end = mode === 'month' ? new Date(Date.UTC(year, month, 0)).getUTCDate() : 12;
    if (today.startsWith(prefix)) {
      // Other devices may already have posted an entry dated after this device's local day.
      end = Math.max(Number(today.slice(0, size).slice(-2)), Number(last.slice(-2)));
    }
    const unit = mode === 'month' ? '日' : '月';
    for (let i = 1; i <= end; i++) add(prefix + pad(i), i + unit);
  }
  return result;
}
