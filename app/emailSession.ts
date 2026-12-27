import type {SupabaseClient} from '@supabase/supabase-js';
import {verifiedUser,type Account} from './emailAuth';

type StorageArea=Pick<Storage,'getItem'|'setItem'|'removeItem'>;

// An email may open in another tab. Only short-lived PKCE request state crosses
// tabs. Never persist a password, an OTP or a long-lived session in localStorage.
export function sessionOptions(project:string,tab:StorageArea|undefined,shared:StorageArea|undefined) {
  const base='mikan-v3-'+new URL(project).hostname.split('.')[0];
  // A distinct SDK channel prevents token broadcasts to other tabs. The adapter
  // separately scopes the actual session to sessionStorage, across reloads.
  const storageKey=base+'-'+crypto.randomUUID();
  const fallback=new Map<string,string>();
  const dest=(key:string)=>{
    const name=base+key.slice(storageKey.length);
    const proof=name.endsWith('-code-verifier');
    return {name,area:proof?shared:tab,proof};
  };
  const storage={
    getItem(key:string){
      const {name,area,proof}=dest(key);
      try{
        if(!area)return fallback.get(name)??null;
        const val=area.getItem(name);
        if(!proof||val===null)return val;
        const record=JSON.parse(val);
        if(record.expires>Date.now()&&typeof record.value==='string')return record.value as string;
        area.removeItem(name);
        return null;
      }catch{return fallback.get(name)??null}
    },
    setItem(key:string,value:string){
      const {name,area,proof}=dest(key);
      try{
        if(area){
          area.setItem(name,proof?JSON.stringify({expires:Date.now()+15*60*1000,value}):value);
          fallback.delete(name);return;
        }
      }catch{}
      fallback.set(name,value);
    },
    removeItem(key:string){
      const {name,area}=dest(key);
      fallback.delete(name);
      try{area?.removeItem(name)}catch{}
    }
  };
  const clearSession=()=>{
    storage.removeItem(storageKey);
    storage.removeItem(storageKey+'-user');
  };
  return {storage,storageKey,clearSession};
}
export function getArea(kind:'localStorage'|'sessionStorage'){
  try{return window[kind]}catch{return undefined}
}
export function linkReturn(href:string){
  const url=new URL(href), hash=new URLSearchParams(url.hash.slice(1));
  const code=url.searchParams.get('code');
  const failed=hash.has('error')||url.searchParams.has('error')||hash.has('access_token')||hash.has('refresh_token');
  if(!code&&!failed)return null;
  return {code:failed?null:code,path:url.pathname};
}
export async function openMailLink(client:SupabaseClient,code:string|null):Promise<Account>{
  const message='邮件链接已失效或浏览器不匹配。若已确认邮箱，请用密码登录。也可以在申请链接的浏览器中打开最新邮件。';
  if(!code)throw Error(message);
  const {data,error}=await client.auth.exchangeCodeForSession(code);
  const user=verifiedUser(data.session);
  if(error||!user){
    if(data.session)await client.auth.signOut({scope:'local'});
    throw Error(message);
  }
  return user;
}
