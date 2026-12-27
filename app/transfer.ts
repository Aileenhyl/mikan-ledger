import { keyName, sortRows, validDate, type Category, type Expense, type Ledger, type Months } from './book';
import type { Extra } from './dimensions';

export const backupMaxBytes = 5 * 1024 * 1024;
const badFile = '文件格式不正确，请选择小橘账本导出的 JSON 迁移文件。';
const maxFen = 9_999_999_999;

function check(ok: unknown, message = badFile): asserts ok {
  if (!ok) throw new Error(message);
}
function object(value: unknown, keys?: string[]): asserts value is Record<string, unknown> {
  check(value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype);
  if (keys) check(Object.keys(value).every(k => keys.includes(k)));
}
function integer(n: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
}
function text(s: unknown, limit: number, optional = false): s is string {
  return typeof s === 'string' && s.length <= limit && (optional || s.trim().length > 0)
    && !s.includes('\0') && !/[\ud800-\udfff]/u.test(s);
}
function id(s: unknown): s is string {
  return typeof s === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(s);
}
function size(input: unknown) {
  try {
    return new TextEncoder().encode(JSON.stringify(input)).length;
  } catch {
    throw new Error(badFile);
  }
}

function extras(x: unknown): Extra {
  object(x, ['attrs', 'tags', 'project']);
  const {attrs, tags, project} = x;
  object(attrs);
  check(Object.keys(attrs).length <= 12 && Array.isArray(tags) && tags.length <= 12 && text(project, 32, true));
  const result: Extra = {attrs:{}, tags:[], project};
  for (const [k,v] of Object.entries(attrs)) {
    check(text(k,16) && k === k.trim() && !['__proto__','prototype','constructor'].includes(k) && text(v,32));
    result.attrs[k] = v;
  }
  for (const tag of tags) {
    check(text(tag,24) && !result.tags.includes(tag));
    result.tags.push(tag);
  }
  return result;
}

// Validate identically during local preview and on the server. Only copy recognized fields.
export function readBackup(input: unknown): Ledger {
  object(input, ['format','version','ledger']);
  check(input.format === 'mikan-ledger' && input.version === 1);
  const ledger = input.ledger;
  object(ledger, ['revision','cats','months','rows']);
  check(integer(ledger.revision) && Array.isArray(ledger.rows));
  check(ledger.rows.length <= 10_000, '单次迁移最多支持 10,000 笔账目。');
  check(size(input) <= backupMaxBytes, '迁移文件不能超过 5 MB。');

  // Bound recursion before descending and index all descendant IDs by their actual root.
  const roots = new Map<string,string>();
  function categories(nodes: unknown, root = '', depth = 1): Category[] {
    check(Array.isArray(nodes));
    check(!nodes.length || depth <= 24, '迁移文件的分类不能超过 24 层。');
    check(nodes.length + roots.size <= 5000, '迁移文件的分类不能超过 5,000 个。');
    const names = new Set<string>();
    const list: Category[] = [];
    for (const node of nodes) {
      object(node, ['id','name','icon','income','children']);
      const {id:key, name, icon, income, children} = node;
      check(id(key) && !roots.has(key) && text(name,32) && integer(icon,0,23), '分类信息无效或编号重复。');
      check(income === undefined || (typeof income === 'boolean' && (!root || !income)));
      const label = (income ? '+' : '-') + keyName(name);
      check(!names.has(label), '迁移文件中有同级重名分类。');
      names.add(label);
      check(roots.size < 5000, '迁移文件的分类不能超过 5,000 个。');
      roots.set(key, root || key);
      list.push({id:key, name, icon, income, children: categories(children, root || key, depth+1)});
    }
    return list;
  }
  const cats = categories(ledger.cats);
  const months: Months = {};
  object(ledger.months);
  for (const [month, m] of Object.entries(ledger.months)) {
    object(m, ['budget','note']);
    check(/^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(month)
      && (m.budget === null || integer(m.budget,0,maxFen)) && text(m.note,1200,true),
    '迁移文件中的月度设置有误。');
    months[month] = {budget:m.budget, note:m.note};
  }
  check(size({cats,months}) <= 1024*1024, '分类和月度设置合计不能超过 1 MB。');

  const rows: Expense[] = [];
  const ids = new Set<string>();
  for (const row of ledger.rows) {
    object(row, ['id','parent','child','amount','spent','note','created','version','extra']);
    const {id:key, parent, child, amount, spent, note, created, version, extra} = row;
    check(id(key) && !ids.has(key), '账目编号无效或重复。');
    ids.add(key);
    check(id(parent) && roots.get(parent) === parent
      && (child === '' || (id(child) && child !== parent && roots.get(child) === parent)),
    '有账目找不到所属分类，请检查迁移文件。');
    check(integer(amount,1,maxFen) && text(spent,10) && validDate(spent) && text(note,200,true)
      && integer(created,0,8_640_000_000_000_000) && integer(version,1,Number.MAX_SAFE_INTEGER-1),
    '账目的金额、日期或记录信息有误。');
    rows.push({id:key, parent, child, amount, spent, note, created, version,
      extra: extra === undefined ? undefined : extras(extra)});
  }
  return {revision: ledger.revision, cats, months, rows: sortRows(rows)};
}
