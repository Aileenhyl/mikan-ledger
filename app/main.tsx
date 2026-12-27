import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createClient} from '@supabase/supabase-js';
import Page from './page';
import {runEmailTask,verifiedUser,type Account} from './emailAuth';
import {getArea,sessionOptions,linkReturn,openMailLink} from './emailSession';
import type {EmailTask} from './EmailForm';
import './globals.css';
import './wizard.css';
import './update.css';
import './extras.css';
import './explore.css';
import './charts.css';
import './cloud.css';
import './email-form.css';

declare const MIKAN_URL:string, MIKAN_KEY:string;
const session=MIKAN_URL&&MIKAN_KEY&&window.isSecureContext
  ? sessionOptions(MIKAN_URL,getArea('sessionStorage'),getArea('localStorage')):null;
const callback=linkReturn(location.href);
const returnUrl=new URL('.',location.href).href;
if(callback)history.replaceState(null,'',callback.path);
const client=session?createClient(MIKAN_URL,MIKAN_KEY,{
  auth:{persistSession:true,storage:session.storage,storageKey:session.storageKey,
    flowType:'pkce',autoRefreshToken:true,detectSessionInUrl:false},
  global:{fetch:(input,init)=>{
    if(!AbortSignal.timeout)return fetch(input,init);
    const timeout=AbortSignal.timeout(25000);
    const signal=init?.signal&&AbortSignal.any?AbortSignal.any([timeout,init.signal]):timeout;
    return fetch(input,{...init,signal});
  }}
}):null;

function App(){
  const [account,setAccount]=useState<Account|null>(null);
  const [starting,setStarting]=useState(!!client);
  const [authError,setAuthError]=useState('');
  const [leaving,setLeaving]=useState(false);
  useEffect(()=>{
    if(!client)return;
    const {data}=client.auth.onAuthStateChange(event=>{
      if(event==='SIGNED_OUT')setAccount(null);
    });
    async function begin(){
      if(!client)return;
      try{
        if(callback)setAccount(await openMailLink(client,callback.code));
        else {
          const {data,error}=await client.auth.getSession();
          if(error)throw Error();
          // The app renders no remote ledger until its user-bound RPC succeeds.
          setAccount(verifiedUser(data.session));
        }
      }catch(e){
        setAuthError(e instanceof Error&&/[\u4e00-\u9fff]/.test(e.message)?e.message:'无法恢复登录，请检查网络并重新登录。');
      }finally{setStarting(false)}
    }
    void begin();
    return ()=>data.subscription.unsubscribe();
  },[]);
  async function login(task:EmailTask,email:string,value:string){
    if(!client)throw Error('请使用安全连接打开账本。');
    setAuthError('');
    const user=await runEmailTask(client,task,email,value,returnUrl);
    if(user){setLeaving(false);setAccount(user)}
  }
  async function logout(){
    setLeaving(true);
    try{await client?.auth.signOut({scope:'local'})}finally{
      session?.clearSession();
      location.replace(location.pathname);
    }
  }
  if(leaving||starting)return <div role="status" className="loading">
    <img width={48} height={48} src="./assets/favicon.svg" alt=""/>
    {leaving?'正在退出…':callback?'正在验证邮箱…':'正在打开账本…'}
  </div>;
  return <Page key={account?.id??'local'} client={client} account={account} login={login}
    authError={authError} dismissAuthError={()=>setAuthError('')} logout={logout}/>;
}

createRoot(document.getElementById('root')!).render(<App/>);
