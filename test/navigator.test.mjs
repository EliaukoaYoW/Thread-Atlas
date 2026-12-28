import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHmac, randomBytes } from 'node:crypto';
import { mkdtemp, writeFile, rm, symlink, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { references } from '../plugins/timeline/navigate.mjs';
import { pairFile, readPair, remoteRoute } from '../plugins/timeline/navigator.mjs';
import { updatePair } from '../plugins/timeline/pair.mjs';

const pair={secret:randomBytes(32).toString('hex'),expires:Date.now()+60000};
const rows=[
  {question:'先看看原来的检索流程',answer:'按现有配置，实时索引已开启。',promptCount:2},
  {question:'可以比较两种索引的查询耗时吗',answer:'联合索引更快。'}
];
const id='00112233-4455-6677-8899-aabbccddeeff';
function route(turns,round=1,p=pair) {
  return remoteRoute(id,turns,references(id,turns,round,round)[0],p);
}
test('a one-time signed route contains no prompt, answer, key, or session token',()=>{
  const packet=route(rows,2);
  assert.equal(packet.status,'route');
  assert.match(packet.wire,/^atv1-[a-f0-9]{32}-\d+-[a-f0-9]{32}-2-2-3-3 atq-2-/);
  const sign=s=>createHmac('sha256',Buffer.from(pair.secret,'hex')).update(s).digest('hex');
  assert.equal(packet.signature,sign(packet.wire));
  assert.notEqual(packet.signature,sign(packet.wire+' '));
  for (const s of [pair.secret,id,rows[1].question,rows[0].answer,references(id,rows,2,2)[0].key])
    assert(!JSON.stringify(packet).includes(s));
  assert.notEqual(packet.wire,route(rows,2).wire);
  assert.throws(()=>remoteRoute('wrong',rows,references(id,rows,2,2)[0],pair),/已变化/);
  assert.equal(route(rows,1,null).status,'not-paired');
  assert.equal(route(rows,1,{...pair,expires:0}).status,'not-paired');
  assert.equal(route(rows,1,{...pair,thread:'10112233-4455-6677-8899-aabbccddeeff'}).status,'not-paired');
});
test('sensitive, ambiguous, and unfinished targets cannot trigger automatic scrolling',()=>{
  for (const row of [{...rows[0],pending:true},{...rows[0],answer:'password=test'},
    {...rows[0],index:{sensitive:true}},{...rows[0],question:'token&#x3D;example'}])
    assert.deepEqual(route([row]),{status:'no-phrase'});
  assert.equal(route([rows[0],{...rows[1],question:'**'+rows[0].question+'**'}]).status,'ambiguous');
  assert.equal(route([rows[0],rows[0]]).status,'ambiguous');
  assert.equal(route([rows[0],{...rows[0],pending:true}]).status,'ambiguous');
});
test('a bounded guide for a long conversation only reopens the selected record',()=>{
  const turns=Array.from({length:1100},(_,i)=>({question:'验证远程对话索引第 '+i+' 项',answer:'长会话测试完成。'}));
  const reads=[];
  const packet=route(turns.map((row,i)=>({...row,index:{signature:String(i),load(){reads.push(i);return row;}}})),33);
  assert.deepEqual(reads,[32]);
  assert.equal(packet.status,'route');
  assert(packet.wire.length<=24576 && packet.wire.split(' ').length<=513);
  assert.match(packet.wire,/ atq-33-/);
  assert.match(packet.wire,/ atq-1-/);
  assert.match(packet.wire,/ atq-1100-/);
});
test('pairing expires and is confined to a private regular file and requested thread',{skip:process.platform==='win32'},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'navigator-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,pairFile),data={...pair,thread:id};
  await writeFile(file,JSON.stringify(data),{mode:0o600});
  assert.deepEqual(await readPair(dir,id),data);
  assert.equal(await readPair(dir,id,pair.expires),null);
  assert.equal(await readPair(dir,id,pair.expires-1800001),null);
  assert.equal(await readPair(dir,'wrong'),null);
  await chmod(file,0o644);
  assert.equal(await readPair(dir,id),null);
  await rm(file);
  await writeFile(file+'.ref',JSON.stringify(data),{mode:0o600});
  await symlink(file+'.ref',file);
  assert.equal(await readPair(dir,id),null);
});

test('trial cleanup is idempotent, cannot replace an active session or close its successor',{skip:process.platform==='win32'},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'navigator-session-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const other={...pair,secret:randomBytes(32).toString('hex')};
  const open=pair=>updatePair(dir,{op:'open',pair});
  const close=pair=>updatePair(dir,{op:'close',pair});
  await assert.rejects(open({...pair,expires:0}));
  await assert.rejects(open({...pair,thread:3}));
  await assert.rejects(open({...pair,secret:'bad'}));
  await open(pair);
  assert.deepEqual(await readPair(dir,id),pair);
  await assert.rejects(open(other));
  await close(pair);
  assert.equal(await readPair(dir,id),null);
  await open(other);
  await close(pair);
  assert.deepEqual(await readPair(dir,id),other);
  await close(other);
  await close(other);
  await writeFile(join(dir,pairFile),JSON.stringify({...pair,expires:Date.now()-1}),{mode:0o600});
  await open(other);
  assert.deepEqual(await readPair(dir,id),other);
  await close(other);
});
