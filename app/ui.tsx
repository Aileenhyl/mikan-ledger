'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Utensils, BusFront, ShoppingBag, House, Gamepad2, BookOpen, HeartPulse, Plane, Cat, Shirt, Dumbbell, Gift, Coffee, Smartphone, Car, BriefcaseBusiness, Baby, Flower2, Music4, Pizza, Bike, Wallet, Banknote, MoreHorizontal, X, ChevronLeft, ChevronRight, ChevronDown, CalendarDays, Eye, EyeOff, Search, NotebookPen, Sparkles } from "lucide-react";
import { periodName, monthOf, money, total, periodDays, categoryOf, scopePath,splitTotals,isIncome,type Monthly, type Period, type Category, type Expense } from './book';

const icons=[Utensils,BusFront,ShoppingBag,House,Gamepad2,BookOpen,HeartPulse,Plane,Cat,Shirt,Dumbbell,Gift,Coffee,Smartphone,Car,BriefcaseBusiness,Baby,Flower2,Music4,Pizza,Bike,Wallet,Banknote,MoreHorizontal];
export const symbols="餐饮 交通 购物 住房 游戏 书籍 医疗 旅行 宠物 服装 健身 礼物 饮品 手机 汽车 工作 亲子 鲜花 音乐 披萨 单车 钱包 现金 其他".split(" ");
export function Glyph({icon=0,small=false}:{icon?:number;small?:boolean}){
  const Icon=icons[icon]??MoreHorizontal;
  return <span className={'glyph tone'+(icon%8)+(small?' small':'')}><Icon size={small?18:21} strokeWidth={1.95}/></span>;
}
export function Modal({title,children,close,busy=false}:{title:string;children:ReactNode;close:()=>void;busy?:boolean}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const node=ref.current!;
    node.showModal();
    const first=node.querySelector<HTMLInputElement>('[data-start]');
    if(first)first.focus({preventScroll:true});
    return ()=>node.close();
  },[]);
  return <dialog aria-label={title} ref={ref} onCancel={e=>{e.preventDefault();if(!busy)close()}} onClick={e=>{if(!busy&&e.target===e.currentTarget){const b=ref.current!.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()}}}>
    <section className="sheet"><div className="modalHead"><h2>{title}</h2><button type="button" className="ico" disabled={busy} aria-label="关闭" onClick={close}><X size={21}/></button></div>{children}</section>
  </dialog>
}
export function Find({value,set,placeholder}:{value:string;set:(s:string)=>void;placeholder:string}){
  return <label className="find"><Search size={18}/><input value={value} onChange={e=>set(e.target.value)} aria-label={placeholder} placeholder={placeholder}/>{value&&<button className="ico" aria-label="清除搜索" onClick={()=>set('')}><X size={17}/></button>}</label>
}
export function Select({children,value,onChange,label,disabled=false}:{children:ReactNode;value:string;onChange:(s:string)=>void;label:string;disabled?:boolean}){
  return <span className="select"><select disabled={disabled} aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{children}</select><ChevronDown size={16}/></span>
}
export function DateBar({period:p,change,today}:{period:Period;change:(p:Period)=>void;today:string}){
  const [open,setOpen]=useState(false);
  const [yr,setYr]=useState(p.year);
  const el=useRef<HTMLDivElement>(null);
  const y=+today.slice(0,4),m=+today.slice(5,7);
  function move(n:number){
    const d=new Date(p.year,p.month-1+n*(p.mode==='year'?12:1),1);
    if(d.getFullYear()<1900||d.getFullYear()>2199)return;
    change({...p,year:d.getFullYear(),month:d.getMonth()+1});
    setOpen(false);
  }
  useEffect(()=>{
    if(!open)return;
    const outside=(e:Event)=>{if(!el.current?.contains(e.target as Node))setOpen(false)};
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)};
    window.addEventListener('pointerdown',outside);window.addEventListener('keydown',esc);
    return ()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',esc)};
  },[open]);
  const month=p.mode==='month';
  const onEdge = p.year===y && (!month || p.month===m);
  const onFirst = p.year===1900 && (!month || p.month===1);
  return <div className="times">
    <div className="chooseDate" ref={el}>
      <button type="button" aria-label="选择时间" className="dateLabel" onClick={()=>{setYr(p.year);setOpen(!open)}} aria-expanded={open}><CalendarDays size={21}/>{periodName(p)}<ChevronDown size={16}/></button>
      {p.mode!=='all'&&<div className="changeDate"><button className="ico" disabled={onFirst} aria-label={month?'上个月':'上一年'} onClick={()=>move(-1)}><ChevronLeft size={18}/></button><button className="ico" disabled={onEdge} aria-label={month?'下个月':'下一年'} onClick={()=>move(1)}><ChevronRight size={18}/></button></div>}
      {open&&<div className="calendar pop">
        <div className="calHead"><button className="ico" aria-label="往前" disabled={yr<=1900} onClick={()=>setYr(Math.max(1900,yr-(month?1:12)))}><ChevronLeft size={18}/></button><strong>{month?yr+' 年':'选择年份'}</strong><button className="ico" aria-label="往后" disabled={yr>=y} onClick={()=>setYr(Math.min(y,yr+(month?1:12)))}><ChevronRight size={18}/></button></div>
        <div className="calGrid">{Array.from({length:12},(_,i)=>month?i+1:Math.max(1900,Math.min(y-11,yr-5))+i).map(n=><button className={(month?yr===p.year&&n===p.month:p.mode==='year'&&p.year===n)?'picked':''} key={n} disabled={month?(yr>y||yr===y&&n>m):n>y} onClick={()=>{change(month?{...p,year:yr,month:n}:{...p,mode:'year',year:n});setOpen(false)}}>{month?n+'月':n}</button>)}</div>
        <button className="link jump" onClick={()=>{change({mode:'month',year:y,month:m});setOpen(false)}}>回到本月</button>
      </div>}
    </div>
    <div className="segments">{([['month','按月'],['year','按年'],['all','全部']] as const).map(([mode,text])=><button key={mode} aria-pressed={mode===p.mode} onClick={()=>{setOpen(false);change({...p,mode,month:p.year===y?Math.min(p.month,m):p.month})}}>{text}</button>)}</div>
  </div>
}
export const amountText=(n:number,hide:boolean)=>hide?'••••':(n<0?'−':'')+'¥'+money(Math.abs(n));
export function FlowSwitch({income,change}:{income:boolean;change:(v:boolean)=>void}){
  return <div className="flowbar" aria-label="收支类型">
    <button type="button" onClick={()=>change(false)} aria-pressed={!income}>支出</button>
    <button type="button" onClick={()=>change(true)} aria-pressed={income}>收入</button>
  </div>
}
export function Hero({rows,cats,p,today,hide,toggle,cumulative,month,editMonth}:{rows:Expense[];cats:Category[];p:Period;today:string;hide:boolean;toggle:()=>void;cumulative:number;month?:Monthly;editMonth:()=>void}){
  const {income,expense,net,count}=splitTotals(cats,rows);
  const current=p.mode==='month'?today.startsWith(monthOf(p)):p.mode==='year'?+today.slice(0,4)===p.year:true;
  const prefix=p.mode==='all'?'累计':p.mode==='month'?current?'本月':'当月':current?'本年':'当年';
  const todayTotal=splitTotals(cats,rows.filter(r=>r.spent===today)).expense;
  const highest=rows.reduce((a,r)=>isIncome(cats,r)?a:Math.max(a,r.amount),0);
  const days=periodDays(p,today,rows);
  const budget=month?.budget;
  const ui=[{label:prefix+'收入',v:income},{label:prefix+'结余',v:net},{label:'累计结余',v:cumulative}];
  if(p.mode==='all')ui.pop();
  return <section className="heroWrap" aria-label="收支概览">
    <div className="hero">
      <div className="scenery"/>
      <div className="summary">
        <div className="sumLabel">{prefix}支出<button className="ico" aria-label={hide?'显示金额':'隐藏金额'} onClick={toggle}>{hide?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
        <h1 className={expense>9999999?'largeNumber':''}><span>¥</span>{hide?'••••':money(expense)}</h1>
        <div className="miniStats">{ui.map((s,i)=><div key={s.label} title={i===2?'所有已记录收入减去所有支出':undefined}><span>{s.label}</span><strong className={s.v<0&&!hide?'negative':''}>{amountText(s.v,hide)}</strong></div>)}</div>
      </div>
    </div>
    <div className="statFoot">
      <div><span>{current?'今日支出':'单笔最高'}</span><b>{amountText(current?todayTotal:highest,hide)}</b></div>
      <div title="所选时段的支出除以天数，当前时段计算至今天"><span>日均支出</span><b>{amountText(Math.round(expense/days),hide)}</b></div>
      <div><span>支出笔数</span><b>{count} 笔</b></div>
      {p.mode==='month'&&<div className="budgetCell">
        <button onClick={editMonth} className="budgetLink">{budget!=null?<><span>{expense>budget&&!hide?'超出预算':'剩余预算'}</span><b className={expense>budget&&!hide?'negative':''}>{amountText(Math.abs(budget-expense),hide)}</b></>:<><PlusTiny/>设置月预算</>}</button>
        <button className="link" onClick={editMonth}><NotebookPen size={16}/>{month?.note?'查看月度总结':'月度总结'}</button>
      </div>}
    </div>
  </section>
}
function PlusTiny(){return <svg viewBox="0 0 18 18" width="16" height="16" stroke="currentColor" strokeLinecap="round"><path d="M9 3v12M3 9h12"/></svg>}
export function Row({r,cats,edit,hide,details=false,year=false}:{r:Expense;cats:Category[];edit:(r:Expense)=>void;hide:boolean;details?:boolean;year?:boolean}){
  const path=scopePath(cats,r),c=path[0];
  const title=r.note||path.at(-1)?.name;
  const caption=(!r.note&&path.length===1?(c?.income?'收入':'支出'):path.map(x=>x.name).join(' / '))+(path.at(-1)?.children.length?' · 直属':'');
  const extras=r.extra?[...Object.values(r.extra.attrs),...r.extra.tags.map(t=>'#'+t),r.extra.project?'项目 · '+r.extra.project:''].filter(Boolean).join('　'):'';
  const date=year?r.spent:r.spent.slice(5).replace('-','月')+'日';
  return <button className={details&&extras?"row expense withExtras":"row expense"} title={caption+' · 查看或编辑'} onClick={()=>edit(r)}>
    <Glyph icon={c?.icon}/><span className="info"><b>{title}</b><span>{caption}</span>{details&&extras&&<span className="entryBits">{extras}</span>}</span>
    <span className="rowRight"><b className={c?.income?'positive':''}>{c?.income?'+':'−'}{amountText(r.amount,hide)}</b>{!details&&<span>{date}</span>}</span>
    {details&&<ChevronRight size={17} className="muted"/>}
  </button>
}
export function NoRows({add,filtered,reset,otherPeriod=false,selected=false,custom}:{add:()=>void;filtered?:boolean;reset?:()=>void;otherPeriod?:boolean;selected?:boolean;custom?:()=>void}){
  return <div className="noRows"><img src="./assets/empty.svg" width={122} height={99} alt=""/>
    <h3>{filtered?'没有匹配的记录':selected?'这个分类还没有账目':otherPeriod?'这段时间还没有收支':'从第一笔收支开始'}</h3>
    <p>{filtered?'试试其他分类或关键词':selected?'可以直接在当前分类下记账':otherPeriod?'切换时间，或在这里补记一笔':'使用现有分类，或按生活习惯定制账本'}</p>
    <div className="emptyActions"><button className="calm" onClick={filtered?reset:add}>{filtered?'清除筛选':selected?'记入此分类':otherPeriod?'补记一笔':'记第一笔'}</button>
    {custom&&!otherPeriod&&<button className="link" onClick={custom}><Sparkles size={16}/>选择模板</button>}</div>
  </div>
}
