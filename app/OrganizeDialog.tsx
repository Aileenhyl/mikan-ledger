'use client';
import {useMemo,useState} from 'react';
import {Check, ChevronRight, FolderTree, ListTree} from 'lucide-react';
import {Modal, Select, amountText} from './ui';
import {blankPlan,organize,snapshot,titleOf,type Hint,type Kind,type Plan} from './organize';
import {flatten,pathTo,total,scopePath,type Ledger} from './book';
import type {Action} from './forms';

type Props={
  data:Ledger;issues:Hint[];initial:string;hide:boolean;commit:Action;busy:boolean;error:string;
  close:()=>void;done:()=>void;warn:(s:string)=>void;
};
const modes: [Kind,string][]=[['move','移动分类'],['merge','合并分类'],['attribute','转为属性'],['tag','转为标签'],['project','转为项目']];
export function OrganizeDialog({data,issues,initial,hide,commit,busy,error,close,done,warn}:Props){
  const {rows,cats}=data;
  const paths=useMemo(()=>flatten(cats),[cats]);
  const label=(id:string)=>titleOf(pathTo(cats,id));
  function defaults(id:string,kind?:Kind):Plan{
    const path=pathTo(cats,id), name=path.at(-1)?.name||'';
    const suggestion=issues.find(v=>v.plan.id===id&&(!kind||v.plan.kind===kind));
    if(suggestion)return suggestion.plan;
    const k=kind||'move';
    return {...blankPlan,id,kind:k,value:(k==='tag'?name.slice(0,24):name),
      target:k==='move'||k==='merge'?'':path.at(-2)?.id||''}
  }
  const [plan,set]=useState<Plan>(()=>defaults(initial));
  const [check,review]=useState(false);
  function update(next:Plan){set(next);review(false);warn('')}
  const original=pathTo(cats,plan.id),name=original.at(-1)?.name;
  const income=!!original[0]?.income;
  const meals=plan.kind==='meals';
  const convert=['tag','attribute','project'].includes(plan.kind);
  const canMeals=issues.some(i=>i.plan.kind==='meals'&&i.plan.id===plan.id);
  const destinations=paths.filter(path=>!!path[0].income===income&&!path.some(c=>c.id===plan.id));
  const result=useMemo(()=>{
    if(!plan.id)return {};
    try{return {out:organize(cats,rows,plan)}}catch(e){return {message:e instanceof Error?e.message:'请检查所选分类。'}}
  },[plan,cats,rows]);
  const {out}=result;
  async function apply(){
    if(!check||!out||busy)return;
    try{await commit({action:'organize',plan,revision:data.revision,snapshot:snapshot(out.affected)});done()}catch{}
  }
  return <Modal title={check?'核对整理结果':'整理分类'} busy={busy} close={close}>
    <div className="sort21">
      {!check&&<>
        {!plan.id&&<>
          <div className="sortLead"><ListTree size={20}/>{issues.length?'发现 '+issues.length+' 项整理建议':'暂未发现常见的分类冲突'}</div>
          {issues.length>0&&<div className="sortHints">{issues.map(({plan:p,message},idx)=><button key={idx} onClick={()=>update(p)}>
            <span><b>{p.kind==='meals'?'整理三餐 · '+label(p.id):label(p.id)}</b><small>{message}</small></span><ChevronRight size={17}/></button>)}</div>}
        </>}
        {plan.id&&!!issues.length&&<button className="link" onClick={()=>update(blankPlan)}>查看全部建议</button>}
        <div className="field"><span>{plan.id?'待整理分类':'手动选择分类'}</span>
          <Select label="待整理分类" value={plan.id} onChange={id=>update(defaults(id))}>
            <option value="">请选择</option>
            {paths.map(path=><option key={path.at(-1)!.id} value={path.at(-1)!.id}>{path[0].income?'收入':'支出'} · {titleOf(path)}</option>)}
          </Select>
        </div>
        {plan.id&&<><div className="field"><span>整理方式</span>
          <Select label="整理方式" value={plan.kind} onChange={k=>update(defaults(plan.id,k as Kind))}>
            {canMeals&&<option value="meals">整理三餐与餐食属性</option>}
            {modes.map(([kind,label])=><option key={kind} value={kind}>{label}</option>)}
          </Select></div>
          {meals?<p className="categoryTip">只根据原分类保留已知信息。比如「食堂」会记入餐食来源，未知餐次留空。</p>:<>
            {plan.kind==='attribute'&&<label className="field"><span>属性名</span><input maxLength={16} value={plan.key} placeholder="如餐食来源" onChange={e=>update({...plan,key:e.target.value})}/></label>}
            {convert&&<label className="field"><span>{plan.kind==='tag'?'标签':plan.kind==='project'?'项目名称':'属性值'}</span>
              <input maxLength={plan.kind==='tag'?24:32} value={plan.value} onChange={e=>update({...plan,value:e.target.value})}/></label>}
            <div className="field"><span>{plan.kind==='move'?'新的上级分类':plan.kind==='merge'?'合并到':'原账目归入'}</span>
              <Select label="目标分类" value={plan.target} onChange={id=>update({...plan,target:id})}>
                <option value="" disabled={plan.kind!=='move'}>{plan.kind==='move'?'顶层（独立大类）':'选择一个分类'}</option>
                {destinations.map(path=><option key={path.at(-1)!.id} value={path.at(-1)!.id}>{titleOf(path)}</option>)}
              </Select>
            </div>
          </>}
        </>}
      </>}
      {check&&<div className="sortLead"><FolderTree size={19}/>{modes.find(([k])=>k===plan.kind)?.[1]||'整理三餐'} · {name}</div>}
      {out&&<section className="sortPreview">
        <b>涉及 {out.affected.length} 笔{income?'收入':'支出'}　{amountText(total(out.affected),hide)}</b>
        <ul>{out.notes.map((line,i)=><li key={i}>{line}</li>)}</ul>
        <small>统计范围为全部时间，金额、日期和备注保持不变。</small>
        {!!out.affected.length&&<details open={check}><summary>查看涉及的账目</summary>
          <div className="sortList">{out.affected.map((r,i)=><div key={r.id}>
            <b>{r.spent}　{amountText(r.amount,hide)}　{r.note}</b>
            <span>原分类　{titleOf(scopePath(cats,r))}</span>
            <span>新分类　{titleOf(scopePath(out.cats,out.patched[i]))}</span>
            {out.patched[i].extra&&<span>{[...Object.entries(out.patched[i].extra!.attrs).map(([k,v])=>k+' · '+v),...out.patched[i].extra!.tags.map(t=>'#'+t),out.patched[i].extra!.project].filter(Boolean).join('　')}</span>}
          </div>)}</div>
        </details>}
      </section>}
      {result.message&&<p className="sortNotice">{result.message}</p>}
      {error&&<p role="alert" className="errorLine">{error}</p>}
      {check&&<p className="sortNotice">确认后将同步更新这些分类和账目。请核对归属，合并后无法一键拆回。</p>}
      <div className="actions">
        <button type="button" className="secondary" disabled={busy} onClick={()=>check?review(false):close()}>{check?'返回修改':'取消'}</button>
        {plan.id&&(check?<button key="apply" type="button" className="primary" disabled={!out||busy} onClick={apply}><Check size={17}/>{busy?'保存中…':'确认整理'}</button>:
          <button key="preview" type="button" className="primary" disabled={!out||busy} onClick={()=>review(true)}>预览变更</button>)}
      </div>
    </div>
  </Modal>
}
