'use client';
import {useState, useEffect} from "react";
import {OverviewCharts,useChartView,ViewSwitch} from './OverviewCharts';
import {Explore} from './Explore';
import {clearQuery,queryLabel,type ExtraQuery} from './search21';
import {ListTree,ArrowRightLeft,ChartPie,ChevronDown,ChevronRight,Plus,ReceiptText,Pencil,CirclePlus,Search,Eye,EyeOff,Sparkles} from "lucide-react";
import {type Category,type Scope,type Expense,type Period,ALL,calc,categoryOf,total,scopeName,scopePath,scopeFor,pathTo,periodName,type Stat,flatten,type Filter,splitTotals} from "./book";
import {Find,Row,Select,NoRows,Glyph,amountText,FlowSwitch} from './ui';

interface Common {
  cats:Category[]; add:(s?:Scope)=>void; newCat:(above?:string,id?:string,income?:boolean)=>void;
  see:(s:Scope)=>void;income:boolean;changeIncome:(v:boolean)=>void;custom:()=>void
}
interface Overview extends Common {
  rows:Expense[];edit:(r:Expense)=>void; hide:boolean; otherPeriod:boolean;
  today:string;seeFlow:(s:Scope)=>void;expanded:string[];expand:(id:string)=>void;period:Period
}
const price=(stat:Stat,hide:boolean)=><span className="rowRight"><b>{amountText(stat.sum,hide)}</b><span>{stat.count} 笔</span></span>;
const hasTerm=(c:Category,t:string):boolean=>!t||c.name.toLowerCase().includes(t)||c.children.some(v=>hasTerm(v,t));
export function Overview({today,seeFlow,cats,rows,hide,otherPeriod,expanded,expand,add,newCat,see,edit,income,changeIncome,custom,period}:Overview){
  const {view,choose}=useChartView();
  const [focusId,focus]=useState('');
  const chartScope=focusId?scopeFor(pathTo(cats.filter(c=>!!c.income===income),focusId)):ALL;
  const stat=view==='list'?calc(rows,cats):()=>({count:0,sum:0});
  const [query,setQ]=useState('');
  const [showFind,setFind]=useState(false);
  const term=query.trim().toLowerCase();
  const roots=cats.filter(c=>!!c.income===income);
  const shown=roots.filter(c=>hasTerm(c,term));
  const sum=roots.reduce((n,c)=>n+stat(c.id).sum,0);
  function inside(path:Category[]){
    const current=path.at(-1)!;
    const self=stat(current.id,true);
    const exact=scopeFor(path,true);
    const depth=path.length;
    return <div className={'sublist'+(depth>1?' nested':'')+(depth>3?' flatDepth':'')}>
      <div className="subHeadline">
        <button className="link" onClick={()=>see(scopeFor(path))}>查看全部明细</button>
        <button className="link" onClick={()=>newCat(current.id)}><Plus size={16}/>新建{depth===1?'小类':'下级'}</button>
      </div>
      <div className="subrow direct">
        <button className="subvalue" onClick={()=>see(exact)} title="只看直接记在这里的账目"><span className="dot"/><span className="truncate">{depth===1?'大类直属':'本级直属'}</span><span>{self.count} 笔</span><b>{amountText(self.sum,hide)}</b></button>
        <button className="ico plusMini" title={'直接记入'+current.name} aria-label={'直接记入'+current.name} onClick={()=>add(exact)}><Plus size={16}/></button>
      </div>
      {current.children.map(c=>{
        const next=[...path,c],item=scopeFor(next),data=stat(c.id);
        const hasChildren=c.children.length>0, active=expanded.includes(c.id)||!!term&&hasTerm(c,term);
        return <div key={c.id}>
          <div className="subrow child">
            {hasChildren?<button className="ico subExpand" aria-label={(active?'收起':'展开')+c.name} aria-expanded={active} onClick={()=>{setQ('');expand(c.id)}}>{active?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>:<span className="leafDot"/>}
            <button className="subvalue" onClick={()=>hasChildren?(setQ(''),expand(c.id)):see(item)} title={next.map(x=>x.name).join(' / ')}><span className="subname">{c.name}</span><span>{data.count} 笔</span></button>
            <button className="amountBtn" title={'查看'+c.name+'明细'} onClick={()=>see(item)}>{amountText(data.sum,hide)}</button>
            <button className="ico plusMini" aria-label={'记入'+c.name} title={'记入'+c.name} onClick={()=>add(item)}><Plus size={16}/></button>
          </div>
          {hasChildren&&active&&inside(next)}
        </div>
      })}
    </div>
  }
  return <div className="dashboard">
    <section className="panel tree">
      <div className="panelHead">
        <h2><ChartPie/>分类统计</h2>
        <FlowSwitch income={income} change={v=>{changeIncome(v);focus('');setQ('')}}/>
        {view==='list'?<div className="headActions">
          {roots.length>4&&<button className="ico muted" aria-label="搜索分类" onClick={()=>{setFind(!showFind);setQ('')}}><Search size={17}/></button>}
          <button className="link" onClick={()=>{setQ('');newCat()}}><Plus size={17}/>新建大类</button>
        </div>:<button className="link" onClick={()=>seeFlow(chartScope)}>查看明细<ChevronRight size={16}/></button>}
      </div>
      <ViewSwitch view={view} choose={v=>{if(v==='list')focus('');setFind(false);setQ('');choose(v)}}/>
      {view!=='list'?<OverviewCharts key={String(income)} view={view} income={income} cats={cats} rows={rows} period={period} today={today}
        focus={focus} focusId={focusId} hide={hide} see={seeFlow} add={add} edit={edit}/>:<>
      {showFind&&<div className="treeSearch"><Find value={query} set={setQ} placeholder="搜索任意层级的分类"/></div>}
      {!shown.length&&<div className="smallEmpty">{roots.length?'找不到这个分类':'点击“新建大类”，添加第一个分类'}</div>}
      {shown.map(c=>{
        const active=expanded.includes(c.id)||!!term;
        const s=stat(c.id);
        const percent=sum?s.sum/sum*100:0;
        return <div className={'branch'+(active?' open':'')} key={c.id}>
          <button className="row parent" aria-expanded={active} onClick={()=>{if(term){setQ('');if(expanded.includes(c.id))expand(c.id)}else expand(c.id)}}>
            <Glyph icon={c.icon}/><span className="info"><b>{c.name}</b>
              {s.count>0&&!hide?<span className="meterLine"><span className={'meter tone'+(c.icon%8)}><i style={{width:percent+'%'}}/></span>{percent>0&&percent<0.1?'<0.1':+percent.toFixed(1)}%</span>:<span>{c.children.length?c.children.length+' 个子类':'直接记账'}</span>}
            </span>{price(s,hide)}<ChevronDown className="expandIcon" size={18}/>
          </button>
          {active&&inside([c])}
        </div>
      })}
      </>}
    </section>
    <section className="panel recent">
      <div className="panelHead"><h2><ReceiptText/>最近收支</h2><button className="link" onClick={()=>see(ALL)}>查看全部<ChevronRight size={16}/></button></div>
      {rows.length?<div>{rows.slice(0,7).map(r=><Row key={r.id} r={r} cats={cats} edit={edit} hide={hide} year={period.mode==='all'}/>)}</div>:<NoRows add={()=>add()} otherPeriod={otherPeriod} custom={custom}/>}
    </section>
  </div>
}
interface DetailProps{
  all:Expense[];query:ExtraQuery;setQuery:(q:ExtraQuery)=>void;
  cats:Category[];rows:Expense[];add:(s?:Scope)=>void;edit:(r:Expense)=>void;hide:boolean;otherPeriod:boolean;
  scope:Scope;setScope:(s:Scope)=>void;q:string;setQ:(s:string)=>void;period:Period;toggle:()=>void;
  filter:Filter;setFilter:(v:Filter)=>void;
}
export function Details({all,query,setQuery,cats,rows,scope,setScope,period,edit,hide,q,setQ,add,otherPeriod,toggle,filter,setFilter}:DetailProps){
  const parent=categoryOf(cats,scope.parent);
  const leaf=scopePath(cats,scope).at(-1);
  const [limit,setLimit]=useState(60);
  useEffect(()=>setLimit(60),[q,scope,period,filter,query]);
  const byDay=new Map<string,Expense[]>();
  for(const r of rows){let a=byDay.get(r.spent);if(!a){a=[];byDay.set(r.spent,a)}a.push(r)}
  let left=limit;
  const both=!scope.parent&&filter==='both';
  const stats=splitTotals(cats,rows);
  return <section className="panel detailPanel">
    <div className="panelHead"><h2><ReceiptText/>收支明细</h2><span className="periodHint">{periodName(period)}</span></div>
    <div className="filters">
      <Select label="筛选收支类型" value={filter} onChange={v=>{setFilter(v as Filter);setScope(ALL)}}><option value="both">全部收支</option><option value="out">支出</option><option value="in">收入</option></Select>
      <Select value={scope.parent} onChange={v=>setScope({parent:v,child:'*'})} label="筛选大类">
        <option value="">全部大类</option>
        {cats.filter(c=>filter==='both'||!!c.income===(filter==='in')).map(c=><option key={c.id} value={c.id}>{filter==='both'?(c.income?'收入 · ':'支出 · '):''}{c.name}</option>)}
      </Select>
      <Select value={scope.child} disabled={!parent} onChange={v=>setScope({parent:scope.parent,child:v})} label="筛选下级分类">
        <option value="*">{parent?'全部（含直属）':'全部子类'}</option>
        {parent&&<><option value="">仅大类直属</option>{flatten(parent.children).map(path=><option key={path.at(-1)!.id} value={path.at(-1)!.id}>{path.map(c=>c.name).join(' / ')}</option>)}</>}
      </Select>
      <Find value={q} set={setQ} placeholder="搜索分类、备注、属性或项目"/>
    </div>
    {scope.child&&scope.child!=='*'&&!!leaf?.children.length&&<label className="exactLine"><input type="checkbox" checked={!!scope.exact} onChange={e=>setScope({...scope,exact:e.target.checked})}/>仅查看本级直属账目</label>}
    <Explore all={all} rows={rows} cats={cats} value={query} onChange={setQuery} hide={hide}/>
    <div className="detailTotal">
      <div><span>{scopeName(cats,scope)}{q.trim()?' · 搜索结果':''}</span><span className="count">{rows.length} 笔</span></div>
      <div>{both&&<><span>收入 {amountText(stats.income,hide)}</span><span>支出 {amountText(stats.expense,hide)}</span></>}
        <span>{both?'结余':'合计'}</span><strong>{amountText(both?stats.net:total(rows),hide)}</strong><button className="ico" onClick={toggle} aria-label={hide?'显示金额':'隐藏金额'}>{hide?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
    </div>
    {rows.length===0?<NoRows add={()=>add(scope)} otherPeriod={otherPeriod} filtered={!!q.trim()||!!queryLabel(query)} selected={!!scope.parent} reset={()=>{setQuery(clearQuery);setScope(ALL);setQ('');setFilter('both')}}/>:
      Array.from(byDay.entries()).map(([date,list])=>{
        if(left<=0)return null;
        const visible=list.slice(0,left);left-=visible.length;
        return <section className="day" key={date}>
          <div className="dayLabel"><span>{date.replace('-','年').replace('-','月')}日 · 周{'日一二三四五六'[new Date(date+'T12:00:00').getDay()]}</span><span>{list.length} 笔　{both?'净额 ':''}{amountText(both?splitTotals(cats,list).net:total(list),hide)}</span></div>
          {visible.map(r=><Row key={r.id} r={r} cats={cats} edit={edit} hide={hide} details/>)}
        </section>
      })}
    {rows.length>limit&&<button className="link load" onClick={()=>setLimit(limit+60)}>加载更多</button>}
  </section>
}
export function Management({cats,newCat,see,add,income,changeIncome,custom,count,organize}:Common&{count:number;organize:(id?:string)=>void}){
  const [q,setQ]=useState('');
  const [opened,setOpened]=useState<string[]>([]);
  const term=q.trim().toLowerCase();
  const shown=cats.filter(c=>!!c.income===income&&hasTerm(c,term));
  function subTree(path:Category[]){
    const parent=path.at(-1)!;
    return parent.children.map(c=>{
      const next=[...path,c],expanded=opened.includes(c.id)||!!term;
      return <div key={c.id} className={'mgLevel'+(path.length>1&&path.length<=4?' inset':'')}>
        <div className="mgChild">
          {c.children.length>0&&<button className="ico" aria-label={'展开或收起'+c.name} aria-expanded={expanded} onClick={()=>{setQ('');setOpened(prev=>prev.includes(c.id)?prev.filter(x=>x!==c.id):[...prev,c.id])}}>{expanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
          <button className="truncate" title={'查看'+c.name+'收支明细'} onClick={()=>see(scopeFor(next))}>{c.name}</button>
          <button className="ico" title="新建下级分类" aria-label={'在'+c.name+'下新建子类'} onClick={()=>{setQ('');setOpened(prev=>[...prev,c.id]);newCat(c.id)}}><Plus size={17}/></button>
          <button className="ico" title="移动、合并或转换" aria-label={'整理'+c.name} onClick={()=>organize(c.id)}><ArrowRightLeft size={15}/></button>
          <button className="ico" title="编辑子类" aria-label={'编辑'+c.name} onClick={()=>newCat(parent.id,c.id)}><Pencil size={15}/></button>
        </div>
        {expanded&&subTree(next)}
      </div>
    })
  }
  return <>
    <div className="mgToolbar">
      <h1>分类管理</h1><Find value={q} set={setQ} placeholder="搜索任意层级的分类"/>
      <button className="primary" onClick={()=>{setQ('');newCat()}}><Plus size={20}/>新建大类</button>
    </div>
    <div className="mgSettings"><FlowSwitch income={income} change={v=>{changeIncome(v);setQ('')}}/><button className="link" onClick={custom}><Sparkles size={17}/>定制分类</button></div>
    <div className="organizeLine"><button className="link" onClick={()=>organize()}><ListTree size={18}/>整理分类{count>0&&<span>{count} 项建议</span>}</button><small>检查重复、移动层级，或转成属性、标签和项目</small></div>
    <div className="manageGrid">
      {shown.map(c=><section key={c.id} className="panel manageCard">
        <div className="mgTitle"><Glyph icon={c.icon}/><h2>{c.name}</h2><button className="ico" title="移动、合并或转换" aria-label={'整理'+c.name} onClick={()=>organize(c.id)}><ArrowRightLeft size={16}/></button><button className="ico" title="编辑大类" aria-label={'编辑'+c.name} onClick={()=>newCat('',c.id)}><Pencil size={17}/></button></div>
        <div className="mgChildren">
          {subTree([c])}
          <button className="link addSub" onClick={()=>{setQ('');newCat(c.id)}}><Plus size={16}/>新建小类</button>
        </div>
        <div className="mgBottom"><button className="link" onClick={()=>see({parent:c.id,child:'*'})}>查看明细</button><button className="link" onClick={()=>add({parent:c.id,child:''})}><CirclePlus size={16}/>记一笔</button></div>
      </section>)}
    </div>
    {!shown.length&&<div className="panel smallEmpty">{term?'没有找到这个分类':'点击“新建大类”，添加第一个分类'}</div>}
  </>
}
