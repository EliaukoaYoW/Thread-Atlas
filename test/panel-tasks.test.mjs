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
  const turns=[...searchTurns,...Array.from({length:6},(_,i)=>({...searchTurns[0],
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
  assert.deepEqual(seen,['refine',[4,5,6,7,8],[9]]);
  assert.equal(source.saved.length,1);
  assert.equal(q.status('fill').state,'saved');
  assert.deepEqual(coverage(turns,source).missing,[]);
});

test('a recent decision can skip the guard without jumping ahead of earlier eligible turns',()=>{
  const turns=Array.from({length:7},(_,i)=>({...searchTurns[0],completedAt:now,
    question:i<5?'介绍下项目。':'还是报错，修复一下。',...(i<5&&{answer:'已阅读文件，暂未提出任何其他变更。'})}));
  const index=coverage(turns,empty);
  assert.deepEqual(selectRounds(turns,index,now).rounds,[1,2,3,4,5]);
  const earlier=new Set([1,2,3,4,5]);
  assert.deepEqual(selectRounds(turns,index,now,earlier).rounds,[6]);
  turns[6].question='就按这个方案做吧。';
  assert.deepEqual(selectRounds(turns,coverage(turns,empty),now,earlier).rounds,[6,7]);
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
  // The real runtime constructs its own worker. Simulate an orphaned MCP
  // process so this integration test never probes the test runner's parent.
  const parent=process.ppid;
  process.ppid=1;
  t.after(()=>{process.ppid=parent;});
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

test('rejected model notes back off only their own keys, even after repeated complete rejection',async t=>{
  const id='rejected';
  const q=await fixture(t,id,async rows=>rows.map(row=>({...result,round:row.round,evidence:'无法在原文匹配的证据'})));
  const {reserve}=await import('../plugins/timeline/scheduler.mjs');
  const dir=join(root,id),index=coverage(searchTurns,empty);
  for (let i=0;i<4;i++) {
    const extra={id:'rejected-'+i};
    await q.pulse(extra,i?90000:0);
    assert.equal(await q.pulse(extra,16000),'running');
    await tick();
    assert.equal(await q.pulse(extra),'fallback');
  }
  const rows=JSON.parse(await readFile(join(dir,'review-budget.json'),'utf8'));
  assert.equal(rows.length,4);
  assert.ok(rows.every(row=>!('outage' in row) && row.failed.length>0));
  const next=rows.at(-1).finished+91000;
  const same=await reserve(dir,next,'rejected-3',searchTurns,index);
  assert.ok(same.limited && !same.rounds.length);
  assert.ok((await reserve(dir,next,'fresh',searchTurns,index)).rounds.length);
});

test('manual fill and refine can probe during a two-hour outage and per-key delay, then expose safe terminal errors',async t=>{
  const {jobKeys}=await import('../plugins/timeline/review.mjs');
  const {fingerprint}=await import('../plugins/timeline/turn-data.mjs');
  const {reserve}=await import('../plugins/timeline/scheduler.mjs');
  for (const [intent,problem,hint] of [[fill,'network offline',/网络/],[refine,'usageLimitExceeded 429',/额度/],
    [fill,'401 unauthorized',/登录/],[refine,'TimeoutError',/超时/],[fill,'process stopped',/服务/]]) {
    const id='probe-'+problem.split(' ')[0],dir=join(root,id),log=join(dir,'review-budget.json');
    let calls=0;
    const q=await fixture(t,id,async()=>{calls++;throw Error(problem+' PRIVATE_PROVIDER_TEXT');});
    const index=coverage(searchTurns,empty);
    const keys=[...jobKeys(id,searchTurns,index.missing),
      fingerprint(['refine',id,refinementPlan(searchTurns,index,1,'standard').digest])];
    await writeFile(log,JSON.stringify(Array.from({length:6},(_,i)=>({
      at:now-(6-i)*90000,finished:now-(6-i)*90000+1000,outage:true,
      failed:keys.map(key=>({key,count:4}))
    }))));
    assert.ok((await reserve(dir,now,id,searchTurns,index)).next>now+7000000);
    q.request(intent);
    assert.equal(await q.pulse(),'running');
    await tick();
    assert.equal(await q.pulse(),'fallback');
    const status=q.status(intent.action);
    assert.equal(status.state,'failed');
    assert.match(status.message,hint);
    assert.doesNotMatch(status.message,/PRIVATE_PROVIDER_TEXT/);
    assert.equal(status.wait,undefined);
    assert.equal(JSON.parse(await readFile(log,'utf8')).at(-1).outage,true);
    q.request({...intent,key:'e'.repeat(24)});
    assert.equal(await q.pulse(),'limited');
    if (problem.includes('429')) {
      assert.equal(q.status(intent.action).reason,'rate');
      assert.equal(q.status(intent.action).wait,58000);
      assert.equal(calls,1);
      continue;
    }
    assert.equal(q.status(intent.action).wait,1000);
    assert.equal(calls,1);
    assert.equal(await q.pulse(),'running');
    await tick();
    assert.equal(calls,2);
  }
});

test('a successful manual probe ends the outage and keeps automatic spacing',async t=>{
  const id='recovery',dir=join(root,id),log=join(dir,'review-budget.json');
  const {reserve}=await import('../plugins/timeline/scheduler.mjs');
  const q=await fixture(t,id,async()=>[result]);
  await writeFile(log,JSON.stringify([3,2,1].map(i=>({at:now-i*90000,finished:now-i*90000+1000,outage:true}))));
  q.request(refine);
  assert.equal(await q.pulse(),'running');
  await tick();
  assert.equal(await q.pulse(),'saved');
  assert.equal(q.status().state,'saved');
  const index=coverage(searchTurns,empty);
  assert.equal((await reserve(dir,now+3000,'another',searchTurns,index)).next,now+61000);
  assert.ok((await reserve(dir,now+92000,'another',searchTurns,index)).rounds.length);
});

test('worker distinguishes completed invalid content from an actual provider error',async t=>{
  const {session}=await import('../plugins/timeline/review-worker.mjs');
  const {EventEmitter}=await import('node:events');
  const {PassThrough}=await import('node:stream');
  for (const mode of ['invalid','limit']) {
    const id='protocol-'+mode;
    const q=await fixture(t,id,async (rows,signal)=>{
      const proc=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
      const send=msg=>proc.stdout.write(JSON.stringify(msg)+'\n');
      proc.stdin.on('data',buf=>{
        const {id,method,params}=JSON.parse(buf);
        if (!id) return;
        const result=({
          'account/read':{account:{type:'chatgpt'}},
          'config/read':{config:{}},
          'thread/start':{modelProvider:'openai',isolatedDynamicTools:true,thread:{id:'temp',ephemeral:true,
            environments:[]},instructionSources:[],sandbox:{type:'readOnly'}},
          'turn/start':{turn:{id:'one'}}
        })[method] || {};
        send({id,result});
        if (method!=='turn/start') return;
        const ref={threadId:'temp',turnId:'one'};
        if (mode==='limit') send({method:'error',params:{...ref,error:{codexErrorInfo:'usageLimitExceeded',message:'PRIVATE',data:{headers:{'Retry-After':'214'}}}}});
        else send({method:'item/completed',params:{...ref,item:{type:'agentMessage',text:'invalid json'}}});
        send({method:'turn/completed',params:{...ref,turn:{id:'one',status:mode==='limit'?'failed':'completed'}}});
      });
      try {return await session(proc,rows,signal);}
      finally {proc.stdout.end();proc.stdin.end();}
    });
    q.request(fill);
    assert.equal(await q.pulse(),'running');
    await tick();
    assert.equal(await q.pulse(),'fallback');
    const [row]=JSON.parse(await readFile(join(root,id,'review-budget.json'),'utf8'));
    assert.equal(row.outage,mode==='limit'?true:undefined);
    assert.equal(row.rateUntil,mode==='limit'?row.at+214000:undefined);
    assert.equal(q.status('fill').state,'failed');
    assert.match(q.status('fill').message,mode==='limit'?/额度/:/核验/);
    assert.doesNotMatch(JSON.stringify(q.status('fill')),/PRIVATE/);
  }
});

test('manual fill and refine surface isolation errors without recording an outage',async t=>{
  const {IsolationFailure}=await import('../plugins/timeline/review-worker.mjs');
  for (const task of [fill,refine]) {
    const id='isolation-'+task.action;
    const q=await fixture(t,id,async()=>{throw new IsolationFailure();});
    q.request(task);
    assert.equal(await q.pulse(),'running');
    await tick();
    assert.equal(await q.pulse(),'unsupported');
    assert.equal(q.status(task.action).state,'failed');
    assert.equal(q.status(task.action).message,'当前 Codex 版本不支持后台摘要所需的隔离能力，请升级');
    assert.deepEqual(JSON.parse(await readFile(join(root,id,'review-budget.json'),'utf8')),[]);
  }
});

test('an isolated probe can be retried manually after the short click guard',async t=>{
  const {IsolationFailure}=await import('../plugins/timeline/review-worker.mjs');
  const id='probe-again',path=join(root,id,'review-budget.json');
  let calls=0;
  const q=await fixture(t,id,async()=>{
    if (++calls===1) throw new IsolationFailure();
    return [result];
  });
  q.request(refine);
  assert.equal(await q.pulse(),'running');
  await tick();
  assert.equal(await q.pulse(),'unsupported');
  q.request({...refine,key:'d'.repeat(24)});
  assert.equal(await q.pulse(),'limited');
  assert.equal(q.status().wait,1000);
  assert.equal(await q.pulse(),'running');
  await tick();
  assert.equal(await q.pulse(),'saved');
  assert.equal(calls,2);
  const log=JSON.parse(await readFile(path,'utf8'));
  assert.equal(log.length,1);
  assert.equal(log[0].failed,undefined);
});

test('an unsupported probe releases only its own reservation even if the panel closes before polling',async t=>{
  const {IsolationFailure}=await import('../plugins/timeline/review-worker.mjs');
  const id='close-early',path=join(root,id,'review-budget.json');
  const prior={at:now-9000,finished:now-8000,outage:true,failed:[{key:'other',count:1}]};
  const concurrent={at:now+4000};
  let reject;
  const q=await fixture(t,id,()=>new Promise((resolve,fail)=>{reject=fail;}));
  await writeFile(path,JSON.stringify([prior]));
  q.request(fill);
  assert.equal(await q.pulse(),'running');
  const log=JSON.parse(await readFile(path,'utf8'));
  await writeFile(path,JSON.stringify([...log,concurrent]));
  reject(new IsolationFailure());
  await tick();
  q.s.stop();
  for(let i=0;i<100 && JSON.parse(await readFile(path,'utf8')).length>2;i++) await delay(5);
  assert.deepEqual(JSON.parse(await readFile(path,'utf8')),[prior,concurrent]);
});
