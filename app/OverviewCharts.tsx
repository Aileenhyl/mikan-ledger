'use client';
import {useMemo, useState, type CSSProperties} from 'react';
import {ChartColumn,ChartPie,ChevronRight,ChevronLeft,List,MousePointerClick,Plus} from 'lucide-react';
import {type Category,type Expense,type Period,type Scope,type Stat,periodName,predicate,scopeFor,pathTo} from './book';
import {amountText,Row} from './ui';
import {categorySlices,timeBuckets,type Slice,type Bucket} from './chartData';

export type View='list'|'pie'|'bar';
const views=[['list','列表',List],['pie','饼图',ChartPie],['bar','柱状图',ChartColumn]] as const;
export function useChartView(){
  const [view,setView]=useState<View>(()=>{
    try{const v=localStorage.getItem('mikan-overview-view');if(v==='pie'||v==='bar')return v}catch{}
    return 'list';
  });
  function choose(v:View){setView(v);try{localStorage.setItem('mikan-overview-view',v)}catch{}}
  return {view,choose};
}
export function ViewSwitch({view,choose}:{view:View;choose:(v:View)=>void}){
  return <div className="cvSwitch" role="group" aria-label="切换分类统计视图">
    {views.map(([key,text,Icon])=><button key={key} type="button" aria-pressed={view===key} onClick={()=>choose(key)}>
      <Icon size={17}/>{text}
    </button>)}
  </div>
}

const palette=['#409574','#f2ab4f','#789acf','#dc816a','#9986c6','#68b4b3','#d489a7','#98ac58','#dc8d38','#688ca4'];
function ink(i:number){return palette[i]||'hsl('+Math.round((i*137.508+27)%360)+' 48% '+(45+9*(i%3))+'%)'}
const metric=(s:Stat,hidden:boolean)=>hidden?s.count:s.sum;
const label=(s:Stat,hidden:boolean)=>hidden?s.count+' 笔':amountText(s.sum,false);
function percent(n:number,base:number){
  if(n===base)return '100%';
  const pct=n/base*100;
  if(pct<0.1)return '<0.1%';
  if(pct>99.9)return '>99.9%';
  return Number(pct.toFixed(1))+'%';
}
function compact(n:number,hide:boolean){
  const x=hide?n:n/100;
  const val=x>=1e8?(+(x/1e8).toFixed(1))+'亿':x>=10000?(+(x/10000).toFixed(1))+'万':x>=1000?Number(x.toFixed(1)):x;
  return String(val);
}
const statOf=(s:Stat,hidden:boolean)=>label(s,hidden)+(hidden?'':' · '+s.count+' 笔');
type Item=Slice & {color:string;share:string;value:number};
type Handlers={active:string;mark:(id:string)=>void;open:(s:Slice)=>void;hide:boolean};
const caption=(d:Item,hide:boolean)=>d.name+'，'+statOf(d,hide)+'，占比 '+d.share+'，'+(d.canEnter?'查看下级':'查看明细');

function Ring({items,total,heading,active,mark,open,hide}:{items:Item[];total:Stat;heading:string}&Handlers){
  const pick=items.find(i=>i.id===active);
  const center=label(pick||total,hide);
  const unit=2*Math.PI/metric(total,hide);
  let through=0;
  const pt=(angle:number,r:number)=>[120+Math.sin(angle)*r,120-Math.cos(angle)*r].join(',');
  return <div className="cvPie">
    <svg viewBox="0 0 240 240" aria-label={heading+'分类占比'} role="group">
      {items.map(d=>{
        const a=through*unit;
        through+=d.value;
        const b=through*unit, gap=items.length===1?0:Math.min(.012,(b-a)*.065);
        const x=a+gap,y=b-gap;
        const large=y-x>Math.PI?1:0;
        const r=d.id===active?117:111;
        const path='M'+pt(x,r)+' A'+r+' '+r+' 0 '+large+' 1 '+pt(y,r)+' L'+pt(y,79)+' A79 79 0 '+large+' 0 '+pt(x,79)+'Z';
        const ev={
          role:'button',tabIndex:0,'aria-label':caption(d,hide),fill:d.color,opacity:pick&&pick!==d ? 0.59 : 1,
          onMouseEnter:()=>mark(d.id),onMouseLeave:()=>mark(''),onFocus:()=>mark(d.id),onBlur:()=>mark(''),
          onClick:()=>open(d),onKeyDown:(e:React.KeyboardEvent<SVGElement>)=>{
            if(e.key==='Enter'||e.key===' '){e.preventDefault();open(d)}
          }
        };
        return items.length===1
          ?<circle key={d.id} cx="120" cy="120" r={(r+79)/2} {...ev} fill="none" stroke={d.color} strokeWidth={r-79}/>
          :<path key={d.id} d={path} {...ev}/>;
      })}
    </svg>
    <div className="cvCenter" aria-hidden="true">
      <span>{pick?pick.name:heading}</span>
      <b className={center.length>12?'cvLong':center.length>9?'cvMid':''}>{center}</b>
      <small>{pick?pick.share:hide?items.length+' 个分类':total.count+' 笔'}</small>
    </div>
  </div>
}

type Column={id:string;name:string;value:number;color:string;hint:string};
function Columns({items,hide,active,mark,click,time}:{items:Column[];hide:boolean;active:string;mark:(s:string)=>void;click:(id:string)=>void;time:boolean}){
  const max=items.reduce((n,i)=>Math.max(n,i.value),1);
  const step=Math.max(1,10**Math.floor(Math.log10(max/4)));
  const tick=Math.ceil(max/(4*step))*step;
  const ceil=tick*4;
  const density=items.length;
  const width=time?(density>12?7:density>6?18:40):Math.max(42,compact(max,hide).length*8+7);
  const narrowNames=!time&&density>=4;
  const every=density>24?5:density>15?4:density>9?2:1;
  const tickVisible=(i:number)=>!time||every===1||!i||i===density-1||((i+1)%every===0&&density-i-1>=Math.max(2,Math.ceil(every/2))&&(every!==2||i>1));
  const tickLabels=[4,3,2,1,0].map(v=>compact(v*tick,hide));
  return <div className="cvColumns">
    <div className="cvAxis" aria-hidden="true">{tickLabels.map((v,i)=><span key={i}>{v}</span>)}</div>
    <div className="cvScroll">
      <div className={'cvPlot'+(narrowNames?' moreCategories':'')} style={{minWidth:width*items.length}}>
        {[0,1,2,3,4].map(i=><i key={i} style={{top:25*i+'%'}}/>)}
        {items.map((d,i)=>{
          const chosen=d.id===active;
          return <button type="button" className={'cvColumn'+(chosen?' chosen':'')+(time?' chrono':'')} key={d.id}
            aria-label={d.hint} title={d.hint} aria-pressed={time?chosen:undefined} onClick={()=>click(d.id)}
            onMouseEnter={()=>mark(d.id)} onMouseLeave={()=>mark('')} onFocus={()=>mark(d.id)} onBlur={()=>mark('')}>
            <span className="cvStick" style={{background:d.color,height:100*d.value/ceil+'%',minHeight:d.value?3:0}}>
              {!time&&<b>{compact(d.value,hide)}</b>}
            </span>
            {tickVisible(i)&&<span className={'cvAxisName'+(time&&density>6?' squeezed':'')+(i===0?' start':i===density-1?' end':'')}>{d.name}</span>}
          </button>
        })}
      </div>
    </div>
  </div>
}
function Chronology({rows,period,today,hide,cats,edit}:{rows:Expense[];period:Period;today:string;hide:boolean;cats:Category[];edit:(r:Expense)=>void}){
  const buckets=useMemo(()=>timeBuckets(rows,period,today),[rows,period,today]);
  const [selection,set]=useState(''),[hover,mark]=useState('');
  const peak=buckets.reduce((best,v)=>metric(v,hide)>metric(best,hide)?v:best,buckets[0]);
  const selected=buckets.find(b=>b.id===selection)||peak;
  const active=buckets.find(b=>b.id===hover)||selected;
  const cursor=buckets.indexOf(selected);
  function step(i:number){if(buckets[i]){mark('');set(buckets[i].id)}}
  const filtered=rows.filter(r=>r.spent.startsWith(selected.id));
  const fullName=(b:Bucket)=>period.mode==='all'?b.label:period.mode==='year'?period.year+'年'+b.label:period.month+'月'+b.label;
  const columns=buckets.map(b=>({id:b.id,name:period.mode==='month'?b.label.slice(0,-1):b.label,
    value:metric(b,hide),color:b.id===active.id?'#e69739':b.id===selected.id?'#3e9270':'#83bfa5',
    hint:fullName(b)+'，'+statOf(b,hide)}));
  return <>
    <div className="cvReadout"><span>{fullName(active)}{active===peak&&<em>最高</em>}</span><b>{statOf(active,hide)}</b></div>
    <Columns items={columns} active={active.id} hide={hide} click={set} mark={mark} time/>
    <div className="cvMiniTitle"><div className="cvStepper">
      <button type="button" className="ico" aria-label="前一时段" disabled={cursor===0} onClick={()=>step(cursor-1)}><ChevronLeft size={16}/></button>
      <strong>{fullName(selected)}明细</strong>
      <button type="button" className="ico" aria-label="后一时段" disabled={cursor===buckets.length-1} onClick={()=>step(cursor+1)}><ChevronRight size={16}/></button>
    </div><span>{statOf(selected,hide)}</span></div>
    {filtered.length?<div className="cvDayRows">{filtered.map(r=><Row key={r.id} r={r} cats={cats} hide={hide} edit={edit} year={period.mode==='all'}/>)}</div>:<p className="cvNone">这段时间没有记录</p>}
  </>;
}

type Props={cats:Category[];rows:Expense[];period:Period;today:string;income:boolean;hide:boolean;view:'pie'|'bar';
  see:(s:Scope)=>void;add:(s?:Scope)=>void;edit:(r:Expense)=>void;focusId:string;focus:(id:string)=>void};
export function OverviewCharts({cats,rows,period,today,income,hide,view,see,add,edit,focusId,focus}:Props){
  const [hot,mark]=useState('');
  const [timeline,setTime]=useState(false);
  const path=useMemo(()=>pathTo(cats.filter(c=>!!c.income===income),focusId),[cats,income,focusId]);
  const here=path.at(-1);
  const scope=scopeFor(path);
  const slices=useMemo(()=>categorySlices(cats,rows,income,focusId),[cats,rows,income,focusId]);
  const total=slices.reduce((a,b)=>({sum:a.sum+b.sum,count:a.count+b.count}),{sum:0,count:0});
  const items=useMemo(()=>{
    const ordered=hide?[...slices].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'zh-CN')):slices;
    const base=ordered.reduce((n,s)=>n+metric(s,hide),0);
    return ordered.map((s,i)=>({...s,value:metric(s,hide),share:percent(metric(s,hide),base),color:ink(i)}));
  },[slices,hide]);
  const byDate=view==='bar'&&timeline;
  const flow=income?'收入':'支出';
  const unit=period.mode==='month'?'日':period.mode==='year'?'月':'年';
  const active=items.find(i=>i.id===hot);
  function enter(id:string){mark('');focus(id)}
  function open(d:Slice){if(d.canEnter)enter(d.id);else see(d.scope)}
  const handlers={active:hot,open,mark,hide};
  const heading=(here?'本级':'总')+flow;
  const dates=useMemo(()=>{
    if(!byDate)return [];
    const ids=new Set(cats.filter(c=>!!c.income===income).map(c=>c.id));
    const accept=predicate(cats,scopeFor(path));
    return rows.filter(r=>ids.has(r.parent)&&accept(r));
  },[byDate,cats,income,path,rows]);
  const columns=items.map(d=>({id:d.id,name:d.name,value:d.value,color:d.color,hint:caption(d,hide)}));
  const goBack=()=>enter(path.at(-2)?.id||'');
  return <div className="cvBody">
    <div className="cvScope">
      {here?<div className="cvCrumbs">
        <button type="button" className="ico" aria-label="返回上级分类" onClick={goBack}><ChevronLeft size={17}/></button>
        <button type="button" className="cvAll" onClick={()=>enter('')}>全部{flow}</button><ChevronRight size={14}/>
        <b title={path.map(c=>c.name).join(' / ')}>{here.name}</b>
      </div>:<b>{periodName(period)}{flow}</b>}
      {view==='bar'&&<div className="cvTime" role="group" aria-label="柱状图分组">
        <button type="button" aria-pressed={!byDate} onClick={()=>{setTime(false);mark('')}}>按分类</button>
        <button type="button" aria-pressed={byDate} onClick={()=>{setTime(true);mark('')}}>按{unit}</button>
      </div>}
      {view==='pie'&&!!items.length&&<span>{items.length} 个分类</span>}
    </div>
    {hide&&<div className="cvPrivate">金额已隐藏，图表按笔数统计</div>}
    {!items.length?<div className="cvEmpty">
      {view==='pie'?<ChartPie size={38}/>:<ChartColumn size={38}/>}
      <b>{here?here.name+' · ':''}这段时间还没有{flow}</b>
      <button className="calm" onClick={()=>add(scope)}><Plus size={17}/>记一笔{flow}</button>
    </div>:<>
      {view==='pie'?<Ring items={items} total={total} heading={heading} {...handlers}/>:<>
        <div className="cvTopLine"><strong>{label(total,hide)}</strong><span>{hide?'单位 · 笔':total.count+' 笔 · 单位为元'}</span></div>
        {byDate?<Chronology key={[periodName(period),focusId,income,hide].join('_')} rows={dates} period={period} today={today} hide={hide} cats={cats} edit={edit}/>:
          <>
            <div className="cvReadout">{active?<><span>{active.name}</span><b>{statOf(active,hide)}</b></>:<span>各分类{flow}对比</span>}</div>
            <Columns key={focusId} items={columns} active={hot} hide={hide} mark={mark} click={id=>open(items.find(d=>d.id===id)!)} time={false}/>
          </>}
      </>}
      {!byDate&&<>
        <div className="cvNote"><MousePointerClick size={15}/>{items.some(i=>i.canEnter)?'点选分类查看下级或明细':'点选分类查看明细'}</div>
        <div className="cvLegend">{items.map(d=><button key={d.id} type="button" className={d.id===hot?'cvLine chosen':'cvLine'}
          style={{'--cv-ink':d.color} as CSSProperties} onMouseEnter={()=>mark(d.id)} onMouseLeave={()=>mark('')}
          onFocus={()=>mark(d.id)} onBlur={()=>mark('')} onClick={()=>open(d)} aria-label={caption(d,hide)}>
          <i/><span className="cvItemName">{d.name}</span><span className="cvShare">{d.share}</span>
          <span className="cvItemAmount"><b>{label(d,hide)}</b>{!hide&&<small>{d.count} 笔</small>}</span><ChevronRight size={15}/>
        </button>)}</div>
      </>}
    </>}
  </div>;
}

