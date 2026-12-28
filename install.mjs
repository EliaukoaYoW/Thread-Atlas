// Installs the already unpacked files using the user's own Codex CLI.
import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdir, readdir, link, cp, rename, mkdtemp, rm, realpath, lstat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findCodex, workerEnv, workerArgs, threadOptions, confirmsIsolation } from './plugins/timeline/codex-cli.mjs';
import { packagedHelper,removeAssistant } from './plugins/timeline/desktop-assistant.mjs';

const root=fileURLToPath(new URL('.',import.meta.url));
const plugin='timeline';
const legacy='thread-timeline';
const home=process.env.CODEX_HOME || join(homedir(),'.codex');
const catalog='.agents/plugins/marketplace.json';
const readJSON=async file=>JSON.parse(await readFile(file,'utf8'));
const writeJSON=(file,value)=>writeFile(file,JSON.stringify(value,null,2)+'\n',{mode:0o600});
const exists=path=>lstat(path).then(()=>true,e=>{if(e.code==='ENOENT') return false;throw e;});

// A clean, signed-out profile and an empty ephemeral thread. Never start a
// turn, send data, or weaken the runtime checks because of this probe.
async function checkSupport(cli) {
  const dir=await mkdtemp(join(tmpdir(),'timeline-check-'));
  try {
    const proc=spawn(cli,workerArgs,{cwd:dir,env:workerEnv(dir,dir,{HOME:dir,USERPROFILE:dir}),
      timeout:7000,killSignal:'SIGKILL',stdio:['pipe','pipe','ignore']});
    const closed=once(proc,'close').catch(()=>{});
    proc.stdin.on('error',()=>{});
    const lines=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
    async function call(id,method,params) {
      proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
      if (!id) return;
      for (;;) {
        const {value,done}=await lines.next();
        if (done) throw Error('No response');
        const msg=JSON.parse(value);
        if (msg.id===id) return msg.result;
      }
    }
    try {
      await call(1,'initialize',{clientInfo:{name:'timeline_install',version:'1.0.0'},capabilities:{experimentalApi:true}});
      await call(undefined,'initialized',{});
      return confirmsIsolation(await call(2,'thread/start',{...threadOptions,
        baseInstructions:'Compatibility check.',developerInstructions:'No task.'}));
    } finally {
      proc.stdin.end();
      await closed;
    }
  } finally { await rm(dir,{recursive:true,force:true}); }
}

// A plugin rename changes PLUGIN_DATA. Only accept the directory reported for
// the exact installed server, within this user's Codex plugin data root.
async function registeredData(cli,market,pluginName,version) {
  const servers=JSON.parse(execFileSync(cli,['mcp','list','--json'],{
    cwd:home,encoding:'utf8',timeout:30000,stdio:['ignore','pipe','pipe']
  }));
  const server=servers.find(s=>s.name==='timeline')?.transport;
  const expected=join(home,'plugins','cache',market,pluginName,version,'server.mjs');
  if (!server?.args?.[0] || await realpath(server.args[0])!==await realpath(expected))
    throw Error('未找到已安装的时间线服务。 / Timeline server registration failed.');
  const data=server.env?.PLUGIN_DATA;
  const bases=[resolve(home),await realpath(home)].map(h=>join(h,'plugins','data','agent-plugins'));
  if (!data || !isAbsolute(data) || !bases.includes(dirname(data)) || (await exists(data) && !(await lstat(data)).isDirectory()))
    throw Error('无法确认插件数据目录。 / Cannot verify plugin data directory.');
  return data;
}

// Copy known plugin records only. Do not move the original or replace newer
// settings. The same helper stages a snapshot before uninstalling the old ID.
async function copyRecords(from,to,overview=false) {
  if (!await exists(from)) return;
  if (!(await lstat(from)).isDirectory()) throw Error('Invalid source directory.');
  await mkdir(to,{mode:0o700,recursive:true});
  if (!(await lstat(to)).isDirectory()) throw Error('Invalid target directory.');
  const names=await readdir(from,{withFileTypes:true});
  for (const item of names) {
    const key=item.name;
    if (!overview && key==='overview' && item.isDirectory()) {
      await copyRecords(join(from,key),join(to,key),true);
      continue;
    }
    const setting=!overview && ['preferences.json','background.json','review-budget.json'].includes(key);
    if (!item.isFile() || (!setting && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}(?:\.(?:automatic|backfill|topics|topic-access))?\.json$/i.test(key))) continue;
    const dest=join(to,key);
    if (await exists(dest)) continue;
    const tmp=dest+'.'+randomUUID();
    try {
      await writeFile(tmp,await readFile(join(from,key)),{flag:'wx',mode:0o600});
      await link(tmp,dest);
    } catch (err) { if (err.code!=='EEXIST') throw err; }
    finally { await rm(tmp,{force:true}); }
  }
}

async function install() {
  const [major,minor]=process.versions.node.split('.').map(Number);
  if (major<20 || major===20 && minor<3) throw Error('需要 Node.js 20.3+ / Update Node.js to 20.3 or later.');
  if (!isAbsolute(home)) throw Error('CODEX_HOME must be an absolute path.');
  const localOnly=process.argv[2]==='--local-only';
  const uninstall=process.argv[2]==='--uninstall';
  if (process.argv.length>(localOnly || uninstall ? 3 : 2)) throw Error('Usage: node install.mjs [--local-only|--uninstall]');
  const cli=findCodex();
  const meta=await readJSON(join(root,catalog));
  const name=meta.name;
  if (name!=='thread-atlas') throw Error('Invalid marketplace name.');
  const entry=meta.plugins.find(p=>p.name===plugin);
  if (entry?.source?.source!=='local' || entry.source.path!=='./plugins/'+plugin) throw Error('Missing local plugin.');
  const src=join(root,'plugins',plugin);
  const manifest=await readJSON(join(src,'plugin.json'));
  if (manifest.name!==plugin || !/^\d+\.\d+\.\d+$/.test(manifest.version)) throw Error('Invalid release.');
  const id=plugin+'@'+name;
  console.log('对话时间线 / Thread Timeline v'+manifest.version);
  if (uninstall) console.log('卸载插件与定位助手，保留摘要 / Removing plugin and helper, keeping summaries');
  else if (localOnly) console.log('仅在本机归纳 / Local-only summaries');
  else {
    console.log('首次安装默认开启后台摘要，整理问答摘录会使用账号额度。可在时间线齿轮设置中关闭。');
    console.log('New installs use your Codex allowance to summarize excerpts. You can disable this in settings.');
  }
  await mkdir(home,{recursive:true,mode:0o700});
  const run=(...args)=>JSON.parse(execFileSync(cli,['plugin',...args,'--json'],{
    cwd:home,encoding:'utf8',timeout:45000,stdio:['ignore','pipe','pipe'],maxBuffer:8*1024*1024
  }));
  const markets=run('marketplace','list').marketplaces;
  const current=markets.find(m=>m.name===name);
  const parent=join(home,'timeline-install');
  const target=join(parent,name);
  if (current && (!current.root || await realpath(current.root).catch(()=>null)!==await realpath(target).catch(()=>resolve(target)))) {
    throw Error('同名市场已绑定其他来源，请从原来源更新。 / Marketplace already configured elsewhere: '+name);
  }
  if (markets.some(m=>m.name==='timeline-local') &&
      run('list','--marketplace','timeline-local').installed.some(p=>[plugin,legacy].includes(p.name))) {
    throw Error('检测到本地旧版。请从原市场更新，避免重复安装。 / Existing timeline-local installation detected. Update from its original source.');
  }
  const legacyId=legacy+'@'+name;
  const installed=()=>run('list','--marketplace',name).installed;
  const before=current ? installed() : [];
  const previous=before.find(p=>p.pluginId===id);
  const old=before.find(p=>p.pluginId===legacyId);
  if (uninstall) {
    if (!previous || old || !current || before.length!==1 || !(await lstat(target)).isDirectory())
      throw Error('请从原安装来源卸载。 / Check installation source.');
    const marker=await readJSON(join(target,'.timeline-install.json'));
    if (marker.id!==id || marker.version!==previous.version) throw Error('Unrecognized installation.');
    const dir=await registeredData(cli,name,plugin,previous.version);
    await removeAssistant(dir);
    run('remove',id);
    run('marketplace','remove',name);
    await rm(target,{recursive:true,force:true});
    console.log('✓ 已卸载 / Uninstalled '+id);
    return;
  }
  if (process.platform==='darwin' && await exists(join(src,'navigator-'+process.arch+'.mjs')))
    await packagedHelper(src);
  if ((previous || old)?.version?.localeCompare(manifest.version,'en',{numeric:true})>0)
    throw Error('已安装更新版本。 / A newer version is already installed.');
  await mkdir(parent,{recursive:true,mode:0o700});
  const replace=await exists(target);
  const marker=replace && (await lstat(target)).isDirectory() && await readJSON(join(target,'.timeline-install.json'));
  if (replace && ![id,legacyId].includes(marker?.id))
    throw Error('已有目录不属于本安装程序。 / Destination is not managed by this installer.');
  if (old && (marker?.id!==legacyId || previous || !old.enabled || marker.version!==old.version))
    throw Error('请先确认旧版时间线已启用且没有重复安装。 / Check the previous installation before migrating.');
  const original=old && await registeredData(cli,name,legacy,old.version);
  const work=await mkdtemp(join(parent,'.install-'));
  const stage=join(work,'market'),backup=join(work,'previous');
  const snapshot=join(work,'data');
  let swapped=false,registered=false,done=false,removed=false,added=false;
  try {
    const out=join(stage,'plugins',plugin);
    await mkdir(join(stage,'.agents/plugins'),{recursive:true});
    await writeJSON(join(stage,catalog),{...meta,plugins:[entry]});
    await writeJSON(join(stage,'.timeline-install.json'),{id,version:manifest.version});
    await cp(src,out,{recursive:true,filter:async path=>{
      if ((await lstat(path)).isSymbolicLink()) throw Error('Unexpected symbolic link in plugin.');
      return true;
    }});
    // Plugin manifests require a portable command. Supply a narrow PATH for
    // GUI hosts in the user's private copy, leaving the download unmodified.
    const config=await readJSON(join(out,'mcp.json'));
    const mcp=config.mcpServers.timeline;
    const system=process.platform==='win32' ? [join(process.env.SystemRoot||'C:\\Windows','System32')] : ['/usr/bin','/bin'];
    mcp.env={PATH:[dirname(process.execPath),...system].join(delimiter),
      ...(process.env.CODEX_BINARY ? {CODEX_BINARY:cli} : {TIMELINE_CLI_HINT:cli})};
    await writeJSON(join(out,'mcp.json'),config);
    if (old) {
      await copyRecords(original,snapshot);
      run('remove',legacyId);
      removed=true;
    }
    if (replace) await rename(target,backup);
    await rename(stage,target);
    swapped=true;
    if (!current) {
      run('marketplace','add',target);
      registered=true;
    }
    run('add',id);
    added=true;
    const result=installed().find(p=>p.pluginId===id);
    if (!result?.installed || !result.enabled || result.version!==manifest.version)
      throw Error('未能确认插件已启用。 / Could not verify installation.');
    const data=await registeredData(cli,name,plugin,result.version);
    if (old) await copyRecords(snapshot,data);
    if (localOnly) {
      const status=execFileSync(process.execPath,[join(root,'background.mjs'),'disable'],{
        cwd:home,env:{...process.env,CODEX_BINARY:cli},encoding:'utf8',timeout:35000
      });
      if (!status.includes('background: false')) throw Error('请先确认后台模型已关闭。 / Check background settings before opening a panel.');
    }
    done=true;
    if (old) console.log('已迁移原有摘要和设置，请重新打开时间线。 / Reopen the panel to use your existing summaries and settings.');
    console.log('✓ 已安装并启用 / Installed and enabled  '+id+'  v'+result.version);
    if (!localOnly && !(await checkSupport(cli).catch(()=>false))) {
      console.log('⚠ 未确认后台模型所需的工具隔离。可使用本地归纳，请更新 Codex 或用 CODEX_BINARY 指定兼容的 CLI。');
      console.log('Background isolation unconfirmed. Local summaries work. Update Codex or specify a compatible CLI with CODEX_BINARY.');
    }
    console.log('在本地会话右侧新建标签页，选择「对话时间线」。 / In a local chat, open a side tab and select 对话时间线.');
  } catch (e) {
    if (done) throw e;
    if (added && !previous) {
      try { run('remove',id); } catch { console.warn('Check installation: '+id); }
    }
    if (registered) {
      try { run('marketplace','remove',name); } catch { console.warn('Check marketplace: '+name); }
    }
    if (swapped) await rename(target,stage);
    if (await exists(backup)) await rename(backup,target);
    if (removed) {
      run('add',legacyId);
      await copyRecords(snapshot,original);
      removed=false;
    }
    throw e;
  } finally {
    // Never discard the old files if restoration itself failed.
    if (done || (!removed && !await exists(backup))) await rm(work,{recursive:true,force:true});
  }
}
install().catch(error=>{
  console.error('操作未完成 / Operation failed',error.stderr?.trim() || error.message);
  process.exitCode=1;
});
