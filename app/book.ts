import { starterSeeds, type Seed } from './templates';
import type { Extra } from './dimensions';
export type Category = { id:string; name:string; icon:number; income?:boolean; children:Category[] };
export type Monthly = {budget:number|null;note:string};
export type Months=Record<string,Monthly>;
export type Filter='out'|'in'|'both';
export type Expense = {
  id:string; parent:string; child:string; amount:number; spent:string;
  note:string; created:number; version:number; extra?:Extra;
};
export type Ledger = { cats:Category[]; rows:Expense[]; revision:number;months:Months };
export type Scope = { parent:string; child:string; exact?:boolean }; // '*' includes the whole root; empty is root only
export type Period = { mode:'month'|'year'|'all'; year:number; month:number };
export const ALL:Scope = { parent:'', child:'*' };
const defaultIncome:Category[]=['生活费','工资薪金','兼职收入','红包礼金','其它收入'].map((name,i)=>({name,id:'income_'+i,icon:[21,15,22,11,23][i],income:true,children:[]}));
let starterIndex=0;
export const initialCats=mergeCats([],starterSeeds(),()=> 'v21_'+(++starterIndex));
export const empty:Ledger={cats:initialCats,rows:[],revision:0,months:{}};
export const pad=(n:number)=>String(n).padStart(2,'0');
export function todayString(d=new Date()){
  return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
}
export function validDate(s:string){
  return /^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
}
export function parseFen(value:string){
  const s=value.trim().replace(/[。．]/g,'.').replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248));
  if(!/^(?:\d{1,8}(?:\.\d{0,2})?|\.\d{1,2})$/.test(s))return 0;
  const [whole,part='']=s.split('.');
  return Number(whole)*100+Number(part.padEnd(2,'0'));
}
export const total=(rows:Expense[])=>rows.reduce((s,r)=>s+r.amount,0);
export const money=(fen:number)=>(fen/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
export const sortRows=(rows:Expense[])=>rows.sort((a,b)=>b.spent.localeCompare(a.spent)||b.created-a.created||b.id.localeCompare(a.id));
export const categoryOf=(cats:Category[],parent:string)=>cats.find(c=>c.id===parent);
export const monthOf=(p:Period)=>p.year+'-'+pad(p.month);
export const periodName=(p:Period)=>p.mode==='all'?'全部时间':p.year+'年'+(p.mode==='month'?p.month+'月':'');
export const inPeriod=(r:Pick<Expense,'spent'>,p:Period)=>p.mode==='all'||r.spent.startsWith(p.mode==='year'?String(p.year):monthOf(p)+'-');
export function periodDays(p:Period,today:string,rows:Expense[]){
  const start = p.mode==='month'?monthOf(p)+'-01':p.mode==='year'?p.year+'-01-01':rows.at(-1)?.spent||today;
  const finish=p.mode==='month'?monthOf(p)+'-'+new Date(p.year,p.month,0).getDate():p.mode==='year'?p.year+'-12-31':today;
  const end=finish>today&&today>=start?today:finish;
  return Math.max(1, Math.round((Date.parse(end)-Date.parse(start))/86400000)+1);
}

// All V1 entries and category IDs remain unchanged. V2 roots determine the direction of every descendant.
export function unpack(raw:string):Pick<Ledger,'cats'|'months'>{
  const saved=JSON.parse(raw);
  if(!Array.isArray(saved))return {cats:saved.cats,months:saved.months??{}};
  const cats:Category[]=saved.map(c=>({...c,children:c.children.map((s:Category)=>({...s,icon:c.icon,children:[]}))}));
  return {cats:[...cats,...structuredClone(defaultIncome)],months:{}};
}
export function pathTo(cats:Category[],id:string):Category[]{
  for(const c of cats){
    if(c.id===id)return [c];
    const path=pathTo(c.children,id);
    if(path.length)return [c,...path];
  }
  return [];
}
export function flatten(cats:Category[],base:Category[]=[]):Category[][]{
  const out:Category[][]=[];
  for(const c of cats){const path=[...base,c];out.push(path,...flatten(c.children,path))}
  return out;
}
export function keyName(s:string){return s.normalize('NFKC').trim().toLowerCase()}
export function mergeCats(prev:Category[],seeds:Seed[],createId=()=>crypto.randomUUID() as string):Category[]{
  const result=structuredClone(prev);
  const append=(list:Category[],items:Seed[],root=true)=>{
    for(const s of items){
      const income=root&&!!s.income;
      let found=list.find(c=>!!c.income===income&&keyName(c.name)===keyName(s.name));
      if(!found){
        found={name:s.name.trim(),income,id:createId(),children:[],icon:s.icon};
        list.push(found);
      }
      append(found.children,s.children,false);
    }
  };
  append(result,seeds);
  return result;
}
export function scopeFor(path:Category[],exact=false):Scope{
  return !path.length?ALL:{parent:path[0].id,child:path.length>1?path[path.length-1].id:exact?'':'*',exact};
}
export function scopePath(cats:Category[],s:Scope):Category[]{
  const c=categoryOf(cats,s.parent);
  return c?[c,...(s.child&&s.child!=='*'?pathTo(c.children,s.child):[])]:[];
}
export function scopeName(cats:Category[],s:Scope){
  const p=scopePath(cats,s);
  return !p.length?'全部分类':p.map(c=>c.name).join(' / ')+((s.exact||s.child==='')&&p.at(-1)!.children.length?'（仅本级）':'');
}
export function predicate(cats:Category[],s:Scope){
  if(!s.parent)return (_:Expense)=>true;
  if(s.child==='*')return (r:Expense)=>r.parent===s.parent;
  if(!s.child||s.exact)return (r:Expense)=>r.parent===s.parent&&r.child===s.child;
  const node=scopePath(cats,s).at(-1);
  const ids=new Set(node&&node.id===s.child?flatten([node]).map(p=>p.at(-1)!.id):[]);
  return (r:Expense)=>r.parent===s.parent&&ids.has(r.child);
}
export const isIncome=(cats:Category[],r:Pick<Expense,'parent'>)=>!!categoryOf(cats,r.parent)?.income;
export const splitTotals=(cats:Category[],rows:Expense[])=>{
  const ids=new Set(cats.filter(c=>c.income).map(c=>c.id));
  let income=0,expense=0,count=0;
  for(const r of rows)if(ids.has(r.parent))income+=r.amount;else{expense+=r.amount;count++}
  return {income,expense,net:income-expense,count};
};
export type Stat={sum:number;count:number};
export const zero:Stat={sum:0,count:0};
export function calc(rows:Expense[],cats:Category[]){
  const paths=new Map(flatten(cats).map(p=>[p.at(-1)!.id,p]));
  const groups=new Map<string,Stat>();
  const put=(key:string,r:Expense)=>{
    const s=groups.get(key)??{...zero};s.sum+=r.amount;s.count++;groups.set(key,s);
  };
  for(const r of rows){
    const key=r.child||r.parent;
    const path=paths.get(key);
    if(!path||path[0].id!==r.parent)continue;
    for(const c of path)put(c.id,r);
    put('='+key,r);
  }
  return (id:string,direct=false)=>groups.get((direct?'=':'')+id)??zero;
}
export function csv(rows:Expense[],cats:Category[]){
  function field(value:string){
    const v=/^\s*[=+@\-]/.test(value)?"'"+value:value;
    return '"'+v.replace(/"/g,'""')+'"';
  }
  const paths=new Map(flatten(cats).map(p=>[p.at(-1)!.id,p]));
  const depth=rows.reduce((n,r)=>Math.max(n,paths.get(r.child||r.parent)?.length??0),2);
  const cols=Array.from({length:depth},(_,i)=>i?('第'+(i+1)+'级分类'):'大类');
  const keys=Array.from(new Set(rows.flatMap(r=>Object.keys(r.extra?.attrs??{}))));
  const extras=rows.some(r=>r.extra&&(r.extra.project||r.extra.tags.length||Object.keys(r.extra.attrs).length));
  const extraHead=extras?','+['项目','标签',...keys.map(name=>field('属性 · '+name))].join(','):'';
  return '\uFEFF日期,收支类型,'+cols.join(',')+',金额（元）,备注'+extraHead+'\r\n'+rows.map(r=>{
    const path=paths.get(r.child||r.parent)??[];
    return [r.spent,path[0]?.income?'收入':'支出',...cols.map((_,i)=>field(path[i]?.name||'')),(r.amount/100).toFixed(2),field(r.note),...(extras?[
      field(r.extra?.project||''),field(r.extra?.tags.join('、')||''),...keys.map(k=>field(Object.hasOwn(r.extra?.attrs||{},k)?r.extra!.attrs[k]:''))
    ]:[])].join(',');
  }).join('\r\n');
}
