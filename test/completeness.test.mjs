import { test,after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,readFile,writeFile,stat,rm } from 'node:fs/promises';
import { setImmediate as tick,setTimeout as wait } from 'node:timers/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { searchTurns,searchRecords } from './search-decisions.mjs';

const root=await mkdtemp(join(tmpdir(),'atlas-complete-'));
process.env.PLUGIN_DATA=process.env.CODEX_HOME=root;
after(()=>rm(root,{recursive:true,force:true}));
const {createScheduler,reserve}=await import('../plugins/timeline/scheduler.mjs');
const {schedules}=await import('../plugins/timeline/preferences.mjs');
const {turnSignature,revisionOf}=await import('../plugins/timeline/turn-data.mjs');
const {entriesFor}=await import('../plugins/timeline/summary.mjs');
const {coverage,sources}=await import('../plugins/timeline/backfill.mjs');
const {selectRounds,jobKeys,reviewRows}=await import('../plugins/timeline/review.mjs');
const {retryDelay}=await import('../plugins/timeline/review-worker.mjs');
const {createDiagnostics}=await import('../plugins/timeline/diagnostics.mjs');
const empty={saved:[],automatic:[],filled:[]},now=Date.now(),watch='visible';
const fill={action:'fill',key:'fill'};
const dirFor=()=>mkdtemp(join(root,'job-'));
const read=(dir,name='review-events')=>readFile(join(dir,name+'.json'),'utf8').then(JSON.parse);
const turn=(i,answer='报表列名已按要求显示。')=>({turnId:'id-'+i,question:'另外，检查报表第 '+i+' 列的列名。',
  answer,pending:false,aborted:false,completedAt:now-700000});
const dense=i=>turn(i,'因为加载失败，已改用备用服务。实测验证通过，但仍有风险。');
const valid=({round})=>({round,question:'报表列名显示检查',kind:'排查',action:'',state:'已处理',continues:false,
  evidence:'列名已按要求显示',outcome:'报表列名已按要求显示。'});

test('both queues take up to five in order, even when dense new answers keep arriving',()=>{
  const turns=[turn(1),turn(2),dense(3),dense(4),dense(5),dense(6),dense(7)];
  const index=coverage(turns,empty);
  assert.deepEqual(reviewRows(turns,index,[1,2,3,4,5]).map(r=>r.round),[1,2,3,4,5]);
  assert.throws(()=>reviewRows(turns,index,[1,2,3,4,5,6]),/摘要范围/);
  let missing=index.missing;
  for(let i=0;i<10;i++) {
    for (const manual of [false,true]) {
      const reasons=new Map();
      const {rounds}=selectRounds(turns,{missing},now,new Set(),{manual,reasons});
      assert.deepEqual(rounds,missing.slice(0,5));
      assert.deepEqual([...reasons],missing.slice(5).map(n=>[n,'slot']));
    }
    missing=missing.slice(5);
    for(let k=0;k<5;k++) missing.push(turns.push(dense(turns.length+1)));
  }
});

test('a temporary exclusion skips only that round and a merged gap keeps its place in the queue',()=>{
  const turns=[turn(1),turn(2),turn(3),turn(4),turn(5),...searchTurns.slice(0,2)];
  turns[5]={...turns[5],completedAt:now-700000};
  const last={...searchRecords[1],round:7,previous:turnSignature(turns[5]),reviewLink:true};
  const index=coverage(turns,{...empty,filled:[last]});
  assert.deepEqual(index.missing,[1,2,3,4,5,6]);
  assert.ok(entriesFor(turns,index).some(e=>e.start===6 && e.end===7));
  for (const manual of [false,true]) {
    const choose=excluded=>selectRounds(turns,index,now,new Set(excluded),{manual}).rounds;
    assert.deepEqual(choose([2]),[1,3,4,5,6]);
    assert.deepEqual(choose([]),[1,2,3,4,5]);
    assert.deepEqual(choose([1,2,3,4]),[5,6]);
  }
});

test('three schedules use their own guard and boundaries, later completed answers release only the older turn',async()=>{
  for (const [frequency,expected] of Object.entries({
    relaxed:[45,180,4,12,600,1200,300], normal:[10,60,8,36,300,600,180], frequent:[5,45,16,72,180,300,90]
  })) {
    const rate=schedules[frequency];
    assert.deepEqual(['idle','spacing','hour','day','hourSpacing','daySpacing','recent'].map(k=>rate[k]),expected);
    const a={...turn(1),completedAt:now},b={...turn(2),completedAt:now};
    const choose=(turns,ms=0,manual=false)=>selectRounds(turns,coverage(turns,empty),now+ms,new Set(),{frequency,manual});
    const limit=rate.recent*1000;
    assert.equal(choose([a],limit-1).next,now+limit);
    assert.deepEqual(choose([a],limit).rounds,[1]);
    assert.deepEqual(choose([a,b]).rounds,[1]);
    assert.deepEqual(choose([a,b],0,true).rounds,[1,2]);
    for (const item of [{pending:true},{aborted:true},{answer:''}])
      assert.deepEqual(choose([a,{...b,...item}]).rounds,[]);
    for(const [size,span,slow] of [[rate.hour,3600000,rate.hourSpacing],[rate.day,86400000,rate.daySpacing]]) {
      const dir=await dirFor();
      const history=Array.from({length:size},(_,i)=>({at:now-(size-i-1)*Math.floor(span/size),finished:now}));
      const log=join(dir,'review-budget.json');
      const ask=()=>reserve(dir,now,'x',[turn(1)],{missing:[1]},frequency);
      await writeFile(log,JSON.stringify(history));
      assert.equal((await ask()).next,now+slow*1000);
      history[0].at=now-span;
      await writeFile(log,JSON.stringify(history));
      assert.equal((await ask()).next,now+rate.spacing*1000);
    }
  }
});

test('a failing oldest row waits by key and cannot trap its healthy neighbours',async()=>{
  const turns=[turn(1),turn(2),turn(3),turn(4)],dir=await dirFor();
  const [key]=jobKeys('backoff',turns,[1]);
  await writeFile(join(dir,'review-budget.json'),JSON.stringify([{at:now-70000,finished:now-65000,failed:[{key,count:5}]}]));
  const reasons=new Map();
  const plan=await reserve(dir,now,'backoff',turns,coverage(turns,empty),'normal',null,null,{reasons});
  assert.deepEqual(plan.rounds,[2,3,4]);
  assert.equal(reasons.get(1),'backoff');
});

test('mixed histories use only the specific reply, then prompt, and automatically upgrade without claiming coverage',()=>{
  for (const [answer,kind,expected] of [
    ['检查完毕。结论：本轮数据保持一致。','answer',/本轮数据保持一致/],
    ['| field | PRIVATE |\n| --- | --- |\n| secret | debug |\n~~~js\nconsole.log("PRIVATE")\n~~~\nERROR PRIVATE','question',/搜索接口/],
    ['~~~bash\nFAILED\n~~~\nINFO PRIVATE\n结论：本轮可以正常检索。','answer',/正常检索/],
    ['authorization: PRIVATE','question',/搜索接口/]
  ]) {
    const turns=[{...searchTurns[0],answer},searchTurns[1]];
    const source={...empty,filled:[{...searchRecords[1],reviewLink:true,previous:turnSignature(turns[0])}]};
    const before=JSON.stringify(source),idx=coverage(turns,source),[entry]=entriesFor(turns,idx);
    assert.deepEqual(idx.missing,[1]);
    assert.equal(entry.end,2);
    assert.equal(entry.localHistorySource[1],kind);
    assert.match(entry.history[1],expected);
    assert.doesNotMatch(entry.history[1],/PRIVATE|FAILED|\||420|联合索引/);
    assert.match(entry.history[2],/420/);
    assert.equal(JSON.stringify(source),before);
    assert.deepEqual(coverage(turns,source).missing,[1]);
    const updated=coverage(turns,{...source,filled:[...source.filled,{...searchRecords[0],signature:turnSignature(turns[0])}]});
    const [post]=entriesFor(turns,updated);
    assert.match(post.history[1],/300/);
    assert.equal(post.localHistorySource,undefined);
    assert.deepEqual(updated.missing,[]);
  }
});

test('a saved composite does not donate its conclusion to the last constituent or cover an interlude',()=>{
  const turns=[turn(1,'第一份报表只读可用。'),turn(2),turn(3,'第二份报表仅支持下载。')];
  const saved=[{start:1,end:3,rounds:[1,3],question:'报表权限核对',action:'',state:'已处理',outcome:'合并后的卡片结论。',
    signature:'v2-'+revisionOf([turns[0],turns[2]])}];
  const idx=coverage(turns,{...empty,saved}),entry=entriesFor(turns,idx).find(e=>e.curated);
  assert.deepEqual(idx.missing,[2]);
  assert.deepEqual(entry.history,{1:turns[0].answer,3:turns[2].answer});
  assert.deepEqual(entry.localHistorySource,{1:'answer',3:'answer'});
});

async function fixture(t,id,n,run,dir) {
  dir ||=await dirFor();
  let clock=now;
  const turns=Array.from({length:n},(_,i)=>turn(i+1));
  const scheduler=createScheduler({dir,run,clock:()=>clock});
  t.after(scheduler.stop);
  const args=async()=>({id,turns,watch,source:await sources(id),revision:'v'});
  return {dir,turns,scheduler,at:()=>clock,
    request:async task=>scheduler.request({...await args(),task}),
    status:()=>scheduler.status(id,watch)[0],
    async pulse(ms=0,overrides={}) {
      clock+=ms;
      const state=await scheduler.pulse({...await args(),...overrides});
      await tick();
      return state;
    }};
}

test('manual fill drains fifteen eligible turns in three serial starts despite an existing daily slowdown',async t=>{
  const starts=[],batches=[];
  const q=await fixture(t,'fifteen',15,async rows=>{
    starts.push(q.at()-now);
    batches.push(rows.map(r=>r.round));
    return rows.map(valid);
  });
  const prior=Array.from({length:36},(_,i)=>({at:now-(36-i)*4000,finished:now-1000}));
  await writeFile(join(q.dir,'review-budget.json'),JSON.stringify(prior));
  await q.request(fill);
  for(let i=0;i<3;i++){
    if(i) {
      assert.equal(await q.pulse(1),'limited');
      assert.equal(q.status().wait,13999);
      assert.equal(await q.pulse(13998),'limited');
    }
    assert.equal(await q.pulse(i?1:0),'running');
    assert.equal(await q.pulse(1000),'saved');
  }
  assert.deepEqual(starts,[0,15000,30000]);
  assert.deepEqual(batches,[[1,2,3,4,5],[6,7,8,9,10],[11,12,13,14,15]]);
  assert.equal(batches.flat().length,15);
  assert.equal(new Set(batches.flat()).size,15);
  assert.equal(q.status().state,'saved');
  assert.equal((await read(q.dir,'review-budget')).length,39);
  assert.equal((await sources('fifteen')).filled.length,15);
});

test('rejected and omitted rows are distinct and even a fully rejected batch leaves later fill targets alive',async t=>{
  const sent=[];
  const q=await fixture(t,'rejections',10,async rows=>{
    sent.push(...rows.map(r=>r.round));
    return sent.length===5 ? [{...valid(rows[0]),evidence:'PRIVATE false evidence'}] : rows.map(valid);
  });
  await q.request(fill);
  assert.equal(await q.pulse(),'running');
  assert.equal(await q.pulse(1000),'fallback');
  assert.equal(q.status().state,'queued');
  assert.equal(await q.pulse(14000),'running');
  assert.equal(await q.pulse(1000),'saved');
  assert.equal(q.status().count,5);
  assert.equal(q.status().state,'failed');
  assert.equal(new Set(sent).size,10);
  const events=await read(q.dir);
  for(const [round,reason] of [[1,'submitted'],[1,'rejected'],[2,'omitted'],[6,'saved']])
    assert.ok(events.some(r=>r.round===round && r.reason===reason));
  assert.doesNotMatch(JSON.stringify(events),/PRIVATE|rejections|列名/);
  assert.ok((await read(q.dir,'review-budget')).every(r=>!r.outage));
});

test('one in-flight reservation covers automatic and manual panels and their stale snapshots',async t=>{
  let finish;
  const seen=[];
  const runner=rows=>new Promise(resolve=>{
    seen.push(...rows.map(r=>r.round));
    finish=()=>resolve(rows.map(valid));
  });
  const first=await fixture(t,'shared',3,runner,root);
  const second=await fixture(t,'shared',3,runner,root);
  assert.equal(await first.pulse(),'waiting');
  assert.equal(await first.pulse(10000),'running');
  await second.request(fill);
  assert.equal(await second.pulse(16000),'limited');
  assert.equal(second.status().reason,'active');
  const stale=await sources('shared');
  finish(); await tick();
  assert.equal(await first.pulse(7000),'saved');
  assert.equal(await second.pulse(3000,{source:stale}),'waiting');
  assert.equal(await second.pulse(1000),'ready');
  assert.equal(second.status().state,'saved');
  assert.deepEqual(seen,[1,2,3]);
  assert.equal((await read(root,'review-budget')).length,1);
});

test('an omitted row from another active panel cannot be resubmitted by a queued click',async t=>{
  let complete,calls=0;
  const dir=await dirFor();
  const a=await fixture(t,'peer',1,()=>new Promise(resolve=>{calls++;complete=resolve;}),dir);
  const b=await fixture(t,'peer',1,async()=>{calls++;return [];},dir);
  await a.pulse();
  assert.equal(await a.pulse(10000),'running');
  await b.pulse(11000,{turns:Object.assign([...b.turns],{busy:true})});
  await b.request(fill);
  assert.equal(await b.pulse(1000),'limited');
  complete([]);await tick();
  assert.equal(await a.pulse(4000),'fallback');
  assert.equal(await b.pulse(3000),'fallback');
  assert.equal(b.status().state,'failed');
  assert.equal(calls,1);
  await b.request({...fill,key:'explicit-retry'});
  assert.equal(await b.pulse(1000),'running');
  assert.equal(calls,2);
  await b.pulse(1000);
});

test('clicking fill during automatic work joins the request and does not pay again for missing output',async t=>{
  let resolve,calls=0;
  const q=await fixture(t,'join',3,rows=>new Promise(done=>{calls++;resolve=()=>done([valid(rows[0])]);}));
  await q.pulse();
  await q.pulse(10000);
  await q.request(fill);
  resolve();await tick();
  await q.pulse(1000);
  assert.equal(q.status().state,'failed');
  assert.equal(q.status().count,1);
  await q.pulse(16000);
  assert.equal(calls,1);
});

test('transport Retry-After has priority over clicks and rolling settings, with HTTP date and CLI forms',async t=>{
  const date=Math.ceil(now/1000)*1000+123000;
  assert.equal(retryDelay({headers:{'Retry-After':new Date(date).toUTCString()}},now),date-now);
  assert.equal(retryDelay({data:{retry_after_ms:45000}}),45000);
  assert.equal(retryDelay({message:'429 Retry-After: 110'}),110000);
  const q=await fixture(t,'limits',1,async()=>{throw Object.assign(Error('429 PRIVATE'),{headers:{'retry-after':'240'}});});
  await q.request(fill);
  await q.pulse();
  await q.pulse(1000);
  assert.match(q.status().message,/额度/);
  assert.ok((await read(q.dir)).some(e=>e.reason==='service'));
  for (const task of [fill,{action:'refine',start:1},undefined]) {
    const p=await reserve(q.dir,now+120000,'new',q.turns,coverage(q.turns,empty),'normal',null,task);
    assert.equal(p.next,now+240000);
    assert.equal(p.reason,'rate');
  }
  assert.doesNotMatch(JSON.stringify(await read(q.dir,'review-budget')),/PRIVATE/);
  const p=await reserve(q.dir,now+240000,'new',q.turns,coverage(q.turns,empty),'normal',null,fill);
  assert.deepEqual(p.rounds,[1]);
});

test('diagnostics are scalar-only, bounded, expiring and do not rewrite a heartbeat',async()=>{
  const dir=await dirFor(),file=join(dir,'review-events.json');
  let clock=now;
  const emit=createDiagnostics(dir,()=>clock);
  const raw='chat-id https://PRIVATE:password@proxy';
  await emit(raw,[[1,'busy'],[2,'PRIVATE'],['my-secret','saved']]);
  const before=await stat(file);
  clock+=1000;
  await emit(raw,[[1,'busy']]);
  assert.equal((await stat(file)).ino,before.ino);
  for(let i=0;i<3;i++) await emit(raw,Array.from({length:200},(_,n)=>[i*200+n+1,'slot']));
  const rows=await read(dir);
  assert.equal(rows.length,512);
  assert.ok(rows.every(e=>Object.keys(e).sort().join(',')==='at,reason,round,session' && /^[a-f0-9]{16}$/.test(e.session)));
  assert.doesNotMatch(JSON.stringify(rows),/chat-id|PRIVATE|proxy|password|my-secret/);
  clock+=7*86400000;
  await emit(raw,[[2,'saved']]);
  assert.equal((await read(dir)).length,1);
});

test('diagnostics show recent, busy and cancellation, without turning a cancellation into a service failure',async t=>{
  const q=await fixture(t,'private-id',1,(_,signal)=>new Promise(resolve=>signal.addEventListener('abort',()=>resolve([]))));
  q.turns[0].completedAt=now;
  await q.pulse(0,{turns:Object.assign([...q.turns],{busy:true})});
  await q.pulse();
  await q.pulse(10000);
  await q.request(fill);
  await q.pulse();
  await q.request({action:'cancel',key:fill.key});
  let events=[];
  for (let i=0;i<60;i++){
    events=await read(q.dir);
    if(events.some(e=>e.reason==='cancelled')) break;
    await wait(5);
  }
  assert.deepEqual(events.map(e=>e.reason),['busy','recent','selected','submitted','cancelled']);
  assert.doesNotMatch(JSON.stringify(events),/private-id/);
});
