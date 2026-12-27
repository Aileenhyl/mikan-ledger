import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {migrationFile} from '../app/migration.ts';

const sample={
  cats:[{id:'root',name:'饮食',icon:0,children:[{id:'sub',name:'午餐',icon:0,children:[]}]}],
  months:{'2026-12':{budget:99000,note:'月度总结'}},revision:3,
  rows:[{amount:1580,id:'x',parent:'root',child:'sub',spent:'2026-12-28',note:'饭',created:42,version:1,
         extra:{attrs:{获取方式:'外卖配送'},tags:['工作餐'],project:'值班'}}]
};
test('Migration includes the full ledger and omits unrelated state',async()=>{
  const input={...structuredClone(sample),unrelated:'omit'};
  const text=await migrationFile(input).text();
  assert.deepEqual(JSON.parse(text),{format:'mikan-ledger',version:1,ledger:sample});
  assert.deepEqual(input,{...sample,unrelated:'omit'});
});
test('Migration respects row and UTF-8 byte limits without truncation',()=>{
  const rows=Array(10000).fill(sample.rows[0]);
  assert.doesNotThrow(()=>migrationFile({...sample,rows}));
  assert.throws(()=>migrationFile({...sample,rows:[...rows,sample.rows[0]]}),/10,000/);
  assert.throws(()=>migrationFile({...sample,rows:rows.map(r=>({...r,note:'饭'.repeat(180)}))}),/5 MiB/);
});
