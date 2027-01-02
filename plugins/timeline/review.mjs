import { confirmedChange, explicitChange, recoveredReason, supportedReason } from './decision.mjs';
import { adoption, remedy } from './continuity.mjs';
import { priorCatalogue, resolveReference } from './directory.mjs';
import { headline, titleIssue } from './title.mjs';
import { historyQuestion, fullTurn, turnSignature, fingerprint, members, revisionOf } from './turn-data.mjs';
import { cardKey, issueKey } from './turn-data.mjs';
import { reviewSegments, scopedTurn, scopeSignature } from './intents.mjs';
import { clip, entriesFor, states } from './summary.mjs';
import { methodScore, resolveStatus, reportNote, measurements } from './semantics.mjs';
import { unsafe, unsafeTurn, skipRecording, protectedCode, tableRow, replaceFences,
  redactExcerpt, constraints, speculativeRequest } from './text-primitives.mjs';
import { saveRows, notesPath, validatedFields } from './backfill.mjs';
import { rejection } from './diagnostics.mjs';
import { writeData } from './automatic.mjs';
import { defaults, qualityLevels, reviewBatchSize, schedules } from './preferences.mjs';

const facts=[
  /放弃|撤回|撤掉|撤销|弃用|改用|没选|未采纳|回滚|不再用|不再使用|revert|discard|instead/i,
  /根因|原因|由于|导致|查到|问题在|因为|root cause|because/i,
  /改用|改为|替换|采用|通过.{1,28}(?:避免|解决|防止)|选择|决定|取舍|保留|去重|回滚|切换|instead|switched|chosen/i,
  /验证|重现|复测|实测|测试|恢复|结果|结论|生成了|确认|verified|test(?:ed|s)?\b|result/i,
  /仍然|未测|未覆盖|待确认|尚未|失败|异常|限制|风险|无法|不支持|pending|failed/i,
  measurements
];
const acknowledgement=/^(?:好[的啊]?|收到|谢谢|可以了|明白了|了解了|没问题|继续|ok|thanks)[！!。.，,\s]*$/i;

// This exception only shortens the recent-turn guard. It never changes order.
function canExpedite(t,answer) {
  return adoption(t.question) || remedy(t.question) ||
    /(?:放弃|撤销|弃用|回滚|不再使用|改用).{0,50}(?:因为|导致|为了)|(?:因为|由于).{0,50}(?:改用|放弃|撤销|回滚)/.test(answer) ||
    /^(?:这个|那个|上一个|刚才的|照你|按你|就按|那就|按此|照此|你说的|我觉得你)/.test(t.question) ||
    /^(?:待确认|觉得|认为|同时发现|非常赞同|这个|那个)|需不需要|是不是/.test(headline([t]));
}

// coverage() and the manual target filter preserve execution order.
export function selectRounds(turns,index,now,excluded=new Set(),{
  frequency=defaults.frequency,manual=false,reasons
}={}) {
  const rounds=[];
  let next=Infinity;
  const delay=schedules[frequency].recent*1000;
  for (const round of index.missing) {
    if (excluded.has(round)) continue;
    if (!manual) {
      const t=turns[round-1], answer=t.answer.trim();
      if (acknowledgement.test(answer)) {
        reasons?.set(round,'trivial');
        continue;
      }
      if (round>turns.length-2) {
        const until=(t.completedAt || Date.parse(t.time))+delay;
        const later=turns[round];
        const answered=later && !later.pending && later.aborted===false && later.answer.trim();
        if (until>now && !answered && !canExpedite(t,answer)) {
          next=Math.min(next,until);
          reasons?.set(round,'recent');
          continue;
        }
      }
    }
    if (rounds.length<reviewBatchSize) rounds.push(round);
    else reasons?.set(round,'slot');
  }
  return {rounds,next};
}

function strip(text) {
  const excerpt=replaceFences(text,(_,block)=>{
    // Do not promote a code sample to a result or replay a long trace.
    if (protectedCode(block)) return ' … ';
    const code=block.replace(/^[\w+-]{1,16}\s*\n/,'').trim();
    const keep=code.length<=220 ? code : code.split('\n').filter(line=>
      /\b(?:pass(?:ed)?|fail(?:ed|ure)?|errors?|p9[059])\b|\d\s*ms\b|测试通过|失败|耗时/i.test(line) &&
      line.length<=180).slice(0,5).join('\n');
    const safe=keep.replace(/(?:[A-Za-z]:[\\/]|(?:^|(?<=[\s="'(]))(?:\.{1,2}|~)?\/)[^\s"'<>）)]+/gm,'[路径]');
    return safe ? '\n[代码或日志]\n'+clip(safe,360)+'\n[/代码或日志]\n' : ' … ';
  });
  return redactExcerpt(excerpt);
}

// Reserve room for evidence in the middle of a long reply. Never replay a
// large image-bearing JSONL record merely to get a few extra characters.
function extract(t,{question:qMax,answer:aMax}) {
  const full=t.index?.bytes<=256*1024 ? fullTurn(t) : t;
  const q=strip(historyQuestion(full));
  const a=strip(full.answer);
  const tail=Math.floor(qMax/3);
  let question=q;
  if (q.length>qMax) {
    const middle=q.slice(qMax-tail,-tail);
    const why=constraints(middle).next().value?.[0];
    const context=why && !speculativeRequest(q) ? '\n'+why+'\n…' : '';
    question=clip(q,qMax-tail-context.length)+context+q.slice(-tail);
  }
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
  if (!t || t.pending || t.aborted!==false || unsafeTurn(t) || skipRecording(t.question)) return;
  const prior=note ? {question:note.question,action:note.action,outcome:note.outcome,remaining:note.remaining}
    : {question:historyQuestion(t),outcome:t.answer};
  if (unsafe.test(JSON.stringify(prior))) return;
  return Object.fromEntries(Object.entries(prior).filter(([,s])=>s).map(([k,s])=>[k,clip(strip(s),k==='question'?100:145)]));
}

export function reviewRows(turns,index,rounds,quality=defaults.quality,skipInvalid=false,grouping=defaults.grouping) {
  if (!rounds.length || rounds.length>reviewBatchSize || rounds.some((n,i)=>!index.missing.includes(n) || (i && n<=rounds[i-1])))
    throw Error('摘要范围已变化。');
  const rows=[];
  for (const round of rounds) {
    const prev=round-1;
    if (index.split?.has(round)) {
      // One scheduling slot per execution. Divide the normal excerpt budget
      // between independent answers and never use one sibling as prior.
      const eligible=reviewSegments(turns[round-1]).filter(p=>p.final && !index.refined.has(issueKey(round,p.slot)));
      const limits=qualityLevels[quality];
      const count=Math.max(1,eligible.length);
      const share={question:Math.floor(limits.question/count),answer:Math.floor(limits.answer/count)};
      const issues=eligible.map(p=>({part:p.slot,...extract({...p.turn,answer:p.final},share)}));
      if (!issues.length || issues.some(p=>!p.answer || !p.question) || unsafe.test(JSON.stringify(issues))) {
        if (skipInvalid) continue;
        throw Error('无法提取安全的分项资料。');
      }
      rows.push({round,issues,canLink:false});
      continue;
    }
    const adjacent=rows.at(-1)?.round===prev && !index.split?.has(prev);
    // If a planned predecessor was rejected, do not send it as context.
    const prior=rounds.includes(prev) || !prev || index.split?.has(prev) ? undefined : priorFor(turns[prev-1],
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

// Resolve the card on the server. A start number is never authority to read
// the interval through its end: unrelated questions can be interleaved.
export function refinementPlan(turns,index,start,grouping) {
  const card=entriesFor(turns,index,grouping).find(e=>cardKey(e)===start);
  if (!card) throw Error('这条摘要已变化，请刷新后重试。');
  const rounds=members(card);
  if (rounds.length>48) throw Error('这条摘要超过单次提炼范围，已保留原摘要。');
  const {slots}=card;
  const subset=rounds.map(n=>scopedTurn(turns[n-1],slots?.[n]));
  const signature=slots ? scopeSignature(turns,rounds,slots) : 'v2-'+revisionOf(subset);
  const digest=fingerprint([rounds,signature,card,grouping]);
  // Every member gets space, with a fixed combined text budget for long cards.
  const limits={question:Math.min(800,Math.floor(6000/rounds.length)),
    answer:Math.min(2600,Math.floor(18000/rounds.length))};
  const rows=subset.map((t,i)=>{
    if (t.pending || t.aborted!==false || unsafeTurn(t) || skipRecording(t.question))
      throw Error('包含未完成或受保护的轮次，已保留原摘要。');
    const row={round:rounds[i],...extract(t,limits)};
    if (!row.answer || unsafe.test(JSON.stringify(row))) throw Error('没有可安全提炼的摘录。');
    return row;
  });
  return {rounds,signature,digest,...(slots && {slots}),payload:{round:card.start,turns:rows}};
}

export async function commitRefinement(id,turns,source,index,job) {
  const plan=refinementPlan(turns,index,job.start,job.grouping);
  const {rounds,signature,payload,slots}=plan;
  const result=job.notes?.[0];
  if (plan.digest!==job.digest) throw Error('摘要资料已变化。');
  if (!Array.isArray(job.notes) || job.notes.length!==1 || result?.continues!==false ||
      !states.includes(result.state) || ['已中断','进行中'].includes(result.state))
    throw rejection('invalid_fields','未能核对整条摘要。');
  const proof=payload.turns.findLast(t=>containsQuote(t.answer,result.evidence));
  if (!proof || (result.state==='已验证' && proof!==payload.turns.at(-1)))
    throw rejection('evidence_mismatch','未能核对整条摘要。');
  if (titleIssue(result.question,rounds.map(n=>scopedTurn(turns[n-1],slots?.[n]))))
    throw rejection('title_issue','未能核对整条摘要。');
  // Never concatenate excerpts to manufacture a continuous quote. The final
  // outcome and the earlier trade-off can be grounded in different answers.
  const start=payload.round;
  const note=checkReviewNote({...proof,round:start},result,payload.turns);
  const saved=source.saved.filter(n=>!rounds.some(r=>
    (n.rounds ? n.rounds.includes(r) : r>=n.start && r<=n.end) && n.slots?.[r]===slots?.[r]));
  const end=rounds.at(-1);
  saved.push({start,end,...(slots && {slots}),...(end-start+1!==rounds.length && {rounds}),
    question:note.question,...validatedFields(note),state:note.state,signature,
    ...(note.rationale && {checkedReason:true})});
  await writeData(notesPath(id),saved);
}
const compact=s=>s.replace(/\s+/g,'');
// Match a contiguous quote in one source only. Preserve numbers, technical
// punctuation and operators (e.g. C++, ||, !=); never fold arbitrary Unicode.
const punctuation={'。':'.','【':'[','】':']','“':'"','”':'"','‘':"'",'’':"'"};
function quoteText(s) {
  return s.replace(/[！-／：-＠［-｀｛-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0))
    .replace(/[。【】“”‘’]/g,c=>punctuation[c])
    .replace(/(\*\*|__)(?=\S)([^\n]*?\S)\1/g,'$2')
    .replace(/\x60|(?<!\|)\|(?!\|)|\s/g,'').toLowerCase();
}
function containsQuote(source,quote,min=3) {
  if (typeof source!=='string' || typeof quote!=='string' || quote.length>90) return false;
  const needle=quoteText(quote);
  if (needle.length<min || !/[\p{L}\p{N}]/u.test(needle)) return false;
  // Keep literal matches too: a quote can start or end inside bold text.
  // Never bridge paragraph breaks, clipped passages or adjacent table rows.
  const literal=compact(quote);
  return source.split(/\n\s*\n|\n…\n|\n(?=[ \t]*\|)|(?<=\|)\n/u)
    .some(block=>compact(block).includes(literal) || quoteText(block).includes(needle));
}
const retest=/^(?:在.{1,14}?(?:上|端)|仅|已|对.{1,16}进行|重新|再次)*(?:复测|验证|测试|回归|重测)/;
const progress=/^(?:本次|已经|已)?(?:完成|处理|修复|更新|解决|测试通过|发布|上线)(?:了|该|本次|这个|问题|功能|代码|任务|工作|修复|修改|优化|更新|改动|测试|版本|[。！!.\s])*$/;
// Keep the quote transient. A real change and a reason must both appear in
// this turn, never just in the example, the prior note or the model output.
function supportedChange(r,quote,text,action) {
  if (typeof text!=='string' || ![r.question,r.answer].some(s=>containsQuote(s,quote,4))) return false;
  return confirmedChange(r.answer,r.question,quote,text,action);
}
export function checkReviewNote(r,note,evidenceRows=[r]) {
  if (!note || note.round!==r.round || typeof note.outcome!=='string' || typeof note.action!=='string' ||
      (note.remaining!==undefined && typeof note.remaining!=='string') ||
      (!note.outcome.trim() && !note.remaining?.trim()))
    throw rejection('invalid_fields','缺少可核对的结论或具体方法。');
  const {evidence,changeEvidence,...n}=reportNote(note,evidenceRows.map(row=>row.question));
  if (n.question!==undefined && titleIssue(n.question,evidenceRows.filter(row=>typeof row.question==='string')))
    throw rejection('title_issue','标题需改写。');
  if (!containsQuote(r.answer,evidence)) throw rejection('evidence_mismatch','缺少可核对的结论或具体方法。');
  if (tableRow(n.outcome)) throw rejection('table_outcome','结论请勿使用表格。');
  if (n.action && (compact(n.action)===compact(n.outcome) || progress.test(n.action) ||
      (!methodScore(n.action,true) && !retest.test(n.action))))
    throw rejection('vague_action','缺少可核对的结论或具体方法。');
  // An unsupported rationale should not cost a retry or overwrite a sound result.
  if (n.evolution) {
    const change=evidenceRows.map(row=>supportedChange(row,changeEvidence,n.evolution,n.action)).find(Boolean);
    if (change) n.evolution=change;
    else delete n.evolution;
  }
  if (!n.evolution && n.state!=='仅建议' && n.kind!=='咨询' && ['adopt','revise'].includes(n.relation)) {
    const change=explicitChange(n.action,r.answer,r.question);
    if (change) n.evolution=change;
  }
  // A prior note provides context, not evidence of a new test (or its
  // absence). Keep the current result even if the model appended a recap.
  if (r.prior && n.outcome) {
    const current=n.outcome.split(/(?<=[。！？；])/u).filter(s=>
      !/^\s*(?:此前|之前|前次|上轮|上一轮|遗留).{0,50}(?:未获|未经|未再|尚未|仍未|未新增|仍待)/.test(s) ||
      compact(r.answer).includes(compact(s))).join('');
    if (current.trim()) n.outcome=current;
  }
  const checked=resolveStatus(n,{...r,evidence});
  if (checked.continues && checked.state==='已验证' && retest.test(checked.action) && !/改用|改为|修复|替换|新增/.test(checked.action))
    checked.action='';
  if (checked.rationale && !evidenceRows.some(row=>supportedReason(checked.action,checked.rationale,row.answer,row.question))) delete checked.rationale;
  if (!checked.rationale && checked.action && checked.state!=='仅建议') {
    const reason=evidenceRows.map(row=>recoveredReason(checked.action,row.answer,row.question)).findLast(Boolean);
    if (reason && (!n.rationale || n.rationale.includes(reason) || ['adopt','revise'].includes(n.relation))) checked.rationale=reason;
  }
  return checked;
}

// Regenerate the excerpts after the remote call, on the serialized refresh
// path. The worker cannot select other rounds or return arbitrary fields to disk.
export async function commitReview(id,turns,source,index,job) {
  const rows=reviewRows(turns,index,job.planned,job.quality,true,job.grouping);
  if (job.digest!==fingerprint([jobKeys(id,turns,job.rounds),rows])) throw Error('摘要资料已变化。');
  // A truncated array may omit a round. Align only an ordered subset of
  // the requested IDs. Unknown, duplicate or reordered IDs are ambiguous.
  const expected=rows.flatMap(row=>row.issues?.map(p=>[row.round,p.part]) ?? [[row.round,0]]);
  let last=-1;
  if (!Array.isArray(job.notes) || job.notes.length>expected.length) throw rejection('invalid_fields','返回的摘要顺序有误。');
  const multipart=rows.some(row=>row.issues);
  for (const n of job.notes) {
    const pos=expected.findIndex(([round,part])=>n?.round===round && (multipart ? n.part===part : !n.part));
    if (pos<=last) throw rejection('invalid_fields','返回的摘要顺序有误。');
    last=pos;
  }
  const aligned=rows.map(row=>row.issues ? job.notes.filter(n=>n.round===row.round) :
    job.notes.find(n=>n.round===row.round));
  return saveRows(id,turns,source,rows,aligned,(row,note)=>
    resolveReference(checkReviewNote(row,note),rows[0]?.catalogue || [],turns),job.rejections);
}
