import {useState} from 'react';
import {Cloud, Download, HardDrive, LogOut, Upload, Check} from 'lucide-react';
import {Modal} from './ui';
import {todayString,type Ledger} from './book';
import {request} from './local';
import {migrationFile} from './migration';
import {readBackup,backupMaxBytes} from './transfer';
import {EmailForm,type EmailTask} from './EmailForm';
import type {Account} from './emailAuth';

const CLOUD_URL='https://mikan-ledger-sync.amber-frost-5233.chatgpt.site/';
export type AuthProps={
  account:Account|null;
  authError?:string;
  dismissAuthError?:()=>void;
  login:(task:EmailTask,email:string,value:string)=>Promise<void>;
  logout:()=>Promise<void>;
};
type Props=AuthProps&{
  close:()=>void; enabled:boolean; fresh:boolean;
  copy:(ledger:Ledger)=>Promise<void>;
};
const errorText=(e:unknown)=>e instanceof Error&&/[\u4e00-\u9fa5]/.test(e.message)?e.message:'操作未完成，请检查网络和浏览器权限。';

export function CloudEntry({close,enabled,login,account,logout,fresh,copy,authError}:Props){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [preview,setPreview]=useState<Ledger|null>(null);
  async function task(action:()=>Promise<void>){
    if(busy)return;
    setBusy(true);setError('');setNotice('');
    try{await action()}catch(e){setError(errorText(e))}finally{setBusy(false)}
  }

  async function download(){
    const ledger=await request();
    const url=URL.createObjectURL(migrationFile(ledger));
    const link=document.createElement('a');
    link.href=url;link.download='小橘账本-'+todayString()+'.mikan.json';
    document.body.appendChild(link);
    try{link.click()}finally{
      link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),30000);
    }
    setNotice('已生成迁移文件，含 '+ledger.rows.length+' 笔收支。');
  }
  async function review(file?:File){
    if(file&&file.size>backupMaxBytes)throw Error('迁移文件不能超过 5 MiB。');
    let value;
    if(file){
      try{value=JSON.parse(await file.text())}catch{throw Error('请选择小橘账本的 JSON 迁移文件。')}
    }else value={format:'mikan-ledger',version:1,ledger:await request()};
    const checked=readBackup(value);
    if(!checked.rows.length&&!checked.revision&&!Object.keys(checked.months).length)throw Error('这本账还没有记录或自定义设置。');
    setPreview(checked);
  }

  if(account)return <Modal title="我的账号" close={close} busy={busy}>
    <div className="cloudEntry">
      <div className="cloudIntro">
        <img src="./assets/favicon.svg" width="46" height="46" alt=""/>
        <div><h3>{account.email}</h3>
          <p><Check size={16} aria-hidden="true"/> 邮箱已验证</p>
        </div>
      </div>
      <p className="accountHint">在其他设备用同一邮箱登录，即可同步收支、分类和预算。本页刷新后保持登录，使用公共设备时请主动退出。</p>
      {fresh&&<section className="cloudTransfer">
        <h3><HardDrive size={18} aria-hidden="true"/>导入已有账本</h3>
        {preview?<><p>共 {preview.rows.length} 笔收支、{preview.cats.length} 个大类和 {Object.keys(preview.months).length} 个月的设置。确认后会复制到上方邮箱账号，原始数据保留。</p>
          <button className="primary cloudVisit" type="button" disabled={busy} onClick={()=>task(()=>copy(preview))}><Upload size={18}/>确认导入云端</button>
          <button className="secondary" type="button" disabled={busy} onClick={()=>{setPreview(null);setError('')}}>取消</button>
        </>:<>
          <p>仅全新的云端账本可导入一次。也可以直接开始记账。</p>
          <button className="secondary" type="button" disabled={busy} onClick={()=>task(()=>review())}>从此浏览器导入</button>
          <label className="chooseBackup">选择 .mikan.json 迁移文件
            <input type="file" accept=".json,application/json" disabled={busy} onChange={e=>{
              const file=e.target.files?.[0];e.target.value='';if(file)task(()=>review(file));
            }}/>
          </label>
        </>}
      </section>}
      {error&&<p role="alert" className="cloudError">{error}</p>}
      <button type="button" className="secondary cloudVisit" disabled={busy} onClick={()=>task(logout)}><LogOut size={17}/>退出当前登录</button>
    </div>
  </Modal>;

  return <Modal title="登录同步" close={close} busy={busy}>
    <div className="cloudEntry">
      <div className="cloudIntro">
        <img src="./assets/favicon.svg" width="46" height="46" alt=""/>
        <div><h3>手机和电脑共用一本账</h3><p>同一邮箱可同步收支、分类和预算。</p></div>
      </div>
      {authError&&<p className="cloudError" role="alert">{authError}</p>}
      <EmailForm linkMode perform={async(...args)=>{
        setBusy(true);try{await login(...args)}finally{setBusy(false)}
      }} busy={busy} enabled={enabled}/>
      <div className="cloudDivider">其他登录方式</div>
      <a className="secondary cloudVisit" href={busy?undefined:CLOUD_URL} aria-disabled={busy} target="_top" rel="noreferrer">
        <Cloud size={19} aria-hidden="true"/>使用 ChatGPT 登录
      </a>
      <p className="cloudWarning">邮箱、ChatGPT 和本机账本相互独立。本机记录不会自动上传。</p>
      <details className="cloudTransfer">
        <summary>如何迁移本机账本？</summary>
        <p>使用邮箱登录后，在「我的账号」选择「从此浏览器导入」。要换浏览器或使用 ChatGPT 登录，可先下载迁移文件，再在新账本的「我的账号」中导入。</p>
        <button className="secondary" type="button" onClick={()=>task(download)} disabled={busy}>
          <Download size={18} aria-hidden="true"/>下载迁移文件
        </button>
        {error&&<p role="alert">{error}</p>}
        {notice&&<p role="status">{notice}</p>}
        <p className="cloudWarning">仅全新、未修改的云端账本可导入一次。迁移后本机记录仍保留，文件包含全部账目、备注和预算，请妥善保管。</p>
      </details>
    </div>
  </Modal>
}
