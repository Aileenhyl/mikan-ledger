import {build} from 'esbuild';
import {readFile,writeFile,cp,mkdir} from 'node:fs/promises';

const config=JSON.parse(await readFile('supabase/public.json','utf8'));
const {url,publishableKey:key}=config;
if(Object.keys(config).sort().join()!=='publishableKey,url' ||
  !(url==='' && key==='') && !(typeof url==='string' && /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) &&
    typeof key==='string' && /^sb_publishable_[a-zA-Z0-9_-]{16,128}$/.test(key))){
  throw Error('请填写正确的 Supabase 项目地址和可公开的 sb_publishable_ 密钥。不要填写任何私密凭据。');
}
await build({
  entryPoints:['app/main.tsx'], outfile:'dist/mikan.js', bundle:true,
  jsx:'automatic', define:{'process.env.NODE_ENV':'"production"',MIKAN_URL:JSON.stringify(url),MIKAN_KEY:JSON.stringify(key)},
  minify:true, charset:'utf8', target:['es2022'], legalComments:'eof',
  external:['../assets/field.webp'],
});
const notices = await Promise.all(['react','react-dom','scheduler','lucide-react','zod','tslib','iceberg-js',
  ...['auth-js','functions-js','phoenix','postgrest-js','realtime-js','storage-js','supabase-js'].map(n=>'@supabase/'+n)
].map(async name =>{
  const file=name==='tslib'?'LICENSE.txt':name==='@supabase/phoenix'?'LICENSE.md':'LICENSE';
  const dir='node_modules/'+name+'/';
  return name+'\n'+(name==='tslib'?await readFile(dir+'CopyrightNotice.txt','utf8'):'')+await readFile(dir+file,'utf8');
}));
await writeFile('dist/NOTICE.txt',notices.join('\n\n'));
const html=(await readFile('index.html','utf8')).replace(/connect-src [^;"]+;/,"connect-src "+(url||"'none'")+";");
await writeFile('index.html',html);
await mkdir('build',{recursive:true});
for(const name of ['index.html','dist','assets'])await cp(name,'build/'+name,{recursive:true});
