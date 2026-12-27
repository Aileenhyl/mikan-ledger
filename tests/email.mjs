import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createClient} from '@supabase/supabase-js';

const source=new URL('../app/',import.meta.url).href;
registerHooks({resolve(specifier,context,next){
  if(context.parentURL?.startsWith(source)&&specifier.startsWith('.')&&!/\.\w+$/.test(specifier))specifier+='.ts';
  return next(specifier,context);
}});
const {runEmailTask}=await import('../app/emailAuth.ts');
const {readCloud,saveCloud}=await import('../app/emailLedger.ts');
const {empty}=await import('../app/book.ts');

const id='10000000-0000-4000-8000-000000000001';
const email='alice@example.invalid';
const password=' test passphrase! ';
const code='012345';
const user={id,email,app_metadata:{provider:'email'},identities:[{provider:'email',user_id:id}]};
const session={
  access_token:'test-access',refresh_token:'test-refresh',token_type:'bearer',expires_in:3600,
  user:{...user,email_confirmed_at:'2026-12-01T00:00:00Z'}
};
const ledger={
  revision:3,cats:[{id:'food',name:'餐饮',icon:1,income:false,children:[]}],
  rows:[{id:'lunch',parent:'food',child:'',note:'午餐',amount:1750,spent:'2026-12-28',created:123456,version:1,
    extra:{attrs:{'就餐方式':'食堂'},tags:['工作日'],project:''}}],
  months:{'2026-12':{budget:30000,note:'预算'}}
};

// The SDK handles serialization, session storage and RPCs. Only its HTTP transport is replaced.
function fixture(t,...responses){
  const calls=[];
  async function fetch(input,init){
    const request=new Request(input,init);
    const url=new URL(request.url);
    const raw=await request.text();
    const [,body,status=200]=responses[calls.length]??['',{},400];
    calls.push({method:request.method,path:url.pathname,query:url.searchParams,
      token:request.headers.get('authorization'),body:raw?JSON.parse(raw):null});
    return Response.json(body,{status,headers:{'x-supabase-api-version':'2024-01-01'}});
  }
  const client=createClient('https://mikan-tests.invalid','sb_publishable_test',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch}
  });
  t.after(()=>assert.deepEqual(calls.map(c=>[c.method,c.path]),responses.map(([path])=>['POST',path])));
  const current=async()=>(await client.auth.getSession()).data.session;
  return {client,calls,current};
}

test('Email registration waits for confirmation and supports resending the signup code',async t=>{
  const {client,calls,current}=fixture(t,['/auth/v1/signup',user],['/auth/v1/resend',{}],['/auth/v1/verify',session]);
  assert.equal(await runEmailTask(client,'register',email,password),null);
  assert.equal(await current(),null);
  assert.equal(calls[0].body.email,email);
  assert.equal(calls[0].body.password,password);
  assert.equal(await runEmailTask(client,'resend',email,''),null);
  assert.equal(calls[1].body.email,email);
  assert.equal(calls[1].body.type,'signup');
  assert.equal(await current(),null);
  assert.deepEqual(await runEmailTask(client,'confirm',email,code),{id,email});
  assert.equal(calls[2].body.email,email);
  assert.equal(calls[2].body.token,code);
  assert.ok(['signup','email'].includes(calls[2].body.type));
  assert.equal((await current()).user.id,id);
});

test('Registration rejects an unexpected auto-confirmed session and clears it',async t=>{
  const {client,current,calls}=fixture(t,['/auth/v1/signup',session],['/auth/v1/logout',{}]);
  await assert.rejects(runEmailTask(client,'register',email,password),/邮箱验证/);
  assert.equal(calls[1].query.get('scope'),'local');
  assert.equal(await current(),null);
});

test('Password login preserves spaces in the password and establishes a session',async t=>{
  const {client,calls,current}=fixture(t,['/auth/v1/token',session]);
  assert.deepEqual(await runEmailTask(client,'password','  '+email.toUpperCase()+' ',password),{id,email});
  assert.equal(calls[0].query.get('grant_type'),'password');
  assert.equal(calls[0].body.email,email);
  assert.equal(calls[0].body.password,password);
  assert.equal((await current()).user.id,id);
});

test('Email OTP never creates a new user and keeps leading zeroes when verifying',async t=>{
  const {client,calls,current}=fixture(t,['/auth/v1/otp',{}],['/auth/v1/verify',session]);
  assert.equal(await runEmailTask(client,'send',email,''),null);
  assert.equal(calls[0].body.email,email);
  assert.equal(calls[0].body.create_user,false);
  assert.equal(await current(),null);
  assert.deepEqual(await runEmailTask(client,'verify',email,code),{id,email});
  assert.equal(calls[1].body.email,email);
  assert.equal(calls[1].body.type,'email');
  assert.equal(calls[1].body.token,code);
  assert.equal((await current()).user.id,id);
});

test('Auth failures do not report success or leave a session',async t=>{
  const {client,current}=fixture(t,
    ['/auth/v1/token',{code:'invalid_credentials',message:'Invalid login credentials'},400],
    ['/auth/v1/otp',{code:'over_email_send_rate_limit',message:'Email rate limit exceeded'},429],
    ['/auth/v1/verify',{code:'otp_expired',message:'Token has expired or is invalid'},403]);
  await assert.rejects(runEmailTask(client,'password',email,password),/密码/);
  await assert.rejects(runEmailTask(client,'send',email,''),/频繁/);
  await assert.rejects(runEmailTask(client,'verify',email,code),/过期/);
  assert.equal(await current(),null);
});

test('Unverified users and sessions for a different email are signed out locally',async t=>{
  for(const profile of [user,{...session.user,email:'another@example.invalid'}]){
    const {client,current}=fixture(t,['/auth/v1/token',{...session,user:profile}],['/auth/v1/logout',{}]);
    await assert.rejects(runEmailTask(client,'password',email,password),/验证/);
    assert.equal(await current(),null);
  }
});

const read='/rest/v1/rpc/mikan_read';
const write='/rest/v1/rpc/mikan_write';
test('First access initializes an empty ledger and uses the signed-in account for every RPC',async t=>{
  const {client,calls}=fixture(t,['/auth/v1/token',session],
    [read,{version:0,ledger:null}],[write,{version:1}],[read,{version:1,ledger}]);
  await runEmailTask(client,'password',email,password);
  const initial=await readCloud(client,id);
  assert.deepEqual(initial,{version:0,ledger:empty});
  assert.notEqual(initial.ledger.cats,empty.cats);
  assert.equal(await saveCloud(client,id,0,ledger),1);
  assert.deepEqual(await readCloud(client,id),{version:1,ledger});
  assert.deepEqual(calls[1].body,{expected_user:id});
  assert.deepEqual(calls[2].body,{expected_user:id,expected_version:0,next_ledger:ledger});
  assert.deepEqual(calls[3].body,{expected_user:id});
  for(const call of calls.slice(1))assert.equal(call.token,'Bearer '+session.access_token);
});

test('Polls use the database version and skip unchanged ledgers, including a new account',async t=>{
  const {client,calls}=fixture(t,['/auth/v1/token',session],
    [read,{version:0,ledger:null}],[read,{version:10,ledger}],
    [read,{version:10,unchanged:true}],[read,{version:10,ledger}]);
  await runEmailTask(client,'password',email,password);
  assert.deepEqual(await readCloud(client,id,0),{version:0,unchanged:true});
  const changed=await readCloud(client,id,0);
  assert.deepEqual(changed,{version:10,ledger});
  assert.deepEqual(await readCloud(client,id,changed.version),{version:10,unchanged:true});
  assert.deepEqual(await readCloud(client,id),changed);
  assert.deepEqual(calls.slice(1).map(c=>c.body),[
    {expected_user:id,known_version:0},{expected_user:id,known_version:0},
    {expected_user:id,known_version:10},{expected_user:id}
  ]);
});

test('Invalid unchanged replies and older snapshots never reset a displayed book',async t=>{
  const {client}=fixture(t,['/auth/v1/token',session],
    [read,{version:2,unchanged:true}],[read,{version:3,unchanged:true}],
    [read,{version:2,unchanged:true,ledger}],[read,{version:1,ledger}],[read,{version:0,ledger:null}]);
  await runEmailTask(client,'password',email,password);
  await assert.rejects(readCloud(client,id),/数据异常/);
  for(let i=0;i<4;i++)await assert.rejects(readCloud(client,id,2),/数据异常/);
});

test('Cloud conflicts reject stale writes without retrying or overwriting the newer ledger',async t=>{
  const {client,calls}=fixture(t,['/auth/v1/token',session],[write,{code:'P0001',message:'MIKAN_CONFLICT'},400]);
  await runEmailTask(client,'password',email,password);
  await assert.rejects(saveCloud(client,id,7,ledger),/另一台设备/);
  assert.deepEqual(calls[1].body,{expected_user:id,expected_version:7,next_ledger:ledger});
});

test('An account change during a read must not be treated as an empty ledger',async t=>{
  const {client}=fixture(t,['/auth/v1/token',session],[read,{code:'42501',message:'MIKAN_ACCOUNT_CHANGED'},403]);
  await runEmailTask(client,'password',email,password);
  await assert.rejects(readCloud(client,id),/重新登录/);
});

test('Malformed remote data never resets a ledger and an unexpected write version is not acknowledged',async t=>{
  const invalid={...ledger,cats:[]};
  const {client}=fixture(t,['/auth/v1/token',session],[read,{version:2,ledger:null}],
    [read,{version:2,ledger:invalid}],[write,{version:4}]);
  await runEmailTask(client,'password',email,password);
  await assert.rejects(readCloud(client,id),/数据异常/);
  await assert.rejects(readCloud(client,id),/数据异常/);
  await assert.rejects(saveCloud(client,id,2,invalid),/格式/);
  await assert.rejects(saveCloud(client,id,2,ledger),/未确认/);
});

const {sessionOptions,linkReturn,openMailLink}=await import('../app/emailSession.ts');
function area(){
  const values=new Map();
  return {values,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
}
const testURL='https://mikan-tests.invalid',destination='https://test.invalid/mikan-ledger/';
function mailClient(tab,shared,transport){
  const {storage,storageKey,clearSession}=sessionOptions(testURL,tab,shared);
  const client=createClient(testURL,'sb_publishable_unit_test',{
    auth:{persistSession:true,flowType:'pkce',detectSessionInUrl:false,autoRefreshToken:false,storage,storageKey},
    global:{fetch:transport}
  });
  return {client,clearSession};
}
for(const task of ['register','send']){
  test('A '+task+' link opens in a new tab of the initiating browser and reload keeps the session',async()=>{
    const first=area(),second=area(),shared=area(),calls=[];
    const fetch=async(input,init)=>{
      const req=new Request(input,init),path=new URL(req.url),body=await req.json();
      calls.push({path,body});
      if(path.pathname==='/auth/v1/token')return Response.json(session);
      return Response.json(task==='register'?user:{});
    };
    const sender=mailClient(first,shared,fetch);
    assert.equal(await runEmailTask(sender.client,task,email,password,destination),null);
    assert.equal(calls[0].path.searchParams.get('redirect_to'),destination);
    assert.equal(calls[0].body.code_challenge_method,'s256');
    assert.ok(calls[0].body.code_challenge);
    if(task==='send')assert.equal(calls[0].body.create_user,false);
    const recipient=mailClient(second,shared,fetch);
    const ret=linkReturn(destination+'?code=fixture-code');
    assert.equal(ret.path,'/mikan-ledger/');
    assert.deepEqual(await openMailLink(recipient.client,ret.code),{id,email});
    assert.equal(calls[1].path.searchParams.get('grant_type'),'pkce');
    assert.equal(calls[1].body.auth_code,'fixture-code');
    assert.ok(calls[1].body.code_verifier);
    for(const value of shared.values.values())for(const secret of [password,session.access_token,session.refresh_token])assert.ok(!value.includes(secret));
    assert.equal((await sender.client.auth.getSession()).data.session,null);
    const restored=mailClient(second,shared,fetch);
    assert.equal((await restored.client.auth.getSession()).data.session.user.id,id);
    restored.clearSession();
    assert.equal((await mailClient(second,shared,fetch).client.auth.getSession()).data.session,null);
    await assert.rejects(openMailLink(mailClient(area(),shared,fetch).client,ret.code),/已失效/);
    assert.equal(calls.length,2);
  });
}
test('Email login rejects missing request context or URL errors and does not import URL tokens',async()=>{
  assert.equal(linkReturn(destination+'#login'),null);
  for(const query of ['#error=access_denied','?error=denied','#access_token=untrusted'])assert.equal(linkReturn(destination+query).code,null);
  const {client}=mailClient(area(),area(),async()=>{throw Error('unexpected transport')});
  await assert.rejects(openMailLink(client,'unmatched'),/浏览器不匹配/);
  await assert.rejects(openMailLink(client,null),/失效/);
  assert.equal((await client.auth.getSession()).data.session,null);
});
