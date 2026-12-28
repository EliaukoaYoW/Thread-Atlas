// Exercise the shipped zip with a fresh profile. No model calls or real transcripts.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { realpathSync, mkdtempSync, readFileSync, renameSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { findCodex } from '../plugins/thread-timeline/codex-cli.mjs';

const temp=realpathSync(mkdtempSync(join(tmpdir(),'timeline-release-')));
const cli=findCodex();
const env={...process.env, HOME:temp, CODEX_HOME:join(temp,'空白 用户')};
for (const key of Object.keys(env)) {
  if (/^(?:CODEX_THREAD_ID|PLUGIN_|OPENAI_|TIMELINE_)/.test(key)) delete env[key];
}
const run=(cmd,args,options={})=>execFileSync(cmd,args,{
  cwd:temp,env,encoding:'utf8',timeout:65000,stdio:['ignore','pipe','pipe'],...options});
try {
  const market='thread-atlas';
  const archive=process.argv[2];
  if (archive) run('unzip',['-q',resolve(archive)]);
  else {
    run('python3',[resolve('scripts/package_release.py'),'--out',temp]);
    run('unzip',['-q',readdirSync(temp).find(file=>file.endsWith('.zip'))]);
  }
  const dir=join(temp,'解压 目录');
  renameSync(join(temp,'Thread-Atlas'),dir);
  const json=path=>JSON.parse(readFileSync(join(dir,path),'utf8'));
  const manifest=json('plugins/thread-timeline/plugin.json');
  const catalog=json('.agents/plugins/marketplace.json');
  assert.equal(catalog.name,market);
  assert.deepEqual(catalog.plugins.map(p=>p.name),['thread-timeline']);
  const id='thread-timeline@'+market;
  const launch=(...args)=>run(join(dir,'Install.command'),args);
  const state=()=>run(process.execPath,[join(dir,'background.mjs'),'status']);
  const verify=()=>{
    const servers=JSON.parse(run(cli,['mcp','list','--json']));
    const timelines=servers.filter(s=>s.name==='timeline');
    assert.equal(timelines.length,1);
    const {transport:t}=timelines[0];
    assert.equal(t.command,'node');
    assert.ok(t.env.PLUGIN_DATA.startsWith(env.CODEX_HOME+'/'));
    assert.equal(t.args[0],join(env.CODEX_HOME,'plugins/cache',market,'thread-timeline',manifest.version,'server.mjs'));
    const input=['initialize','tools/list','resources/list'].map((method,i)=>
      JSON.stringify({jsonrpc:'2.0',method,id:i+1,params:{}})+'\n').join('');
    const output=run(t.command,t.args,{cwd:t.cwd,env:{HOME:temp,...t.env},input,stdio:'pipe'});
    const [a,b,c]=output.trim().split('\n').map(line=>JSON.parse(line).result);
    assert.equal(a.serverInfo.version,manifest.version);
    assert.ok(b.tools.some(tool=>tool.name==='timeline_open'));
    const request={jsonrpc:'2.0',id:4,method:'resources/read',params:{uri:c.resources[0].uri}};
    const body=run(t.command,t.args,{cwd:t.cwd,env:{HOME:temp,...t.env},input:JSON.stringify(request)+'\n',stdio:'pipe'});
    assert.match(JSON.parse(body).result.contents[0].text,/id="timeline-view"/);
  };
  const localOnly=process.env.TEST_LOCAL_ONLY==='1';
  assert.ok(launch(...(localOnly ? ['--local-only'] : [])).includes(id));
  assert.ok(state().includes('background: '+!localOnly+', legacyCompanion: false'));
  verify();
  if (!localOnly) assert.ok(launch('--local-only').includes(id));
  const result=launch();
  assert.ok(result.includes(id));
  console.log(result.includes('Background isolation unconfirmed') ? 'CLI isolation unconfirmed, warning displayed' : 'CLI isolation confirmed');
  assert.match(state(),/background: false, legacyCompanion: false/);
  renameSync(dir,dir+'-moved');
  verify();
  run(cli,['plugin','remove',id]);
  run(cli,['plugin','marketplace','remove',market]);
  assert.ok(!JSON.parse(run(cli,['mcp','list','--json'])).some(s=>s.name==='timeline'));
  console.log('PASS',market,manifest.version,cli,'— archive, launch, model preferences, reinstall, relocated source, full MCP panel, uninstall');
} finally {
  rmSync(temp,{recursive:true,force:true});
}
