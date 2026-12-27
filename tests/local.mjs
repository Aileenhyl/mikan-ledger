import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const source=new URL('../app/',import.meta.url).href;
registerHooks({resolve(specifier,context,next){
  if (context.parentURL?.startsWith(source)&&specifier.startsWith('.')&&!/\.\w+$/.test(specifier))specifier+='.ts';
  return next(specifier,context);
}});
const {applyCommand}=await import('../app/local.ts');
const {snapshot}=await import('../app/organize.ts');
const {splitTotals}=await import('../app/book.ts');
function category(id, name, above='', income=false) {
  return {action:'category',id,name,above,income,icon:0,edit:false};
}
function fixture(){
  let book={cats:[],rows:[],months:{},revision:0};
  function act(command) {
    const result=applyCommand(book,{revision:book.revision,...command});
    book=result.ledger;
    return result.change;
  }
  act(category('food','饮食'));
  act(category('meal','日常三餐','food'));
  act(category('noon','午餐','meal'));
  act(category('pay','兼职收入','',true));
  return {act,read:()=>book};
}
const lunch={action:'spend',id:'lunch',parent:'food',child:'noon',spent:'2026-11-12',amount:1670,note:'',version:0,
  extra:{attrs:{'获取方式':'外卖配送'},tags:['工作餐'],project:''}};
test('Saved income and expense totals and immutable snapshots',()=>{
  const {act,read}=fixture();
  const before=read();
  act(lunch);
  act({...lunch,id:'wages',parent:'pay',child:'',amount:4000,extra:undefined});
  assert.equal(before.rows.length,0);
  assert.equal(splitTotals(read().cats,read().rows).net,2330);
  assert.throws(()=>act(lunch));
  assert.throws(()=>act({...lunch,version:1,spent:'2026-02-29'}));
  assert.throws(()=>act({...lunch,version:1,amount:0}));
  const {record}=act({...lunch,amount:1750,version:1,extra:undefined});
  assert.deepEqual(record.extra,lunch.extra);
  assert.throws(()=>act({action:'remove-expense',id:'lunch',version:1}));
  act({action:'remove-expense',id:'lunch',version:2});
  assert.equal(read().rows.length,1);
});
test('Category limits, templates and budgets respect existing entries',()=>{
  const {act,read}=fixture();
  assert.throws(()=>act(category('repeat','午餐','meal')));
  assert.throws(()=>act({...category('other','其他'),revision:0}));
  const remove={action:'remove-category',above:'food',id:'meal'};
  const replace={action:'customize',seeds:[],replace:true};
  act(lunch);
  assert.throws(()=>act(remove));
  assert.throws(()=>act(replace));
  const month={action:'month',month:'2026-11',budget:30000,note:'预算'};
  act(month);
  assert.equal(read().months[month.month].budget,30000);
  act({...month,budget:null,note:''});
  assert.deepEqual(read().months,{});
  act({action:'remove-expense',id:lunch.id,version:1});
  act(remove);
  assert.equal(read().cats[0].children.length,0);
  act(replace);
  assert.deepEqual(read().cats,[]);
});
test('Reorganization guards stale previews and retains transaction data',()=>{
  const {act,read}=fixture();
  act(category('new','餐食'));
  act(lunch);
  const plan={kind:'move',id:'meal',target:'new',key:'',value:''};
  const change={action:'organize',plan,snapshot:snapshot(read().rows)};
  act({...lunch,version:1,amount:2000});
  assert.throws(()=>act(change));
  act({...change,snapshot:snapshot(read().rows)});
  const [row]=read().rows;
  assert.equal(row.parent,'new');
  assert.equal(row.amount,2000);
  assert.deepEqual(row.extra,lunch.extra);
});
