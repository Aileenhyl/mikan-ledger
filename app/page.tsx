'use client';
import { request,applyCommand } from './local';
import type {SupabaseClient} from '@supabase/supabase-js';
import {readCloud, saveCloud} from './emailLedger';
import { CloudEntry, type AuthProps } from './CloudEntry';
import {useEffect,useMemo,useRef,useState} from 'react';
import { LayoutDashboard, ReceiptText, Shapes, Cloud, HardDrive, TriangleAlert, Download, Plus, RotateCw, Sparkles, CircleCheck, X } from 'lucide-react';
import { type Expense, type Ledger, type Period, type Scope, todayString, categoryOf, pathTo, scopeName, ALL, sortRows, predicate, inPeriod, empty, type Filter, monthOf, splitTotals, isIncome, mergeCats } from './book';
import { DateBar, Hero } from './ui';
import { Management, Overview, Details } from './sections';
import { CategoryForm, SpendForm, ExportForm, MonthForm, type CatArgs, type SpendArgs, type Action } from './forms';
import { OrganizeDialog } from './OrganizeDialog';
import { diagnose } from './organize';
import { matchesExtra,extraText,clearQuery,queryLabel } from './search21';
import { Wizard } from './Wizard';
import { type Prefs,defaultPrefs,seedsFor } from './templates';
const favorite:Prefs={...defaultPrefs,mode:'fine',base:'excel'};
const tabs=[{label:'账本概览',icon:LayoutDashboard},{label:'收支明细',icon:ReceiptText},{label:'分类管理',icon:Shapes}];
const fromDate=(s:string):Period=>({mode:'month',year:+s.slice(0,4),month:+s.slice(5,7)});
const top=()=>window.scrollTo({top:0,behavior:'instant'});

export default function Page({account,client,login,logout,authError,dismissAuthError}:AuthProps & {client:SupabaseClient|null}){
  const suffix=account?':'+account.id:'';
  const [cloudVersion,setCloudVersion]=useState(-1);
  const editor=useRef(false);
  const [tab,setTab]=useState(0);
  const [today,setToday]=useState(()=>todayString());
  const [p,setPeriod]=useState<Period>(()=>fromDate(today));
  const [hide,setHidden]=useState(false);
  const [data,setData]=useState<Ledger>(empty);
  const [ready,setReady]=useState(false);
  const [sync,setSync]=useState<'wait'|'ok'|'err'>('wait');
  const [network,setNetwork]=useState('');
  const [busy,setBusy]=useState(false);
  const [organizing,setOrganizing]=useState<string|null>(null);
  const [query,setQuery]=useState(clearQuery);
  const [q,setQ]=useState('');
  const [scope,setScope]=useState<Scope>(ALL);
  const [expand,setExpand]=useState<string[]>([]);
  const [cat,setCat]=useState<CatArgs|null>(null);
  const [spend,setSpend]=useState<SpendArgs|null>(null);
  const [income,setIncome]=useState(false);
  const [filter,setFilter]=useState<Filter>('both');
  const [wizard,setWizard]=useState(false);
  const [prefs,setPrefs]=useState<Prefs>(favorite);
  const [monthOpen,setMonthOpen]=useState(false);
  const [cloudOpen,setCloudOpen]=useState(()=>!account&&(!!authError||location.hash==='#login'));
  const [exporting,setExport]=useState(false);
  const [error,warn]=useState('');
  const [toast,setToast]=useState('');
  const clock=useRef<number|undefined>(undefined);
  const seq=useRef(0),reading=useRef(0),locked=useRef(false);
  const modal=!!(spend||cat||wizard||monthOpen||cloudOpen||exporting||organizing!==null);
  useEffect(()=>{editor.current=modal},[modal]);
  function tip(s:string){
    window.clearTimeout(clock.current);setToast(s);clock.current=window.setTimeout(()=>setToast(''),2600)
  }
  async function load(background=false){
    if(locked.current||(background&&reading.current!==0&&reading.current===seq.current))return;
    if(!background)setSync('wait');
    const n=++seq.current;
    reading.current=n;
    try{
      const remote=account&&client?await readCloud(client,account.id,background&&ready?cloudVersion:undefined):null;
      if(remote&&'unchanged' in remote){
        if(n===seq.current){setSync('ok');setNetwork('')}
        return;
      }
      const next:Ledger=remote?remote.ledger:await request();
      if(n!==seq.current)return;
      if(remote&&editor.current&&ready){
        if(!background)setSync(network?'err':'ok');
        return;
      }
      if(remote)setCloudVersion(remote.version);
      if(!next||!Array.isArray(next.cats)||!Array.isArray(next.rows))throw Error();
      setData(next);setReady(true);setSync('ok');setNetwork('');
      setScope(prev=>{
        const c=categoryOf(next.cats,prev.parent);
        if(!c)return ALL;
        return prev.child!=='*'&&prev.child&&!pathTo(c.children,prev.child).length?{parent:c.id,child:'*'}:prev
      });
    }catch(e){
      if(n!==seq.current)return;
      setSync('err');setNetwork(e instanceof Error&&/[\u4e00-\u9fa5]/.test(e.message)?e.message:account?'无法读取云端账本，请检查网络后重试。':'无法读取本机账本，请检查浏览器存储权限。');
    }finally{if(reading.current===n)reading.current=0}
  }
  useEffect(()=>{
    if(location.hash==='#login'){
      try{history.replaceState(null,'',location.pathname+location.search)}catch{}
    }
    const now=todayString();setToday(now);setPeriod(fromDate(now));
    try{setHidden(localStorage.getItem('mikan-hide'+suffix)==='1')}catch{}
    try{
      const p=JSON.parse(localStorage.getItem('mikan-v2-options'+suffix)||'null');
      if(p&&[p.roles,p.life,p.hobbies].every(Array.isArray))setPrefs(p)
    }catch{}
    load();
    return ()=>{seq.current++;window.clearTimeout(clock.current)};
  },[]);
  useEffect(()=>{
    const updateDate=()=>{
      const now=todayString();
      if(today!==now && !modal) {
        setToday(now);
        setPeriod(prev=>prev.mode!=='all' && inPeriod({spent:today},prev) ? {...fromDate(now),mode:prev.mode} : prev);
      }
    }
    const refresh=()=>{if(!document.hidden&&!modal){updateDate();load(!!account&&ready)}};
    document.addEventListener('visibilitychange',refresh);
    if(account)window.addEventListener('online',refresh);
    const tick=window.setInterval(updateDate,60000);
    const poll=account?window.setInterval(()=>{
      if(!document.hidden&&!modal&&ready&&navigator.onLine!==false)load(true);
    },30000):undefined;
    return ()=>{
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('online',refresh);
      window.clearInterval(tick);window.clearInterval(poll);
    }
  },[today,modal,ready,network,cloudVersion,account]);
  function toggle(){
    setHidden(!hide);try{localStorage.setItem('mikan-hide'+suffix,hide?'0':'1')}catch{}
  }
  const commit:Action=async cmd=>{
    if(locked.current)throw Error('locked');
    locked.current=true;seq.current++;
    warn('');setBusy(true);
    try{
      if(account&&client){
        const {ledger,change}=applyCommand(data,cmd);
        const version=await saveCloud(client,account.id,cloudVersion,ledger);
        setData(ledger);setCloudVersion(version);setNetwork('');setSync('ok');
        return change;
      }
      const r=await request(cmd);
      setData(prev=>{
        if(r.cats&&r.patched){
          const map=new Map(r.patched.map(row=>[row.id,row]));
          return {...prev,cats:r.cats,revision:r.revision!,months:r.months||prev.months,rows:prev.rows.map(row=>map.get(row.id)??row)}
        }
        if(r.cats)return {...prev,cats:r.cats,revision:r.revision!,months:r.months||prev.months};
        const rows=prev.rows.filter(x=>x.id!==(r.record?.id||r.deleted));
        if(r.record)rows.unshift(r.record);
        return {...prev,rows:sortRows(rows)}
      });
      setNetwork('');setSync('ok');
      return r;
    }catch(e){
      const msg=e instanceof Error&&/[\u4e00-\u9fa5]/.test(e.message)?e.message:'保存结果尚未确认，请刷新核对。';
      warn(msg);
      if(msg.includes('刷新')){setSync('err');setNetwork(msg)}
      throw e
    }finally{locked.current=false;setBusy(false)}
  }
  async function importLocal(ledger:Ledger){
    if(!account||!client||locked.current||cloudVersion!==0)throw Error('只能导入到全新的云端账本。');
    locked.current=true;seq.current++;setBusy(true);
    try{
      const version=await saveCloud(client,account.id,0,ledger);
      setData(ledger);setCloudVersion(version);setNetwork('');setSync('ok');
      setCloudOpen(false);setScope(ALL);setQuery(clearQuery);setExpand([]);setTab(0);
      tip('已导入 '+ledger.rows.length+' 笔，本机记录已保留');
    }catch(e){
      setSync('err');setNetwork('导入未确认，请刷新云端账本核对。');throw e;
    }finally{locked.current=false;setBusy(false)}
  }
  const {rows,cats}=data;
  const issues=useMemo(()=>diagnose(cats),[cats]);
  const current=useMemo(()=>rows.filter(r=>inPeriod(r,p)),[rows,p]);
  const cumulative=useMemo(()=>splitTotals(cats,rows).net,[rows,cats]);
  const filtered=useMemo(()=>{
    if(tab!==1)return current;
    const term=q.trim().toLowerCase(),include=predicate(cats,scope);
    return current.filter(r=>include(r)&&matchesExtra(r,query)&&(filter==='both'||(filter==='in')===isIncome(cats,r))&&(!term||(r.note+' '+scopeName(cats,r)+' '+extraText(r)).toLowerCase().includes(term)));
  },[current,cats,scope,q,tab,filter,query]);
  function see(s:Scope){
    setQuery(clearQuery);setScope(s);setFilter(s.parent?(isIncome(cats,s)?'in':'out'):'both');
    setQ('');setTab(1);top()
  }
  function nav(n:number){
    if(n===1&&n!==tab){setQuery(clearQuery);setScope(ALL);setQ('');setFilter('both')}
    setTab(n);top();
  }
  function newCat(above='',id?:string,inc=income){warn('');setCat({above,id,income:inc})}
  function custom(){warn('');setWizard(true)}
  function preview(p:Prefs,replace:boolean){
    let n=0;
    return mergeCats(replace?[]:cats,seedsFor(p,replace?[]:cats),()=>('preview-'+(++n)));
  }
  async function customize(p:Prefs,replace:boolean){
    try{
      await commit({action:'customize',seeds:seedsFor(p,replace?[]:cats),replace,revision:data.revision});
      setPrefs(p);try{localStorage.setItem('mikan-v2-options'+suffix,JSON.stringify(p))}catch{}
      setQuery(clearQuery);setScope(ALL);setFilter('both');setQ('');setIncome(false);setExpand([]);
      setWizard(false);setTab(p.base==='blank'?2:0);top();tip(replace?'分类已应用':'分类已合并，原账目已保留');
    }catch{}
  }
  function add(s?:Scope){
    if(!ready)return;
    const selected=s??(tab===1?scope:ALL);
    const inc=selected.parent?isIncome(cats,selected):tab===1?filter==='in':income;
    const parent=selected.parent||cats.find(c=>!!c.income===inc)?.id||'';
    warn('');setSpend({income:inc,scope:{parent,child:selected.child==='*'?'':selected.child}});
  }
  function edit(record:Expense){warn('');setSpend({record,income:isIncome(cats,record),scope:{parent:record.parent,child:record.child}})}
  function categoryDone(above:string,id:string,deleted:boolean){
    const route=pathTo(cats,above);
    if(spend&&!deleted){
      setSpend({...spend,income:!!cat?.income,scope:{parent:route[0]?.id||id,child:above?id:''}});
    }else if(!deleted&&!cat?.id){
      setExpand(prev=>Array.from(new Set([...prev,...route.map(c=>c.id),id])));
      if(!above){
        requestAnimationFrame(()=>document.querySelector(tab===2?'.manageCard:last-child':'.branch:last-child')?.scrollIntoView({block:'nearest',behavior:'smooth'}));
      }
    }
    if(!spend)tip((above?'小类':'大类')+(deleted?'已删除':cat?.id?'已更新':'已新建'));
    setCat(null);warn('');
  }
  function spentDone(r:Expense,deleted:boolean){
    const editing=!!spend?.record;
    if(!deleted&&!inPeriod(r,p))setPeriod({...fromDate(r.spent),mode:p.mode});
    if(!deleted){
      const inc=isIncome(cats,r);
      setIncome(inc);
      if(tab===1){
        setQ('');
        if(!matchesExtra(r,query))setQuery(clearQuery);
        if(filter!=='both')setFilter(inc?'in':'out');
        if(!predicate(cats,scope)(r))setScope({parent:r.parent,child:r.child,exact:true});
      }
    }
    if(!deleted&&tab===2)see({parent:r.parent,child:r.child||'*'});
    setSpend(null);warn('');tip(deleted?'账目已删除':editing?'账目已更新':'已记账');
  }
  const shared={cats,see,add,newCat,income,changeIncome:setIncome,custom};
  const otherPeriod=rows.length>0&&!current.length;
  const base={data,commit,busy,error,warn};
  return <>
    <header><div className="shell bar">
      <button className="brand" onClick={()=>nav(0)}><img src="./assets/favicon.svg" alt="" width={41} height={41}/>小橘账本</button>
      <nav>{tabs.map(({label,icon:Icon},i)=><button key={i} aria-current={tab===i?'page':undefined} onClick={()=>nav(i)}><Icon size={18}/>{label}</button>)}</nav>
      <div className="tools">
        <button className={'sync '+sync} onClick={()=>load()} aria-label={account?'刷新云端账本':'刷新本机账本'} title={account?'点击同步此邮箱的账本':'账目仅保存在当前浏览器。点击重新读取'} disabled={sync==='wait'||busy}>{sync==='wait'?<RotateCw size={17}/>:sync==='err'?<TriangleAlert size={19}/>:account?<Cloud size={19}/>:<HardDrive size={19}/>}<span>{sync==='err'?'重试':sync==='wait'?'读取中' :account?'已同步':'已存本机'}</span></button>
        <button className="export" aria-label="导出账单" title="导出账单" disabled={!ready} onClick={()=>setExport(true)}><Download size={17}/><span>导出账单</span></button>
        <button type="button" className="cloudOpen" disabled={busy} aria-haspopup="dialog" onClick={()=>setCloudOpen(true)}><Cloud size={18} aria-hidden="true"/>{account?'我的账号':'登录同步'}</button>
      </div>
    </div></header>
    <main className="shell">
      {account&&cloudVersion===0&&ready&&<div className="importOffer">这是新的邮箱账本。<button className="link" onClick={()=>setCloudOpen(true)}>导入已有账本</button></div>}
      {network&&<div className="alert" role="alert">{network}<button className="link" onClick={()=>load()}>重新加载</button></div>}
      {!ready?(sync!=='err'&&<div className="loading"><img src="./assets/favicon.svg" width={55} height={55} alt=""/><span>正在打开账本…</span></div>):<>
        {tab!==2&&<div className="toolbar"><DateBar period={p} change={setPeriod} today={today}/>{tab===0&&<button className="secondary settingsLink" onClick={custom}><Sparkles size={17}/>定制分类</button>}<button className="primary add"  onClick={()=>add()}><Plus size={21}/>记一笔</button></div>}
        {tab===0?<><Hero rows={current} cats={cats} cumulative={cumulative} month={data.months[monthOf(p)]} editMonth={()=>{warn('');setMonthOpen(true)}} p={p} today={today} hide={hide} toggle={toggle}/>
          <Overview key={data.revision} {...shared} today={today} seeFlow={s=>{see(s);setFilter(income?'in':'out')}} period={p} rows={current} edit={edit} hide={hide} otherPeriod={otherPeriod} expanded={expand} expand={id=>setExpand(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id])}/>
        </>:tab===1?<Details all={rows} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} rows={filtered} cats={cats} scope={scope} setScope={setScope} add={add} edit={edit} hide={hide} otherPeriod={otherPeriod} q={q} setQ={setQ} period={p} toggle={toggle}/>:<Management {...shared} count={issues.length} organize={(id='')=>{warn('');setOrganizing(id)}}/>}
      </>}
      {ready&&<p className="localNote">{account?'邮箱云端账本 · 前台自动同步，点击顶部云朵可立即刷新。':'当前为本机账本，账目仅保存在此浏览器。请定期导出备份。'}</p>}
    </main>
    {spend&&<SpendForm {...base} prefs={prefs} error={cat?'':error} period={p} today={today} dialog={spend} close={()=>{setSpend(null);warn('')}} done={spentDone} create={(a,inc)=>newCat(a,undefined,inc)}/>}
    {cat&&<CategoryForm {...base} dialog={cat} close={()=>{setCat(null);warn('')}} done={categoryDone}/>}
    {wizard&&<Wizard initial={prefs} existing={data.revision>0||!!rows.length} records={!!rows.length} busy={busy} close={()=>{setWizard(false);warn('')}} error={error} preview={preview} apply={customize}/>}
    {monthOpen&&<MonthForm {...base} hidden={hide} period={p} close={()=>{setMonthOpen(false);warn('')}} done={()=>{setMonthOpen(false);tip('月度设置已保存')}}/>}
    {organizing!==null&&<OrganizeDialog {...base} issues={issues} hide={hide} initial={organizing}
      close={()=>{setOrganizing(null);warn('')}} done={()=>{setOrganizing(null);setExpand([]);setQuery(clearQuery);setScope(ALL);warn('');tip('分类已整理，账目已更新')}}/>}
    {cloudOpen&&<CloudEntry authError={authError} account={account} logout={logout} login={login} enabled={!!client} fresh={ready&&cloudVersion===0} copy={importLocal} close={()=>{dismissAuthError?.();setCloudOpen(false)}}/>}
    {exporting&&<ExportForm data={data} filtered={filtered} period={p} label={tab===1?(filter==='both'?'':filter==='in'?'收入 · ':'支出 · ')+scopeName(cats,scope)+(q.trim()?' · '+q.trim():'')+(queryLabel(query)?' · '+queryLabel(query):''):'全部分类'} close={()=>setExport(false)} hide={hide}/>}
    {toast&&<div role="status" className="toast"><CircleCheck size={19}/>{toast}<button onClick={()=>setToast('')} aria-label="关闭提示"><X size={15}/></button></div>}
  </>
}
