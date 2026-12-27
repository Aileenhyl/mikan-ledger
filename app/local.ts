import { z } from 'zod';
import { categoryOf, empty, keyName, mergeCats, pathTo, predicate, scopeFor, sortRows, validDate, type Expense, type Ledger } from './book';
import { organize, snapshot } from './organize';
import type { Seed } from './templates';
import type { Action } from './forms';

type Change = Awaited<ReturnType<Action>>;
const key=z.string().regex(/^[A-Za-z0-9_-]{1,60}$/);
const ii=z.number().int().nonnegative().safe();
const parent=key, child=z.union([key,z.literal('')]);
const seed:z.ZodType<Seed>=z.lazy(()=>z.object({
  name:z.string().trim().min(1).max(32),icon:z.number().int().min(0).max(23),income:z.boolean().optional(),children:z.array(seed)
}));
const attributeName=z.string().min(1).max(16).refine(k=>k===k.trim()&&!['constructor','prototype','__proto__'].includes(k));
const extra=z.object({
  attrs:z.record(attributeName,z.string().trim().min(1).max(32)).refine(a=>Object.keys(a).length<=12),
  tags:z.array(z.string().trim().min(1).max(24)).max(12).transform(tags=>[...new Set(tags)]),
  project:z.string().trim().max(32)
});
const plan=z.object({id:key,target:z.union([key,z.literal('')]),kind:z.enum(['meals','move','merge','tag','attribute','project']),key:z.string().max(16),value:z.string().max(32)});
const command=z.discriminatedUnion('action',[
  z.object({action:z.literal('organize'),plan,snapshot:z.string(),revision:ii}),
  z.object({action:z.literal('customize'),seeds:z.array(seed),replace:z.boolean(),revision:ii}),
  z.object({action:z.literal('month'),month:z.string().regex(/^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/),budget:z.number().int().nonnegative().max(9999999999).nullable(),note:z.string().trim().max(1200),revision:ii}),
  z.object({action:z.literal('category'),income:z.boolean().optional(),id:key,above:z.union([key,z.literal('')]),name:z.string().trim().min(1).max(32),icon:z.number().int().min(0).max(23),revision:ii,edit:z.boolean()}),
  z.object({action:z.literal('remove-category'),id:key,above:z.union([key,z.literal('')]),revision:ii}),
  z.object({action:z.literal('spend'),extra:extra.optional(),id:key,parent,child,spent:z.string().refine(validDate),amount:z.number().int().min(1).max(9999999999),note:z.string().trim().max(200),version:ii,revision:ii}),
  z.object({action:z.literal('remove-expense'),id:key,version:ii.positive()}),
]);

function verify(ok:unknown,message='账本已更新，请刷新后重试。'):asserts ok {
  if(!ok)throw new Error(message);
}

// Run every check against the latest committed snapshot without mutating the caller's data.
export function applyCommand(book:Ledger,input:object,now=Date.now(),createId?:()=>string):{ledger:Ledger;change:Change}{
  const parsed=command.safeParse(input);
  verify(parsed.success,'请检查分类名称、日期和金额。');
  const cmd=parsed.data;
  let {cats,rows,months,revision}=book;
  if(cmd.action==='remove-expense'){
    verify(rows.some(r=>r.id===cmd.id&&r.version===cmd.version));
    return {ledger:{...book,rows:rows.filter(r=>r.id!==cmd.id)},change:{deleted:cmd.id}};
  }
  verify(revision===cmd.revision);
  if(cmd.action==='spend'){
    const {id,parent,child,amount,spent,note,version}=cmd;
    const old=rows.find(r=>r.id===id);
    verify((old?.version??0)===version);
    const root=categoryOf(cats,parent);
    verify(root&&(!child||pathTo(root.children,child).length),'请选择有效的分类。');
    const record:Expense={id,parent,child,amount,spent,note,created:old?.created??now,version:version+1,extra:cmd.extra??old?.extra};
    rows=sortRows([record,...rows.filter(r=>r.id!==id)]);
    return {ledger:{...book,rows},change:{record}};
  }

  let patched:Expense[]|undefined;
  if(cmd.action==='organize'){
    const result=organize(cats,rows,cmd.plan);
    verify(snapshot(result.affected)===cmd.snapshot);
    cats=result.cats;
    patched=result.patched;
    const replacements=new Map(patched.map(r=>[r.id,r]));
    rows=rows.map(r=>replacements.get(r.id)??r);
  }else if(cmd.action==='customize'){
    verify(!cmd.replace||!rows.length,'已有账目，请刷新后选择合并分类。');
    cats=mergeCats(cmd.replace?[]:cats,cmd.seeds,createId);
  }else if(cmd.action==='month'){
    months={...months};
    if(cmd.budget===null&&!cmd.note)delete months[cmd.month];
    else months[cmd.month]={budget:cmd.budget,note:cmd.note};
  }else{
    cats=structuredClone(cats);
    const {id,above}=cmd;
    const path=pathTo(cats,above);
    const parent=path.at(-1);
    verify(!above||parent);
    const siblings=parent?.children??cats;
    const idx=siblings.findIndex(c=>c.id===id);
    if(cmd.action==='remove-category'){
      verify(idx>=0);
      const contains=predicate(cats,scopeFor([...path,siblings[idx]]));
      verify(!rows.some(contains),'此分类或下级有账目，暂时不能删除。');
      siblings.splice(idx,1);
    }else{
      verify(cmd.edit?idx>=0:!pathTo(cats,id).length);
      const income=!parent&&(cmd.edit?!!siblings[idx].income:!!cmd.income);
      verify(!siblings.some(c=>c.id!==id&&!!c.income===income&&keyName(c.name)===keyName(cmd.name)),
        '同一层级已有这个名称，请换个名字。');
      if(cmd.edit){
        siblings[idx].name=cmd.name;
        if(!parent)siblings[idx].icon=cmd.icon;
      }else siblings.push({id,name:cmd.name,icon:parent?.icon??cmd.icon,income,children:[]});
    }
  }
  revision++;
  return {ledger:{cats,rows,months,revision},change:{cats,months,revision,patched}};
}

const storageMessage='无法访问本机账本，请检查浏览器是否允许保存网站数据以及剩余空间。';
function openBook():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const directory=new URL('.',location.href).pathname;
    const open=indexedDB.open('mikan-v2:'+directory,1);
    open.onupgradeneeded=()=>open.result.createObjectStore('ledger');
    open.onerror=()=>reject(new Error(storageMessage));
    open.onsuccess=()=>resolve(open.result);
  });
}

export function request():Promise<Ledger>;
export function request(cmd:object):Promise<Change>;
export async function request(cmd?:object):Promise<Change|Ledger>{
  const db=await openBook().catch(()=>{throw new Error(storageMessage)});
  try{
    // A single transaction serializes changes across tabs. Wait for commit before reporting success.
    return await new Promise<Change|Ledger>((resolve,reject)=>{
      const tx=db.transaction('ledger',cmd?'readwrite':'readonly');
      const store=tx.objectStore('ledger');
      const read=store.get('current');
      let result:Ledger|Change;
      let failure:unknown;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(failure??new Error(storageMessage));
      read.onsuccess=()=>{
        try{
          const current:Ledger=read.result===undefined?structuredClone(empty):read.result;
          if(!cmd){result=current;return}
          const {ledger,change}=applyCommand(current,cmd);
          result=change;
          store.put(ledger,'current');
        }catch(error){
          failure=error;
          tx.abort();
        }
      };
    });
  }finally{db.close()}
}
