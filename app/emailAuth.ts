import type {Session, SupabaseClient} from '@supabase/supabase-js';
import type {EmailTask} from './EmailForm';

export type Account = {id:string; email:string};
export function verifiedUser(session:Session|null):Account|null {
  const user=session?.user;
  return user?.id && user.email && user.email_confirmed_at && !user.is_anonymous
    ? {id:user.id,email:user.email} : null;
}

function explain(code:string|undefined,task:EmailTask,status?:number) {
  if(status===429 || code?.includes('rate_limit'))return '操作过于频繁，请稍后再试。';
  if(code==='email_address_not_authorized'||code==='email_address_not_allowed')return '测试期间仅项目成员邮箱可收信。其他用户可使用下方的 ChatGPT 登录。';
  if(code==='weak_password')return '密码强度不足，请换用更长、难猜的密码。';
  if(code==='email_address_invalid')return '请检查邮箱地址，或换一个邮箱重试。';
  if(code==='email_not_confirmed')return '邮箱尚未验证，请先完成邮箱验证。';
  if(code==='signup_disabled'||code==='email_provider_disabled')return '邮箱服务暂时没有开放，请稍后再试。';
  if(code==='unexpected_failure'||status===0||status&&status>=500)return '暂时无法连接邮箱服务，请稍后重试。';
  if(task==='verify'||task==='confirm')return '验证码有误或已过期，请核对最新邮件或重新发送。';
  if(task==='password')return '邮箱或密码有误，请重新输入或改用邮件登录。';
  if(task==='send')return '无法发送登录邮件。请确认使用的是已注册的项目成员邮箱。';
  return '无法发送确认邮件。请使用项目成员邮箱，已有账号请直接登录。';
}

// Only the official client exchanges credentials for sessions. Never store form values.
export async function runEmailTask(client:SupabaseClient,task:EmailTask,email:string,value:string,redirect?:string):Promise<Account|null>{
  const auth=client.auth;
  const options=redirect?{emailRedirectTo:redirect}:{};
  const address=email.trim().toLowerCase();
  if(task==='send'||task==='resend'){
    const {error}=task==='send'
      ? await auth.signInWithOtp({email:address,options:{...options,shouldCreateUser:false}})
      : await auth.resend({type:'signup',email:address});
    if(error)throw Error(explain(error.code,task,error.status));
    return null;
  }
  const {data,error}=task==='register'
    ? await auth.signUp({email:address,password:value,options})
    : task==='password'
      ? await auth.signInWithPassword({email:address,password:value})
      : await auth.verifyOtp({type:'email',email:address,token:value});
  if(error)throw Error(explain(error.code,task,error.status));
  if(task==='register'){
    if(!data.session)return null;
    // Fail closed on incorrectly configured projects which auto-confirm new accounts.
    await auth.signOut({scope:'local'});
    throw Error('注册服务缺少邮箱验证设置，请联系管理员。');
  }
  const profile=verifiedUser(data.session);
  if(!profile||profile.email.toLowerCase()!==address){
    if(data.session)await auth.signOut({scope:'local'});
    throw Error('邮箱验证未完成，请重新登录。');
  }
  return profile;
}
