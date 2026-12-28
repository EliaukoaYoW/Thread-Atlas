// Offline integration test, run with a real Codex CLI and a packaged release.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { findCodex } from '../plugins/timeline/codex-cli.mjs';

const temp=realpathSync(mkdtempSync(join(tmpdir(),'atlas-upgrade-')));
const cli=findCodex(),home=join(temp,'Test profile');
const archive=resolve(process.argv[2] || 'dist/thread-atlas.zip');
const update=process.platform==='linux'?join(dirname(archive),'thread-atlas-linux-update.zip'):archive;
const zip=readFileSync(update);
const run=(cmd,args)=>execFileSync(cmd,args,{cwd:temp,encoding:'utf8',timeout:60000,stdio:['ignore','pipe','pipe']});
const json=file=>JSON.parse(readFileSync(file,'utf8'));
const cache=v=>join(home,'plugins/cache/thread-atlas/timeline',v);
const marker=join(home,'timeline-install/thread-atlas/.timeline-install.json');
try {
  for (const key of Object.keys(process.env))
    if (/^(?:CODEX_THREAD_ID|PLUGIN_|OPENAI_|TIMELINE_)/.test(key)) delete process.env[key];
  Object.assign(process.env,{HOME:temp,CODEX_HOME:home,CODEX_BINARY:cli});
  run('unzip',['-q',archive]);
  const root=join(temp,'Thread-Atlas'),path=join(root,'plugins/timeline/plugin.json');
  const {version}=json(path),previous='0.0.1';
  writeFileSync(path,JSON.stringify({...json(path),version:previous}));
  run(process.execPath,[join(root,'install.mjs'),'--local-only']);
  const config=readFileSync(join(cache(previous),'mcp.json'));
  const data=()=>JSON.parse(run(cli,['mcp','list','--json'])).find(s=>s.name==='timeline').transport.env.PLUGIN_DATA;
  const target=data();
  const prefs=join(target,'preferences.json');
  writeFileSync(prefs,JSON.stringify({quality:'deep',grouping:'strict',frequency:'normal'}));
  process.env.PLUGIN_DATA=target;
  const {dispatch,dispose}=await import(pathToFileURL(join(cache(previous),'runtime.mjs')));
  const call=async args=>(await dispatch('tools/call',{name:'timeline_refresh',
    arguments:{panelBuild:'sample',...args},_meta:{threadId:'00000000-0000-7000-8000-000000000001'}},
    {build:'sample'}))._meta.timeline;
  const check={action:'check'};
  const requests=[];
  globalThis.fetch=async url=>{
    requests.push(url);
    if (url.endsWith('/latest')) return new Response(null,{status:302,headers:{location:'https://github.com/EliaukoaYoW/Thread-Atlas/releases/tag/v'+version}});
    if (url.endsWith('/'+basename(update)+'.sha256')) return new Response(readFileSync(update+'.sha256'));
    if (url.endsWith('/'+basename(update))) return new Response(zip);
    throw Error('Unexpected request');
  };
  assert.equal((await call({settings:{}})).release.current,previous);
  assert.ok((await call({update:check,panelBuild:'old'})).error);
  assert.ok((await call({update:check,force:true})).error);
  assert.equal(requests.length,0);
  const attempt=async()=>{
    const offer=await call({update:check});
    assert.ok(offer.ticket,JSON.stringify(offer));
    return call({update:{action:'install',ticket:offer.ticket}});
  };
  // Fail just the first registration. The previous release must remain usable.
  const wrapper=join(temp,'fail-once');
  writeFileSync(wrapper,'#!/bin/sh\nif test "$2" = add && mkdir "$HOME/failed" 2>/dev/null; then exit 1; fi\nexec "$REAL_CLI" "$@"\n',{mode:0o700});
  Object.assign(process.env,{REAL_CLI:cli,CODEX_BINARY:wrapper});
  assert.match((await attempt()).error,/已恢复原版本/);
  assert.equal(json(marker).version,previous);
  assert.deepEqual(readFileSync(join(cache(previous),'mcp.json')),config);
  process.env.CODEX_BINARY=cli;
  assert.deepEqual(await attempt(),{status:'installed',version});
  assert.equal(json(marker).version,version);
  assert.deepEqual(readFileSync(join(cache(version),'mcp.json')),config);
  if (process.platform==='linux') {
    for (const arch of ['arm64','x64'])
      assert.throws(()=>readFileSync(join(cache(version),'navigator-'+arch+'.mjs')),{code:'ENOENT'});
    assert.ok(readFileSync(join(cache(version),'navigator.mjs')).length);
  }
  assert.equal(data(),target);
  assert.equal(json(prefs).quality,'deep');
  assert.equal(json(join(target,'background.json')).enabled,false);
  dispose();
  console.log('PASS: app-only RPC, rollback, verified upgrade, CLI configuration, data and opt-out');
} finally {
  rmSync(temp,{recursive:true,force:true});
}
