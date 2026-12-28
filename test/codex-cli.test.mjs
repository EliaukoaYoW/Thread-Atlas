import test from 'node:test';
import assert from 'node:assert/strict';
import { join, delimiter, dirname } from 'node:path';
import { findCodex, workerEnv, workerArgs } from '../plugins/thread-timeline/codex-cli.mjs';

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
