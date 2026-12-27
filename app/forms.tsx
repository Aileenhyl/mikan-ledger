'use client';
import { useState, useMemo, type FormEvent } from 'react';
import { Check, Plus, Trash2, Download, TriangleAlert } from 'lucide-react';
import { Extras } from './Extras';
import { blankExtra, type Extra } from './dimensions';
import { guidance } from './organize';
import { extraText } from './search21';
import { suggestions,type Prefs } from './templates';
import { flatten,pathTo,scopeFor,scopePath,splitTotals, type Months, type Expense, type Ledger, type Scope, type Period, type Category, predicate, money, csv, periodName, parseFen, validDate, scopeName, todayString, monthOf } from './book';
import { Glyph, symbols, FlowSwitch, Modal, Select, amountText } from './ui';

export type Action=(cmd:object)=>Promise<{patched?:Expense[];record?:Expense;cats?:Category[];revision?:number;months?:Months;deleted?:string}>;
export interface CatArgs{above:string;id?:string;income:boolean}
type Base={data:Ledger;close:()=>void;commit:Action;busy:boolean;error:string;warn:(s:string)=>void};
function ErrorLine({error}:{error:string}){
  if(!error)return null;
  return <p role="alert" className="errorLine"><TriangleAlert size={17}/><span>{error}{(error.includes('刷新')||error.includes('重新登录'))&&<button type="button" onClick={()=>window.location.reload()}>刷新账本</button>}</span></p>
}
function Actions({busy,close,save,remove,confirm=false}:{busy:boolean;close:()=>void;save:string;remove?:()=>void;confirm?:boolean}){
  return <div className="actions">
    {remove&&<button type="button" disabled={busy} className="dangerLink" onClick={remove}><Trash2 size={16}/>删除</button>}
    <button type="button" className="secondary" disabled={busy} onClick={close}>取消</button>
    <button type="submit" className={confirm?'danger':'primary'} disabled={busy}>{busy?'保存中…':save}</button>
  </div>
}
export function CategoryForm({data,dialog,close,commit,busy,error,warn,done}:Base&{dialog:CatArgs;done:(above:string,id:string,deleted:boolean)=>void}){
  const {above,id}=dialog;
  const route=pathTo(data.cats,above);
  const parent=route.at(-1);
  const initial=pathTo(data.cats,id||'').at(-1);
  const kind=above?'子类':'大类';
  const [name,setName]=useState(initial?.name||'');
  const [icon,setIcon]=useState(initial?.icon??(dialog.income?21:data.cats.length%symbols.length));
  const [newId]=useState(()=>id||crypto.randomUUID());
  const [ask,setAsk]=useState(false);
  const advice=initial?.name===name.trim()?'':guidance(data.cats,above,id,dialog.income,name);
  const count=initial?data.rows.filter(predicate(data.cats,scopeFor([...route,initial]))).length:0;
  async function save(e:FormEvent){
    e.preventDefault();
    if(!ask&&!name.trim()){warn('请输入'+kind+'名称。');return}
    if(ask&&count)return;
    const cmd=ask?{action:'remove-category'}:{action:'category',edit:!!id,income:dialog.income,icon,name:name.trim()};
    try{
      await commit({...cmd,id:newId,above,revision:data.revision});
      done(above,newId,ask);
    }catch{}
  }
  const cancel=()=>{if(ask){setAsk(false);warn('')}else close()};
  return <Modal close={cancel} busy={busy} title={(ask?'删除':id?'编辑':'新建')+(dialog.income?'收入':'支出')+kind}>
    <form onSubmit={save}>
      {ask?<>
        <div className="ask"><strong>确定删除“{initial?.name}”吗？</strong><p>{initial?.children.length?'下属的 '+initial.children.length+' 个下级分类也将一起删除。':''}删除后无法恢复。</p></div>
        <ErrorLine error={error}/><Actions busy={busy} close={cancel} save="确认删除" confirm/>
      </>:<>
        {parent&&<div className="under"><Glyph small icon={route[0].icon}/><span>{route.map(c=>c.name).join(' / ')}</span></div>}
        <label className="field"><span>{kind}名称</span><input data-start value={name} maxLength={32} onChange={e=>{warn('');setName(e.target.value)}} placeholder={dialog.income?'例如，实习补贴':above?'例如，下午茶':'例如，运动健身'}/></label>
        {advice&&<div className="categoryTip" role="status">{advice}<small>也可以保留自己的分类方式。</small></div>}
        {!above&&<div className="field"><span>分类图标</span><div className="icons">{symbols.map((s,i)=><button type="button" aria-label={s} aria-pressed={icon===i} title={s} key={i} onClick={()=>setIcon(i)}><Glyph icon={i}/></button>)}</div></div>}
        <ErrorLine error={error}/>
        <Actions busy={busy} close={close} save={id?'保存修改':'确认新建'} remove={id?()=>{if(count){warn('还有 '+count+' 笔账目在此分类或下级中，请先在收支明细里将它们移到其他分类。');return}warn('');setAsk(true)}:undefined}/>
      </>}
    </form>
  </Modal>
}
export interface SpendArgs {record?:Expense;scope:Scope;income:boolean}
type EntryMode='simple'|'standard'|'fine';
const modes: [EntryMode,string][]=[['simple','极简'],['standard','普通'],['fine','精细']];
export function SpendForm({data,prefs,dialog,close,commit,busy,error,warn,done,create,period,today}:Base&{prefs:Prefs;dialog:SpendArgs;done:(r:Expense,deleted:boolean)=>void;create:(above:string,income:boolean)=>void;period:Period;today:string}){
  const {record}=dialog;
  const [extra,setExtra]=useState<Extra>(record?.extra||blankExtra);
  const [mode,setMode]=useState<EntryMode>(()=>{
    if(record&&extraText(record))return 'fine';
    let m:EntryMode=prefs.mode==='simple'?'simple':'standard';
    try{const old=localStorage.getItem('mikan-entry');if(old==='simple'||old==='standard'||old==='fine')m=old}catch{}
    return m==='simple'&&dialog.scope.child?'standard':m;
  });
  const [amount,setAmount]=useState(record?(record.amount/100).toFixed(2):'');
  const [newId]=useState(()=>record?.id||crypto.randomUUID());
  const [spent,setSpent]=useState(record?.spent||(period.mode==='month'&&monthOf(period)<today.slice(0,7)?monthOf(period)+'-01':period.mode==='year'&&period.year<+today.slice(0,4)?period.year+'-01-01':today));
  const [note,setNote]=useState(record?.note||'');
  const [choice,updateChoice]=useState({from:dialog,current:dialog});
  const {scope,income}=choice.from===dialog?choice.current:dialog;
  function setLocal(current:SpendArgs){ updateChoice({from:dialog,current}) }
  const roots=data.cats.filter(c=>!!c.income===income);
  const path=scopePath(roots,scope);
  const parent=path[0];
  const names=useMemo(()=>scopePath(data.cats,scope).map(v=>v.name),[data.cats,scope]);
  const history=useMemo(()=>{
    if(mode!=='fine')return [];
    const paths=new Map(flatten(data.cats).map(p=>[p.at(-1)!.id,p]));
    return data.rows.flatMap(r=>{
      if(!r.extra||record?.id===r.id||!extraText(r))return [];
      const p=paths.get(r.child||r.parent);
      if(!p||!!p[0].income!==income)return [];
      return [{path:p.map(c=>c.name),...r.extra}];
    })
  },[data,mode,income,record?.id]);
  function changeMode(m:EntryMode){
    setMode(m);
    try{localStorage.setItem('mikan-entry',m)}catch{}
  }
  function choose(s:Scope){setLocal({scope:s,income});warn('')}
  function switchKind(inc:boolean){
    if(inc===income)return;
    const root=data.cats.find(c=>!!c.income===inc);
    setLocal({income:inc,scope:inc===dialog.income?dialog.scope:{parent:root?.id||'',child:''}});warn('');
  }
  const [ask,setAsk]=useState(false);
  async function submit(e:FormEvent){
    e.preventDefault();
    const fen=parseFen(amount);
    if(!ask){
      if(!fen){warn('请输入有效金额，最多 8 位整数、2 位小数，最少 0.01 元。');return}
      if(!parent){warn('请先选择或新建一个大类。');return}
      if(!validDate(spent)||spent>todayString()){warn('请选择今天或之前的有效日期。');return}
    }
    try{
      const out=await commit(ask?{action:'remove-expense',id:newId,version:record?.version}:
        {action:'spend',id:newId,version:record?.version||0,revision:data.revision,amount:fen,parent:scope.parent,child:mode==='simple'?'':scope.child,spent,note:note.trim(),extra:{
          attrs:Object.fromEntries(Object.entries(extra.attrs).filter(([,v])=>v.trim()).map(([k,v])=>[k.trim(),v.trim()])),
          tags:extra.tags,project:extra.project.trim()
        }});
      done((out.record||record)!,ask);
    }catch{}
  }
  const cancel=()=>{if(ask){setAsk(false);warn('')}else close()};
  return <Modal title={ask?'删除账目':record?'编辑账目':'记一笔'} close={cancel} busy={busy}>
    <form className="entry21" onSubmit={submit}>
      {ask&&record?<>
        <div className="ask"><strong>确定删除这笔 ¥{money(record.amount)} 的账目吗？</strong><p>{record.spent}　{scopeName(data.cats,record)}<br/>删除后无法恢复。</p></div>
        <ErrorLine error={error}/><Actions close={cancel} save="确认删除" busy={busy} confirm/>
      </>:<>
        <div className="entryFlow"><FlowSwitch income={income} change={switchKind}/></div>
        <label className={income?"amountField inc":"amountField"}><span>{income?"收入金额":"支出金额"}</span><div><strong>¥</strong><input data-start aria-label={income?"收入金额":"支出金额"} inputMode="decimal" autoComplete="off" placeholder="0.00" value={amount} maxLength={24} onChange={e=>{setAmount(e.target.value);warn('')}}/></div></label>
        <div className="field">
          <div className="fieldTop"><span>大类</span><button type="button" className="link" onClick={()=>create('',income)}><Plus size={16}/>新建大类</button></div>
          <Select label="选择大类" value={scope.parent} onChange={v=>choose({parent:v,child:''})}>
            <option value="" disabled>请选择大类</option>{roots.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
        <div className="entryMode" role="group" aria-label="记账模式">
          {modes.map(([key,label])=><button type="button" key={key} aria-pressed={mode===key} onClick={()=>changeMode(key)}>{label}</button>)}
        </div>
        {mode==='simple'&&<div className="modeBrief">{scope.child?'保存后这笔账将直接归入大类。':'只记到大类，可随时切换模式。'}</div>}
        {mode!=='simple'&&path.map((node,i)=>{
          const sub=path[i+1];
          const next=i===0?'小类':'第 '+(i+2)+' 级分类';
          const make=<button type="button" className="link" onClick={()=>create(node.id,income)}><Plus size={15}/>新建{next}</button>;
          if(!node.children.length)return <div key={node.id} className="addDeeper">{make}</div>
          return <div className="field" key={node.id}>
            <div className="fieldTop"><span>{next} <small>选填</small></span>{make}</div>
            <Select label={'选择'+next} value={sub?.id||''} onChange={v=>choose({parent:parent.id,child:v||(i===0?'':node.id)})}>
              <option value="">{'直接记在「'+node.name+'」下'}</option>
              {node.children.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
        })}
        {mode==='fine'&&<Extras path={names} value={extra} onChange={setExtra} history={history} hints={suggestions(prefs)}/>}
        {mode!=='fine'&&(extra.project||extra.tags.length>0||Object.keys(extra.attrs).length>0)&&<button className="modeBrief" type="button" onClick={()=>changeMode('fine')}>已保留附加信息，点此查看</button>}
        {mode==='standard'&&<button type="button" className="modeMore" onClick={()=>changeMode('fine')}><Plus size={15}/>添加属性、标签或项目</button>}
        <label className="field"><span>记账日期</span><input type="date" min="1900-01-01" max={today} value={spent} required onChange={e=>{setSpent(e.target.value);warn('')}}/></label>
        <label className="field"><span>备注 <small>选填</small></span><input placeholder={income?"这笔收入来自哪里？":"这笔钱花在了哪里？"} maxLength={200} value={note} onChange={e=>setNote(e.target.value)}/></label>
        <ErrorLine error={error}/>
        <Actions busy={busy} close={close} save={record?'保存修改':income?'保存收入':'保存支出'} remove={record?()=>{warn('');setAsk(true)}:undefined}/>
      </>}
    </form>
  </Modal>
}
export function ExportForm({data,filtered,close,period,label,hide}:{data:Ledger;filtered:Expense[];close:()=>void;period:Period;label:string;hide:boolean}){
  const [all,setAll]=useState(filtered.length===0);
  const rows=all?data.rows:filtered;
  const stats=splitTotals(data.cats,rows);
  function download(){
    if(!rows.length)return;
    const url=URL.createObjectURL(new Blob([csv(rows,data.cats)],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='小橘账本-'+(all?'全部时间':periodName(period))+'-'+todayString()+'.csv';
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);close();
  }
  return <Modal title="导出账单" close={close}>
    <div className="exportChoices">{[false,true].map(v=><button key={String(v)} className={v===all?'chosen':''} onClick={()=>setAll(v)}>
      <span><strong>{v?'全部记录':'当前范围'}</strong><small>{v?'全部时间 · 全部分类':periodName(period)+' · '+label}</small></span><span>{(v?data.rows:filtered).length} 笔{v===all&&<Check size={17}/>}</span>
    </button>)}</div>
    <p className="exportHint">{rows.length?'收入 '+amountText(stats.income,hide)+'，支出 '+amountText(stats.expense,hide)+'。导出的 CSV 文件可用 Excel 打开。':'这个范围还没有可以导出的收支记录。'}</p>
    <div className="actions"><button className="secondary" onClick={close}>取消</button><button className="primary" onClick={download} disabled={!rows.length}><Download size={17}/>导出 CSV</button></div>
  </Modal>
}

export function MonthForm({data,period,hidden,close,done,commit,busy,error,warn}:Base&{period:Period;hidden:boolean;done:()=>void}){
  const key=monthOf(period);
  const previous=data.months[key];
  const [note,setNote]=useState(previous?.note||'');
  const [budget,setBudget]=useState(previous?.budget==null?'':(previous.budget/100).toFixed(2));
  const stats=splitTotals(data.cats,data.rows.filter(r=>r.spent.startsWith(key)));
  const target=budget.trim()?parseFen(budget):null;
  async function submit(e:FormEvent){
    e.preventDefault();
    if(target===0){warn('请输入有效的月预算，留空可取消预算。');return}
    try{await commit({action:'month',month:key,budget:target,note,revision:data.revision});done()}catch{}
  }
  return <Modal title={periodName(period)+'总结'} close={close} busy={busy}><form onSubmit={submit}>
    <div className="reviewValues">{[['收入',stats.income],['支出',stats.expense],['结余',stats.net]].map(([k,v])=><div key={k}><span>{k}</span><b>{amountText(+v,hidden)}</b></div>)}</div>
    <label className="field"><span>月支出预算（元） <small>选填</small></span>
      <input inputMode="decimal" value={budget} onChange={e=>{warn('');setBudget(e.target.value)}} placeholder="留空表示不设预算"/>
    </label>
    {target!=null&&target>0&&<div className="budgetPreview"><div><i style={{width:Math.min(100,stats.expense/target*100)+'%',background:target<stats.expense?'#d67e42':'#438963'}}/></div>
      {hidden?'预算使用进度':target>=stats.expense?'剩余 '+amountText(target-stats.expense,false):'已超出 '+amountText(stats.expense-target,false)}</div>}
    <label className="field"><span>月度总结 <small>选填</small></span><textarea rows={5} maxLength={1200} value={note} onChange={e=>setNote(e.target.value)} placeholder="这个月有哪些值得记下的事？下个月有什么打算？"/></label>
    <ErrorLine error={error}/><Actions close={close} save="保存" busy={busy}/>
  </form></Modal>
}
