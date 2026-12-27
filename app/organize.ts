import {flatten,keyName,pathTo,type Category,type Expense} from './book';
import type {Extra} from './dimensions';
export type Kind='move'|'merge'|'attribute'|'tag'|'project'|'meals';
export type Plan={id:string;kind:Kind;target:string;key:string;value:string};
export type Hint={message:string;plan:Plan};
const synonyms=[
 ['餐饮','饮食','餐饮美食','餐饮消费'],['交通','交通出行','出行'],['学习教育','自我提升','学习提升'],
 ['购物','购物消费'],['日用品','日用百货'],['其他','其它'],['红包','红包礼金'],['兼职','兼职收入'],
 ['午餐','午饭','中饭'],['晚餐','晚饭'],['早餐','早饭','早点'],['出租车','打车'],['服装','衣服'],
 ['通勤','上班通勤'],['外卖','外卖配送'],['堂食','外出堂食'],['居家生活','家居生活'],['工资','工资薪金']
];
const norm=(n:string)=>{const name=keyName(n);return synonyms.find(a=>a.includes(name))?.[0]||name};
const during=['早餐','早午餐','午餐','晚餐'];
const channels=['食堂','餐厅','便利店','校园店','路边摊','外卖','外卖配送','堂食','外出堂食','外带','自制','自己做饭','其它（校园店，路边摊，速食）','工作餐'];
const isFood=(n:string)=>norm(n)==='餐饮';
export const titleOf=(p:Category[])=>p.map(c=>c.name).join(' / ');
export const blankPlan:Plan={id:'',kind:'move',target:'',key:'',value:''};
const matches=(a:string,b:string)=>norm(a)===norm(b);
function mealDetail(n:string){
  if(n==='工作餐')return {kind:'tag' as const,key:'',value:n};
  const method=['外卖','外卖配送','堂食','外出堂食','外带','自制','自己做饭'].includes(n);
  const value=matches(n,'外卖')?'外卖配送':matches(n,'堂食')?'堂食':n==='自己做饭'?'自制':n;
  return {kind:'attribute' as const,key:method?'获取方式':'餐食来源',value};
}
function isMealRow(p:Category[]){
  return p.length===2||p.length===3&&['日常三餐','幸福感饮食',...during].includes(p[1].name)||p.length===4&&p[1].name==='日常三餐'&&during.includes(p[2].name);
}
function needMeals(c:Category){
  return isFood(c.name)&&flatten([c]).some(p=>isMealRow(p)&&(channels.includes(p.at(-1)!.name)||p.length===2&&during.some(n=>matches(n,p[1].name))));
}
export function diagnose(cats:Category[]):Hint[]{
  const alerts:Hint[]=[];
  const paths=flatten(cats);
  const byGroup=new Map<string,Category[]>();
  const sameParent:Record<string,string[]>={'数码配件':['数码产品'],'游戏设备':['游戏'],'酒店住宿':['旅行'],'景点门票':['旅行'],'上装':['服装','衣服'],'下装':['服装','衣服'],'鞋':['鞋包'],'包':['鞋包'],'地铁':['公共交通'],'公交':['公共交通']};
  for(const path of paths){
    const root=path[0],node=path.at(-1)!,n=node.name,par=path.at(-2);
    const goal=(kind:Kind,message:string,target=par?.id||'',key='',value=n)=>{
      alerts.push({message,plan:{...blankPlan,kind,id:node.id,target,key,value}});
    };
    if(!par&&needMeals(root)&&!root.income)goal('meals','把餐次归到日常三餐，来源和取餐方式单独保留。');
    const signature=(root.income?'in':'out')+':'+norm(n);
    const other=byGroup.get(signature);
    const pathMismatch=other&&other.length!==path.length;
    const common=other&&(other[0].id===root.id||(!par&&other.length===1));
    if(other&&common&&(!par||!['其他','其它','用品','配件','课程','材料','工具','会员','保险','维修','报名费','零食','玩具','软件订阅','礼物','生活费','服装','医疗','文具','健康'].includes(n))&&!path.some(x=>other.includes(x)&&x.id===other.at(-1)?.id)){
      const to=other.at(-1)!;
      if(!isFood(root.name)||!during.some(k=>matches(k,n))){
        goal('merge',(to.name!==n?'有含义相近的分类':pathMismatch?'不同层级存在同名分类':'其他路径已有同名分类')+'「'+titleOf(other)+'」。',to.id);
      }
    }else if(!other)byGroup.set(signature,path);
    if(!par||root.income)continue;
    if(isFood(root.name)&&channels.includes(n)){
      if(isMealRow(path))continue;
      const d=mealDetail(n);goal(d.kind,'餐食来源、取餐方式或场景可以单独记录。',par.id,d.key,d.value); continue
    }
    if(['电子书','有声书','纸质书'].includes(n)&&['书籍','图书'].includes(par.name)){
      goal('attribute','书籍内容和载体可以分别筛选。',par.id,'载体');continue
    }
    if(n==='阅读会员'&&par.name==='书籍'){goal('move','阅读会员属于订阅服务，可移到书籍的上一级。',path.at(-3)?.id||'');continue}
    if(['工作餐','上班通勤','家校往返','通勤','约会','纪念日','合租分摊','家用分摊','工作差旅','差旅','职场社交','家庭采购'].includes(n)){
      goal('tag','这表示场景、用途或分摊方式，建议改作标签。',par.id,'',n==='通勤'?'上班通勤':n);continue
    }
    if(['共同旅行','旅行','旅游'].includes(n)){
      goal('project','旅行下的花销可按项目统计，主分类可按实际消费选择。');continue
    }
    if(Object.hasOwn(sameParent,n)){
      const t=par.children.find(c=>sameParent[n].includes(c.name));
      if(t)goal('move','「'+n+'」可以归入同级的「'+t.name+'」。',t.id);
    }
  }
  return alerts;
}
export function guidance(cats:Category[],above:string,id:string|undefined,income:boolean,n:string){
  const name=n.trim();
  if(!name)return '';
  const path=pathTo(cats,above),root=path[0],par=path.at(-1);
  const seen=flatten(cats).find(p=>p.at(-1)!.id!==id&&!!p[0].income===income&&matches(p.at(-1)!.name,name));
  if(seen)return '已有相同或相近的分类「'+titleOf(seen)+'」。请核对是否需要分别统计。';
  if(income)return '';
  const simple={name,icon:0,id:'$new',children:[]};
  const list=structuredClone(cats);
  (pathTo(list,above).at(-1)?.children||list).push(simple);
  if(channels.includes(name)&&root&&(isFood(root.name)||par?.name==='日常三餐')){
    const d=mealDetail(name);
    return d.kind==='tag'?'建议在精细记账中添加「工作餐」标签。':'可在精细记账中把「'+d.value+'」记为「'+d.key+'」，与餐次分别统计。';
  }
  if(par&&isFood(par.name)&&during.some(k=>matches(k,name)))return '建议放到「日常三餐」下，方便统一查看各餐的合计。';
  const hit=diagnose(list).find(h=>h.plan.id===simple.id);
  if(hit)return hit.message;
  if(par&&par.children.some(c=>['上装','下装','数码配件','游戏设备'].includes(c.name))&&['服装','数码产品','游戏'].includes(name))return '已有分类可能适合作为它的下级，创建后可在分类整理中移动。';
  return '';
}
export function snapshot(rows:Expense[]){
  return JSON.stringify([...rows].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(r=>[r.id,r.version,r.created]));
}
type ExtraChange=Pick<Plan,'kind'|'key'|'value'>;
type Transfer={target:string;detail?:ExtraChange;more?:ExtraChange[]};
function check(ok:unknown,message:string):asserts ok{
  if(!ok)throw Error(message)
}
function attach(extra:Extra|undefined,d:Transfer['detail']){
  if(!d)return extra;
  const e:Extra=extra?structuredClone(extra):{attrs:{},tags:[],project:''};
  const v=d.value.trim(),k=d.key.trim();
  check(v&&v.length<=32,'请填写有效的转换值。');
  if(d.kind==='attribute'){
    check(k&&k.length<=16&&!['__proto__','prototype','constructor'].includes(k),'请填写有效的属性名。');
    check(!Object.hasOwn(e.attrs,k)||e.attrs[k]===v,'已有账目的「'+k+'」与新值不同。请先编辑冲突账目或选择其他属性。');
    e.attrs[k]=v;
    check(Object.keys(e.attrs).length<=12,'有账目已达到 12 个属性，请先精简。');
  }else if(d.kind==='tag'){
    check(v.length<=24,'标签最多 24 个字。');
    if(!e.tags.includes(v))e.tags.push(v);
    check(e.tags.length<=12,'有账目已达到 12 个标签，请先精简。');
  }else if(d.kind==='project'){
    check(!e.project||e.project===v,'已有账目归属其他项目，请先单独处理。');e.project=v;
  }
  return e;
}
export function organize(cats:Category[],rows:Expense[],plan:Plan){
  const next=structuredClone(cats);
  const source=pathTo(next,plan.id);
  const node=source.at(-1);
  check(node,'请选择要整理的分类。');
  const income=!!source[0].income,changes=new Map<string,Transfer>(),notes:string[]=[];
  function adopt(c:Category,dest:Category[],d?:Transfer['detail']){
    const same=dest.find(v=>keyName(v.name)===keyName(c.name));
    const kept=same||{...c,children:[]};
    if(!same)dest.push(kept);
    changes.set(c.id,{target:kept.id,detail:d});
    if(same)notes.push('同名子类「'+c.name+'」合并');
    for(const sub of c.children)adopt(sub,kept.children,d);
  }
  function combine(from:Category,to:Category,d?:Transfer['detail']){
    changes.set(from.id,{target:to.id,detail:d});
    for(const sub of from.children)adopt(sub,to.children,d)
  }
  if(plan.kind==='meals'){
    check(!income&&source.length===1&&needMeals(node),'当前餐次分类无需整理。');
    let seq=0;
    function newChild(parent:Category,name:string){
      const c=parent.children.find(x=>x.name===name);
      if(c)return c;
      let id='';
      do{id='meal_'+node!.id.slice(0,40)+'_'+(++seq)}while(pathTo(next,id).length);
      const item={id,name,icon:parent.icon,children:[]};
      parent.children.push(item);return item;
    }
    const meals=newChild(node,'日常三餐');
    for(const n of during){
      const direct=node.children.filter(c=>matches(c.name,n));
      const inner=meals.children.filter(c=>matches(c.name,n));
      const canonical=inner.find(c=>c.name===n)||inner[0]||direct[0]||newChild(meals,n);
      if(!inner.includes(canonical)&&direct.includes(canonical)){
        node.children=node.children.filter(c=>c!==canonical);adopt(canonical,meals.children);
        notes.push(canonical.name+' → 日常三餐 / '+canonical.name);
      }
      const to=meals.children.find(c=>c.id===canonical.id)!;
      for(const c of [...direct,...inner]){
        if(c===canonical)continue;
        node.children=node.children.filter(x=>x!==c);meals.children=meals.children.filter(x=>x!==c);
        combine(c,to);notes.push('合并「'+c.name+'」到日常三餐 / '+to.name);
      }
    }
    // An old venue can itself contain named canteens or meal times. Preserve
    // the whole path as attributes unless the child identifies the actual meal.
    const venues=new Map<string,Transfer>();
    function venue(c:Category,dest:Category,attrs:ExtraChange[]){
      const time=meals.children.find(m=>during.some(k=>matches(k,m.name))&&matches(m.name,c.name));
      const more=[...attrs];
      if(!time){
        if(channels.includes(c.name))more.push(mealDetail(c.name));
        else {
          const first=attrs.some(a=>a.value==='食堂')?'食堂名称':'餐食明细';
          const key=attrs.some(a=>a.key===first)?'餐食明细 '+(attrs.length+1):first;
          more.push({kind:'attribute',key,value:c.name});
        }
      }
      const target=time||dest;
      const info=more.map(d=>(d.key||'标签')+'「'+d.value+'」').join(' · ');
      notes.push(c.name+' → '+target.name+' · '+info);
      venues.set(c.id,{target:target.id,more});
      for(const child of c.children)venue(child,target,more);
    }
    for(const par of [node,meals,...meals.children.filter(c=>during.some(k=>matches(k,c.name))),...node.children.filter(c=>c.name==='幸福感饮食')]){
      for(const c of [...par.children]){
        if(!channels.includes(c.name))continue;
        par.children=par.children.filter(x=>x!==c);
        venue(c,par,[]);
      }
    }
    for(const [old,change] of changes)if(venues.has(change.target))changes.set(old,venues.get(change.target)!);
    for(const [id,change] of venues)changes.set(id,change);
    if(venues.size)notes.push('已转换的分类及其下级将从分类列表移除，原账目的附加信息可在明细中筛选。');
    notes.push('日常三餐下保留早餐、早午餐、午餐和晚餐，缺少的餐次将补齐。');
  }else{
    const dest=pathTo(next,plan.target);
    check(!plan.target||dest.length,'目标分类已变化，请刷新账本。');
    check(!dest.some(c=>c.id===node.id),'目标不能是自己或自己的下级。');
    check(!dest.length||!!dest[0].income===income,'收入和支出不能互相移动。');
    const target=dest.at(-1);
    const parent=source.at(-2);
    const origin=parent?.children||next;
    origin.splice(origin.indexOf(node),1);
    if(plan.kind==='move'){
      check((parent?.id||'')!==plan.target,'请选择不同的上级分类。');
      const to=target?.children||next;
      check(!to.some(c=>(!!target||!!c.income===income)&&keyName(c.name)===keyName(node.name)),'目标位置已有同名分类，请改用合并。');
      node.income=target?false:income;
      const holder:Category[]=[];
      adopt(node,holder);to.push(holder[0]);
      notes.push('移动到「'+[...dest,node].map(c=>c.name).join(' / ')+'」，下级分类一同移动。');
    }else{
      check(target,'请选择账目归属。');
      const d=plan.kind==='merge'?undefined:plan;
      attach(undefined,d);
      combine(node,target,d);
      notes.unshift('原「'+node.name+'」移除，直属账目归入「'+titleOf(dest)+'」。');
      if(node.children.length)notes.push('下级分类一并转入目标，重名项合并。');
      if(d)notes.push('为原分类及下级的每一笔添加'+(plan.kind==='tag'?'标签':plan.kind==='project'?'项目':plan.key)+'「'+plan.value+'」。');
    }
  }
  const found=new Map(flatten(next).map(p=>[p.at(-1)!.id,p]));
  const affected=rows.filter(r=>changes.has(r.child||r.parent));
  const patched=affected.map(r=>{
    const change=changes.get(r.child||r.parent)!;
    const p=found.get(change.target);
    check(p&&!!p[0].income===income,'无法安全识别目标分类。');
    let extra=attach(r.extra,change.detail);
    for(const d of change.more||[])extra=attach(extra,d);
    return {...r,parent:p[0].id,child:p.length>1?p.at(-1)!.id:'',extra,version:r.version+1};
  });
  return {cats:next,patched,affected,notes:[...new Set(notes)],ids:[...changes.keys()]};
}

