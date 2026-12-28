// Also supports migration from the optional legacy hook.
import { backgroundMode } from './plugins/thread-timeline/background-mode.mjs';
import { execFileSync,spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { join, isAbsolute, basename, dirname } from 'node:path';
import { findCodex } from './plugins/thread-timeline/codex-cli.mjs';
import { mkdir, writeFile, rename, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
const mode=process.argv[2];
if (!['enable','disable','status'].includes(mode)) throw Error('请指定 enable、disable 或 status。');
const cli=findCodex();
const list=JSON.parse(execFileSync(cli,['mcp','list','--json'],{encoding:'utf8'}));
const server=list.find(m=>m.name==='timeline');
const dir=server?.transport?.env?.PLUGIN_DATA;
const entry=server?.transport?.args?.[0];
if (!dir || !isAbsolute(dir) || !entry || !isAbsolute(entry) || basename(entry)!=='server.mjs' ||
    basename(dirname(dirname(entry)))!=='thread-timeline' || basename(join(entry,'../../../..'))!=='cache')
  throw Error('未找到本地市场中的对话时间线。');
const file=join(dir,'background.json');
const proc=spawn(cli,['app-server','--listen','stdio://'],{stdio:['pipe','pipe','ignore'],timeout:25000});
const lines=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
async function call(id,method,params={}) {
  proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
  if (!id) return;
  for (;;) {
    const {value,done}=await lines.next();
    if (done) throw Error('Codex 未返回设置。');
    const msg=JSON.parse(value);
    if (msg.id!==id) continue;
    if (msg.error) throw Error(msg.error.message);
    return msg.result;
  }
}
try {
  await call(1,'initialize',{clientInfo:{name:'timeline_settings',version:'1.0.0'},capabilities:{experimentalApi:true}});
  await call(undefined,'initialized');
  const old='timeline-auto@timeline-local';
  const active=async id=>(await call(id,'config/read',{})).config.plugins?.[old]?.enabled===true;
  if (mode==='enable') {
    if (!(await readFile(join(entry,'..','runtime.mjs'),'utf8')).includes('createScheduler'))
      throw Error('请先安装支持后台摘要的主插件及桌面版 Codex。');
    if (await active(2)) {
      await call(3,'config/value/write',{keyPath:'plugins."timeline-auto@timeline-local".enabled',value:false,mergeStrategy:'replace'});
      if (await active(4)) throw Error('旧钩子仍处于启用状态。');
    }
  }
  if (mode!=='status') {
    await mkdir(dir,{recursive:true,mode:0o700});
    const tmp=file+'.'+randomUUID();
    await writeFile(tmp,JSON.stringify({enabled:mode==='enable'}),{mode:0o600,flag:'wx'});
    await rename(tmp,file);
  }
  const on=await backgroundMode(dir,process.env.CODEX_HOME || join(dir,'../../../..'));
  console.log({background:on,legacyCompanion:await active(5)});
} finally {proc.stdin.end();}
