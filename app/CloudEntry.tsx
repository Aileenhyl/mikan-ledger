import {useState} from 'react';
import {Cloud, Download, HardDrive} from 'lucide-react';
import {Modal} from './ui';
import {todayString} from './book';
import {request} from './local';
import {migrationFile} from './migration';

const CLOUD_URL='https://mikan-ledger-sync.amber-frost-5233.chatgpt.site/';

export function CloudEntry({close}:{close:()=>void}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [count,setCount]=useState<number|null>(null);

  async function download(){
    if(busy)return;
    setBusy(true);
    setCount(null);
    setError('');
    try{
      const ledger=await request();
      const url=URL.createObjectURL(migrationFile(ledger));
      const link=document.createElement('a');
      link.href=url;
      link.download='小橘账本-'+todayString()+'.mikan.json';
      document.body.appendChild(link);
      try{link.click()}finally{
        link.remove();
        window.setTimeout(()=>URL.revokeObjectURL(url),30000);
      }
      setCount(ledger.rows.length);
    }catch(e){
      setError(e instanceof Error&&/[\u4e00-\u9fa5]/.test(e.message)?e.message:'无法下载迁移文件，请检查浏览器的存储和下载权限。');
    }finally{setBusy(false)}
  }

  return <Modal title="登录同步" close={close} busy={busy}>
    <div className="cloudEntry">
      <div className="cloudIntro">
        <img src="./assets/favicon.svg" width="46" height="46" alt=""/>
        <div>
          <h3>手机和电脑共用一本账</h3>
          <p>在两台设备上登录同一 ChatGPT 账号，即可在线保存并同步收支、分类和预算。</p>
        </div>
      </div>
      <a className="primary cloudVisit" href={CLOUD_URL} target="_top" rel="noreferrer">
        <Cloud size={19} aria-hidden="true"/>进入云端账本
      </a>
      <section className="cloudTransfer">
        <h3><HardDrive size={18} aria-hidden="true"/>迁移本机账本</h3>
        <p>两本账相互独立，本机账目和修改不会自动上传。要跨设备同步，请在云端记账。</p>
        <p>如需迁移，请先下载文件，再登录云端，打开「我的账号」并选择「导入本机账本」。仅全新、未修改的云端账本可导入一次。</p>
        <button className="secondary" type="button" onClick={download} disabled={busy}>
          <Download size={18} aria-hidden="true"/>{busy?'正在准备文件…':'下载迁移文件'}
        </button>
        {error&&<p role="alert">{error}</p>}
        {count!==null&&<p role="status">已生成迁移文件，含 {count} 笔收支。请在浏览器下载记录中查看。</p>}
        <p className="cloudWarning">迁移后本机记录仍保留。文件包含全部账目、备注和预算，请妥善保管。</p>
      </section>
    </div>
  </Modal>
}
