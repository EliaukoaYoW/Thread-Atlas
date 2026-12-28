// Exercise the shipped zip with a fresh profile. No model calls or real transcripts.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { realpathSync, mkdirSync, writeFileSync, mkdtempSync, readFileSync, renameSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { findCodex } from '../plugins/timeline/codex-cli.mjs';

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
  const manifest=json('plugins/timeline/plugin.json');
  const catalog=json('.agents/plugins/marketplace.json');
  assert.equal(catalog.name,market);
  assert.deepEqual(catalog.plugins.map(p=>p.name),['timeline']);
  const id='timeline@'+market;
  const launch=(...args)=>run(join(dir,'Install.command'),args);
  const state=()=>run(process.execPath,[join(dir,'background.mjs'),'status']);
  const verify=()=>{
    const servers=JSON.parse(run(cli,['mcp','list','--json']));
    const timelines=servers.filter(s=>s.name==='timeline');
    assert.equal(timelines.length,1);
    const {transport:t}=timelines[0];
    assert.equal(t.command,'node');
    assert.ok(t.env.PLUGIN_DATA.startsWith(env.CODEX_HOME+'/'));
    assert.equal(t.args[0],join(env.CODEX_HOME,'plugins/cache',market,'timeline',manifest.version,'server.mjs'));
    const input=['initialize','tools/list','resources/list'].map((method,i)=>
      JSON.stringify({jsonrpc:'2.0',method,id:i+1,params:{}})+'\n').join('');
    const output=run(t.command,t.args,{cwd:t.cwd,env:{HOME:temp,...t.env},input,stdio:'pipe'});
    const [a,b,c]=output.trim().split('\n').map(line=>JSON.parse(line).result);
    assert.equal(a.serverInfo.name,'timeline');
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

  // Simulate a managed v0.27 installation in a separate profile. No private
  // history or network access is needed to test the plugin ID transition.
  renameSync(dir+'-moved',dir);
  env.CODEX_HOME=join(temp,'previous profile');
  const original=join(env.CODEX_HOME,'timeline-install',market);
  const legacy='thread-timeline', oldId=legacy+'@'+market;
  const save=(file,data)=>{
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file,JSON.stringify(data));
  };
  const spec=catalog.plugins[0];
  spec.name=legacy;
  spec.source.path='./plugins/'+legacy;
  save(join(original,'.agents/plugins/marketplace.json'),catalog);
  save(join(original,'.timeline-install.json'),{id:oldId,version:'0.27.0'});
  const prior=join(original,'plugins',legacy);
  save(join(prior,'plugin.json'),{...manifest,name:legacy,version:'0.27.0'});
  save(join(prior,'mcp.json'),json('plugins/timeline/mcp.json'));
  writeFileSync(join(prior,'server.mjs'),'');
  run(cli,['plugin','marketplace','add',original]);
  run(cli,['plugin','add',oldId]);
  const pluginData=()=>JSON.parse(run(cli,['mcp','list','--json'])).find(s=>s.name==='timeline').transport.env.PLUGIN_DATA;
  const prev=pluginData(), key='00000000-0000-7000-8000-000000000001';
  const record=key+'.automatic.json';
  save(join(prev,'background.json'),{enabled:false});
  save(join(prev,record),[{question:'Example issue'}]);
  save(join(prev,'overview',key+'.json'),{collapsed:true});
  save(join(prev,'unrelated.json'),{});
  const read=file=>JSON.parse(readFileSync(file,'utf8'));
  const source=join(dir,'plugins/timeline/mcp.json');
  const config=read(source);
  const invalid=JSON.parse(JSON.stringify(config));
  invalid.mcpServers.timeline.args=['missing.mjs'];
  save(source,invalid);
  assert.throws(()=>launch());
  assert.equal(pluginData(),prev);
  assert.equal(read(join(prev,'background.json')).enabled,false);
  save(source,config);
  assert.ok(launch().includes(id));
  verify();
  const next=pluginData();
  assert.match(state(),/background: false/);
  assert.deepEqual(read(join(next,record)),read(join(prev,record)));
  assert.deepEqual(read(join(next,'overview',key+'.json')),{collapsed:true});
  assert.ok(!readdirSync(next).includes('unrelated.json'));
  const active=JSON.parse(run(cli,['plugin','list','--marketplace',market,'--json'])).installed;
  assert.deepEqual(active.map(p=>p.pluginId),[id]);
  console.log('PASS — failed upgrade restored previous installation, then migrated records and opt-out to '+id);
  save(join(next,'navigator','enabled'),true);
  save(join(next,'navigator','trust-'+'a'.repeat(64)),{});
  save(join(next,'navigator','atlas-navigator'),'fixture');
  save(join(next,'navigator-key.json'),{});
  assert.ok(launch('--uninstall').includes('Uninstalled'));
  assert.deepEqual(read(join(next,record)),[{question:'Example issue'}]);
  assert.equal(read(join(next,'background.json')).enabled,false);
  assert.ok(!readdirSync(next).some(name=>name.startsWith('navigator')));
  assert.ok(!JSON.parse(run(cli,['mcp','list','--json'])).some(s=>s.name==='timeline'));
  console.log('PASS — managed removal clears assistant and trust while keeping summary data');
} finally {
  rmSync(temp,{recursive:true,force:true});
}
