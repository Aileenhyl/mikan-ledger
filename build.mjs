import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';

await build({
  entryPoints:['app/main.tsx'], outfile:'dist/mikan.js', bundle:true,
  jsx:'automatic', define:{'process.env.NODE_ENV':'"production"'},
  minify:true, charset:'utf8', target:['es2022'], legalComments:'eof',
  external:['../assets/field.webp'],
});
const notices = await Promise.all(['react','react-dom','scheduler','lucide-react','zod'].map(async name =>
  name+'\n'+await readFile('node_modules/'+name+'/LICENSE','utf8')
));
await writeFile('dist/NOTICE.txt',notices.join('\n\n'));
