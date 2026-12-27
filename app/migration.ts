import type {Ledger} from './book';

export function migrationFile({cats,months,revision,rows}:Ledger):Blob{
  if(rows.length>10000)throw new Error('超过 10,000 笔收支，暂不支持迁移。你仍可导出 CSV 留存明细。');
  const body=JSON.stringify({format:'mikan-ledger',version:1,ledger:{cats,months,revision,rows}});
  const file=new Blob([body],{type:'application/json;charset=utf-8'});
  if(file.size>5*1024*1024)throw new Error('文件超过 5 MiB，暂不支持迁移。你仍可导出 CSV 留存明细。');
  return file;
}
