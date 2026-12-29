import { execFile } from 'node:child_process';
import { isDeepStrictEqual, promisify } from 'node:util';
import { mkdir, mkdtemp, readdir, readFile, writeFile, realpath, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { findCodex } from './codex-cli.mjs';
import { managed, compareVersions } from './updates.mjs';
import { packagedHelper } from './desktop-assistant.mjs';

const execute=promisify(execFile);
const id='timeline@thread-atlas';
const json=async path=>JSON.parse(await readFile(path,'utf8'));
function fail(message) {
  throw Object.assign(Error(message),{updateMessage:message});
}

// Read individual regular files from the verified archive. Never extract an
// archive path directly, invoke a bundled installer or change the MCP command.
export async function stagePlugin(work,zip,next,source,platform=process.platform) {
  const folder=join(work,'next');
  await mkdir(join(folder,'assets'),{recursive:true,mode:0o700});
  await writeFile(join(work,'release.zip'),zip,{flag:'wx',mode:0o600});
  const read=async (...args)=>(await execute('/usr/bin/unzip',args,{cwd:work,encoding:'buffer',
    env:{LC_ALL:'C'},maxBuffer:1024*1024,timeout:4000})).stdout;
  const prefix='Thread-Atlas/plugins/timeline/';
  const list=(await read('-Z1','release.zip')).toString().trimEnd().split('\n')
    .filter(path=>path.startsWith(prefix)).map(path=>path.slice(prefix.length));
  if (list.length>96 || new Set(list).size!==list.length ||
      !list.every(path=>/^(?:[a-z0-9-]+\.m?js|(?:plugin|mcp)\.json|panel\.html|assets\/timeline\.(?:png|svg))$/.test(path)) ||
      !['plugin.json','mcp.json','runtime.mjs','updates.mjs','server.mjs','panel.html','assets/timeline.svg','assets/timeline.png'].every(n=>list.includes(n)))
    fail('发行包结构已变化，请从原安装来源更新。');
  let total=0;
  for (const name of list) {
    const content=await read('-p','release.zip',prefix+name);
    if (!content.length || (total+=content.length)>12*1024*1024) fail('发行包内容异常，已停止更新。');
    await writeFile(join(folder,name),content,{flag:'wx',mode:0o600});
  }
  const manifest=await json(join(folder,'plugin.json'));
  // The first Linux upgrade from a full installer drops both Mac binaries.
  // Never accept a partial pair, or strip a Mac installation of its helper.
  const arches=['arm64','x64'];
  const hasNative=files=>arches.some(arch=>files.includes('navigator-'+arch+'.mjs'));
  if (hasNative(list) || (platform!=='linux' && hasNative(await readdir(source)))) {
    try {for (const arch of arches) await packagedHelper(folder,arch);}
    catch {fail('新版定位助手缺失或不兼容，已保留当前版本。');}
  }
  const config=await readFile(join(source,'mcp.json'));
  const portable=JSON.parse(config);
  delete portable.mcpServers.timeline.env;
  if (manifest.name!=='timeline' || manifest.version!==next ||
      !isDeepStrictEqual(portable,await json(join(folder,'mcp.json'))) ||
      !(await readFile(join(folder,'server.mjs'))).equals(await readFile(join(source,'server.mjs'))))
    fail('新版需要更改启动方式，请使用完整安装包。');
  await writeFile(join(folder,'mcp.json'),config);
  return folder;
}

export async function installUpdate({home,version,next,zip}) {
  if (compareVersions(next,version)<=0) fail('仅允许安装更高版本。');
  const base=await realpath(home),market=join(base,'timeline-install','thread-atlas');
  const source=join(market,'plugins','timeline'), marker=join(market,'.timeline-install.json');
  const cli=findCodex();
  const run=async args=>JSON.parse((await execute(cli,['plugin',...args,'--json'],{
    cwd:base,timeout:15000,env:{...process.env,CODEX_HOME:home},maxBuffer:4*1024*1024})).stdout);
  const registered=async expected=>(await run(['list','--marketplace','thread-atlas'])).installed
    .some(p=>p.pluginId===id && p.version===expected && p.enabled && p.installed);
  const lock=join(market,'.updating');
  try { await mkdir(lock,{mode:0o700}); }
  catch { fail('无法锁定安装目录，请确认没有其他更新正在进行。'); }
  let work,swapped=false,keep=false;
  try {
    if (!await managed(home,version) || await realpath(source)!==source ||
        (await json(join(source,'plugin.json'))).version!==version || !await registered(version))
      fail('安装版本已变化，请刷新后再试。');
    const registry=(await run(['marketplace','list'])).marketplaces.find(m=>m.name==='thread-atlas');
    if (!registry || await realpath(registry.root)!==market) fail('安装来源已变化，请从原来源更新。');
    work=await mkdtemp(join(market,'.update-'));
    const folder=await stagePlugin(work,zip,next,source);
    const backup=join(work,'prior');
    await writeFile(join(work,'marker'),JSON.stringify({id,version:next},null,2)+'\n',{mode:0o600});
    await rename(source,backup);
    try {
      await rename(folder,source);
      swapped=true;
      await run(['add',id]);
      const cache=join(base,'plugins/cache/thread-atlas/timeline',next);
      if (!await registered(next) || !(await readFile(join(cache,'mcp.json'))).equals(await readFile(join(backup,'mcp.json'))))
        throw Error('Registration failed');
      await rename(join(work,'marker'),marker);
    } catch {
      try {
        if (swapped) await rename(source,folder);
        await rename(backup,source);
        if (swapped) await run(['add',id]);
        if (!await registered(version)) throw Error('Recovery failed');
      } catch {
        keep=true;
        fail('未能确认恢复结果，已保留备份。请检查插件安装状态。');
      }
      fail('更新未完成，已恢复原版本。');
    }
  } finally {
    if (work && !keep) await rm(work,{recursive:true,force:true}).catch(()=>{});
    await rm(lock,{recursive:true,force:true}).catch(()=>{});
  }
}
