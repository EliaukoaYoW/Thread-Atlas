import { join } from 'node:path';
import { open, stat, unlink } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { data, loadData, writeData } from './automatic.mjs';
import { bindDirectory, planDirectory } from './directory.mjs';
import { coverage, directoryPath } from './backfill.mjs';
import { selectRounds, reviewRows, jobKeys, commitReview, refinementPlan, commitRefinement } from './review.mjs';
import { fingerprint } from './turn-data.mjs';
import { reviewWithCodex, failureMessage, IsolationFailure } from './review-worker.mjs';
import { defaults, schedules } from './preferences.mjs';

import { backgroundMode } from './background-mode.mjs';
import { home } from './transcript.mjs';

export const settings=join(data,'background.json');
export const enabled=onFirstUse=>backgroundMode(data,home,true,onFirstUse);
const minute=60_000, hour=60*minute, day=24*hour, lease=30_000;
const retryDelays=[2*minute,10*minute,30*minute,6*hour,day];

// The same short critical section protects reservations and outcomes across
// panels. No lock is held during model work. Old {at,keys} rows count toward
// usage only: we cannot tell whether those calls were cancelled.
async function ledger(dir,now,edit) {
  const log=join(dir,'review-budget.json'), lock=log+'.lock';
  let handle;
  for (let i=0;i<5 && !handle;i++) {
    try { handle=await open(lock,'wx',0o600); }
    catch(e) {
      if (e.code!=='EEXIST') throw e;
      const s=await stat(lock).catch(()=>null);
      if (s && Date.now()-s.mtimeMs>120_000) await unlink(lock).catch(()=>{});
      await wait(10*(i+1));
    }
  }
  if (!handle) throw Error('正在更新调度记录。');
  try {
    const history=(await loadData(log,[])).filter(r=>(r.finished??r.at)>now-day).slice(-255);
    const {save,result}=edit(history);
    if (save) await writeData(log,history);
    return result;
  } finally {
    await handle.close();
    await unlink(lock);
  }
}

// Only the hot part of each rolling window is slowed. As its oldest
// qualifying start expires, normal spacing can take effect immediately.
function nextStart(history,rate) {
  const last=history.at(-1)?.at;
  if (last===undefined) return 0;
  const slowUntil=(size,span,seconds)=>Math.min((history.at(-size)?.at??-Infinity)+span,last+seconds*1000);
  let next=Math.max(last+rate.spacing*1000,
    slowUntil(rate.hour,hour,rate.hourSpacing),slowUntil(rate.day,day,rate.daySpacing));
  // A broken connection/provider must not cause the rest of the backlog
  // to be dispatched in quick succession. Cancellations are neutral.
  let streak=0,latest;
  for (let i=history.length-1;i>=0;i--) {
    const row=history[i];
    if (row.finished===undefined) continue;
    if (!row.outage) break;
    latest??=row.finished;
    streak++;
  }
  if (streak>=3) next=Math.max(next,latest+Math.min(120,15*2**(streak-3))*minute);
  return next;
}

export async function reserve(dir,now,id,turns,index,frequency=defaults.frequency,directory,task) {
  return ledger(dir,now,history=>{
    // A click authorizes one immediate probe. Keep the shared reservation
    // and rate accounting, then pace later fill batches normally.
    const manual=task?.action==='fill' || task?.action==='refine';
    const next=manual && !task.started ? (history.at(-1)?.at??-Infinity)+3000 :
      nextStart(history,schedules[frequency]);
    if (next>now) return {result:{next,limited:true}};
    const failures=new Map();
    for (const row of history) for (const {key,count} of row.failed||[])
      failures.set(key,{count,until:row.finished+retryDelays[count-1]});
    const excluded=new Set();
    let retryAt=Infinity;
    if (!manual && failures.size) for (const n of index.missing) {
      const failed=failures.get(jobKeys(id,turns,[n])[0]);
      if (failed?.until>now) {
        excluded.add(n);
        retryAt=Math.min(retryAt,failed.until);
      }
    }
    if (task?.action==='refine') {
      const key=fingerprint(['refine',id,task.digest]);
      const failed=failures.get(key);
      history.push({at:now});
      return {save:true,result:{at:now,keys:[key],attempts:[1+(failed?.count||0)],
        rounds:[task.start],retry:!!failed}};
    }
    const plan=task?.action==='fill'
      ? {rounds:index.missing.filter(n=>!excluded.has(n)).slice(0,3),next:retryAt}
      : selectRounds(turns,index,now,excluded);
    let keys;
    if (!plan.rounds.length) {
      const key=directory?.digest && fingerprint(['topics',id,directory.digest]);
      const until=key && failures.get(key)?.until;
      if (!key || until>now) return {result:{...plan,
        next:Math.min(plan.next,retryAt,directory?.due??Infinity,until??Infinity),
        limited:!!excluded.size || until>now}};
      plan.directory=true;
      keys=[key];
    } else keys=jobKeys(id,turns,plan.rounds);
    history.push({at:now});
    const attempts=keys.map(key=>1+(failures.get(key)?.count||0));
    return {save:true,result:{...plan,at:now,keys,attempts,retry:attempts.some(n=>n>1)}};
  });
}

// No model turn was sent. Remove just this reservation under the same lock,
// preserving earlier cooldowns and any jobs started meanwhile in other panels.
function releaseReservation(dir,at) {
  return ledger(dir,at,history=>{
    const index=history.findIndex(row=>row.at===at && row.finished===undefined);
    if (index<0) return {result:true};
    history.splice(index,1);
    return {save:true,result:true};
  });
}

async function finish(dir,now,job,accepted) {
  if (job.incompatible) {
    if (!await job.refund) await releaseReservation(dir,job.at);
    return;
  }
  await ledger(dir,now,history=>{
    const row=history.find(r=>r.at===job.at);
    if (!row) return {};
    row.finished=now;
    // Persist the ordinal, so older rows ageing out cannot shorten a cooldown.
    const failed=job.keys.flatMap((key,i)=>accepted.includes(job.planned[i]) ? [] :
      [{key,count:Math.min(retryDelays.length,job.attempts[i])}]);
    if (failed.length) row.failed=failed;
    if (job.failure) row.outage=true;
    return {save:true};
  });
}

function start(job,rows,run,dir) {
  const signal=AbortSignal.any([job.controller.signal,AbortSignal.timeout(60_000)]);
  // Never close over a session, transcript, or coverage index here. The only
  // thing that crosses back into the serialized MCP loop is bounded JSON.
  Promise.resolve().then(()=>run(rows,signal,job.quality,job.retry)).then(notes=>{
    if (!signal.aborted) job.notes=notes;
  }).catch(error=>{
    job.incompatible=error instanceof IsolationFailure;
    // The panel may close, change threads or go to sleep before the next pulse.
    if (job.incompatible) job.refund=releaseReservation(dir,job.at).catch(()=>false);
    job.failure=failureMessage(error);
  }).finally(()=>{
    if (signal.aborted && !job.controller.signal.aborted) job.failure=failureMessage(signal.reason);
    job.done=true;
  });
}

export function createScheduler({run=reviewWithCodex,clock=Date.now,dir=data}={}) {
  let current,job,timer,owner,unsupported;
  // Two bounded, transient intents. No transcript or task queue on disk.
  // The model runs only from a matching visible panel's heartbeat.
  const tasks=new Map();
  const pending=t=>t && !['saved','failed','cancelled'].includes(t.state);
  function settle(task,state) {
    task.state=state;
    delete task.targets;
  }
  const nextTask=()=>[tasks.get('refine'),tasks.get('fill')].find(pending);
  function interrupt() {
    job?.controller.abort();
    job=current=undefined;
  }
  function expire() {
    clearTimeout(timer);
    interrupt();
    tasks.clear();
    owner=undefined;
  }
  function stop() {
    expire();
    unsupported=undefined;
  }
  function renew() {
    clearTimeout(timer);
    timer=setTimeout(expire,lease);
    timer.unref();
  }
  function status(id,watch) {
    if (owner?.id!==id || owner.watch!==watch) return [];
    return [...tasks.values()].map(({key,action,start,state,count,total,next,message})=>
      ({key,action,start,state,count,total,...(message && {message}),...(state==='limited' && {wait:Math.max(0,next-clock())})}));
  }
  const occupied=(id,watch)=>!!nextTask() && owner.id===id && owner.watch!==watch;
  function request({id,watch,task,turns,source,preferences=defaults}) {
    const {action,start,key}=task;
    if (owner && (owner.id!==id || owner.watch!==watch)) {
      if (action==='cancel') return [];
      if (nextTask()) throw Error('另一个面板正在整理摘要。');
      stop();
    }
    const known=[...tasks.values()].find(t=>t.key===key);
    if (action==='cancel') {
      if (pending(known)) {
        if (job?.task===known) interrupt();
        settle(known,'cancelled');
      }
      return status(id,watch);
    }
    if (known) return status(id,watch);
    const previous=tasks.get(action);
    if (pending(previous)) {
      if (previous.start===start) return status(id,watch);
      throw Error('请等待当前提炼结束，或先取消。');
    }
    const index=coverage(turns,source);
    const intent={key,action,start,state:'queued',count:0};
    if (action==='refine') {
      intent.digest=refinementPlan(turns,index,start,preferences.grouping).digest;
    } else {
      if (!index.missing.length) throw Error('没有需要补齐的问答。');
      intent.total=index.missing.length;
      // No later turn or replacement at the same offset may join this request.
      intent.targets=new Map(index.missing.map(n=>[n,jobKeys(id,turns,[n])[0]]));
    }
    owner={id,watch};
    if (current && (current.id!==id || clock()-current.last>lease)) interrupt();
    tasks.set(action,intent);
    renew();
    return status(id,watch);
  }
  async function pulse({id,watch,revision,turns,source,allow=true,preferences=defaults}) {
    const now=clock(), rate=schedules[preferences.frequency];
    if (occupied(id,watch)) return 'waiting';
    if (owner && (owner.id!==id || owner.watch!==watch)) stop();
    if (!allow) { stop(); return 'paused'; }
    if (unsupported && (unsupported.id!==id || unsupported.watch!==watch)) {
      unsupported=undefined;
      current=undefined;
    }
    if (current && (current.id!==id || now-current.last>lease)) expire();
    renew();
    if (turns.busy || turns.at(-1)?.pending) {
      // An already dispatched request may have cost allowance. Do not replay it
      // silently. Queued requests can wait for the user's reply to finish.
      if (job?.task) settle(job.task,'failed');
      interrupt();
      const waiting=nextTask();
      if (waiting) waiting.state='waiting';
      return 'waiting';
    }
    if (!current || current.revision!==revision || current.rate!==rate) {
      if (job?.task) settle(job.task,'failed');
      interrupt();
      current={id,revision,rate,next:now+rate.idle*1000,status:'waiting'};
    }
    current.last=now;
    if (job) {
      if (!job.done) return 'running';
      const done=job;
      job=undefined;
      let accepted=[];
      try {
        if (done.notes && done.task?.action==='refine') {
          await commitRefinement(id,turns,source,coverage(turns,source),done);
          accepted=done.planned;
        } else if (done.notes && done.directory) {
          const latest=planDirectory(turns,coverage(turns,source),now,preferences.grouping);
          if (latest?.digest===done.digest) {
            const bindings=bindDirectory(latest,done.notes,now);
            if (bindings) {
              await writeData(directoryPath(id),bindings);
              accepted=done.planned;
            }
          }
        } else if (done.notes) accepted=await commitReview(id,turns,source,coverage(turns,source),done);
      } finally {
        const t=done.task;
        if (t) {
          t.count+=accepted.length;
          if (t.targets) for (const n of done.planned) t.targets.delete(n);
          if (!accepted.length) {
            t.message=done.failure || '本次摘要未通过核验，已保留原有内容。';
            settle(t,'failed');
          } else if (t.targets?.size) t.state='queued';
          else settle(t,t.targets && t.count<t.total?'failed':'saved');
        }
        await finish(dir,now,done,accepted);
      }
      if (done.incompatible) {
        // Sleep probes can outlive the lease. Keep only the panel identity and
        // short manual click guard in memory until release or a fresh probe.
        unsupported={id,watch,retryAt:done.at+3000};
        current.next=Infinity;
        return current.status='unsupported';
      }
      if (!accepted.length) return current.status='fallback';
      current=undefined;
      return 'saved';
    }
    const task=nextTask();
    if (unsupported) {
      if (!task) {
        current.next=Infinity;
        return current.status='unsupported';
      }
      if (now<unsupported.retryAt) Object.assign(task,{state:'limited',next:unsupported.retryAt});
    }
    if (task?.state==='limited' && now<task.next) return 'limited';
    if (!task && now<current.next) return current.status;
    const index=coverage(turns,source);
    const {grouping}=preferences;
    const quality=task?.action==='refine' ? 'deep' : preferences.quality;
    let refinement,directory;
    if (task?.action==='refine') {
      refinement=refinementPlan(turns,index,task.start,grouping);
      if (refinement.digest!==task.digest) throw Error('摘要范围已变化。');
    } else if (task) {
      for (const [n,key] of task.targets) {
        if (n>turns.length || key!==jobKeys(id,turns,[n])[0]) throw Error('待补齐的轮次已变化。');
        if (index.covered.has(n)) {
          task.targets.delete(n);
          task.count++;
        }
      }
      index.missing=index.missing.filter(n=>task.targets.has(n));
      if (!index.missing.length) {
        settle(task,task.count===task.total?'saved':'failed');
        return 'ready';
      }
    } else {
      // Automatic selection ranks older gaps before routine recent turns.
      // reserve() still gives summaries priority. A rejected row in backoff
      // must not starve an otherwise eligible directory for the whole day.
      if (index.titleAccess) directory=planDirectory(turns,index,now,grouping);
      if (!index.missing.length && !directory?.digest) {
        current.next=directory?.due??Infinity;
        return current.status='ready';
      }
    }
    const plan=await reserve(dir,now,id,turns,index,preferences.frequency,directory,task);
    if (plan.directory || plan.rounds?.length) unsupported=undefined;
    if (plan.directory) {
      job={...plan,rounds:['topics'],planned:['topics'],quality,grouping,
        digest:directory.digest,controller:new AbortController()};
      start(job,directory.payload,run,dir);
      return 'running';
    }
    if (!plan.rounds?.length) {
      current.next=plan.next;
      if (task) Object.assign(task,{state:'limited',next:plan.next});
      return current.status=plan.limited?'limited':'ready';
    }
    if (task) Object.assign(task,{state:'running',started:true});
    if (refinement) {
      job={...plan,planned:plan.rounds,quality,grouping,task,start:task.start,
        digest:task.digest,controller:new AbortController()};
      start(job,refinement.payload,run,dir);
      return 'running';
    }
    const rows=reviewRows(turns,index,plan.rounds,quality,true,grouping);
    const rounds=rows.map(row=>row.round);
    job={at:plan.at,keys:plan.keys,attempts:plan.attempts,planned:plan.rounds,rounds,retry:plan.retry,quality,grouping,task,
      digest:fingerprint([jobKeys(id,turns,rounds),rows]),controller:new AbortController()};
    if (!rows.length) {
      job.done=true;
      return current.status='fallback';
    }
    start(job,rows,run,dir);
    return 'running';
  }
  return {
    stop,request,status,occupied,
    get running() { return !!job || !!nextTask(); },
    deadline(id,revision) {
      if (!job && !nextTask() && current?.id===id && current.revision===revision &&
          ['ready','limited','unsupported'].includes(current.status)) return current.next;
    },
    async pulse(args) {
      const task=!job && nextTask();
      try { return await pulse(args); }
      catch {
        if (task && pending(task)) settle(task,'failed');
        if (current) {
          current.next=clock()+minute;
          current.status='fallback';
        }
        return 'fallback';
      }
    }
  };
}
