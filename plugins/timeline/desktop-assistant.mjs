import {createHash,randomUUID} from 'node:crypto';
import {spawn,execFile} from 'node:child_process';
import {watch} from 'node:fs';
import {chmod,lstat,mkdir,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const protocol='atlas-nav-3';
const root=fileURLToPath(new URL('.',import.meta.url));
const exec=promisify(execFile);
const hash=b=>createHash('sha256').update(b).digest('hex');
const code=pub=>hash(Buffer.from(pub,'hex')).slice(0,16).toUpperCase().match(/.{4}/g).join(' ');
const trust=/^trust-[0-9a-f]{64}$/;
const peer=/^peer-[0-9a-f]{32}$/;
async function bindings(dir) {
  const peers=[];
  for (const name of await readdir(dir).catch(missing) || []) {
    if (!peer.test(name)) continue;
    const file=join(dir,name);
    const st=await lstat(file).catch(missing);
    if (!st?.isFile() || st.uid!==process.getuid() || st.mode&0o077 || st.nlink!==1 || st.size!==64) continue;
    const key=await readFile(file,'utf8').catch(missing);
    if (key && /^[0-9a-f]{64}$/.test(key)) peers.push({name,code:code(key)});
  }
  return peers;
}
const environment=()=>({HOME:process.env.HOME,LANG:process.env.LANG,TMPDIR:process.env.TMPDIR,PATH:'/usr/bin:/bin'});
const missing=e=>{if (e.code!=='ENOENT') throw e;return null;};
async function directory(dir) {
  await mkdir(dir,{mode:0o700,recursive:true});
  const stat=await lstat(dir);
  if (!stat.isDirectory() || stat.uid!==process.getuid() || stat.mode&0o077) throw Error('助手目录权限异常。');
}
async function atomic(file,body,mode) {
  const temp=file+'.'+randomUUID();
  await writeFile(temp,body,{flag:'wx',mode});
  try {await rename(temp,file);}
  finally {await rm(temp,{force:true});}
}
export async function packagedHelper(folder=root,arch=process.arch) {
  if (!['arm64','x64'].includes(arch)) throw Error('unsupported');
  const file=join(folder,'navigator-'+arch+'.mjs');
  const src=await readFile(file,'utf8');
  const content=src.match(/^export default (\{[^\n]+\});\n?$/);
  if (!content) throw Error('bundle');
  const asset=JSON.parse(content[1]);
  const body=Buffer.from(asset.payload,'base64');
  if (asset.arch!==arch || asset.protocol!==protocol || hash(body)!==asset.sha256 ||
      body.length>1500000 || body.length<32 || body.readUInt32LE()!==0xfeedfacf ||
      body.readUInt32LE(4)!==(arch==='arm64'?0x100000c:0x1000007)) throw Error('bundle');
  return body;
}
export async function provision(dir,folder=root) {
  const body=await packagedHelper(folder);
  await directory(dir);
  const binary=join(dir,'atlas-navigator');
  const prior=await lstat(binary).catch(missing);
  if (prior && !prior.isFile()) throw Error('unsafe');
  if (!prior || hash(await readFile(binary))!==hash(body)) await atomic(binary,body,0o700);
  else if ((prior.mode&0o777)!==0o700) await chmod(binary,0o700);
  const {stdout}=await exec(binary,['--protocol'],{cwd:dir,env:environment(),timeout:3500,maxBuffer:512});
  if (stdout.trim()!==protocol) throw Error('protocol');
  return binary;
}

// Only files owned by this feature. Summaries, preferences and user files survive.
export async function removeAssistant(data) {
  const dir=join(data,'navigator');
  if ((await lstat(dir).catch(missing))?.isDirectory()) {
    for (const name of await readdir(dir)) {
      if (trust.test(name) || peer.test(name) || ['enabled','assistant.lock','atlas-navigator','released'].includes(name))
        await rm(join(dir,name),{force:true});
    }
    const {rmdir}=await import('node:fs/promises');
    await rmdir(dir).catch(e=>{if (e.code!=='ENOTEMPTY') throw e;});
  }
  await rm(join(data,'navigator-key.json'),{force:true});
  await rm(join(data,'navigator-profile'),{force:true});
}

export function createAssistant(data,{prepare=provision,launch=spawn,delays=[400,1500,5000,15000],bundled=false}={}) {
  const dir=join(data,'navigator'), flag=join(dir,'enabled');
  let state='off',generation=0,attempt=0,child,retry,watcher,closed=false,starting;
  const enabled=async()=>{
    const st=await lstat(flag).catch(missing);
    return st?.isFile() && st.size<=16 && (await readFile(flag,'utf8')).trim()!=='off';
  };
  // Only a fresh full release opts in. The helper checks AX access without
  // prompting. A user's disabled state survives upgrades and other tabs.
  let initialized=false;
  function stop() {
    generation++;
    clearTimeout(retry);
    retry=null;
    child?.stdin.end();
    child?.kill('SIGTERM');
    child=null;
    state='off';
  }
  function later() {
    if (attempt>=delays.length) {state='failed';return;}
    state='recovering';
    retry=setTimeout(()=>{retry=null;void start();},delays[attempt++]);
    retry.unref();
  }
  async function boot(epoch) {
    if (closed || !await enabled() || epoch!==generation) return;
    state='starting';
    const binary=await prepare(dir);
    if (!await enabled() || closed || epoch!==generation) return;
    const proc=launch(binary,['--managed'],{cwd:dir,env:environment(),stdio:['pipe','pipe','ignore']});
    child=proc;
    let readyAt=0;
    const lines=createInterface({input:proc.stdout});
    proc.stdin.on('error',()=>{});
    const deadline=setTimeout(()=>{if (child===proc && !readyAt) proc.kill('SIGKILL');},6000);
    deadline.unref();
    lines.on('line',line=>{
      if (child!==proc || epoch!==generation) return;
      if (line==='ready') {state='ready';readyAt=Date.now();clearTimeout(deadline);}
      else if (['permission','shared','codex-inactive'].includes(line)) state=line;
    });
    proc.on('error',()=>{}); // close follows a spawn failure
    proc.once('close',exit=>{
      clearTimeout(deadline);
      lines.close();
      if (readyAt && (closed || exit===0)) {
        // A second MCP may be waiting to take over after a tab closes.
        enabled().then(on=>on && atomic(join(dir,'released'),'1',0o600)).catch(()=>{});
      }
      if (child!==proc || epoch!==generation) return;
      child=null;
      if (['permission','shared','codex-inactive'].includes(state)) return;
      if (readyAt && Date.now()-readyAt>60000) attempt=0;
      if (exit===0) {state='codex-inactive';return;}
      later();
    });
  }
  async function start() {
    if (closed || child || retry || starting) return starting;
    const epoch=generation;
    starting=boot(epoch).catch(()=>{if (!closed && epoch===generation) state='incompatible';})
      .finally(()=>{starting=null;});
    return starting;
  }
  async function sync() {
    if (closed) return;
    if (bundled && !initialized) {
      initialized=true;
      if (!await lstat(dir).catch(missing) && !closed) {
        await directory(dir);
        await writeFile(flag,'3\n',{mode:0o600,flag:'wx'}).catch(e=>{if (e.code!=='EEXIST') throw e;});
      }
    }
    if (!await enabled() || closed) return stop();
    if (!watcher) {
      function fallback(){
        watcher?.close();
        // Some MCP sandboxes deny file events. Keep the child supervised,
        // and check only the opt-in bit when that happens.
        const poll=setInterval(()=>{if (state==='shared' || child) sync().catch(()=>stop());},30000);
        poll.unref();
        watcher={close:()=>clearInterval(poll)};
      }
      try {
        watcher=watch(dir,{persistent:false},(_,name)=>{
          if (!name || name==='enabled' || (name==='released' && state==='shared'))
            sync().catch(()=>stop());
        });
        watcher.once('error',fallback);
      } catch {fallback();}
    }
    if (state!=='failed' && state!=='permission') await start();
  }
  async function status() {
    const on=!!await enabled();
    const peers=await bindings(dir);
    return {platform:'darwin',enabled:on,state:on?state:'off',trusted:peers.map(p=>p.code)};
  }
  async function action({action,code:target}) {
    if (closed) throw Error('请重新打开面板。');
    await directory(dir);
    if (action==='forget') {
      const keys=(await bindings(dir)).filter(p=>p.code===target);
      if (keys.length!==1) throw Error('请重新打开设置核对识别码。');
      await atomic(join(dir,keys[0].name),'revoked',0o600);
    } else if (action==='disable') {
      await atomic(flag,'off\n',0o600);
      stop();
    } else if (action==='enable' || action==='retry' || action==='permission') {
      if (action!=='enable' && !await enabled()) throw Error('请先开启定位助手。');
      if (action==='permission') {
        const binary=await prepare(dir);
        await exec(binary,['--permission'],{cwd:dir,env:environment(),timeout:5000});
      }
      if (action==='enable') await atomic(flag,'3\n',0o600);
      if (!child) {attempt=0;clearTimeout(retry);retry=null;state='off';}
      await sync();
    } else if (action!=='status') throw Error('当前系统不支持此操作。');
    return status();
  }
  function dispose() {
    closed=true;
    watcher?.close();
    watcher=null;
    stop();
  }
  return {status,action,sync,dispose};
}
