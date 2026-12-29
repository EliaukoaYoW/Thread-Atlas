import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setImmediate as tick,setTimeout as delay} from 'node:timers/promises';
import {searchTurns,searchRecords,searchNotes} from './search-decisions.mjs';
import {turns as interleaved,notes} from './lifecycle-example.mjs';

const root=await mkdtemp(join(tmpdir(),'atlas-panel-tasks-'));
process.env.PLUGIN_DATA=root;
process.env.CODEX_HOME=root;
process.env.CODEX_BINARY=join(root,'mock-cli');
after(()=>rm(root,{recursive:true,force:true}));
const {createScheduler}=await import('../plugins/timeline/scheduler.mjs');
const {coverage,sources,notesPath}=await import('../plugins/timeline/backfill.mjs');
const {entriesFor,organize}=await import('../plugins/timeline/summary.mjs');
const {members,revisionOf}=await import('../plugins/timeline/turn-data.mjs');
const {refinementPlan,selectRounds}=await import('../plugins/timeline/review.mjs');
const empty={automatic:[],saved:[],filled:[],titleAccess:true,autoTopics:true};
const watch='a'.repeat(24),refine={action:'refine',key:'b'.repeat(24),start:1};
const fill={action:'fill',key:'c'.repeat(24)};
const cancel=task=>({action:'cancel',key:task.key});
const result={...searchNotes[1],round:1,continues:false,evidence:'回归测试通过。',state:'已验证'};
const now=Date.now();
async function fixture(t,id,run,turns=searchTurns,source=empty) {
  let ms=now;
  const dir=join(root,id);
  await mkdir(dir);
  const s=createScheduler({dir,run,clock:()=>ms});
  t.after(s.stop);
  const base={id,watch,turns,source,revision:'initial'};
  return {s,request:(task,extra)=>s.request({...base,task,...extra}),
    pulse:(extra,advance=1000)=>{ms+=advance;return s.pulse({...base,...extra});},
    status:(action='refine')=>s.status(id,watch).find(t=>t.action===action)};
}

test('the panel has no host message or prompt-copy path, old generated commands keep their transcript offsets',async()=>{
  const panel=await readFile(new URL('../plugins/timeline/panel.html',import.meta.url),'utf8');
  assert.doesNotMatch(panel,/ui\/message|请用对话时间线|复制补齐请求|发送本条提炼请求|canRequest/);
  const housekeeping=question=>({...searchTurns[0],question,answer:'摘要已更新。'});
  const turns=[searchTurns[0],housekeeping('请用对话时间线仅整理第 1 轮，保留一个主题。保存并替换这一条摘要。'),
    housekeeping('请用对话时间线补齐本会话缺少的历史摘要，按时间顺序分批处理至完成。'),
    housekeeping('为什么要补齐历史摘要？')];
  assert.deepEqual(organize(turns).flatMap(members),[1,4]);
  assert.deepEqual(coverage(turns,empty).missing,[1,4]);
  assert.equal(turns.length,4);
});

test('one deep request for exact members, without catalogue, raw interludes or extra transcript turns',async t=>{
  const original={...empty,automatic:notes,titleAccess:true};
  const sent=[];
  const q=await fixture(t,'noncontiguous',async (payload,signal,quality)=>{
    sent.push({payload,quality});
    return [{round:1,continues:false,question:'导出重复提交与空参数保护',kind:'修复',
      action:'按请求 ID 去重，读取前检查空参数。',outcome:'三组回归测试通过。',state:'已验证',evidence:'三组回归测试通过'}];
  },interleaved,original);
  const before=revisionOf(interleaved);
  q.request(refine);
  assert.equal(q.request({...refine,key:'d'.repeat(24)})[0].key,refine.key);
  assert.equal(await q.pulse(),'running');
  await tick();
  assert.equal(q.status().state,'running');
  assert.equal(sent.length,1);
  assert.deepEqual(sent[0].payload.turns.map(t=>t.round),[1,2,3,5,6,7,8,9]);
  assert.equal(sent[0].quality,'deep');
  assert.doesNotMatch(JSON.stringify(sent),/全文搜索|catalogue|turnId|pr-turn-/);
  assert.equal(await q.pulse(),'saved');
  const source=await sources('noncontiguous');
  assert.equal(q.status().state,'saved');
  assert.deepEqual(source.saved[0].rounds,[1,2,3,5,6,7,8,9]);
  assert.deepEqual(entriesFor(interleaved,coverage(interleaved,{...original,...source,automatic:notes}))
    .map(members),[[4],[1,2,3,5,6,7,8,9]]);
  assert.equal(revisionOf(interleaved),before);
  assert.doesNotMatch(JSON.stringify(source.saved),/evidence|changeEvidence|pr-turn-/);
});

test('sensitive, opted-out and incomplete members reject the entire selection before dispatch',()=>{
  for (const change of [{index:{sensitive:true}},{question:'本轮不要记录。'},{answer:'password=private'},{aborted:true},{pending:true}]) {
    const rows=[{...searchTurns[0],...change}];
    assert.throws(()=>refinementPlan(rows,coverage(rows,empty),1));
  }
});

test('cancel, close, switch, pause and new chat activity abort the worker and ignore late success',async t=>{
  for (const mode of ['cancel','close','switch','disabled','busy','expired']) {
    let signal,complete;
    const q=await fixture(t,mode,(_,s)=>new Promise(resolve=>{signal=s;complete=resolve;}));
    q.request(refine);
    assert.equal(await q.pulse(),'running');
    if (mode==='cancel') {
      q.request(cancel(refine),{watch:'other'});
      assert.equal(signal.aborted,false);
      q.request(cancel(refine));
      assert.equal(q.status().state,'cancelled');
    } else if (mode==='close') q.s.stop();
    else if (mode==='switch') await q.pulse({id:'other'});
    else if (mode==='disabled') await q.pulse({allow:false});
    else if (mode==='busy') await q.pulse({turns:Object.assign([...searchTurns],{busy:true})});
    else await q.pulse({},31_000);
    assert.equal(signal.aborted,true,mode);
    complete([result]);
    await tick();
    await q.pulse();
    assert.deepEqual(await sources(mode),empty);
  }
});

test('invalid or stale replacements leave the previous file byte-for-byte intact',async t=>{
  const saved=[{start:1,end:3,question:'搜索延迟优化方案',kind:'开发',action:'采用联合索引。',
    outcome:'回归测试通过。',state:'已验证',signature:'v2-'+revisionOf(searchTurns)}];
  for (const [id,reply,extra] of [
    ['evidence',[{...result,evidence:'没有出现过的结论'}]],['wrong',[{...result,round:2}]],
    ['multiple',[result,result]],['changed',[result],{source:{...empty,saved:[{...saved[0],question:'另一个窗口的新结论'}]}}],
    ['rollback',[result],{revision:'new'}],['offline',null]
  ]) {
    const old=JSON.stringify(saved);
    await writeFile(notesPath(id),old);
    const q=await fixture(t,id,async()=>reply,searchTurns,{...empty,saved});
    q.request(refine);
    assert.equal(await q.pulse(),'running');
    await tick();
    await q.pulse(extra);
    assert.equal(q.status().state,'failed',id);
    assert.equal(await readFile(notesPath(id),'utf8'),old);
  }
});

test('manual work waits while busy, card first, then gap-only fill with shared cooldown and no overlap',async t=>{
  const turns=[...searchTurns,...Array.from({length:4},(_,i)=>({...searchTurns[0],
    question:'另外，给报表增加搜索功能'+i,answer:'搜索功能正常，回归测试通过。'}))];
  const seen=[];
  const q=await fixture(t,'priority',async payload=>{
    if (!Array.isArray(payload)) {seen.push('refine');return [result];}
    seen.push(payload.map(r=>r.round));
    return payload.map(r=>({...result,round:r.round,question:'报表检索功能开发',action:'',outcome:'回归测试通过。'}));
  },turns);
  q.request(fill);
  q.request(refine);
  await q.pulse({turns:Object.assign([...turns],{busy:true})});
  assert.equal(q.status().state,'waiting');
  assert.deepEqual(seen,[]);
  assert.equal(await q.pulse(),'running');
  await tick();
  assert.deepEqual(seen,['refine']);
  assert.equal(await q.pulse(),'saved');
  let source=await sources('priority');
  assert.equal(source.saved[0].end,3);
  for (let n=1;n<=2;n++) {
    const extra={source,revision:'rev'+n};
    assert.equal(await q.pulse(extra),'limited');
    assert.ok(q.status('fill').wait>0);
    let state;
    for (let i=0;i<10 && state!=='running';i++) state=await q.pulse(extra,10000);
    assert.equal(state,'running');
    await tick();
    assert.equal(await q.pulse(extra),'saved');
    source=await sources('priority');
  }
  assert.deepEqual(seen,['refine',[4,5,6],[7]]);
  assert.equal(source.saved.length,1);
  assert.equal(q.status('fill').state,'saved');
  assert.deepEqual(coverage(turns,source).missing,[]);
});

test('old gaps outrank urgent recent turns until the latter age into history',()=>{
  const turns=Array.from({length:5},(_,i)=>({...searchTurns[0],completedAt:now,
    question:i<3?'介绍下项目。':'还是报错，修复一下。',...(i<3&&{answer:'已阅读文件，暂未提出任何其他变更。'})}));
  assert.deepEqual(selectRounds(turns,coverage(turns,empty),now).rounds,[1,2,3]);
});

// Exercise the real dispatch, transcript reader, worker protocol and commit.
// The executable is a synthetic stdio peer, never an installed model client.
test('app-only job uses an ephemeral isolated thread and never appends a chat message',
  {skip:process.platform==='win32'},async t=>{
  const id='01a2b04f-f600-7000-a000-000000000001',folder=join(root,'sessions','2026','12','26');
  await mkdir(folder,{recursive:true});
  await mkdir(join(root,'navigator'),{recursive:true});
  const file=join(folder,'rollout-2026-12-26T03-08-00-'+id+'.jsonl');
  const line=(payload,type='event_msg')=>JSON.stringify({type,timestamp:searchTurns[0].time,payload})+'\n';
  const body=line({id},'session_meta')+searchTurns.map(({question,answer},i)=>
    line({type:'task_started',turn_id:String(i)})+line({type:'user_message',message:question})+
    line({type:'agent_message',phase:'final_answer',message:answer})+
    line({type:'task_complete',turn_id:String(i),last_agent_message:answer})).join('');
  await writeFile(file,body);
  const log=join(root,'isolated-rpc');
  await writeFile(process.env.CODEX_BINARY,`#!/usr/bin/env node
const fs=require('node:fs');
const send=x=>console.log(JSON.stringify(x));
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
  const {method,id,params}=JSON.parse(line);
  fs.appendFileSync(${JSON.stringify(log)},line+'\\n');
  if(!id)return;
  send({id,result:({
    'account/read':{account:{type:'chatgpt'}},'config/read':{config:{}},
    'thread/start':{isolatedDynamicTools:true,modelProvider:'openai',sandbox:{type:'readOnly'},
      instructionSources:[],thread:{id:'isolated',ephemeral:true,environments:[]}},
    'turn/start':{turn:{id:'one'}}
  })[method]||{}});
  if(method==='turn/start'){
    send({method:'item/completed',params:{threadId:'isolated',turnId:'one',
      item:{type:'agentMessage',text:JSON.stringify({notes:[${JSON.stringify(result)}]})}}});
    send({method:'turn/completed',params:{threadId:'isolated',turn:{id:'one',status:'completed'}}});
  }
});
`,{mode:0o700});
  const {dispatch,dispose}=await import('../plugins/timeline/runtime.mjs');
  t.after(dispose);
  const view={build:'test-build',html:''};
  const call=(args,name='timeline_refresh')=>dispatch('tools/call',{name,arguments:args,_meta:{threadId:id}},view);
  const meta=(await dispatch('tools/list',{},view)).tools.find(t=>t.name==='timeline_refresh');
  assert.deepEqual(meta._meta.ui.visibility,['app']);
  const {revision,total}= (await call({},'timeline_open'))._meta.timeline;
  assert.equal(total,3);
  const base={watch,revision,panelBuild:view.build};
  const command={...base,task:refine};
  await writeFile(join(root,'background.json'),'{"enabled":false}');
  assert.equal((await call(command)).isError,true);
  await writeFile(join(root,'background.json'),'{"enabled":true}');
  for (const change of [{revision:'stale'},{watch:'bad'},{task:{...refine,end:3}},{panelBuild:'old'},{force:true}])
    assert.equal((await call({...command,...change})).isError,true);
  assert.equal((await call(command))._meta.timeline.tasks[0].state,'queued');
  await assert.rejects(readFile(log),{code:'ENOENT'});
  const poll=async()=>(await call({...base,review:true}))._meta.timeline;
  assert.equal((await poll()).tasks[0].state,'running');
  let latest;
  for (let i=0;i<120;i++) {
    await delay(25);
    latest=await poll();
    if (latest.tasks[0].state!=='running') break;
  }
  assert.equal(latest.tasks[0].state,'saved');
  assert.equal(latest.total,total);
  assert.equal(latest.entries.length,1);
  assert.equal(latest.entries[0].curated,true);
  assert.equal(await readFile(file,'utf8'),body);
  const sent=(await readFile(log,'utf8')).trim().split('\n').map(line=>JSON.parse(line));
  const thread=sent.find(r=>r.method==='thread/start').params;
  assert.equal(thread.ephemeral,true);
  assert.equal(thread.sandbox,'read-only');
  assert.deepEqual(thread.dynamicTools,[]);
  assert.match(thread.developerInstructions,/只返回一条综合摘要/);
  const calls=sent.filter(r=>r.method==='turn/start');
  assert.equal(calls.length,1);
  assert.equal(calls[0].params.threadId,'isolated');
  assert.deepEqual(JSON.parse(calls[0].params.input[0].text).turns.map(t=>t.round),[1,2,3]);
  assert.ok(!JSON.stringify(sent).includes(id));
  await call({watch,release:true});
});
