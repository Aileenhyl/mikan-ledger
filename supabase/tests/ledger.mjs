// node --test supabase/tests/*.mjs
// All fixtures and role changes are restricted to an in-memory PostgreSQL.
import {test, before, after} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {PGlite} = createRequire(import.meta.url)('@electric-sql/pglite');
const db=new PGlite();
const ids=Array.from({length:6},(_,i)=>'10000000-0000-4000-8000-00000000000'+(i+1));
const [alice,bob,fresh,visitor,removed,banned]=ids;
const empty={version:0,ledger:null};
const book={
  revision:0,
  cats:[{id:'food',name:'饮食',icon:0,children:[{id:'lunch',name:'午餐',icon:1,children:[]}]}],
  months:{'2026-12':{budget:30000,note:'测试'}},
  rows:[{id:'tx-a',parent:'food',child:'lunch',amount:1234,spent:'2026-12-28',note:'测试餐',created:12345,version:1,
    extra:{attrs:{'餐食来源':'食堂'},tags:['日常'],project:''}}]
};

before(async()=>{
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    grant usage on schema auth to authenticated;
    create table auth.users (
      id uuid primary key, email text, email_confirmed_at timestamptz,
      is_anonymous boolean not null default false, deleted_at timestamptz, banned_until timestamptz
    );
    create function auth.jwt() returns jsonb language sql stable as
    $$ select current_setting('request.jwt.claims',true)::jsonb $$;
    create function auth.uid() returns uuid language sql stable as
    $$ select (auth.jwt()->>'sub')::uuid $$;
  `);
  for(const [i,id] of ids.entries()){
    await db.query(`insert into auth.users values ($1,$2,$3,$4,$5,$6)`,[
      id,'fixture-'+i+'@example.invalid',id===fresh?null:'2026-01-01',id===visitor,
      id===removed?'2026-01-01':null,id===banned?'infinity':null
    ]);
  }
  await db.exec(await readFile(new URL('../migrations/001_mikan.sql',import.meta.url),'utf8'));
});
after(async()=>{await db.close()});

async function login(id, provider='email'){
  await db.exec('reset role; set role authenticated;');
  await db.query("select set_config('request.jwt.claims',$1,false)",[
    JSON.stringify({sub:id,app_metadata:{provider}})
  ]);
}
async function rpc(sql,params){
  const result=await db.query(sql,params);
  return result.rows[0].result;
}
const read=(id,version)=>version===undefined
  ?rpc('select public.mikan_read($1::uuid) as result',[id])
  :rpc('select public.mikan_read($1::uuid,$2::bigint) as result',[id,version]);
const write=(id,v,data)=>rpc('select public.mikan_write($1::uuid,$2::bigint,$3::jsonb) as result',[id,v,JSON.stringify(data)]);
test('No RPC access for guests or unverified, anonymous, removed, banned and phone identities',async()=>{
  await db.exec('set role anon');
  await assert.rejects(read(alice),/permission denied/);
  await assert.rejects(read(alice,0),/permission denied/);
  await assert.rejects(write(alice,0,book),/permission denied/);
  for(const id of [fresh,visitor,removed,banned,null]){
    await login(id);
    await assert.rejects(read(id),/MIKAN_LOGIN_REQUIRED/);
    await assert.rejects(read(id,1),/MIKAN_LOGIN_REQUIRED/);
    await assert.rejects(write(id,0,book),/MIKAN_LOGIN_REQUIRED/);
  }
  await login(alice,'phone');
  await assert.rejects(read(alice),/MIKAN_LOGIN_REQUIRED/);
});
test('Two devices preserve a single snapshot and reject stale create/update attempts',async()=>{
  await login(alice);
  assert.deepEqual(await read(alice),empty);
  assert.deepEqual(await read(alice,0),empty);
  assert.deepEqual(await write(alice,0,book),{version:1});
  assert.deepEqual(await read(alice,0),{version:1,ledger:book});
  assert.deepEqual(await read(alice,1),{version:1,unchanged:true});
  await assert.rejects(write(alice,0,{...book,rows:[]}),/MIKAN_CONFLICT/);
  assert.deepEqual(await read(alice),{version:1,ledger:book});
  const second={...book,rows:[{...book.rows[0],amount:5678,version:2}]};
  assert.deepEqual(await write(alice,1,second),{version:2});
  for(const stale of [null,-1,0,1,4]){
    await assert.rejects(write(alice,stale,book),/MIKAN_CONFLICT/);
  }
  assert.deepEqual(await read(alice),{version:2,ledger:second});
  assert.deepEqual(await read(alice,1),{version:2,ledger:second});
  assert.deepEqual(await read(alice,2),{version:2,unchanged:true});
});
test('Stale tabs fail and RLS isolates users even for direct relation reads',async()=>{
  await login(bob);
  assert.deepEqual(await read(bob),empty);
  for(const wrong of [alice,null]){
    await assert.rejects(read(wrong),/MIKAN_ACCOUNT_CHANGED/);
    await assert.rejects(read(wrong,2),/MIKAN_ACCOUNT_CHANGED/);
    await assert.rejects(write(wrong,2,book),/MIKAN_ACCOUNT_CHANGED/);
  }
  assert.deepEqual((await db.query('select * from mikan_private.ledgers')).rows,[]);
  assert.deepEqual((await db.query('update mikan_private.ledgers set version=77 returning version')).rows,[]);
  await assert.rejects(db.query('select email from auth.users'),/permission denied/);
  await assert.rejects(db.query('insert into mikan_private.ledgers values ($1,1,$2)',[alice,JSON.stringify(book)]),/row-level security/);
  await write(bob,0,book);
  assert.deepEqual((await db.query('select owner_id from mikan_private.ledgers')).rows,[{owner_id:bob}]);
  await assert.rejects(db.exec('delete from mikan_private.ledgers'),/permission denied/);
  await login(alice);
  assert.equal((await read(alice)).version,2);
});
test('Invalid envelopes and oversized ledgers cannot replace a valid snapshot',async()=>{
  await login(bob);
  const initial=await read(bob);
  for(const bad of [null,[],{},'x',{...book,owner:alice},{...book,revision:-1},{...book,cats:[null]},
      {...book,rows:'no'},{...book,months:{bad:{}}},{...book,rows:[{...book.rows[0],amount:0.1}]},
      {...book,rows:Array(10001).fill({})}]){
    await assert.rejects(write(bob,initial.version,bad),/MIKAN_INVALID_LEDGER/);
  }
  await assert.rejects(write(bob,initial.version,{...book,rows:[{...book.rows[0],note:'账'.repeat(2800000)}]}),/MIKAN_TOO_LARGE/);
  assert.deepEqual(await read(bob),initial);
});

test('Two SDK clients sign in by password and OTP, record and sync real Mikan entries through PostgreSQL',async t=>{
  const {registerHooks}=await import('node:module');
  const source=new URL('../../app/',import.meta.url).href;
  const hooks=registerHooks({resolve(specifier,ctx,next){
    if(ctx.parentURL?.startsWith(source)&&specifier.startsWith('.')&&!/\.\w+$/.test(specifier))specifier+='.ts';
    return next(specifier,ctx);
  }});
  t.after(()=>hooks.deregister());
  const {createClient}=await import('@supabase/supabase-js');
  const {readCloud,saveCloud}=await import('../../app/emailLedger.ts');
  const {applyCommand}=await import('../../app/local.ts');
  const {runEmailTask}=await import('../../app/emailAuth.ts');
  const {splitTotals}=await import('../../app/book.ts');
  const email='phone@example.invalid', id='20000000-0000-4000-8000-000000000002';
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,email]);

  // Synthetic HTTP identities only. RPC requests use the migration under the real authenticated role.
  function device(name){
    const token='unit-test-'+name;
    return createClient('https://fixture.invalid','sb_publishable_test',{
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:name},
      global:{async fetch(input,init){
        const req=new Request(input,init),path=new URL(req.url).pathname;
        const params=await req.json();
        if(path.startsWith('/auth/v1/')){
          assert.equal(params.email,email);
          if(path==='/auth/v1/otp'){assert.equal(params.create_user,false);return Response.json({})}
          assert.equal(path,name==='phone'?'/auth/v1/token':'/auth/v1/verify');
          return Response.json({access_token:token,refresh_token:'fixture',token_type:'bearer',expires_in:3600,
            user:{id,email,email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{provider:'email'}}});
        }
        assert.equal(req.headers.get('authorization'),'Bearer '+token);
        await login(id);
        if(path==='/rest/v1/rpc/mikan_read')return Response.json(await read(params.expected_user,params.known_version));
        assert.equal(path,'/rest/v1/rpc/mikan_write');
        try{
          return Response.json(await write(params.expected_user,params.expected_version,params.next_ledger));
        }catch(e){
          if(e.message!=='MIKAN_CONFLICT')throw e;
          return Response.json({code:'P0001',message:e.message},{status:400});
        }
      }}
    });
  }
  const phone=device('phone'),desktop=device('desktop');
  const who=await runEmailTask(phone,'password',email,'example only!');
  await runEmailTask(desktop,'send',email,'');
  assert.deepEqual(await runEmailTask(desktop,'verify',email,'012345'),who);
  const first=await readCloud(phone,who.id),stale=await readCloud(desktop,who.id);
  const food=first.ledger.cats.find(c=>!c.income&&c.children.length);
  const entry={action:'spend',id:'meal1',parent:food.id,child:food.children[0].id,spent:'2026-12-28',
    amount:1680,note:'午餐',extra:{attrs:{获取方式:'食堂'},project:'',tags:['校内']},version:0,revision:0};
  const added=applyCommand(first.ledger,entry).ledger;
  assert.equal(await saveCloud(phone,who.id,first.version,added),1);
  await assert.rejects(saveCloud(desktop,who.id,stale.version,stale.ledger),/另一台设备/);
  const latest=await readCloud(desktop,who.id,stale.version);
  assert.deepEqual(await readCloud(desktop,who.id,latest.version),{version:1,unchanged:true});
  assert.equal(latest.ledger.rows[0].extra.attrs.获取方式,'食堂');
  assert.equal(splitTotals(latest.ledger.cats,latest.ledger.rows).net,-1680);
  const corrected=applyCommand(latest.ledger,{...entry,amount:1520,version:1}).ledger;
  assert.equal(await saveCloud(desktop,who.id,latest.version,corrected),2);
  const final=await readCloud(phone,who.id,1);
  assert.deepEqual(await readCloud(phone,who.id,final.version),{version:2,unchanged:true});
  assert.equal(final.ledger.rows.length,1);
  assert.equal(final.ledger.rows[0].amount,1520);
  assert.equal(final.ledger.rows[0].version,2);
});
