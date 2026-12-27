'use client';
import {useMemo, useState} from 'react';
import {ChartNoAxesColumn, Check, ChevronDown, ChevronRight, SlidersHorizontal, X} from 'lucide-react';
import type {Category,Expense} from './book';
import {amountText, Select} from './ui';
import {type ExtraQuery, availableAxes, chooseValue, clearQuery, compareRows, emptyChoice, selections} from './search21';

type Props={
  cats:Category[]; all:Expense[]; rows:Expense[]; value:ExtraQuery;
  onChange:(v:ExtraQuery)=>void; hide:boolean;
};
type Axis=ReturnType<typeof availableAxes>[number];
type Panel='filter'|'compare'|'';
type Pick=string|null;
const keyOf=(value:Pick)=>value===null?'empty':'value:'+value;

function Choices({axis,pick,active}:{axis:Axis;pick:(choice:Pick)=>void;active:(choice:Pick)=>boolean}){
  const [expand,setExpand]=useState(false);
  const values=expand?axis.choices:axis.choices.filter((v,i)=>i<8||active(v));
  const label=axis.label+(axis.id==='tags'?'（多选）':'');
  return <div className="xpChoice" role="group" aria-label={label}>
    <div className="xpChoiceName">{axis.label}{axis.id==='tags'&&<small>多选</small>}</div>
    <div className="xpChoices">{values.map(v=>{
      const checked=active(v);
      return <button type="button" key={keyOf(v)} aria-pressed={checked}
        className={'xpChip'+(v===null?' xpBlank':'')} onClick={()=>pick(v)}>
        {checked&&<Check size={14}/>}<span>{v??emptyChoice(axis.id)}</span>
      </button>
    })}
    {(values.length<axis.choices.length||expand)&&<button type="button" className="link" aria-expanded={expand}
      onClick={()=>setExpand(!expand)}>{expand?'收起':'更多（'+(axis.choices.length-values.length)+'）'}</button>}
    </div>
  </div>
}

export function Explore({all,rows,value,onChange,hide,cats}:Props) {
  const [panel,setPanel]=useState<Panel>('');
  const [group,setGroup]=useState('');
  const axes=useMemo(()=>availableAxes(all),[all]);
  const current=axes.find(axis=>axis.id===group)??axes[0];
  const selected=selections(value);
  const has=(id:string,v:Pick)=>selected.some(s=>s.id===id&&s.value===v);
  const pick=(id:string,v:Pick)=>onChange(chooseValue(value,id,v));
  const result=useMemo(()=>{
    if(panel!=='compare'||!current)return null;
    const {lines,overlap}=compareRows(rows,cats,current.id);
    const peak=lines.reduce((n,b)=>Math.max(n,b.income,b.expense),1);
    return {lines,overlap,peak};
  },[panel,current,rows,cats]);
  function toggle(next:Panel){setPanel(panel===next?'':next)}
  function drill(value:Pick){
    if(!has(current.id,value))pick(current.id,value);
    setPanel('');
  }
  return <div className="xpExplore">
    <div className="xpHead">
      <button type="button" aria-expanded={panel==='filter'} onClick={()=>toggle('filter')}><SlidersHorizontal size={16}/>属性、标签与项目<ChevronDown size={15}/></button>
      <button type="button" aria-expanded={panel==='compare'} onClick={()=>toggle('compare')}><ChartNoAxesColumn size={18}/>分组对比<ChevronDown size={15}/></button>
    </div>
    {selected.length>0&&<div className="xpActive">
      {selected.map(s=><button type="button" key={JSON.stringify([s.id,s.value])} className="xpChip" aria-label={'取消筛选 '+s.text}
        onClick={()=>pick(s.id,s.value)}><span>{s.text}</span><X size={14}/></button>)}
      <button type="button" className="link" onClick={()=>onChange(clearQuery)}>清除条件</button>
    </div>}
    {panel&&<div className="xpBox">
      {!current?<p className="xpNote">记账时添加属性、标签或项目，就可以在这里筛选和对比收支。</p>
      :panel==='filter'?<>
        <p className="xpNote">只显示同时符合所有条件的账目。再次选择可取消。</p>
        <div className="xpScroll">{axes.map(axis=><Choices key={axis.id} axis={axis} active={v=>has(axis.id,v)} pick={v=>pick(axis.id,v)}/>)}</div>
      </>:result&&<>
        <div className="xpBy">
          <span>分组依据</span>
          <Select label="分组依据" value={current.id} onChange={setGroup}>
            {axes.map(axis=><option key={axis.id} value={axis.id}>{axis.label}</option>)}
          </Select>
          <span className="xpNote">{result.lines.length?'选择一组查看明细':'当前条件下没有可对比的账目'}</span>
        </div>
        {result.overlap&&<p className="xpNote xpWarn">同一笔账可能出现在多个标签中，明细合计只计一次。</p>}
        <div className="xpScroll">{result.lines.map(line=>
          <button key={keyOf(line.value)} type="button" className="xpLine" onClick={()=>drill(line.value)}>
            <span className="xpLabel"><b>{line.value??emptyChoice(current.id)}</b><span>{line.count} 笔</span></span>
            <span className="xpStats">
              {(['expense','income'] as const).filter(k=>line[k]>0).map(k=>
                <span className={'xpStat xp'+k} key={k}>
                  {!hide&&<span className="xpTrack"><i style={{width:line[k]/result.peak*100+'%'}}/></span>}
                  <span>{k==='expense'?'支出':'收入'} <b>{amountText(line[k],hide)}</b></span>
                </span>)}
            </span>
            <ChevronRight size={16}/>
          </button>)}</div>
      </>}
    </div>}
  </div>
}
