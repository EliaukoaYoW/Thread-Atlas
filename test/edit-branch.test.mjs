import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, appendFile, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createReader} from '../plugins/timeline/transcript.mjs';
import {fullTurn,turnSignature,revisionOf} from '../plugins/timeline/turn-data.mjs';
import {coverage} from '../plugins/timeline/backfill.mjs';
import {entriesFor} from '../plugins/timeline/summary.mjs';
import {createSleep} from '../plugins/timeline/sleep.mjs';

const id='01a2b04f-f600-7000-a000-000000000001';
const other='01a2b04f-f600-7000-a000-000000000002';
const time='2026-12-26T12:00:00Z';
const line=(payload,type='event_msg',timestamp=time)=>JSON.stringify({type,timestamp,payload})+'\n';
const header=(extra={})=>line({id,session_id:id,creator_account_id:'owner',history_mode:'paginated',...extra},'session_meta');
const cut=(prefix,override={})=>({thread_id:id,end_byte_offset:Buffer.byteLength(prefix),
  end_ordinal_exclusive:prefix.split('\n').length-1,...override});
const edit=(prefix,extra={})=>header({history_base:cut(prefix),...extra});
const start=(turn_id,question,trigger='composer')=>
  line({type:'task_started',turn_id,turn_attribution:{turn_trigger:trigger}})+
  line({type:'item_completed',turn_id,item:{type:'UserMessage',content:[{type:'text',text:question}]}});
const done=(turn_id,answer='完成 '+turn_id)=>line({type:'task_complete',turn_id,last_agent_message:answer});
const aborted=(turn_id,when)=>line({type:'turn_aborted',turn_id,reason:'interrupted'},'event_msg',when);
const turn=(key,question='问题 '+key)=>start(key,question)+done(key);
const trigger='edit_user_message';

async function setup(t) {
  const root=await mkdtemp(join(tmpdir(),'atlas-edit-'));
  const folder=join(root,'sessions','2026','12','26');
  await mkdir(folder,{recursive:true});
  const read=createReader(root);
  t.after(async()=>{read.clear();await rm(root,{recursive:true,force:true});});
  const file=(n=0,dir=folder)=>join(dir,'rollout-2026-12-'+dir.slice(-2)+'T12-00-0'+n+'-'+id+(n?'_'+other.slice(0,-1)+n:'')+'.jsonl');
  return {root,file,read};
}

test('editing an interrupted seventh prompt replaces the abandoned suffix and keeps the six prior summaries',async t=>{
  const {file,read}=await setup(t);
  const prefix=header()+line({text:'大'.repeat(90000)},'response_item')+
    Array.from({length:6},(_,i)=>turn('original'+i,'问题'+i+'很长'.repeat(160))).join('');
  const original=prefix+start('old','中断的问题')+aborted('old',new Date().toISOString());
  await writeFile(file(),original);
  const before=await read(id);
  assert.equal(before.length,7);
  assert.equal(before.at(-1).aborted,true);
  assert.equal(read.stamp(id),undefined);
  const filled=before.map((v,i)=>({round:i+1,signature:turnSignature(v),question:'原始标题'+i,action:'',outcome:'完成',state:'已处理'}));
  const updated='修改后的提问'.repeat(100);
  const segment=edit(prefix)+line({type:'thread_settings_applied'})+start('new',updated,trigger);
  await writeFile(file(1),segment);
  const active=await read(id);
  assert.equal(active.busy,true);
  assert.equal(active.length,7);
  assert.equal(active[6].pending,true);
  assert.equal(active[6].question,updated);
  await appendFile(file(1),done('new','新的完整回答'.repeat(300))+turn('next'));
  const after=await read(id);
  assert.equal(after.length,8);
  assert.equal(after.busy,false);
  assert.equal(after.some(v=>v.aborted),false);
  assert.deepEqual(after.slice(0,6).map(turnSignature),before.slice(0,6).map(turnSignature));
  assert.deepEqual(after.slice(6).map(v=>v.turnId),['new','next']);
  assert.equal(fullTurn(after[6]).question,updated);
  assert.equal(fullTurn(after[6]).answer,'新的完整回答'.repeat(300));
  for (const v of after) assert.equal(turnSignature(fullTurn(v)),turnSignature(v));
  const index=coverage(after,{filled});
  assert.deepEqual([...index.covered],[1,2,3,4,5,6]);
  assert.deepEqual(index.missing,[7,8]);
  assert.ok(entriesFor(after,index).every(n=>n.state!=='已中断'));
  assert.equal(read.stamp(id).file,file(1));
  assert.equal(revisionOf(await read(id,{force:true})),revisionOf(after));
  assert.equal(await readFile(file(),'utf8'),original);
});

test('an idle panel sees a new branch even if its watched file never changed',async t=>{
  const {root,file,read}=await setup(t);
  const prefix=header()+turn('kept');
  await writeFile(file(),prefix+turn('replaced'));
  await read(id);
  const sleep=createSleep({dir:root});
  t.after(()=>sleep.clear());
  const slot=await sleep.begin(id,'watch',read.stamp(id));
  assert.ok(await sleep.enter(slot,{revision:'a',due:Infinity}));
  assert.equal((await sleep.peek(id,'watch','a')).unchanged,true);
  const nextDay=join(root,'sessions','2026','12','29');
  await mkdir(nextDay);
  await writeFile(file(1,nextDay),edit(prefix)+turn('replacement'));
  assert.equal(await sleep.peek(id,'watch','a'),undefined);
  assert.deepEqual((await read(id)).map(v=>v.turnId),['kept','replacement']);
});

test('repeated edits inherit each physical prefix once and can also cut back to the original',async t=>{
  const {file,read}=await setup(t);
  const first=header()+turn('one','一'.repeat(900))+turn('two');
  const second=edit(first)+turn('three');
  await writeFile(file(),first+turn('stale1'));
  await writeFile(file(1),second+turn('stale2'));
  await writeFile(file(2),edit(second)+turn('four'));
  assert.deepEqual((await read(id)).map(v=>fullTurn(v).turnId),['one','two','three','four']);
  await writeFile(file(3),edit(first)+turn('other'));
  assert.deepEqual((await read(id)).map(v=>fullTurn(v).turnId),['one','two','other']);
  await writeFile(file(4),edit('')+turn('restarted'));
  assert.deepEqual((await read(id)).map(v=>v.turnId),['restarted']);
});

test('partial, mismatched or foreign edit boundaries never mix chat histories',async t=>{
  const {file,read}=await setup(t);
  const prefix=header()+turn('kept');
  await writeFile(file(),prefix+turn('old'));
  for (const boundary of [{thread_id:other},{end_byte_offset:Buffer.byteLength(prefix)-1},
    {end_ordinal_exclusive:1},{end_byte_offset:-1},{end_ordinal_exclusive:0}]) {
    await writeFile(file(1),header({history_base:cut(prefix,boundary)})+turn('wrong'));
    await assert.rejects(read(id),/编辑/);
  }
  for(const extra of [{creator_account_id:'different'},{id:other},{history_base:null}]) {
    await writeFile(file(1),edit(prefix,extra)+turn('wrong'));
    await assert.rejects(read(id),/编辑/);
  }
  const data=edit(prefix)+turn('valid');
  await writeFile(file(1),data.slice(0,40));
  await assert.rejects(read(id),/未读到/);
  await appendFile(file(1),data.slice(40,-2));
  assert.equal((await read(id)).busy,true);
  await appendFile(file(1),data.slice(-2));
  assert.deepEqual((await read(id)).map(v=>v.turnId),['kept','valid']);
});

test('a real interruption stays visible, plain resends and in-file rollbacks keep host semantics',async t=>{
  const {file,read}=await setup(t);
  await writeFile(file(),header()+start('stop','同一问题')+aborted('stop')+turn('separate','同一问题'));
  assert.deepEqual((await read(id)).map(v=>v.aborted),[true,false]);
  await appendFile(file(),line({type:'thread_rolled_back',num_turns:2})+turn('edit'));
  assert.deepEqual((await read(id)).map(v=>v.turnId),['edit']);
});

const Database=process.getBuiltinModule?.('node:sqlite')?.DatabaseSync;
test('the read-only active pointer wins over filename order and switching back invalidates the cache',{skip:!Database},async t=>{
  const {root,file,read}=await setup(t);
  const prefix=header()+turn('original');
  await writeFile(file(),prefix+turn('tail'));
  await writeFile(file(1),edit(prefix)+turn('first'));
  await writeFile(file(2),edit(prefix)+turn('latest'));
  const db=new Database(join(root,'state_5.sqlite'));
  t.after(()=>db.close());
  db.exec('CREATE TABLE threads(id TEXT PRIMARY KEY,rollout_path TEXT)');
  const select=path=>db.prepare('INSERT OR REPLACE INTO threads VALUES (?,?)').run(id,path);
  select(file(1));
  assert.equal((await read(id)).at(-1).turnId,'first');
  const stamp=read.stamp(id);
  select(file());
  assert.equal(await stamp.isCurrent(),false);
  assert.equal((await read(id)).at(-1).turnId,'tail');
  select(file().replace(id,other));
  await assert.rejects(read(id),/索引/);
  select(join(root,'elsewhere',file().split('/').at(-1)));
  await assert.rejects(read(id),/索引/);
});
