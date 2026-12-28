import {test} from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createSleep } from '../plugins/thread-timeline/sleep.mjs';

const id='local',token='a'.repeat(24),stamp={file:'/session.jsonl',ino:1,size:80,mtimeMs:42};
function setup(t,{listen,stat,inspect=async()=>''}={}) {
  let now=1000,checks=0;
  const watchers=[];
  const sleep=createSleep({
    dir:'/data',clock:()=>now,inspect,
    stat:async file=>{checks++;return stat?.(file,checks) ?? {...stamp,isFile:()=>true};},
    listen:listen || ((file,options,trigger)=>{
      assert.equal(options.persistent,false);
      const handle=Object.assign(new EventEmitter(),{file,trigger,closed:false,close(){
        assert.ok(!this.closed);
        this.closed=true;
        this.emit('close');
      }});
      watchers.push(handle);
      return handle;
    })
  });
  t.after(()=>sleep.clear());
  const arm=async(due=Infinity,key=token)=>sleep.enter(await sleep.begin(id,key,stamp),
    {revision:'one',allow:true,review:'ready',due});
  const peek=(key=token)=>sleep.peek(id,key,'one',true);
  return {sleep,watchers,arm,peek,checks:()=>checks,tick:ms=>{now+=ms;}};
}

test('eight quiet hours retain one pair of file handles with metadata-only audits',async t=>{
  const {arm,peek,watchers,tick,checks}=setup(t);
  let delay=await arm(),ms=0,probes=0;
  assert.equal(delay,30000);
  while (ms<8*3600000) {
    tick(delay);
    ms+=delay;
    const next=await peek();
    assert.equal(next.review,'ready');
    assert.equal(next.unchanged,true);
    assert.equal(next.sleepMs,60000);
    delay=next.sleepMs;
    probes++;
  }
  assert.equal(probes,481);
  assert.ok(checks()<=97);
  assert.equal(watchers.length,2);
});

test('transcript changes and atomic settings/summary writes invalidate only relevant watches',async t=>{
  const {arm,peek,watchers}=setup(t);
  for (const name of ['background.json','preferences.json','local.backfill.json','local.automatic.json','local.json',null]) {
    await arm();
    watchers.at(-1).trigger('rename','elsewhere.json');
    watchers.at(-1).trigger('change','review-budget.json');
    assert.ok(await peek());
    watchers.at(-1).trigger('rename',name);
    assert.equal(await peek(),undefined);
    assert.ok(watchers.every(w=>w.closed));
  }
  for (const event of ['change','rename']) {
    await arm();
    watchers.at(-2).trigger(event,'session.jsonl');
    assert.equal(await peek(),undefined);
  }
});

test('watch loss, a write during registration and a missed event all fall back to normal reads',async t=>{
  const unavailable=setup(t,{listen(){throw Error('no watch support');}});
  assert.equal(await unavailable.arm(),undefined);
  const changed=()=>({...stamp,ino:7,isFile:()=>true});
  const racing=setup(t,{stat:changed});
  assert.equal(await racing.arm(),undefined);
  assert.ok(racing.watchers.every(w=>w.closed));
  const missed=setup(t,{stat:(_,n)=>n===2 ? changed() : undefined});
  await missed.arm();
  for (let i=0;i<4;i++) {missed.tick(60000);assert.ok(await missed.peek());}
  missed.tick(60000);
  assert.equal(await missed.peek(),undefined);
  const broken=setup(t);
  await broken.arm();
  broken.watchers[0].emit('error',Error('lost file'));
  assert.equal(await broken.peek(),undefined);
});

test('a restricted data directory still lets the transcript sleep and metadata detects new summaries',async t=>{
  let version=0;
  const {arm,peek,watchers}=setup(t,{inspect:async()=>version});
  assert.ok(await arm());
  watchers[1].emit('error',Object.assign(Error('events unavailable'),{code:'EMFILE'}));
  assert.ok(await peek());
  version++;
  assert.equal(await peek(),undefined);
  assert.ok(watchers.every(w=>w.closed));
  assert.ok(await arm());
  assert.equal(watchers.length,3);
  watchers.at(-1).trigger('change','session.jsonl');
  assert.equal(await peek(),undefined);
});

test('a deferred task or retry wakes on its deadline, including in the middle of a quiet interval',async t=>{
  const {arm,peek,tick,watchers}=setup(t);
  assert.equal(await arm(51000),30000);
  tick(30000);
  assert.equal((await peek()).sleepMs,20000);
  tick(20000);
  assert.equal(await peek(),undefined);
  assert.equal(await arm(52000),undefined);
  assert.ok(watchers.every(w=>w.closed));
});

test('a vanished panel loses its lease and explicit release is scoped to a single panel in its own thread',async t=>{
  const {arm,peek,tick,watchers,sleep}=setup(t);
  await arm();
  await arm(Infinity,'second');
  sleep.release('unrelated',token);
  assert.ok(await peek());
  sleep.release(id,token);
  assert.equal(await peek(),undefined);
  assert.ok(await peek('second'));
  tick(90001);
  assert.equal(await peek('second'),undefined);
  assert.ok(watchers.every(w=>w.closed));
  for (let i=0;i<12;i++) await arm(Infinity,'more-'+i);
  assert.equal(watchers.filter(w=>!w.closed).length,8);
  sleep.clear();
  assert.ok(watchers.every(w=>w.closed));
});

test('stale callbacks cannot close a replacement, and pause or changed revision bypasses sleep',async t=>{
  const {arm,peek,sleep,watchers}=setup(t);
  await arm();
  await arm();
  watchers[0].trigger('change','session.jsonl');
  assert.ok(await peek());
  assert.equal(await sleep.peek(id,token,'one',false),undefined);
  await arm();
  assert.equal(await sleep.peek(id,token,'two',true),undefined);
});
