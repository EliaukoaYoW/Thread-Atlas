import { join } from 'node:path';
import { open, stat, unlink } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { loadData, writeData } from './automatic.mjs';
import { fingerprint } from './turn-data.mjs';

// The budget and the optional journal have independent critical sections.
// Never keep either lock during a model call.
export async function locked(file,edit) {
  const lock=file+'.lock';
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
  try { return await edit(); }
  finally { await handle.close(); await unlink(lock); }
}

const limit=512, ttl=7*86400000;
const codes=new Set(['busy','recent','slot','trivial','backoff','rate','selected','submitted',
  'omitted','rejected','service','cancelled','saved','unsupported','stale','storage']);
const valid=(round,reason)=>Number.isSafeInteger(round) && round>0 && codes.has(reason);

// Only scalar transitions cross the persistence boundary. A broken or busy
// journal must never prevent a review, change eligibility or spend allowance.
export function createDiagnostics(dir,clock) {
  const file=join(dir,'review-events.json');
  let queue=Promise.resolve(),last,expiry=0;
  return function record(id,states) {
    const session=fingerprint(['review-events',id]).slice(0,16),at=clock();
    const events=[];
    for (const [round,reason] of states) {
      if (valid(round,reason)) events.push({at,session,round,reason});
      if (events.length===limit) break;
    }
    const signature=fingerprint([session,events.map(e=>[e.round,e.reason])]);
    if (last===signature && at<expiry) return queue;
    last=signature;
    expiry=at+ttl;
    queue=queue.then(()=>locked(file,async()=>{
      const raw=await loadData(file,[]);
      const log=raw.filter(e=>e && Number.isSafeInteger(e.at) && e.at>at-ttl &&
        typeof e.session==='string' && /^[0-9a-f]{16}$/.test(e.session) && valid(e.round,e.reason))
        .slice(-limit).map(({at,session,round,reason})=>({at,session,round,reason}));
      const previousCount=log.length;
      const prior=new Map(log.filter(e=>e.session===session).map(e=>[e.round,e.reason]));
      for (const e of events) if (prior.get(e.round)!==e.reason) log.push(e);
      if (previousCount!==raw.length || log.length!==previousCount) await writeData(file,log.slice(-limit));
    })).catch(()=>{last=undefined;});
    return queue;
  };
}
