import { join } from 'node:path';
import { open, stat, unlink } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { data, loadData, writeData } from './automatic.mjs';
import { bindDirectory, planDirectory } from './directory.mjs';
import { coverage, directoryPath } from './backfill.mjs';
import { selectRounds, reviewRows, jobKeys, commitReview } from './review.mjs';
import { fingerprint } from './turn-data.mjs';
import { reviewWithCodex } from './review-worker.mjs';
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

export async function reserve(dir,now,id,turns,index,frequency=defaults.frequency,directory) {
  return ledger(dir,now,history=>{
    const next=nextStart(history,schedules[frequency]);
    if (next>now) return {result:{next,limited:true}};
    const failures=new Map();
    for (const row of history) for (const {key,count} of row.failed||[])
      failures.set(key,{count,until:row.finished+retryDelays[count-1]});
    const excluded=new Set();
    let retryAt=Infinity;
    if (failures.size) for (const n of index.missing) {
      const failed=failures.get(jobKeys(id,turns,[n])[0]);
      if (failed?.until>now) {
        excluded.add(n);
        retryAt=Math.min(retryAt,failed.until);
      }
    }
    const plan=selectRounds(turns,index,now,excluded);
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

async function finish(dir,now,job,accepted) {
  await ledger(dir,now,history=>{
    const row=history.find(r=>r.at===job.at);
    if (!row) return {};
    row.finished=now;
    // Persist the ordinal, so older rows ageing out cannot shorten a cooldown.
    const failed=job.keys.flatMap((key,i)=>accepted.includes(job.planned[i]) ? [] :
      [{key,count:Math.min(retryDelays.length,job.attempts[i])}]);
    if (failed.length) row.failed=failed;
    if (!accepted.length && job.rounds.length) row.outage=true;
    return {save:true};
  });
}

function start(job,rows,run) {
  const signal=AbortSignal.any([job.controller.signal,AbortSignal.timeout(60_000)]);
  // Never close over a session, transcript, or coverage index here. The only
  // thing that crosses back into the serialized MCP loop is bounded JSON.
  Promise.resolve().then(()=>run(rows,signal,job.quality,job.retry)).then(notes=>{
    if (!signal.aborted) job.notes=notes;
  }).catch(()=>{}).finally(()=>{ job.done=true; });
}

export function createScheduler({run=reviewWithCodex,clock=Date.now,dir=data}={}) {
  let current,job,timer;
  function stop() {
    clearTimeout(timer);
    job?.controller.abort();
    job=current=undefined;
  }
  async function pulse({id,revision,turns,source,allow=true,preferences=defaults}) {
    const now=clock(), rate=schedules[preferences.frequency];
    if (!allow || turns.busy || turns.at(-1)?.pending) {
      stop();
      return allow?'waiting':'paused';
    }
    if (current?.id!==id || current.revision!==revision || current.rate!==rate || now-current.last>lease) {
      stop();
      current={id,revision,rate,next:now+rate.idle*1000,status:'waiting'};
    }
    current.last=now;
    clearTimeout(timer);
    timer=setTimeout(stop,lease);
    timer.unref();
    if (job) {
      if (!job.done) return 'running';
      const done=job;
      job=undefined;
      let accepted=[];
      try {
        if (done.notes && done.directory) {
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
        await finish(dir,now,done,accepted);
      }
      if (!accepted.length) return current.status='fallback';
      stop();
      return 'saved';
    }
    if (now<current.next) return current.status;
    const index=coverage(turns,source);
    // Reclassification has lower priority than every eligible summary.
    // Build it outside the cross-panel budget lock, only on a due idle pulse.
    const {quality,grouping}=preferences;
    const directory=selectRounds(turns,index,now).rounds.length ? undefined : planDirectory(turns,index,now,grouping);
    if (!index.missing.length && !directory?.digest) {
      current.next=directory?.due??Infinity;
      return current.status='ready';
    }
    const plan=await reserve(dir,now,id,turns,index,preferences.frequency,directory);
    if (plan.directory) {
      // A directory job occupies one retry slot, never a transcript round.
      job={...plan,rounds:['topics'],planned:['topics'],quality,grouping,
        digest:directory.digest,controller:new AbortController()};
      start(job,directory.payload,run);
      return 'running';
    }
    if (!plan.rounds?.length) {
      current.next=plan.next;
      return current.status=plan.limited?'limited':'ready';
    }
    const rows=reviewRows(turns,index,plan.rounds,quality,true,grouping);
    const rounds=rows.map(row=>row.round);
    job={at:plan.at,keys:plan.keys,attempts:plan.attempts,planned:plan.rounds,rounds,retry:plan.retry,quality,grouping,
      digest:fingerprint([jobKeys(id,turns,rounds),rows]),controller:new AbortController()};
    if (!rows.length) {
      job.done=true;
      return current.status='fallback';
    }
    start(job,rows,run);
    return 'running';
  }
  return {
    stop,
    get running() { return !!job; },
    // Idle tickets contain only a deadline. Live jobs still require a
    // visible heartbeat every 30 seconds, including while awaiting commit.
    deadline(id,revision) {
      if (!job && current?.id===id && current.revision===revision &&
          ['ready','limited'].includes(current.status)) return current.next;
    },
    async pulse(args) {
      try { return await pulse(args); }
      catch {
        if (current) {
          current.next=clock()+minute;
          current.status='fallback';
        }
        return 'fallback';
      }
    }
  };
}
