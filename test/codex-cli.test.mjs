import test from 'node:test';
import assert from 'node:assert/strict';
import { join, delimiter, dirname } from 'node:path';
import { linuxHost } from '../plugins/timeline/host.mjs';
import { codexCandidates, findCodex, workerEnv, workerArgs } from '../plugins/timeline/codex-cli.mjs';

const mac={platform:'darwin',env:{},userHome:'/Example User',node:'/usr/bin/node',cwd:'/project'};
test('a relocated app, user Applications and a standalone CLI can each supply Codex',()=>{
  const resources='/Volumes/Apps/ChatGPT.app/Contents/Resources';
  const paths=[resources+'/codex-cli/bin/codex','/Example User/Applications/Codex.app/Contents/Resources/codex','/tools/codex'];
  for (const wanted of paths) {
    assert.equal(findCodex({...mac,node:resources+'/cua_node/bin/node',env:{PATH:'/tools'},check:p=>p===wanted}),wanted);
  }
  const hinted='/my cli/codex';
  assert.equal(findCodex({...mac,env:{TIMELINE_CLI_HINT:hinted},check:()=>true}),hinted);
  assert.equal(findCodex({...mac,env:{TIMELINE_CLI_HINT:hinted,PATH:'/tools'},check:p=>p===paths[2]}),paths[2]);
});
test('explicit executable must exist and cannot silently downgrade to another path',()=>{
  const bin='/Applications/Local Build/codex';
  assert.equal(findCodex({...mac,env:{CODEX_BINARY:bin},check:()=>true}),bin);
  for (const arg of [bin,'./codex','node /tmp/run']) {
    assert.throws(()=>findCodex({...mac,env:{CODEX_BINARY:arg},check:p=>p!==bin}),/CODEX_BINARY/);
  }
  const seen=[];
  assert.throws(()=>findCodex({...mac,platform:'linux',env:{PATH:['','.','./tools','/project','/bin'].join(delimiter)},
    check:p=>{seen.push(p);return false;}}),/CLI/);
  assert.ok(seen.includes('/bin/codex'));
  assert.ok(!seen.includes('/project/codex') && seen.every(p=>p.startsWith('/')));
});
test('background worker arguments require ChatGPT and exclude plugins and apps on both CLI layouts',()=>{
  const env=workerEnv('/profile','/tmp',{HOME:'/home',PATH:'/unrelated',OPENAI_API_KEY:'secret',CODEX_THREAD_ID:'thread',PLUGIN_ROOT:'plugin'});
  assert.equal(env.CODEX_HOME,'/profile');
  assert.ok(env.PATH.split(delimiter).includes(dirname(process.execPath)));
  assert.doesNotMatch(JSON.stringify(env),/secret|unrelated|CODEX_THREAD_ID|PLUGIN_ROOT/);
  assert.deepEqual(workerArgs,['app-server','--listen','stdio://','-c','forced_login_method="chatgpt"','--disable','plugins','--disable','apps']);
});

const allowed=[
  'HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NO_PROXY',
  'http_proxy','https_proxy','all_proxy','no_proxy','CODEX_CA_CERTIFICATE','SSL_CERT_FILE'
];
const extra={OPENAI_API_KEY:'sensitive',CODEX_THREAD_ID:'sensitive',TOKEN:'sensitive',PATH:'sensitive',
  NODE_OPTIONS:'sensitive',SSL_CERT_DIR:'sensitive',NODE_EXTRA_CA_CERTS:'sensitive',HTTP_PROXY_EXTRA:'sensitive'};
const network=Object.fromEntries(allowed.map(k=>[k,k+'=test']));
const fakeHost={
  platform:'linux',parent:()=>42,uid:7,stat:path=>({uid:path==='/proc/42'?7:0}),
  readlink:path=>path==='/proc/42/exe'?'/opt/editor/codex':'',
  read:path=>{
    if (path!=='/proc/42/environ') throw Error('wrong file');
    return Buffer.from(Object.entries({...extra,...network}).map(([k,v])=>k+'='+v+'\0').join(''));
  }
};

test('only direct Linux Codex parents can supply network settings, including after replacement',()=>{
  const expected={cli:'/opt/editor/codex',env:network};
  assert.deepEqual(linuxHost(fakeHost),expected);
  assert.deepEqual(linuxHost({...fakeHost,readlink:()=>expected.cli+' (deleted)'}),expected);
  const denied=()=>{throw Error('sensitive');};
  let reads=0;
  for (const overrides of [
    {platform:'darwin'}, {parent:()=>1}, {stat:denied}, {stat:()=>({uid:8})}, {readlink:denied},
    {readlink:()=>'/bin/not-codex'}, {readlink:()=>'relative/codex'}
  ]) assert.deepEqual(linuxHost({...fakeHost,...overrides,read:()=>{reads++;return Buffer.alloc(0);}}),{});
  assert.equal(reads,0);
  assert.deepEqual(linuxHost({...fakeHost,read:denied}),{});
  let pid=42;
  assert.deepEqual(linuxHost({...fakeHost,parent:()=>pid++}),{});
  let links=0;
  assert.deepEqual(linuxHost({...fakeHost,readlink:()=>++links===1?expected.cli:'/bin/other'}),{});
});

test('worker passes only the specified proxy and CA keys and keeps an explicit empty override',()=>{
  const base=workerEnv('/profile','/tmp',{});
  assert.deepEqual(workerEnv('/profile','/tmp',extra,extra),base);
  assert.deepEqual(workerEnv('/profile','/tmp',{...extra,...network}),{...base,...network});
  assert.deepEqual(workerEnv('/profile','/tmp',{...extra,HTTPS_PROXY:'',no_proxy:'override'},linuxHost(fakeHost).env),
    {...base,...network,HTTPS_PROXY:'',no_proxy:'override'});
});

test('worker CLI order respects pins, host, hint and existing safe search paths',()=>{
  const parent='/parent/codex',hint='/hint/codex',path='/tools/codex',pin='/custom/codex';
  const env={PATH:'/tools',TIMELINE_CLI_HINT:hint};
  const options={platform:'linux',parent,env,check:p=>[parent,hint,path,pin].includes(p)};
  assert.deepEqual([...codexCandidates(options)],[parent,hint,path]);
  assert.deepEqual([...codexCandidates({...options,parent:'/missing/codex'})],[hint,path]);
  assert.deepEqual([...codexCandidates({...options,platform:'darwin'})],[hint,path]);
  for (const [key,wanted] of [[pin,pin],['codex',path]])
    assert.deepEqual([...codexCandidates({...options,env:{...env,CODEX_BINARY:key}})],[wanted]);
});
