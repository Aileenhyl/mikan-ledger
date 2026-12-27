'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, FilePlus2, Layers3, LockKeyhole, Plus, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { suggestions, ages, roles, life, hobbies, defaultPrefs, type Prefs, type Seed } from './templates';
import { diagnose } from './organize';
import type { Category } from './book';
import { Glyph } from './ui';

type WizardProps = {
  initial: Prefs;
  close: () => void;
  apply: (p: Prefs, replace: boolean) => void;
  busy: boolean;
  error: string;
  existing: boolean;
  records: boolean;
  preview: (p: Prefs, replace: boolean) => Seed[];
};
const starters = [
  { key: 'personal', name: '个性化推荐', icon: Sparkles, copy: '按身份、生活场景和兴趣搭配常用分类。' },
  { key: 'excel', name: '精细生活', icon: Layers3, copy: '细分饮食、穿搭、出行等日常开销。' },
  { key: 'blank', name: '空白起步', icon: FilePlus2, copy: '自己创建每一个收入和支出分类。' },
] as const;
const modes = [
  ['simple','极简','只分大类'],
  ['standard','标准','细分两级'],
  ['fine','精细','细分三级'],
  ['free','自由','保留原层级'],
] as const;
const steps = ['选择模板', '个人偏好', '预览分类'];
type Multi = 'roles' | 'life' | 'hobbies';

function PreviewNode({ item, root = false }: { item: Seed; root?: boolean }) {
  const children = item.children || [];
  const label = <>
    {root && <Glyph icon={item.icon} small/>}
    <span className="wzName">{item.name}</span>
    {children.length > 0 && <><span className="wzCount">{children.length} 个子类</span><ChevronDown size={16}/></>}
  </>;
  if (!children.length) return <div className="wzLeaf">{label}</div>;
  return <details>
    <summary>{label}</summary>
    <div className="wzChildren">{children.map(child => <PreviewNode key={child.name} item={child}/>)}</div>
  </details>;
}

export function Wizard({ initial, close, apply, busy, error, existing, records, preview }: WizardProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [p, setPrefs] = useState<Prefs>(() => {
    const value = { ...defaultPrefs, ...initial };
    return value.base === 'blank' && records ? { ...defaultPrefs } : value;
  });
  const [custom, setCustom] = useState('');
  const [income, setIncome] = useState(false);
  const [replaceEmpty, setReplaceEmpty] = useState(!existing && !records);
  const [ack, setAck] = useState(false);
  const [viaSettings, setViaSettings] = useState(false);
  const blank = p.base === 'blank';
  const replace = !records && (blank || replaceEmpty);
  const needsAck = existing && replace;
  const canApply = !(records && blank) && (!needsAck || ack);
  const all = step === 2 && !(blank && records) ? preview(p, replace) : [];
  const spending = all.filter(s => !s.income);
  const earnings = all.filter(s => s.income);
  const view = income ? earnings : spending;
  const tips=suggestions(p);
  const issues=step===2?diagnose(all as Category[]):[];

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    const panel = body.current!;
    panel.scrollTop = 0;
    panel.focus({preventScroll:true});
  }, [step]);

  function patch(changes: Partial<Prefs>) {
    setPrefs(prev => ({...prev, ...changes}));
    setAck(false);
  }
  function pick(base: Prefs['base']) {
    if (p.base === base && base !== 'excel') return;
    setCustom('');
    if (base === 'excel') patch({...defaultPrefs, base, mode:'fine', age:'', roles:[], life:[], hobbies:[]});
    else if (base === 'blank') patch({...defaultPrefs, base, mode:'free'});
    else patch(initial.base === 'personal' ? initial : {...defaultPrefs});
  }
  function toggle(key: Multi, name: string) {
    const items = p[key];
    patch({[key]:items.includes(name) ? items.filter(x => x !== name) : [...items, name]});
  }
  function addCustom() {
    const value = custom.trim();
    if (value && !p.roles.includes(value)) toggle('roles', value);
    setCustom('');
  }
  function toPreview(settings: boolean, skip = false) {
    if (skip) {
      setCustom('');
      patch({age:'',roles:[],life:[],hobbies:[]});
    } else if (settings && custom.trim()) addCustom();
    setIncome(false);
    setViaSettings(settings);
    setStep(2);
  }
  function group(heading: string, key: Multi, options: string[]) {
    return <div className="wzGroup" role="group" aria-label={heading}>
      <h3>{heading}<small>可多选</small></h3>
      <div className="wzOptions">
        {Array.from(new Set([...options, ...p[key]])).map(x => {
          const on = p[key].includes(x);
          return <button type="button" key={x} aria-pressed={on} onClick={() => toggle(key,x)}>{on && <Check size={14}/>}{x}</button>;
        })}
      </div>
      {key === 'roles' && <div className="wzCustom">
        <input maxLength={24} aria-label="自定义身份" placeholder="自定义身份，作为标签备选" value={custom}
          onKeyDown={e=>{if(e.key === 'Enter' && !e.nativeEvent.isComposing){e.preventDefault();addCustom()}}}
          onChange={e=>setCustom(e.target.value)}/>
        <button type="button" className="link" disabled={!custom.trim()} onClick={addCustom}><Plus size={16}/>添加</button>
      </div>}
    </div>;
  }
  return <dialog className="wz" ref={dialog} aria-label="定制分类" aria-busy={busy}
    onCancel={e => {e.preventDefault(); if (!busy) close()}}>
    <div className="wzTop">
      <div className="wzHeading"><img src="./assets/favicon.svg" alt="" width={32} height={32}/><h2>定制分类</h2>
        <button type="button" className="ico" aria-label="取消并关闭" disabled={busy} onClick={close}><X size={21}/></button>
      </div>
      <div className="wzProgress">{steps.map((name, i) => <span key={name} aria-current={step===i?'step':undefined}
        className={i<step && (i!==1||viaSettings)?'wzDone':''}>{name}</span>)}</div>
    </div>
    <div className="wzBody" ref={body} tabIndex={-1} aria-label={steps[step]}>
      {step === 0 && <>
        <h3 className="wzLead">想用哪种方式开始？</h3>
        <div className="wzStarters">
          {starters.map(({key,name,icon:Icon,copy}) => <button type="button" key={key}
            disabled={key==='blank' && records} onClick={() => pick(key)} aria-pressed={key===p.base}>
            <span className={'wzBadge wz'+key}><Icon size={22}/></span>
            <span><strong>{name}</strong><small>{key==='blank' && records?'已有收支记录，需保留原分类。':copy}</small></span>
            <span className="wzSelect">{p.base===key && <Check size={14}/>}</span>
          </button>)}
        </div>
        <p className="wzNote">{p.base==='excel'?'可直接预览，或按身份、兴趣搭配分类和常用标签。':blank?'应用后，可在「分类管理」中从头建立分类。':'所有问题都可以跳过。应用后仍可随时增减分类。'}</p>
      </>}
      {step === 1 && <>
        <div className="wzGroup">
          <h3>想记得多细？</h3>
          <div className="wzModes">{modes.map(([key,name,desc])=>
            <button type="button" key={key} aria-pressed={p.mode===key} onClick={()=>patch({mode:key})}>
              <strong>{name}</strong><small>{desc}</small>
            </button>)}</div>
        </div>
        <label className="wzAge"><strong>年龄段</strong><span>只调整推荐顺序</span>
          <span className="select"><select aria-label="年龄段" value={p.age} onChange={e=>patch({age:e.target.value})}>
            <option value="">暂不填写</option>
            {ages.map(x=><option key={x} value={x}>{x}</option>)}
          </select><ChevronDown size={16}/></span>
        </label>
        {group('我的身份','roles',roles)}
        {group('生活场景','life',life)}
        {group('兴趣爱好','hobbies',hobbies)}
        <p className="wzNote wzPrivacy"><LockKeyhole size={15}/>偏好、分类和收支记录保存在当前浏览器。</p>
      </>}
      {step === 2 && <>
        <div className="wzPreviewTitle"><h3>应用后的分类</h3>
          {!blank && <button type="button" className="link" onClick={()=>setStep(1)} disabled={busy}><SlidersHorizontal size={16}/>调整偏好</button>}
        </div>
        {!records && !blank && <div className="wzAction" role="group" aria-label="应用方式">
          <button type="button" disabled={busy} aria-pressed={!replace} onClick={()=>{setReplaceEmpty(false);setAck(false)}}>合并到现有分类</button>
          <button type="button" disabled={busy} aria-pressed={replace} onClick={()=>{setReplaceEmpty(true);setAck(false)}}>替换现有分类</button>
        </div>}
        {blank && records ? <p className="wzWarn" role="alert">已有收支记录，无法使用空白模板。请返回选择其他模板。</p>
          : needsAck ? <label className="wzWarn"><input type="checkbox" checked={ack} disabled={busy} onChange={e=>setAck(e.target.checked)}/>
             {blank?'我确认清空现有分类，之后自行创建。':'我确认用预览中的分类替换现有分类。'}</label>
          : <p className="wzNote">{replace?(blank?'当前没有收支，应用后将清空预设分类。':'应用后将使用以下分类替换原预设。'):'只补充缺少的分类。相同路径和常见同义大类沿用原名称，保留所有账目。'}</p>}
        {!blank && <>
          {issues.length>0&&<details className="categoryTip"><summary>有 {issues.length} 项分类建议可查看</summary>{issues.slice(0,6).map((x,i)=><p key={i}>{x.message}</p>)}<small>应用后可去「分类管理」选择「整理分类」，原账目不会自动移动。</small></details>}
          <details className="recommended21"><summary>精细记账的标签与项目建议</summary>
            {tips.tags.length>0&&<p>标签　{tips.tags.join('、')}</p>}
            {tips.projects.length>0&&<p>项目　{tips.projects.join('、')}</p>}
            <small>选择分类后还可补充属性，如午餐的餐食来源和获取方式。</small>
          </details>
          <div className="wzTabs" role="group" aria-label="预览收支类型">
            <button type="button" aria-pressed={!income} onClick={()=>setIncome(false)}>支出 <small>{spending.length} 个大类</small></button>
            <button type="button" aria-pressed={income} onClick={()=>setIncome(true)}>收入 <small>{earnings.length} 个大类</small></button>
          </div>
          <div className="wzTree" key={String(income)+String(replace)}>
            {view.length ? view.map(item=><PreviewNode key={item.name} item={item} root/>) : <p className="wzNote">暂无{income?'收入':'支出'}分类，可在应用后自行添加。</p>}
          </div>
        </>}
        {blank && !records && <div className="wzEmpty"><img src="./assets/empty.svg" width={98} height={80} alt=""/><strong>从空白账本开始</strong><span>你可以随时添加支出和收入分类。</span></div>}
      </>}
    </div>
    {error && step===2 && <p className="wzError" role="alert">{error}</p>}
    <div className="wzFoot">
      {step===0 ? <button type="button" className="wzSkip" onClick={close} disabled={busy}>{existing?'取消':'暂时跳过'}</button>
        : <button type="button" className="secondary" disabled={busy} onClick={()=>setStep(step===2 && viaSettings ? 1 : 0)}>上一步</button>}
      {step===0 && p.base==='excel' && <button type="button" className="link" onClick={()=>setStep(1)}>叠加偏好</button>}
      {step===1 && <button type="button" className="wzSkip" onClick={()=>toPreview(true,true)}>跳过偏好</button>}
      {step===2 ? <button type="button" className="primary" disabled={busy||!canApply} onClick={()=>apply(p,replace)}>{busy?'应用中…':blank?'确认清空分类':replace?'应用分类':'合并分类'}</button>
        : <button type="button" className="primary" onClick={()=>step===0 && p.base==='personal' ? setStep(1) : toPreview(step===1)}>{step===0 && p.base==='personal'?'下一步':'预览分类'}</button>}
    </div>
  </dialog>;
}
