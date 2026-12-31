import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as tick } from 'node:timers/promises';
import { searchTurns, searchNotes } from './search-decisions.mjs';
import { backgroundMode } from '../plugins/timeline/background-mode.mjs';

const root=await mkdtemp(join(tmpdir(),'timeline-review-test-'));
process.env.PLUGIN_DATA=root;
process.env.CODEX_HOME=root;
after(()=>rm(root,{recursive:true,force:true}));
const {coverage,sources}=await import('../plugins/timeline/backfill.mjs');
const {createScheduler,enabled,reserve,settings}=await import('../plugins/timeline/scheduler.mjs');
const {selectRounds,reviewRows,checkReviewNote}=await import('../plugins/timeline/review.mjs');
const {session,reviewWithCodex,IsolationFailure,failureMessage}=await import('../plugins/timeline/review-worker.mjs');
const {entriesFor}=await import('../plugins/timeline/summary.mjs');
const {Transcript}=await import('../plugins/timeline/transcript.mjs');
const {revisionOf}=await import('../plugins/timeline/turn-data.mjs');

const when=Date.now(),empty={automatic:[],saved:[],filled:[],titleAccess:true,autoTopics:true};
const turn=(question,answer)=>({question,answer,aborted:false,pending:false,completedAt:when});
const old=turn('修一下客户导出报表的乱码。','根因是编码误判。已改为写入 UTF-8 BOM。桌面端测试通过。移动端尚未测试。');
const rerun=turn('再测一下移动端。','移动端复测通过，文件没有乱码。');
const banal=turn('谢谢','好的。');
const first={round:1,question:'报表中文字符显示异常',kind:'修复',cause:'读取器误判了字符编码。',
  action:'在导出文件头加上 UTF-8 BOM，让读取器识别中文编码。',outcome:'桌面端导出正常。',
  remaining:'移动端尚未测试。',evidence:'桌面端测试通过。',state:'待跟进',continues:false};
const second={round:2,question:'移动端报表编码验证',kind:'排查',cause:'',
  action:'在移动端复测文件。',outcome:'桌面端和移动端导出均正常，复测通过。',
  remaining:'',state:'已验证',continues:true,evidence:'移动端复测通过'};
async function setup(t,id,run,turns=[old,rerun,banal,banal]) {
  const dir=join(root,id);
  await mkdir(dir);
  let now=when;
  const scheduler=createScheduler({clock:()=>now,run,dir});
  t.after(scheduler.stop);
  return {dir,pulse:(ms=0,extra={})=>{
    now+=ms;
    return scheduler.pulse({turns,id,revision:'x',source:empty,...extra});
  }};
}

test('first use enables background once, malformed and disabled settings stay off',async()=>{
  assert.equal(await enabled(),true);
  assert.deepEqual(JSON.parse(await readFile(settings,'utf8')),{enabled:true});
  await writeFile(settings,'{"enabled":false}');
  assert.equal(await enabled(),false);
  for (const [text,result] of [['{',false],['{"enabled":"true"}',false],['{"enabled":true}',true],['{}',false]]) {
    await writeFile(settings,text);
    assert.equal(await enabled(),result);
  }
});

test('status does not create data, upgrades and companion installs keep the local default',async()=>{
  const profile=join(root,'virgin'),dir=join(profile,'data');
  assert.equal(await backgroundMode(dir,profile),true);
  await assert.rejects(readdir(dir),{code:'ENOENT'});
  await mkdir(dir,{recursive:true});
  await writeFile(join(dir,'preferences.json'),'{}');
  assert.equal(await backgroundMode(dir,profile,true),false);
  assert.equal(await backgroundMode(dir,profile),false);
  const cache=join(profile,'plugins/cache/timeline-local/timeline-auto/1.0.0');
  await mkdir(cache,{recursive:true});
  assert.equal(await backgroundMode(join(profile,'different'),profile),false);
});

test('new default announces allowance exactly once and preserves explicit opt-out',async()=>{
  const dir=join(root,'fresh'),init=()=>backgroundMode(dir,root,true,()=>notices++);
  let notices=0;
  await mkdir(join(dir,'overview'),{recursive:true});
  assert.equal(await init(),true);
  assert.equal(await init(),true);
  assert.equal(notices,1);
  await writeFile(join(dir,'background.json'),'{"enabled":false}');
  assert.equal(await init(),false);
  assert.equal(notices,1);
});

test('decision evidence is checked transiently and the final retest preserves the diagnosis and trade-off',async t=>{
  const turns=[...searchTurns,banal,banal];
  const {pulse}=await setup(t,'choices',async()=>searchNotes,turns);
  assert.equal(await pulse(),'waiting');
  assert.equal(await pulse(16000),'running');
  await tick();
  assert.equal(await pulse(1000),'saved');
  const source=await sources('choices');
  assert.equal(source.filled.length,3);
  assert.doesNotMatch(JSON.stringify(source),/changeEvidence|发现刚发布的内容|evidence/);
  const entries=entriesFor(searchTurns,coverage(searchTurns,source));
  assert.equal(entries.length,1);
  const [entry]=entries;
  assert.equal(entry.cause,searchNotes[0].cause);
  assert.equal(entry.action,searchNotes[1].action);
  assert.equal(entry.evolution,searchNotes[1].evolution);
  assert.equal(entry.rationale,searchNotes[1].rationale);
  assert.match(entry.history[2],/实时性/);
  assert.equal(entry.outcome,searchNotes[2].outcome);
  assert.equal(entry.state,'已验证');
  assert.match(entry.history[2],/撤销.*联合索引/);
});

test('unsupported reasons and proposals are not promoted to decision history',()=>{
  const row={round:2,...searchTurns[1]};
  for (const changeEvidence of [undefined,'检索结果不准确','已撤掉结果缓存','P95 为 420 毫秒。']) {
    const n=checkReviewNote(row,{...searchNotes[1],changeEvidence});
    assert.equal(n.evolution,undefined);
    assert.equal(n.action,searchNotes[1].action);
  }
  assert.equal(checkReviewNote({...row,answer:'建议改用联合索引。原 P95 为 420 毫秒。'},searchNotes[1]).evolution,undefined);
});

test('answer is not settled until task_complete, even after a final_answer',()=>{
  const log=new Transcript('t');
  log.ingest({type:'session_meta',payload:{id:'t'}});
  const emit=(type,more={})=>log.ingest({type:'event_msg',payload:{type,turn_id:'n',...more},timestamp:new Date(when).toISOString()});
  emit('task_started');
  assert.equal(log.turns.busy,true);
  emit('user_message',{message:old.question});
  emit('agent_message',{phase:'final_answer',message:old.answer});
  assert.equal(log.turns.busy,true);
  assert.deepEqual(coverage(log.turns,empty).missing,[]);
  emit('task_complete');
  assert.equal(log.turns.busy,false);
  assert.equal(log.turns[0].completedAt,when);
  assert.deepEqual(coverage(log.turns,empty).missing,[1]);
  assert.doesNotMatch(JSON.stringify(log.turns),/completedAt|busy/);
});

test('selection follows round order and still defers recent or trivial exchanges',()=>{
  const turns=[...Array.from({length:9},()=>turn('介绍一下','重复'.repeat(470))),old,rerun,banal,old,old];
  const index=coverage(turns,empty);
  const choose=now=>selectRounds(turns,index,now);
  assert.deepEqual(choose(when).rounds,[1,2,3,4,5]);
  assert.equal(choose(when).next,when+180000);
  index.missing=index.missing.slice(9);
  assert.deepEqual(choose(when).rounds,[10,11,13]);
  assert.deepEqual(choose(when+600001).rounds,[10,11,13,14]);
  assert.deepEqual(selectRounds([banal,banal],{missing:[1,2]},when+700000).rounds,[]);
});

test('skip excluded, unfinished and credential turns, including as prior context',()=>{
  const turns=[turn('本轮不要记录','测试通过。'),old,{...old,aborted:true},turn('测试','password=bad'),rerun,
    {...old,pending:true},{...old,index:{sensitive:true}}];
  const index=coverage(turns,empty);
  assert.deepEqual(index.missing,[2,5]);
  assert.ok(reviewRows(turns,index,[2,5]).every(r=>!r.canLink && !r.prior));
  assert.throws(()=>reviewRows(turns,index,[1]));
  assert.throws(()=>reviewRows(turns,index,[5,2]));
});

test('bounded excerpts preserve middle evidence, avoid huge loads and strip paths',()=>{
  const full=turn('x'.repeat(800),'开头'.repeat(480)+'。根因是丢帧。改为逐帧计数。复测通过。'+
    '结尾'.repeat(500)+' /Users/me/files/a.png https://example.com user@example.org');
  const turns=[{...old,index:{bytes:14000,load:()=>full}},
    {...rerun,index:{bytes:50_000_000,load:()=>assert.fail('image was loaded')}}];
  const rows=reviewRows(turns,coverage(turns,empty),[1,2]);
  assert.match(rows[0].answer,/丢帧.*|逐帧计数/);
  assert.ok(rows[0].question.length<=480 && rows[0].answer.length<=1600);
  assert.doesNotMatch(JSON.stringify(rows),/Users|example\./);
  assert.equal(rows[1].answer,rerun.answer);
});

test('scheduler starts once after idle, commits on a later poll and preserves the solution on retest',async t=>{
  let calls=0;
  const {pulse,dir}=await setup(t,'saved',async rows=>{
    calls++;
    assert.deepEqual(rows.map(r=>r.round),[1,2]);
    assert.equal(rows[1].canLink,true);
    return [first,second];
  });
  assert.equal(await pulse(),'waiting');
  assert.equal(await pulse(9999),'waiting');
  assert.equal(await pulse(1),'running');
  await tick();
  assert.equal(await pulse(12000),'saved');
  const source=await sources('saved');
  const entries=entriesFor([old,rerun],coverage([old,rerun],source));
  assert.equal(entries.length,1);
  assert.equal(entries[0].action,first.action);
  assert.equal(entries[0].state,'已验证');
  assert.equal(entries[0].outcome,second.outcome);
  assert.equal(entries[0].remaining,undefined);
  assert.doesNotMatch(JSON.stringify(source),/evidence|再测一下移动端|修一下客户/);
  assert.doesNotMatch(await readFile(join(dir,'review-budget.json'),'utf8'),/移动|报表|乱码|saved/);
  assert.equal(calls,1);
});

test('busy, pause, loss of visibility, changed conversation and rollbacks cancel in-flight work',async t=>{
  for (const [id,next,ms] of [
    ['busy',{turns:Object.assign([old],{busy:true})},1],['pause',{allow:false},1],
    ['hide',{},31000],['switch',{id:'other'},1],['rollback',{revision:'undo'},1]
  ]) {
    let worker;
    const {pulse}=await setup(t,id,(_,signal)=>new Promise(resolve=>{
      worker=signal;
      signal.addEventListener('abort',()=>resolve([first,second]));
    }));
    await pulse();
    assert.equal(await pulse(16000),'running');
    assert.equal(worker.aborted,false);
    await pulse(ms,next);
    assert.equal(worker.aborted,true);
    assert.deepEqual(await sources(id),empty);
  }
});

test('no background write after changed evidence or intervening manual correction',async t=>{
  for (const id of ['rewrite','manual']) {
    const {pulse}=await setup(t,id,async()=>[first,second]);
    await pulse();
    await pulse(20000);
    await tick();
    const extra=id==='rewrite' ? {turns:[{...old,answer:'已撤销。'},rerun]} :
      {source:{...empty,saved:[{start:1,end:1,question:'手动调整导出结果',signature:'v2-'+revisionOf([old])}]}};
    assert.equal(await pulse(12000,extra),'fallback');
    assert.deepEqual(await sources(id),empty);
  }
});

test('shared reservations survive restarts, and cancellation is not a failed attempt',async()=>{
  const dir=join(root,'budget');
  await mkdir(dir);
  const claim=(ms,id='one')=>reserve(dir,when+ms,id,[old,banal,banal],{missing:[1]});
  const pair=await Promise.all([claim(0),claim(0)]);
  assert.equal(pair.filter(p=>p.rounds?.length).length,1);
  assert.equal((await claim(59999,'two')).limited,true);
  for (let i=1;i<8;i++) {
    const next=await claim(90000*i);
    assert.deepEqual(next.rounds,[1]);
    assert.equal(next.retry,false);
  }
  const slow=await claim(90000*8);
  assert.equal(slow.next,when+90000*7+300000);
  assert.deepEqual((await claim(slow.next-when)).rounds,[1]);
});

test('a 250-turn backlog keeps moving past both rolling thresholds under all three schedules',async()=>{
  const {schedules}=await import('../plugins/timeline/preferences.mjs');
  for (const [frequency,rate] of Object.entries(schedules)) {
    const dir=join(root,'backlog-'+frequency);
    await mkdir(dir);
    const turns=Array.from({length:250},(_,i)=>({...old,turnId:'old-'+i,completedAt:when-7200000}));
    let index=coverage(turns,empty),now=when,batches=0;
    while (index.missing.length) {
      const claim=()=>reserve(dir,now,'synthetic',turns,index,frequency);
      let p=await claim();
      if (!p.rounds?.length) {
        const delay=p.next-now;
        assert.ok(delay>=rate.spacing*1000 && delay<=rate.daySpacing*1000);
        if (batches===rate.hour) assert.equal(delay,rate.hourSpacing*1000);
        if (batches===rate.day) assert.equal(delay,rate.daySpacing*1000);
        now=p.next;
        p=await claim();
      }
      assert.equal(p.rounds.length,5);
      assert.deepEqual(p.rounds,index.missing.slice(0,5));
      index.missing=index.missing.filter(n=>!p.rounds.includes(n));
      batches++;
    }
    assert.equal(batches,50);
    assert.ok(now-when<86400000);
  }
});

test('old budget rows migrate as starts without inventing failures',async()=>{
  const dir=join(root,'migration');
  await mkdir(dir);
  const {jobKeys}=await import('../plugins/timeline/review.mjs');
  const turns=[old,banal,banal],keys=jobKeys('one',turns,[1]);
  await writeFile(join(dir,'review-budget.json'),JSON.stringify(Array.from({length:12},(_,i)=>({at:when-7200000+i,keys}))));
  const p=await reserve(dir,when,'one',turns,{missing:[1]});
  assert.deepEqual(p.rounds,[1]);
  assert.equal(p.retry,false);
});

test('per-round retries survive restarts, back off four times and recover after cooldown',async t=>{
  let calls=0;
  const turns=[old,banal,banal];
  const {pulse,dir}=await setup(t,'retry',async(rows,signal,q,retry)=>{
    assert.equal(q,'balanced');
    assert.equal(retry,calls!==0 && calls<5);
    if (++calls<=5) throw Error('offline');
    return [first];
  },turns);
  await pulse();
  let at=when+16000;
  assert.equal(await pulse(16000),'running');
  for (const minutes of [2,10,30,360,1440]) {
    await tick();
    assert.equal(await pulse(1000),'fallback');
    const until=at+1000+minutes*60000;
    const before=await reserve(dir,until-1,'retry',turns,coverage(turns,empty));
    assert.deepEqual(before.rounds,[]);
    assert.equal(before.next,until);
    assert.equal(await pulse(minutes*60000-16000),'waiting');
    assert.equal(await pulse(16000),'running');
    at=until;
  }
  await tick();
  assert.equal(await pulse(1000),'saved');
  assert.equal(calls,6);
  assert.deepEqual(coverage(turns,await sources('retry')).missing,[2,3]);
});

test('outages slow other threads and cancelled reservations do not increase the streak',async t=>{
  const {pulse,dir}=await setup(t,'outage',async()=>{throw Error('offline');});
  const turns=[old,banal,banal];
  for (let i=0;i<3;i++) {
    const args={id:'thread-'+i};
    await pulse(i?90000:0,args);
    assert.equal(await pulse(16000,args),'running');
    await tick();
    assert.equal(await pulse(1000,args),'fallback');
  }
  const latest=when+3*17000+2*90000;
  const p=await reserve(dir,latest+120000,'different',turns,{missing:[1]});
  assert.equal(p.next,latest+900000);
  assert.ok((await reserve(dir,p.next,'different',turns,{missing:[1]})).rounds);
});

test('frequency controls idle time and quality controls both excerpts and the worker',async t=>{
  const large=turn('请求'.repeat(600),'导出失败。'.repeat(900));
  const turns=Array.from({length:5},()=>({...large}));
  const index=coverage(turns,empty);
  for (const [quality,qLimit,aLimit] of [['light',320,960],['balanced',480,1600],['deep',800,2600]]) {
    const [row]=reviewRows(turns,index,[1],quality);
    const batch=reviewRows(turns,index,[1,2,3,4,5],quality);
    assert.ok(batch.every(r=>r.question===row.question && r.answer===row.answer));
    assert.equal(row.question.length,qLimit);
    assert.ok(row.answer.length<=aLimit && row.answer.length>=aLimit/2);
  }
  for (const [frequency,seconds] of [['relaxed',45],['normal',10],['frequent',5]]) {
    let actual;
    const {pulse}=await setup(t,'freq-'+frequency,async(_rows,_signal,quality)=>{actual=quality;return [first,second];});
    const extra={preferences:{quality:'deep',frequency}};
    await pulse(0,extra);
    for (let s=1;s<seconds;s++) assert.equal(await pulse(1000,extra),'waiting');
    assert.equal(await pulse(1000,extra),'running');
    await tick();
    assert.equal(actual,'deep');
    assert.equal(await pulse(1000,extra),'saved');
  }
});

test('failure and invalid output never overwrite existing summaries or spam retries',async t=>{
  let count=0;
  const {pulse}=await setup(t,'failure',async()=>{count++;throw Error('network');});
  await pulse();
  await pulse(18000);
  await tick();
  assert.equal(await pulse(12000),'fallback');
  for (let i=0;i<6;i++) await pulse(12000);
  assert.equal(count,1);
  assert.deepEqual(await sources('failure'),empty);
  const rows=[{round:1,answer:old.answer}];
  for (const patch of [{evidence:'编造证据'},{round:2},{action:'已完成修复。'},{action:first.outcome}])
    assert.throws(()=>checkReviewNote(rows[0],{...first,...patch}));
  assert.equal(checkReviewNote(rows[0],{...first,state:'已验证'}).state,'待跟进');
  assert.equal(checkReviewNote({round:1,answer:'移动端尚未测试。'},
    {...first,state:'已验证',remaining:'',evidence:'移动端尚未测试。'}).state,'待跟进');
});

test('one bad summary stays local without discarding other supported results',async t=>{
  const {pulse,dir}=await setup(t,'partial',async()=>[first,{...second,evidence:'没有这句话'}]);
  await pulse();
  await pulse(16000);
  await tick();
  assert.equal(await pulse(12000),'saved');
  assert.deepEqual(coverage([old,rerun],await sources('partial')).missing,[2]);
  const turns=[old,rerun,banal,banal],index=coverage(turns,await sources('partial'));
  assert.deepEqual((await reserve(dir,when+120000,'partial',turns,index)).rounds,[]);
  const retry=await reserve(dir,when+149000,'partial',turns,index);
  assert.deepEqual(retry.rounds,[2]);
  assert.ok(retry.retry);
});

test('a checked retest may link to a local-only predecessor, never a rewritten one',async t=>{
  const base=turn('报表的编码有问题。','收到。');
  const {pulse}=await setup(t,'prior',async rows=>{
    assert.equal(rows[0].round,2);
    assert.equal(rows[0].prior.question,base.question);
    return [second];
  },[base,rerun,banal,banal]);
  await pulse();
  await pulse(16000);
  await tick();
  assert.equal(await pulse(12000),'saved');
  const source=await sources('prior');
  const groups=ts=>entriesFor(ts,coverage(ts,source));
  assert.equal(groups([base,rerun]).length,1);
  assert.equal(groups([{...base,answer:'另一个版次。'},rerun]).length,2);
});

test('a missing result preserves its siblings, while unknown and reordered IDs cannot write',async t=>{
  for (const [id,returned] of [['missing',[first]],['foreign',[first,{...second,round:8}]],
      ['reordered',[second,first]],['duplicates',[first,first]]]) {
    const {pulse}=await setup(t,id,async()=>returned);
    await pulse();
    assert.equal(await pulse(16000),'running');
    await tick();
    assert.equal(await pulse(1000),id==='missing'?'saved':'fallback');
    assert.deepEqual(coverage([old,rerun],await sources(id)).missing,id==='missing'?[2]:[1,2]);
  }
});

test('a rejected excerpt cannot block its safe neighbour or enter the worker',async t=>{
  const privateRow={...old,index:{bytes:1024,load:()=>({...old,answer:'password=bad'})}};
  let sent;
  const turns=[privateRow,rerun,banal,banal];
  const {pulse}=await setup(t,'isolated',async rows=>{
    sent=rows;
    return [{...second,continues:false}];
  },turns);
  await pulse();
  await pulse(16000);
  await tick();
  assert.deepEqual(sent.map(r=>r.round),[2]);
  assert.equal(sent[0].prior,undefined);
  assert.equal(sent[0].canLink,false);
  assert.doesNotMatch(JSON.stringify(sent),/password=bad/);
  assert.equal(await pulse(1000),'saved');
  assert.deepEqual(coverage(turns,await sources('isolated')).missing,[1,3,4]);
});

test('an idle panel drains 150 synthetic turns through real validation and storage without duplicate dispatch',async t=>{
  const id='long-run';
  const turns=Array.from({length:150},(_,i)=>({...old,turnId:'q'+i,completedAt:when-7200000}));
  const seen=[];
  const {pulse,dir}=await setup(t,id,async rows=>{
    seen.push(...rows.map(r=>r.round));
    return rows.map(({round})=>({...first,round}));
  },turns);
  let source=empty,batches=0;
  for (let polls=0;polls<2500 && batches<30;polls++) {
    const status=await pulse(12000,{source,revision:'r'+batches});
    if (status==='running') await tick();
    if (status==='saved') {
      source=await sources(id);
      batches++;
    }
  }
  assert.equal(batches,30);
  assert.deepEqual(seen,Array.from({length:150},(_,i)=>i+1));
  assert.equal(new Set(seen).size,150);
  assert.deepEqual(coverage(turns,source).missing,[]);
  const log=JSON.parse(await readFile(join(dir,'review-budget.json'),'utf8'));
  assert.equal(log.length,30);
  assert.ok(log.every(row=>row.finished && !row.failed));
  assert.ok(log.at(-1).at-when<86400000);
});

test('sleep deadlines distinguish deferred reviews from active jobs, retries and fully covered conversations',async t=>{
  const dir=join(root,'sleep-test');
  await mkdir(dir);
  let now=when,calls=0;
  const scheduler=createScheduler({clock:()=>now,dir,run:async()=>{calls++;throw Error('offline');}});
  t.after(scheduler.stop);
  const pulse=(turns,revision='same')=>scheduler.pulse({id:'test',turns,revision,source:empty});
  const due=()=>scheduler.deadline('test','same');
  assert.equal(await pulse([old]),'waiting');
  assert.equal(due(),undefined);
  now+=16000;
  assert.equal(await pulse([old]),'ready');
  assert.equal(due(),when+180000);
  assert.equal(calls,0);
  now=when+180000;
  // A long sleep can expire the live worker lease. Require a fresh visible
  // idle window before a paid request, even when the deadline just passed.
  assert.equal(await pulse([old]),'waiting');
  now+=16000;
  assert.equal(await pulse([old]),'running');
  assert.equal(due(),undefined);
  await tick();
  now+=1000;
  assert.equal(await pulse([old]),'fallback');
  const failedAt=now;
  assert.equal(calls,1);
  now+=12000;
  assert.equal(await pulse([old]),'limited');
  assert.equal(due(),when+196000+60000);
  for(let n=0;n<7;n++) {
    now+=12000;
    assert.equal(await pulse([old]),'limited');
  }
  assert.equal(due(),failedAt+120000);
  assert.equal(scheduler.deadline('other','same'),undefined);
  assert.equal(scheduler.deadline('test','old'),undefined);
  scheduler.stop();
  assert.equal(due(),undefined);
  assert.equal(await pulse([]),'waiting');
  now+=16000;
  assert.equal(await pulse([]),'ready');
  assert.equal(due(),Infinity);
  assert.equal(calls,1);
});

function fakeCli(mode,sent) {
  const proc=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
  proc.stdin.on('data',b=>{
    const {id,method,params}=JSON.parse(b);
    if (!id) return;
    sent.push({method,params});
    const send=msg=>proc.stdout.write(JSON.stringify(msg)+'\n');
    if (mode==='spawn-error') return;
    if ((mode==='exit' && method==='initialize') || (mode==='early' && method==='thread/start') ||
        (mode==='late' && method==='turn/start')) return proc.stdout.end();
    if (mode==='auth' && method==='account/read') return send({id,error:{code:401,message:'PRIVATE'}});
    if (mode==='error' && method==='turn/start') return send({id,error:{message:'network failure PRIVATE'}});
    const result=({
      'account/read':{account:{type:mode==='account'?'apiKey':'chatgpt'}},
      'config/read':{config:{openai_base_url:mode==='redirect'?'custom':null}},
      'thread/start':{modelProvider:mode==='provider'?'custom':'openai',isolatedDynamicTools:mode==='legacy'?undefined:mode!=='tools',
        thread:{id:'temporary',ephemeral:mode!=='stored',environments:[]},instructionSources:[],sandbox:{type:'readOnly'}},
      'turn/start':{turn:{id:'one'}}
    })[method] || {};
    send({id,result});
    if (method==='turn/start') {
      send({method:'item/completed',params:{threadId:'temporary',turnId:'one',item:{type:'agentMessage',text:JSON.stringify({notes:[first]})}}});
      send({method:'turn/completed',params:{threadId:'temporary',turn:{id:'one',status:'completed'}}});
    }
  });
  return proc;
}

test('the worker sends no excerpts to unsupported, nonisolated or custom providers',async()=>{
  for (const mode of ['account','redirect','legacy','tools','stored','ok']) {
    const sent=[],proc=fakeCli(mode,sent);
    const task=session(proc,[{answer:'SYNTHETIC_ONLY'}],new AbortController().signal,'deep',true);
    if (mode!=='ok') {
      await assert.rejects(task);
      assert.doesNotMatch(JSON.stringify(sent),/SYNTHETIC_ONLY/);
    } else {
      assert.deepEqual(await task,[first]);
      const start=sent.find(r=>r.method==='thread/start').params;
      assert.equal(sent.at(-1).params.effort,'medium');
      assert.match(start.developerInstructions,/适用边界.*\n本批有重试/);
      assert.equal(start.isolatedDynamicTools,true);
      assert.deepEqual(start.dynamicTools,[]);
      assert.deepEqual(start.environments,[]);
      assert.equal(start.ephemeral,true);
      assert.equal(sent.at(-1).params.outputSchema.additionalProperties,false);
    }
    proc.stdout.end();
  }
});

function tryWorkers(modes,pin,controller=new AbortController()) {
  const host='/host/codex',hint='/hint/codex',other='/other/codex';
  const calls=[];
  const task=reviewWithCodex([{answer:'SYNTHETIC_ONLY'}],controller.signal,'balanced',false,{
    platform:'linux',env:{PATH:'/hint:/other',TIMELINE_CLI_HINT:hint,CODEX_BINARY:pin},
    readHost:()=>({cli:host,env:{HTTPS_PROXY:'PRIVATE',CODEX_THREAD_ID:'PRIVATE'}}),
    check:path=>[host,hint,other].includes(path),
    launch(binary,args,{env,signal}) {
      const sent=[],mode=modes[calls.length];
      calls.push({binary,env,signal,sent});
      if (mode==='throw') throw Error('PRIVATE');
      const proc=fakeCli(mode,sent);
      if (mode==='cancel') proc.stdin.once('data',()=>controller.abort());
      if (mode==='spawn-error') queueMicrotask(()=>proc.emit('error',Error('PRIVATE')));
      return Object.assign(proc,{exitCode:null,kill(){proc.stdout.end();}});
    }
  });
  return {calls,task};
}

test('legacy CLI fallback checks isolation before sending, deduplicates and shares one deadline',async()=>{
  const {task,calls}=tryWorkers(['legacy','tools','ok']);
  assert.deepEqual(await task,[first]);
  assert.deepEqual(calls.map(c=>c.binary),['/host/codex','/hint/codex','/other/codex']);
  for (const c of calls) {
    assert.equal(c.signal,calls[0].signal);
    assert.equal(c.env.HTTPS_PROXY,'PRIVATE');
    assert.equal(c.env.CODEX_THREAD_ID,undefined);
    assert.doesNotMatch(JSON.stringify(c.sent),/PRIVATE/);
  }
  for (const c of calls.slice(0,-1)) assert.doesNotMatch(JSON.stringify(c.sent),/SYNTHETIC_ONLY|turn\/start/);
  assert.equal(calls.at(-1).sent.filter(x=>x.method==='turn/start').length,1);
});

test('a launch failure or early EOF only skips that candidate, including after a legacy CLI',async()=>{
  for (const modes of [['exit','ok'],['legacy','exit','ok'],['throw','ok'],['spawn-error','ok'],['early','ok']]) {
    const {task,calls}=tryWorkers(modes);
    assert.deepEqual(await task,[first]);
    assert.equal(calls.length,modes.length);
    for (const c of calls.slice(0,-1)) assert.doesNotMatch(JSON.stringify(c.sent),/SYNTHETIC_ONLY|turn\/start/);
    assert.equal(calls.flatMap(c=>c.sent).filter(c=>c.method==='turn/start').length,1);
  }
});

test('a broken pin or exhausted launches give a safe start error, never a replay',async()=>{
  for (const pin of [undefined,'/host/codex','codex']) {
    const {task,calls}=tryWorkers(['throw','exit','early'],pin);
    await assert.rejects(task,e=>/启动/.test(e.message) && !/PRIVATE|服务暂不可用/.test(e.message));
    assert.equal(calls.length,pin?1:3);
  }
});

test('unsupported pinned and exhausted CLIs prompt an upgrade without sending a turn',async()=>{
  for (const pin of [undefined,'/host/codex','codex']) {
    const {task,calls}=tryWorkers(['legacy','tools','stored'],pin);
    await assert.rejects(task,e=>e instanceof IsolationFailure &&
      failureMessage(e)==='当前 Codex 版本不支持后台摘要所需的隔离能力，请升级');
    assert.equal(calls.length,pin?1:3);
    assert.doesNotMatch(JSON.stringify(calls.map(c=>c.sent)),/SYNTHETIC_ONLY|turn\/start/);
  }
});

test('authentication, custom provider, cancellation and failed turns cannot cause replay',async()=>{
  for (const mode of ['account','auth','redirect','provider','error','late']) {
    const {task,calls}=tryWorkers([mode,'ok']);
    await assert.rejects(task,e=>!(e instanceof IsolationFailure) && !e.message.includes('PRIVATE'));
    assert.equal(calls.length,1);
    assert.equal(calls[0].sent.some(c=>c.method==='turn/start'),['error','late'].includes(mode));
  }
  const controller=new AbortController();
  const interrupted=tryWorkers(['cancel','ok']);
  await assert.rejects(interrupted.task,{name:'AbortError'});
  assert.equal(interrupted.calls.length,1);
  const {task,calls}=tryWorkers(['ok'],undefined,controller);
  controller.abort();
  await assert.rejects(task,{name:'AbortError'});
  assert.equal(calls.length,0);
});

test('an unsupported worker surfaces a distinct automatic status without a service outage',async t=>{
  let attempts=0;
  const {pulse,dir}=await setup(t,'unsupported',async()=>{attempts++;throw new IsolationFailure();});
  assert.equal(await pulse(),'waiting');
  assert.equal(await pulse(16000),'running');
  await tick();
  assert.equal(await pulse(1000),'unsupported');
  assert.equal(await pulse(12000),'unsupported');
  assert.deepEqual(JSON.parse(await readFile(join(dir,'review-budget.json'),'utf8')),[]);
  for (const wait of [61000,16000,61000]) assert.equal(await pulse(wait),'unsupported');
  assert.equal(attempts,1);
  // A new panel can immediately retry the same turns after a CLI upgrade.
  assert.equal(await pulse(1,{watch:'new'}),'waiting');
  assert.equal(await pulse(16000,{watch:'new'}),'running');
  await tick();
  assert.equal(await pulse(1000,{watch:'new'}),'unsupported');
  assert.equal(attempts,2);
});

test('actual failed spawn and immediate process exit do not stall the next CLI',
  {skip:process.platform==='win32',timeout:5000},async()=>{
    const missing=join(root,'missing-cli'),broken=join(root,'broken-cli'),ok='/tools/codex';
    await writeFile(broken,'#!/bin/sh\nexit 1\n',{mode:0o700});
    const seen=[];
    const notes=await reviewWithCodex([old],AbortSignal.timeout(3000),'balanced',false,{
      platform:'linux',readHost:()=>({cli:missing}),env:{TIMELINE_CLI_HINT:broken,PATH:'/tools'},
      check:path=>[missing,broken,ok].includes(path),
      launch(path,...args) {
        seen.push(path);
        if (path!==ok) return spawn(path,...args);
        return fakeCli('ok',[]);
      }
    });
    assert.deepEqual(seen,[missing,broken,ok]);
    assert.deepEqual(notes,[first]);
  });
