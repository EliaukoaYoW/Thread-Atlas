import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {stagePlugin} from '../plugins/timeline/install-update.mjs';

test('a portable update cannot remove an installed Mac helper but is valid on Linux',
  {skip:process.platform==='win32'},async t=>{
  const root=await mkdtemp(join(tmpdir(),'atlas-stage-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const source=join(root,'installed'),prefix='Thread-Atlas/plugins/timeline/';
  const version='0.31.4';
  const files={
    'plugin.json':JSON.stringify({name:'timeline',version}),
    'mcp.json':JSON.stringify({mcpServers:{timeline:{command:'node'}}}),
    'server.mjs':'// stable entry','runtime.mjs':'// runtime','updates.mjs':'// updates',
    'panel.html':'<main></main>','assets/timeline.svg':'<svg/>','assets/timeline.png':'png'
  };
  await mkdir(join(root,prefix,'assets'),{recursive:true});
  await mkdir(source);
  for (const [name,body] of Object.entries(files)) await writeFile(join(root,prefix,name),body);
  for (const name of ['mcp.json','server.mjs']) await writeFile(join(source,name),files[name]);
  for (const arch of ['arm64','x64']) await writeFile(join(source,'navigator-'+arch+'.mjs'),'installed');
  const zip=execFileSync('zip',['-q','-',...Object.keys(files).map(name=>prefix+name)],{cwd:root,timeout:4000});
  const stage=platform=>stagePlugin(join(root,platform),zip,version,source,platform);
  const message='新版定位助手缺失或不兼容，已保留当前版本。';
  await assert.rejects(stage('darwin'),{message,updateMessage:message});
  assert.equal(await readFile(join(source,'navigator-arm64.mjs'),'utf8'),'installed');
  const folder=await stage('linux');
  assert.equal(await readFile(join(folder,'mcp.json'),'utf8'),files['mcp.json']);
});
