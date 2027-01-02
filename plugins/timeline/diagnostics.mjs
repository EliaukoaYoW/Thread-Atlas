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

// Only these constants may cross from validation to the journal or prompt.
const corrections=new Map([
  ['evidence_mismatch','直接从本轮 answer 摘取一段连续短句作为 evidence，不跨段、不拼接、不改写。'],
  ['title_issue','用书面短语概括目标，不要照抄原提问片段，去掉问句和标点。'],
  ['vague_action','写明实际采用的具体机制，无具体机制时 action 留空，不重复结论。'],
  ['table_outcome','把表格中的结果写成完整短句，outcome 不要含表格行或竖线。'],
  ['invalid_fields','核对轮号、字段类型和长度、状态及 continues，按原顺序填写完整记录。']
]);
export const rejectCode=value=>corrections.has(value) ? value : undefined;
export const retryAdvice=code=>corrections.get(code);
export function rejection(code,message='未找到可核对的摘要。') {
  return Object.assign(Error(message),{rejectCode:rejectCode(code) || 'invalid_fields'});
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
  const event=(at,session,round,reason,code)=>{
    const known=reason==='rejected' && rejectCode(code);
    return {at,session,round,reason,...(known && {code:known})};
  };
  return function record(id,states) {
    const session=fingerprint(['review-events',id]).slice(0,16),at=clock();
    const events=[];
    for (const [round,reason,code] of states) {
      if (valid(round,reason)) events.push(event(at,session,round,reason,code));
      if (events.length===limit) break;
    }
    const signature=fingerprint([session,events.map(e=>[e.round,e.reason,e.code])]);
    if (last===signature && at<expiry) return queue;
    last=signature;
    expiry=at+ttl;
    queue=queue.then(()=>locked(file,async()=>{
      const raw=await loadData(file,[]);
      const log=raw.filter(e=>e && Number.isSafeInteger(e.at) && e.at>at-ttl &&
        typeof e.session==='string' && /^[0-9a-f]{16}$/.test(e.session) && valid(e.round,e.reason))
        .slice(-limit).map(e=>event(e.at,e.session,e.round,e.reason,e.code));
      const previousCount=log.length;
      const prior=new Map(log.filter(e=>e.session===session).map(e=>[e.round,e]));
      for (const e of events) {
        const last=prior.get(e.round);
        if (!last || last.reason!==e.reason || last.code!==e.code) log.push(e);
      }
      if (previousCount!==raw.length || log.length!==previousCount) await writeData(file,log.slice(-limit));
    })).catch(()=>{last=undefined;});
    return queue;
  };
}
