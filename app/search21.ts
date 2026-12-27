import type {Category,Expense} from './book';

// An omitted criterion accepts every value. null explicitly selects blank entries,
// including those saved before the ledger had attributes, tags and projects.
export type ExtraQuery = {
  attrs: Record<string,string|null>;
  tags: string[] | null;
  project?: string | null;
};
export const clearQuery:ExtraQuery = {attrs:{},tags:[]};
type PickValue = string | null;
const attrValue=(source: Record<string,string> | undefined,key:string)=>
  source && Object.hasOwn(source,key) && source[key] || null;

export function matchesExtra(r:Expense,q:ExtraQuery) {
  if(q===clearQuery) return true;
  const e=r.extra;
  if(q.project!==undefined && (e?.project||null)!==q.project) return false;
  const labels=e?.tags || [];
  if(q.tags===null ? labels.length!==0 : !q.tags.every(t=>labels.includes(t))) return false;
  return Object.entries(q.attrs).every(([k,v])=>attrValue(e?.attrs,k)===v);
}

export function extraText(r:Expense):string {
  const e=r.extra;
  return e?[...Object.entries(e.attrs||{}).flat(),...(e.tags||[]),e.project||''].join(' ').trim():'';
}

// Prefixes keep a custom attribute called “项目” separate from the project field.
const attrId=(key:string)=>'attr:'+key;
const tagId='tags', projectId='project';
function title(id:string) {
  if(id===tagId) return '标签';
  if(id===projectId) return '项目';
  const key=id.slice(5);
  return key==='项目'||key==='标签'?'属性 · '+key:key;
}
export function emptyChoice(id:string) {
  return id===tagId?'无标签':id===projectId?'无项目':'未填写';
}
export function selections(q:ExtraQuery) {
  const out:{id:string;value:PickValue;text:string}[]=[];
  const add=(id:string,value:PickValue)=>out.push({id,value,text:
    value===null && (id===tagId||id===projectId)?emptyChoice(id):title(id)+' · '+(value??emptyChoice(id))
  });
  for(const [key,value] of Object.entries(q.attrs))add(attrId(key),value);
  if(q.tags===null)add(tagId,null);
  else for(const tag of q.tags)add(tagId,tag);
  if(q.project!==undefined)add(projectId,q.project);
  return out;
}
export function queryLabel(q:ExtraQuery):string {
  return selections(q).map(c=>c.text).join('、');
}

export function chooseValue(q:ExtraQuery,id:string,value:PickValue):ExtraQuery {
  if(id===tagId){
    if(value===null) return {...q,tags:q.tags===null?[]:null};
    const tags=q.tags||[];
    return {...q,tags:tags.includes(value)?tags.filter(t=>t!==value):[...tags,value]};
  }
  if(id===projectId) return {...q,project:q.project===value?undefined:value};
  const key=id.slice(5);
  const attrs={...q.attrs};
  if(Object.hasOwn(attrs,key)&&attrs[key]===value)delete attrs[key];
  else return {...q,attrs:{...attrs,[key]:value}};
  return {...q,attrs};
}

// Populate choices using the full ledger, independent of the current time and
// filter. Further filters therefore stay editable even with zero results.
export function availableAxes(rows:Expense[]) {
  const index=new Map<string,Map<string,number>>();
  const coverage=new Map<string,number>();
  function add(id:string,value:string) {
    if(!value)return;
    let counts=index.get(id);
    if(!counts){counts=new Map(); index.set(id,counts)}
    counts.set(value,(counts.get(value)||0)+1);
  }
  function track(id:string){coverage.set(id,(coverage.get(id)||0)+1)}
  for(const r of rows){
    const e=r.extra;
    if(!e)continue;
    for(const [key,value] of Object.entries(e.attrs||{})){
      if(value){add(attrId(key),value);track(attrId(key))}
    }
    if(e.tags?.length){
      track(tagId);
      for(const tag of new Set(e.tags))add(tagId,tag);
    }
    if(e.project){add(projectId,e.project);track(projectId)}
  }
  return [...index].map(([id,counts])=>{
    const choices:PickValue[]=[...counts.entries()].sort((a,b)=>b[1]-a[1]).map(pair=>pair[0]);
    if((coverage.get(id)||0)<rows.length)choices.push(null);
    return {id,label:title(id),choices,coverage:coverage.get(id)||0};
  }).sort((a,b)=>b.coverage-a.coverage);
}

export function compareRows(rows:Expense[],cats:Category[],id:string) {
  const incomeRoots=new Set(cats.filter(c=>c.income).map(c=>c.id));
  const items=new Map<PickValue,{value:PickValue;income:number;expense:number;count:number}>();
  let overlap=false;
  for(const r of rows){
    const e=r.extra;
    const values:PickValue[]=id===tagId
      ? e?.tags?.length?[...new Set(e.tags)]:[null]
      : id===projectId?[e?.project||null]:[attrValue(e?.attrs,id.slice(5))];
    const side=incomeRoots.has(r.parent)?'income':'expense';
    if(values.length>1)overlap=true;
    for(const value of values){
      const line=items.get(value)??{value,income:0,expense:0,count:0};
      line.count++;
      line[side]+=r.amount;
      items.set(value,line);
    }
  }
  // Keep the order independent of amounts so masking also hides rankings.
  const lines=[...items.values()].sort((a,b)=>a.value===null?1:b.value===null?-1:b.count-a.count);
  return {lines,overlap};
}
