import { supportedReason } from './decision.mjs';
import { adoption, remedy } from './continuity.mjs';
import { priorCatalogue, resolveReference } from './directory.mjs';
import { headline } from './title.mjs';
import { historyQuestion, fullTurn, turnSignature, fingerprint } from './turn-data.mjs';
import { clip } from './summary.mjs';
import { unsafe, skipRecording, methodScore, unresolved, measurements, passed } from './semantics.mjs';
import { saveRows } from './backfill.mjs';
import { defaults, qualityLevels } from './preferences.mjs';

const facts=[
  /放弃|撤回|撤掉|撤销|弃用|改用|没选|未采纳|回滚|不再用|不再使用|revert|discard|instead/i,
  /根因|原因|由于|导致|查到|问题在|因为|root cause|because/i,
  /改用|改为|替换|采用|通过.{1,28}(?:避免|解决|防止)|选择|决定|取舍|保留|去重|回滚|切换|instead|switched|chosen/i,
  /验证|重现|复测|实测|测试|恢复|结果|结论|生成了|确认|verified|test(?:ed|s)?\b|result/i,
  /仍然|未测|未覆盖|待确认|尚未|失败|异常|限制|风险|无法|不支持|pending|failed/i,
  measurements
];
const delay=10*60_000;
const acknowledgement=/^(?:好[的啊]?|收到|谢谢|可以了|明白了|了解了|没问题|继续|ok|thanks)[！!。.，,\s]*$/i;

// Use only bounded previews during ranking. Keep just three winners, without
// sorting the entire conversation or materialising its original messages.
export function selectRounds(turns,index,now,excluded=new Set()) {
  const best=[];
  let next=Infinity, oldest, eligible=0;
  for (const round of index.missing) {
    const t=turns[round-1];
    if (excluded.has(round)) continue;
    const a=t.answer.trim();
    const signals=facts.reduce((n,re)=>n+Number(re.test(a)),0);
    if (acknowledgement.test(a) || (a.length<12 && !signals) ||
        (acknowledgement.test(t.question) && a.length<75 && !signals)) continue;
    const urgent=adoption(t.question) || remedy(t.question) ||
      /(?:放弃|撤销|弃用|回滚|不再使用|改用).{0,50}(?:因为|导致|为了)|(?:因为|由于).{0,50}(?:改用|放弃|撤销|回滚)/.test(a) ||
      (round>turns.length-2 && (/^(?:这个|那个|上一个|刚才的|照你|按你|就按|那就|按此|照此|你说的|我觉得你)/.test(t.question) ||
        /^(?:待确认|觉得|认为|同时发现|非常赞同|这个|那个)|需不需要|是不是/.test(headline([t]))));
    if (!urgent && round>turns.length-2) {
      const until=(t.completedAt || Date.parse(t.time))+delay;
      if (until>now) { next=Math.min(next,until); continue; }
    }
    oldest??=round;
    eligible++;
    // A noisy wall of text alone cannot outrank a short, evidenced decision.
    const score=(urgent ? 30 : 0)+signals*4 + Number(a.length>=100) + Number(a.length>=360)
      + Number(/修复|为什么|如何选|怎么解决|如何解决|排查|怎么做|复测|评审|改进|取舍/.test(t.question))
      + Math.min(3,Math.floor((turns.length-round)/8));
    const pos=best.findIndex(b=>b.score<score);
    if (pos!==-1) best.splice(pos,0,{round,score});
    else if (best.length<3) best.push({round,score});
    if (best.length>3) best.pop();
  }
  // Give an old gap one slot when at least two batches are waiting.
  if (eligible>=6 && !best.some(b=>b.round===oldest)) best[2]={round:oldest};
  return {rounds:best.map(b=>b.round).sort((a,b)=>a-b),next};
}

function strip(text) {
  return text.replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/g,' … ')
    .replace(/!\[[^\]\n]*\]\([^)\n]*\)|data:image\/[^\s]+/gi,'[图片]')
    .replace(/https?:\/\/[^\s)）]+|(?:file:\/\/)?\/(?:Users|home|private|var|tmp)\/[^\s)）]+/g,'[链接或路径]')
    .replace(/(?<![\w.+-])[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[邮箱]').trim();
}

// Reserve room for evidence in the middle of a long reply. Never replay a
// large image-bearing JSONL record merely to get a few extra characters.
function extract(t,{question:qMax,answer:aMax}) {
  const full=t.index?.bytes<=256*1024 ? fullTurn(t) : t;
  const q=strip(historyQuestion(full));
  const a=strip(full.answer);
  const tail=Math.floor(qMax/3);
  const question=q.length<=qMax ? q : clip(q,qMax-tail)+q.slice(-tail);
  if (a.length<=aMax) return {question,answer:a};
  const edge=Math.floor(aMax*0.27), snippet=Math.floor((aMax-edge*2-18)/facts.length);
  const seen=new Set(), snippets=[];
  for (const line of a.slice(edge,-edge).split(/[\n。！？]+/)) {
    const hit=facts.findIndex((regex,i)=>!seen.has(i) && regex.test(line));
    if (hit<0) continue;
    seen.add(hit);
    snippets.push(clip(line.trim(),snippet));
    if (seen.size===facts.length) break;
  }
  return {question,answer:[a.slice(0,edge),...snippets,a.slice(-edge)].join('\n…\n')};
}

function priorFor(t,note) {
  if (!t || t.index?.sensitive || t.pending || t.aborted!==false || skipRecording(t.question)
    || unsafe.test(t.question) || unsafe.test(t.answer)) return;
  const prior=note ? {question:note.question,action:note.action,outcome:note.outcome,remaining:note.remaining}
    : {question:historyQuestion(t),outcome:t.answer};
  if (unsafe.test(JSON.stringify(prior))) return;
  return Object.fromEntries(Object.entries(prior).filter(([,s])=>s).map(([k,s])=>[k,clip(strip(s),k==='question'?100:145)]));
}

export function reviewRows(turns,index,rounds,quality=defaults.quality,skipInvalid=false,grouping=defaults.grouping) {
  if (!rounds.length || rounds.length>3 || rounds.some((n,i)=>!index.missing.includes(n) || (i && n<=rounds[i-1])))
    throw Error('摘要范围已变化。');
  const rows=[];
  for (const round of rounds) {
    const prev=round-1;
    const adjacent=rows.at(-1)?.round===prev;
    // If a planned predecessor was rejected, do not send it as context.
    const prior=rounds.includes(prev) || !prev ? undefined : priorFor(turns[prev-1],
      index.completed[prev-1] || [...index.notes.values()].find(n=>n.end===prev));
    const row={round,...extract(turns[round-1],qualityLevels[quality]),canLink:adjacent || !!prior,prior};
    if (!row.answer || unsafe.test(JSON.stringify(row))) {
      if (skipInvalid) continue;
      throw Error('无法提取安全的摘要资料。');
    }
    rows.push(row);
  }
  if (rows.length) {
    const catalogue=priorCatalogue(turns,index,rows[0].round,grouping);
    if (catalogue.length) rows[0].catalogue=catalogue;
  }
  return rows;
}

export const jobKeys=(id,turns,rounds)=>rounds.map(n=>fingerprint([id,n,turnSignature(turns[n-1])]));
const compact=s=>s.replace(/\s+/g,'');
const retest=/^(?:在.{1,14}?(?:上|端)|仅|已|对.{1,16}进行|重新|再次)*(?:复测|验证|测试|回归|重测)/;
const progress=/^(?:本次|已经|已)?(?:完成|处理|修复|更新|解决|测试通过|发布|上线)(?:了|该|本次|这个|问题|功能|代码|任务|工作|修复|修改|优化|更新|改动|测试|版本|[。！!.\s])*$/;
// Keep the quote transient. A real change and a reason must both appear in
// this turn, never just in the example, the prior note or the model output.
const choice=/放弃|未采纳|未选|没选|撤回|撤销|撤掉|弃用|改(?:用|为)|换(?:成|用)|回滚|不再(?:使用|用)|取代|淘汰|revert|dropped|instead|switched|rejected/i;
const rationale=/因为|由于|因此|导致|因.{2}|无法|不能|不到|不支持|不满足|不及时|太慢|过高|过大|延迟|丢失|失效|影响|限制|失败|仍然|为了|避免|because|due to|caused|failed/i;
function supportedChange(r,quote,text) {
  if (typeof text!=='string' || typeof quote!=='string' || quote.length>90 || compact(quote).length<4 ||
      ![r.question,r.answer].some(s=>s && compact(s).includes(compact(quote)))) return false;
  const actual=r.answer.split(/[。！？\n]/).filter(s=>!/(?:如果|假如|建议|计划|打算|考虑|比如|例如|假设|可能|并未|没有改|尚未|would|could|should|example)/i.test(s));
  return actual.some(s=>choice.test(s)) && choice.test(text) && rationale.test(quote) &&
    !/(?:如果|假如|比如|例如|假设|可能|计划|建议|[?？])/.test(quote);
}
export function checkReviewNote(r,note) {
  const {evidence,changeEvidence,...n}=note;
  // An unsupported rationale should not cost a retry or overwrite a sound result.
  if (n.evolution && !supportedChange(r,changeEvidence,n.evolution)) delete n.evolution;
  if (n.round!==r.round || typeof evidence!=='string' || compact(evidence).length<3 || evidence.length>90 ||
      !compact(r.answer).includes(compact(evidence)) || typeof n.outcome!=='string' || typeof n.action!=='string' ||
      (!n.outcome.trim() && !n.remaining?.trim()) || (n.action && compact(n.action)===compact(n.outcome)) ||
      progress.test(n.action) || (n.action && !methodScore(n.action,true) && !retest.test(n.action)))
    throw Error('缺少可核对的结论或具体方法。');
  if (n.state==='已验证') {
    const proof=r.answer.split(/[。！？\n]/);
    if (n.remaining || unresolved(n.outcome) || unresolved(evidence)) n.state='待跟进';
    else if (!proof.some(s=>passed(s) || (!unresolved(s) && !/未|没有|失败|假设|如果/.test(s) &&
        /复测.{0,15}正常|实测.{0,24}\d|验证成功|恢复正常|符合预期|verified successfully/i.test(s))))
      n.state='已处理';
  }
  if (n.continues && n.state==='已验证' && retest.test(n.action) && !/改用|改为|修复|替换|新增/.test(n.action))
    n.action='';
  if (n.rationale && !supportedReason(n.action,n.rationale,r.answer,r.question)) delete n.rationale;
  return n;
}

// Regenerate the excerpts after the remote call, on the serialized refresh
// path. The worker cannot select other rounds or return arbitrary fields to disk.
export async function commitReview(id,turns,source,index,job) {
  const rows=reviewRows(turns,index,job.planned,job.quality,true,job.grouping);
  if (job.digest!==fingerprint([jobKeys(id,turns,job.rounds),rows])) throw Error('摘要资料已变化。');
  // A truncated array may omit a round. Align only an ordered subset of
  // the requested IDs. Unknown, duplicate or reordered IDs are ambiguous.
  if (!Array.isArray(job.notes) || job.notes.length>rows.length || job.notes.some((note,i)=>
      !job.rounds.includes(note?.round) || (i && note.round<=job.notes[i-1].round)))
    throw Error('返回的摘要顺序有误。');
  const aligned=rows.map(row=>job.notes.find(n=>n.round===row.round));
  return saveRows(id,turns,source,rows,aligned,(row,note)=>
    resolveReference(checkReviewNote(row,note),rows[0]?.catalogue || [],turns));
}
