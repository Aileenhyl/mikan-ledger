'use client';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, FolderOpen, Plus, SlidersHorizontal, Sparkles, Tags, X } from 'lucide-react';
import { dimensions, tagOptions, type Extra } from './dimensions';

type Props = {
  path: string[];
  value: Extra;
  onChange: (next: Extra) => void;
  history: (Extra & { path: string[] })[];
  hints: { tags: string[]; projects: string[] };
};
const unique = (list: string[]) => Array.from(new Set(list.filter(Boolean)));
const has = (attrs: Extra['attrs'], name: string) => Object.hasOwn(attrs, name);
const norm = (s: string) => s.trim().normalize('NFKC').toLowerCase();
const invalidName = (s: string) => ['__proto__', 'constructor', 'prototype'].includes(norm(s));
const samePath = (a: string[], b: string[]) => a.length === b.length && b.every((name, i) => a[i] === name);

function preventSave(e: KeyboardEvent) {
  if (e.target instanceof HTMLInputElement && e.key === 'Enter' && !e.nativeEvent.isComposing) {
    e.preventDefault();
    e.stopPropagation();
  }
}

function Options({ choices, selected, pick, limit = 4, disabled = false }: {
  choices: string[]; selected: string[]; pick: (word: string) => void; limit?: number; disabled?: boolean;
}) {
  const [more, setMore] = useState(false);
  const shown = more ? choices : unique([...choices.slice(0, limit), ...selected.filter(x => choices.includes(x))]);
  if (!shown.length) return null;
  return <div className="mxChoices">
    {shown.map(word => {
      const active = selected.includes(word);
      return <button key={word} type="button" disabled={disabled && !active} aria-pressed={active}
        onClick={() => pick(word)}>{active && <Check size={13}/>}{word}</button>;
    })}
    {(choices.length > shown.length || more) && <button className="mxExpand" type="button"
      onClick={() => setMore(!more)} aria-expanded={more}>{more ? '收起' : '更多'}<ChevronDown size={14}/></button>}
  </div>;
}

function Attribute({ name, choices, selected, update, disabled }: {
  name: string; choices: string[]; selected: string; update: (s: string) => void; disabled: boolean;
}) {
  const [typing, setTyping] = useState(false);
  const custom = typing || !choices.length || (!!selected && !choices.includes(selected));
  return <div className="mxGroup" role="group" aria-label={name}>
    <div className="mxHeading">
      <span>{name}</span>
      {!!choices.length && <button className="mxText" type="button" disabled={disabled} aria-expanded={custom}
        onClick={() => { if (custom && !choices.includes(selected)) update(''); setTyping(!custom); }}>
        {custom ? (choices.includes(selected) ? '收起' : selected ? '清除' : '取消') : '自填'}
      </button>}
    </div>
    <Options choices={choices} selected={[selected]} disabled={disabled}
      pick={word => { setTyping(false); update(selected === word ? '' : word); }}/>
    {custom && <input aria-label={name + '自填值'} maxLength={32} disabled={disabled} value={selected}
      onChange={e => { setTyping(true); update(e.target.value); }} placeholder={'填写' + name}/>}
  </div>;
}

function TagField({ choices, tags, update }: { choices: string[]; tags: string[]; update: (tags: string[]) => void }) {
  // Keep a trailing separator and unfinished IME input visible while the ledger model
  // always receives the current list, including the last tag without pressing Enter.
  const [draft, setDraft] = useState<{ raw: string; tags: string[] } | null>(null);
  const raw = draft && tags.join('\n') === draft.tags.join('\n') ? draft.raw : tags.join('、');
  const problem = tags.length > 12 ? '最多添加 12 个标签' : tags.some(t => t.length > 24) ? '每个标签最多 24 个字' : '';
  return <div className="mxGroup" role="group" aria-label="标签">
    <div className="mxTitle"><Tags size={16}/>标签 <small>可多选</small></div>
    <Options choices={choices} selected={tags} disabled={tags.length >= 12} pick={word => {
      setDraft(null);
      update(tags.includes(word) ? tags.filter(t => t !== word) : [...tags, word]);
    }}/>
    <input value={raw} placeholder="输入标签，多个用逗号隔开" aria-label="自定义标签" maxLength={360}
      ref={input => { input?.setCustomValidity(problem); }}
      onChange={e => {
        const next = e.target.value;
        const items = unique(next.split(/[,，、;；\n]+/).map(s => s.trim()));
        setDraft({ raw: next, tags: items });
        update(items);
      }}/>
    {problem && <span className="mxWarn">{problem}</span>}
  </div>;
}

function buildHistory(history: Props['history'], path: string[]) {
  const names = new Set<string>();
  const options = new Map<string, Set<string>>();
  const tags = new Set<string>();
  const projects = new Set<string>();
  const combos = new Map<string, { extra: Extra; count: number }>();
  for (const row of history) {
    const exact = samePath(row.path, path);
    row.tags.forEach(t => tags.add(t));
    if (row.project) projects.add(row.project);
    if (row.path[0] !== path[0]) continue;
    for (const [name, v] of Object.entries(row.attrs)) {
      if (invalidName(name)) continue;
      if (exact) names.add(name);
      if (!options.has(name)) options.set(name, new Set());
      options.get(name)!.add(v);
    }
    if (!exact || (!row.tags.length && !Object.keys(row.attrs).length && !row.project)) continue;
    const key = JSON.stringify([Object.entries(row.attrs).sort(([a], [b]) => a.localeCompare(b)), [...row.tags].sort(), row.project]);
    const match = combos.get(key);
    if (match) match.count++;
    else combos.set(key, { extra: { attrs: row.attrs, tags: row.tags, project: row.project }, count: 1 });
  }
  return { names, options, tags: [...tags], projects: [...projects],
    combos: [...combos.values()].sort((a, b) => b.count - a.count).slice(0, 2) };
}

type Pair = { name: string; text: string; bound: string };
const blankPair: Pair = { name: '', text: '', bound: '' };

export function Extras({ path, value, onChange, history, hints }: Props) {
  const prior = useMemo(() => buildHistory(history, path), [history, path]);
  const [draft, setDraft] = useState<Pair | null>(null);
  const { attrs, tags, project } = value;
  const defs = dimensions(path);
  const fields = unique([...defs.map(d => d.name), ...Object.keys(attrs)]);
  const spare = [...prior.names].filter(n => !fields.includes(n));
  const full = Object.keys(attrs).length >= 12;
  const reserved = (name: string) => fields.some(n => n !== draft?.bound && norm(n) === norm(name));
  function issue(name: string, text: string) {
    if (!name.trim()) return text.trim() ? '请填写属性名称' : '';
    if (invalidName(name)) return '请换一个属性名称';
    if (reserved(name)) return '这个属性已经存在，请直接填写或换一个名称';
    if (!text.trim()) return '请填写属性值';
    return '';
  }
  function edit(name: string, text: string, remove = false) {
    const next = { ...attrs };
    if (draft?.bound) delete next[draft.bound];
    const bound = !remove && text.trim() && !issue(name, text) ? name.trim() : '';
    if (bound) next[bound] = text.trim();
    setDraft(remove ? null : { name, text, bound });
    onChange({ ...value, attrs: next });
  }
  const error = draft ? issue(draft.name, draft.text) : '';
  function setAttr(key: string, word: string) {
    const next = { ...attrs };
    if (word.trim()) next[key] = word;
    else delete next[key];
    onChange({ ...value, attrs: next });
  }
  const contexts = tagOptions(path);
  const covered = new Set([...path, ...defs.flatMap(d => d.options)]);
  const tagChoices = unique([...contexts.slice(0, 2), ...hints.tags, ...prior.tags, ...contexts])
    .filter(word => !covered.has(word) || tags.includes(word));
  const projectChoices = unique([...prior.projects, ...hints.projects]);
  const combos = prior.combos.flatMap(({ extra }) => {
    // Suggest only missing values, never overwrite an edited field or saved project.
    const missing = Object.entries(extra.attrs).filter(([k]) => !has(attrs, k) && !invalidName(k));
    const addTags = extra.tags.filter(t => !tags.includes(t));
    const addProject = project ? '' : extra.project;
    const caption = [...missing.map(([, v]) => v), ...addTags.map(t => '#' + t), addProject].filter(Boolean).join(' · ');
    if (!caption || missing.length + Object.keys(attrs).length > 12 || tags.length + addTags.length > 12) return [];
    return [{ caption, apply: () => onChange({ attrs: { ...attrs, ...Object.fromEntries(missing) },
      tags: [...tags, ...addTags], project: project || addProject }) }];
  });
  const adding = draft && (!draft.bound || !!error);
  return <section className="mxExtras" aria-label="精细记账选项" onKeyDown={preventSave}>
    {!draft && combos.length > 0 && <div className="mxCombos">
      <div className="mxTitle"><Sparkles size={16}/>常用组合 <small>点按补充空缺项</small></div>
      {combos.map(({ caption, apply }, i) => <button key={i} type="button" onClick={apply}>
        <Plus size={14}/><span>{caption}</span></button>)}
    </div>}
    <div className="mxHeading">
      <div className="mxTitle"><SlidersHorizontal size={16}/>属性 <small>选填</small></div>
      {!full && !adding && <button type="button" className="mxText" onClick={() => setDraft(blankPair)}>
        <Plus size={14}/>自定义属性</button>}
    </div>
    {fields.filter(name => name !== draft?.bound).map(name => {
      const choices = unique([...(defs.find(d => d.name === name)?.options ?? []), ...(prior.options.get(name) ?? [])]);
      return <Attribute name={name} choices={choices} key={name} disabled={!has(attrs, name) && (full || (!!adding && Object.keys(attrs).length >= 11))}
        selected={has(attrs, name) ? attrs[name] : ''} update={word => setAttr(name, word)}/>;
    })}
    {!full && !draft && spare.length > 0 && <details className="mxSaved">
      <summary>复用自定义属性</summary>
      <Options choices={spare} selected={[]} pick={name => setDraft({ ...blankPair, name })}/>
    </details>}
    {draft && <div className="mxGroup">
      <div className="mxPair">
        <input aria-label="属性名称" placeholder="属性名称" maxLength={16} value={draft.name}
          ref={input => { input?.setCustomValidity(error); }}
          onChange={e => edit(e.target.value, draft.text)}/>
        <input aria-label="属性值" placeholder="属性值" maxLength={32} value={draft.text}
          onChange={e => edit(draft.name, e.target.value)}/>
        <button type="button" className="ico" aria-label="移除自定义属性" onClick={() => edit('', '', true)}><X size={16}/></button>
      </div>
      {error && <span className="mxWarn">{error}</span>}
      <Options choices={[...(prior.options.get(draft.name.trim()) || [])]} selected={[draft.text]}
        pick={s => edit(draft.name, draft.text === s ? '' : s)}/>
    </div>}
    <TagField choices={tagChoices} tags={tags} update={next => onChange({ ...value, tags: next })}/>
    <div className="mxGroup" role="group" aria-label="项目">
      <div className="mxTitle"><FolderOpen size={16}/>项目 <small>选填</small></div>
      <Options choices={projectChoices} selected={[project]} limit={3}
        pick={word => onChange({ ...value, project: project === word ? '' : word })}/>
      <input aria-label="项目名称" placeholder="输入项目名，如暑假旅行" value={project}
        maxLength={32} onChange={e => onChange({ ...value, project: e.target.value })}/>
    </div>
  </section>;
}
