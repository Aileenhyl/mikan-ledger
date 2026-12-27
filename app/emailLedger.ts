import type {SupabaseClient} from '@supabase/supabase-js';
import {empty,type Ledger} from './book';
import {readBackup} from './transfer';

function validate(ledger:unknown):Ledger{
  return readBackup({format:'mikan-ledger',version:1,ledger});
}

function rpcError(error:{message:string;code:string},writing:boolean){
  const msg=error.message;
  if(msg==='MIKAN_CONFLICT')return Error('另一台设备已更新账本，本次修改未保存。请关闭窗口并刷新后重试。');
  if(msg==='MIKAN_ACCOUNT_CHANGED'||msg==='MIKAN_LOGIN_REQUIRED'||['42501','PGRST301','PGRST303'].includes(error.code))
    return Error('登录状态已变更，请退出后重新登录。');
  if(msg==='MIKAN_INVALID_LEDGER')return Error('账本数据不完整，未能保存。请刷新后重试。');
  if(msg==='MIKAN_TOO_LARGE')return Error('账本已超出云端容量，请先导出并精简账目。');
  if(error.code==='PGRST202')return Error('云端账本服务尚未配置，请联系管理员。');
  return Error(writing?'保存结果尚未确认，请刷新核对后再操作。':'无法读取云端账本，请检查网络后刷新。');
}

type CloudRead={version:number;ledger:Ledger}|{version:number;unchanged:true};

export async function readCloud(client:SupabaseClient,userId:string,knownVersion?:number):Promise<CloudRead>{
  const params=knownVersion===undefined?{expected_user:userId}:{expected_user:userId,known_version:knownVersion};
  const {data,error}=await client.rpc('mikan_read',params);
  if(error)throw rpcError(error,false);
  try{
    if(!Number.isSafeInteger(data?.version)||data.version<0||data.version<(knownVersion??0))throw Error();
    if('unchanged' in data){
      if(data.unchanged!==true||data.version!==knownVersion||'ledger' in data)throw Error();
      return {version:data.version,unchanged:true};
    }
    if(data.version===0){
      if(data.ledger!==null)throw Error();
      return knownVersion===0?{version:0,unchanged:true}:{version:0,ledger:structuredClone(empty)};
    }
    return {version:data.version,ledger:validate(data.ledger)};
  }catch{throw Error('云端账本数据异常。已暂停写入，请刷新核对。')}
}

export async function saveCloud(client:SupabaseClient,userId:string,version:number,ledger:Ledger):Promise<number>{
  if(!Number.isSafeInteger(version)||version<0)throw Error('账本尚未加载，请刷新后再试。');
  let checked:Ledger;
  try{checked=validate(ledger)}catch{
    throw Error('账本格式或大小超出限制。请检查数据，最多支持 10,000 笔、5 MiB。');
  }
  const {data,error}=await client.rpc('mikan_write',{
    expected_user:userId,expected_version:version,next_ledger:checked
  });
  if(error)throw rpcError(error,true);
  if(data?.version!==version+1)throw Error('云端未确认保存结果，请刷新核对。');
  return data.version;
}
