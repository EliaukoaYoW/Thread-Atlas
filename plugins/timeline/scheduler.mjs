import { join } from 'node:path';
import { createDiagnostics, locked, rejectCode } from './diagnostics.mjs';
import { data, loadData, writeData } from './automatic.mjs';
import { bindDirectory, planDirectory } from './directory.mjs';
import { coverage, directoryPath, sources } from './backfill.mjs';
import { selectRounds, reviewRows, jobKeys, commitReview, refinementPlan, commitRefinement } from './review.mjs';
import { fingerprint, issueRound } from './turn-data.mjs';
import { reviewWithCodex, failureMessage, IsolationFailure, retryDelay } from './review-worker.mjs';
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
  const log=join(dir,'review-budget.json');
  return locked(log,async()=>{
    const history=(await loadData(log,[])).filter(r=>(r.finished??r.at)>now-day || r.rateUntil>now).slice(-255);
    const {save,result}=edit(history);
    if (save) await writeData(log,history);
    return result;
  });
}

// Only the hot part of each rolling window is slowed. As its oldest
// qualifying start expires, normal spacing can take effect immediately.
function nextStart(history,rate) {
  const last=history.at(-1)?.at;
  if (last===undefined) return 0;
  const usage=history.filter(r=>!r.unbilled);
  const slowUntil=(size,span,seconds)=>Math.min((usage.at(-size)?.at??-Infinity)+span,last+seconds*1000);
  let next=Math.max(last+rate.spacing*1000,
    slowUntil(rate.hour,hour,rate.hourSpacing),slowUntil(rate.day,day,rate.daySpacing));
  // A broken connection/provider must not cause the rest of the backlog
  // to be dispatched in quick succession. Cancellations are neutral.
  let streak=0,latest;
  for (let i=history.length-1;i>=0;i--) {
    const row=history[i];
    if (row.finished===undefined || row.cancelled) continue;
    if (!row.outage) break;
    latest??=row.finished;
    streak++;
  }
  if (streak>=3) next=Math.max(next,latest+Math.min(120,15*2**(streak-3))*minute);
  return next;
}

export async function reserve(dir,now,id,turns,index,frequency=defaults.frequency,directory,task,
  {reasons,hold=false}={}) {
  return ledger(dir,now,history=>{
    const manual=task?.action==='fill' || task?.action==='refine';
    // The lease spans the CLI deadline and the next visible heartbeat.
    // An abandoned worker cannot hold the shared slot indefinitely.
    const active=history.find(row=>row.activeUntil>now);
    const rateUntil=history.reduce((until,r)=>Math.max(until,r.rateUntil || 0),0);
    const next=manual ? (history.at(-1)?.at??-Infinity)+(task.started ? 15000 : 3000) :
      nextStart(history,schedules[frequency]);
    const due=Math.max(rateUntil,next,active ? Math.min(active.activeUntil,now+3000) : 0);
    const claim=()=>history.push({at:now,...(hold && {activeUntil:now+60_000+lease})});
    const failures=new Map();
    for (const row of history) for (const {key,count,code} of row.failed||[])
      failures.set(key,{count,code:rejectCode(code),finished:row.finished,until:row.finished+retryDelays[count-1]});
    function attemptsFor(keys,rounds) {
      const retryCodes=new Map();
      const attempts=keys.map((key,i)=>{
        const failure=failures.get(key);
        if (failure?.code && rounds[i]!==undefined) retryCodes.set(issueRound(rounds[i]),failure.code);
        return 1+(failure?.count || 0);
      });
      return {keys,attempts,retryCodes,retry:attempts.some(n=>n>1)};
    }
    const excluded=new Set();
    let retryAt=Infinity;
    // An explicit retry may probe an earlier failure. If another panel
    // finished the same work *after* this click, do not retry it implicitly.
    const joined=[];
    if (task?.action!=='refine' && failures.size) for (const n of index.missing) {
      const failed=failures.get(jobKeys(id,turns,[n])[0]);
      if (manual && failed?.finished>task.requestedAt) {
        excluded.add(n);
        joined.push(n);
      } else if (!manual && failed?.until>now) {
        excluded.add(n);
        retryAt=Math.min(retryAt,failed.until);
      }
    }
    if (joined.length===index.missing.length && joined.length)
      return {result:{joined,rounds:[]}};
    if (due>now) {
      const reason=rateUntil>now?'rate':active?'active':'slot';
      for (const n of task?.action==='refine' ? [task.start] : index.missing)
        reasons?.set(n,excluded.has(n)?'backoff':reason==='active'?'slot':reason);
      return {result:{next:due,limited:true,reason}};
    }
    for (const n of excluded) reasons?.set(n,'backoff');
    if (task?.action==='refine') {
      const key=fingerprint(['refine',id,task.digest]);
      const failed=failures.get(key);
      if (failed?.finished>task.requestedAt) return {result:{joined:[task.start],rounds:[]}};
      claim();
      const rounds=[task.start];
      return {save:true,result:{at:now,rounds,...attemptsFor([key],rounds)}};
    }
    const plan=selectRounds(turns,index,now,excluded,{frequency,manual,reasons});
    if (joined.length) plan.joined=joined;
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
    claim();
    return {save:true,result:{...plan,at:now,...attemptsFor(keys,plan.rounds)}};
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
    delete row.activeUntil;
    row.finished=now;
    if (!job.submitted) row.unbilled=true;
    if (job.rateUntil) row.rateUntil=job.rateUntil;
    if (job.controller.signal.aborted) {
      row.cancelled=true;
      return {save:true};
    }
    // Persist the ordinal, so older rows ageing out cannot shorten a cooldown.
    const failed=job.keys.flatMap((key,i)=>{
      const n=job.planned[i];
      if (accepted.includes(n)) return [];
      const code=rejectCode(job.rejections?.get(n));
      return [{key,count:Math.min(retryDelays.length,job.attempts[i]),...(code && {code})}];
    });
    if (failed.length) row.failed=failed;
    if (job.failure) row.outage=true;
    return {save:true};
  });
}

function start(job,rows,run,dir,clock) {
  const signal=AbortSignal.any([job.controller.signal,AbortSignal.timeout(60_000)]);
  const onSubmitted=()=>{
    job.submitted=true;
    job.report('submitted');
  };
  // The CLI signals only after isolation and the actual turn/start write.
  // Injected runners represent a single call, without the CLI handshake.
  Promise.resolve().then(()=>{
    signal.throwIfAborted();
    if (run!==reviewWithCodex) onSubmitted();
    return run(rows,signal,job.quality,job.retry,{onSubmitted,retryCodes:job.retryCodes});
  }).then(notes=>{
    if (!signal.aborted) job.notes=notes;
  }).catch(error=>{
    job.incompatible=error instanceof IsolationFailure;
    if (job.incompatible) job.refund=releaseReservation(dir,job.at).catch(()=>false);
    const delay=retryDelay(error,clock());
    if (delay) {
      job.rateUntil=clock()+delay;
      // The panel can disappear before the commit heartbeat. Persist a
      // server deadline immediately while the active lease still holds.
      ledger(dir,clock(),history=>{
        const row=history.find(r=>r.at===job.at);
        if (row) row.rateUntil=job.rateUntil;
        return {save:!!row};
      }).catch(()=>{});
    }
    job.failure=failureMessage(error);
  }).finally(()=>{
    if (signal.aborted && !job.controller.signal.aborted) job.failure=failureMessage(signal.reason);
    job.done=true;
  });
}

export function createScheduler({run=reviewWithCodex,clock=Date.now,dir=data}={}) {
  let current,job,timer,owner,unsupported,busyRevision,auditAt=0;
  const record=createDiagnostics(dir,clock);
  function dispatch(id,rows,rounds) {
    const active=job;
    active.report=(reason,code)=>record(id,rounds.map(n=>[n,reason,code]));
    active.report('selected');
    start(active,rows,run,dir,clock);
  }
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
    if (job) {
      job.controller.abort();
      job.report?.('cancelled');
      finish(dir,clock(),job,[]).catch(()=>{});
    }
    job=current=busyRevision=undefined;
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
    return [...tasks.values()].map(({key,action,start,state,count,total,next,message,reason})=>
      ({key,action,start,state,count,total,...(message && {message}),...(state==='limited' && {wait:Math.max(0,next-clock()),reason})}));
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
        else record(id,[...(known.targets?.keys() || [known.start])].map(n=>[n,'cancelled']));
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
    const intent={key,action,start,state:'queued',count:0,requestedAt:clock()};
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
    // Expire old events even after the last gap has been filled. No timer.
    if (now>=auditAt) {
      auditAt=now+day;
      record(id,[]);
    }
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
      if (current || job) interrupt();
      if (busyRevision!==id+revision) {
        busyRevision=id+revision;
        const waiting=coverage(turns,source).missing;
        await record(id,waiting.map(n=>[n,'busy']));
      }
      const waiting=nextTask();
      if (waiting) waiting.state='waiting';
      return 'waiting';
    }
    busyRevision=undefined;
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
      done.rejections=new Map();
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
      } catch (error) {
        // Empty/invalid model rows fail closed, but independent fill targets
        // must still be tried. Filesystem failures terminate the task.
        if (error.code) done.storage=true;
        // Per-row failures already carry their own codes. A malformed batch
        // or a rejected card has only one error, never an error per omission.
        else if (!done.directory && !done.rejections.size && rejectCode(error.rejectCode))
          for (const n of done.rounds) done.rejections.set(n,error.rejectCode);
      } finally {
        // A click during an automatic call joins its result. The new
        // request must not resubmit rejected or omitted rows in that call.
        const fill=tasks.get('fill');
        const joined=!done.task && !done.directory && pending(fill) &&
          done.planned.some(n=>fill.targets.has(n));
        const t=joined ? fill : done.task;
        if (t) {
          t.count+=t.targets ? accepted.filter(n=>t.targets.has(n)).length : accepted.length;
          if (t.targets) for (const n of done.planned) t.targets.delete(n);
          if (done.failure || done.storage) {
            t.message=done.failure || '摘要保存失败，请检查本机存储。';
            settle(t,'failed');
          } else if (t.targets?.size) t.state='queued';
          else if (!accepted.length || (t.targets && t.count<t.total)) {
            t.message='部分摘要未通过核验，已保留原有内容。';
            settle(t,'failed');
          } else settle(t,'saved');
        }
        await finish(dir,now,done,accepted);
        if (!done.directory) {
          const outcomes=done.planned.map(n=>{
            const reason=accepted.includes(n)?'saved':done.incompatible?'unsupported':
              done.failure?'service':done.storage?'storage':
              done.rejections.has(n) || !done.rounds.includes(n)?'rejected':
              Array.isArray(done.notes) && !done.notes.some(note=>note?.round===n)?'omitted':'rejected';
            return [n,reason,done.rejections.get(n)];
          });
          if (t?.action==='refine') await done.report(outcomes[0][1],outcomes[0][2]);
          else {
            // A split turn can save one part while rejecting another. Log both
            // without retrying the successful part or marking it as failed.
            const partial=accepted.filter(n=>done.rejections.has(n));
            if (partial.length) await record(id,partial.map(n=>[n,'rejected',done.rejections.get(n)]));
            await record(id,outcomes);
          }
        }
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
      // reserve() still gives summaries priority. A rejected row in backoff
      // must not starve an otherwise eligible directory for the whole day.
      if (index.titleAccess) directory=planDirectory(turns,index,now,grouping);
      if (!index.missing.length && !directory?.digest) {
        current.next=directory?.due??Infinity;
        return current.status='ready';
      }
    }
    const reasons=new Map();
    const plan=await reserve(dir,now,id,turns,index,preferences.frequency,directory,task,{reasons,hold:true});
    if (plan.joined) {
      for (const n of plan.joined) task.targets?.delete(n);
      if (!plan.rounds.length) {
        task.message='其他面板已尝试整理这些轮次，未能生成有效摘要。';
        settle(task,'failed');
        return 'fallback';
      }
    }
    for (const n of plan.rounds || []) reasons.delete(n);
    if (reasons.size) record(id,reasons);
    if (plan.at!==undefined && dir===data) {
      // Another MCP process could have committed between the refresh read
      // and the shared reservation. Never dispatch a stale batch.
      const fresh=await sources(id).catch(()=>null);
      if (fingerprint(fresh)!==fingerprint(source)) {
        await releaseReservation(dir,plan.at);
        await record(id,plan.rounds.map(n=>[n,'stale']));
        current=undefined;
        return 'waiting';
      }
    }
    if (plan.directory || plan.rounds?.length) unsupported=undefined;
    if (plan.directory) {
      job={...plan,rounds:['topics'],planned:['topics'],quality,grouping,
        digest:directory.digest,controller:new AbortController()};
      dispatch(id,directory.payload,[]);
      return 'running';
    }
    if (!plan.rounds?.length) {
      current.next=plan.next;
      if (task) Object.assign(task,{state:'limited',next:plan.next,reason:plan.reason});
      return current.status=plan.limited?'limited':'ready';
    }
    if (task) Object.assign(task,{state:'running',started:true});
    if (refinement) {
      job={...plan,planned:plan.rounds,quality,grouping,task,start:task.start,
        digest:task.digest,controller:new AbortController()};
      dispatch(id,refinement.payload,refinement.rounds);
      return 'running';
    }
    let rows;
    try { rows=reviewRows(turns,index,plan.rounds,quality,true,grouping); }
    catch (error) {
      await releaseReservation(dir,plan.at);
      await record(id,plan.rounds.map(n=>[n,'stale']));
      throw error;
    }
    const rounds=rows.map(row=>row.round);
    job={...plan,planned:plan.rounds,rounds,quality,grouping,task,
      digest:fingerprint([jobKeys(id,turns,rounds),rows]),controller:new AbortController()};
    if (!rows.length) {
      job.done=true;
      return current.status='fallback';
    }
    dispatch(id,rows,rounds);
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
