import { confirmedChange, explicitChange, recoveredReason, supportedReason } from './decision.mjs';
import { adoption, remedy } from './continuity.mjs';
import { priorCatalogue, resolveReference } from './directory.mjs';
import { headline, titleIssue } from './title.mjs';
import { historyQuestion, fullTurn, turnSignature, fingerprint, members, revisionOf } from './turn-data.mjs';
import { cardKey, issueKey } from './turn-data.mjs';
import { reviewSegments, scopedTurn, scopeSignature } from './intents.mjs';
import { clip, entriesFor, states } from './summary.mjs';
import { unsafe, skipRecording, methodScore, resolveStatus, reportNote, tableRow, measurements, readSemantics } from './semantics.mjs';
import { saveRows, notesPath } from './backfill.mjs';
import { writeData } from './automatic.mjs';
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
    const until=(t.completedAt || Date.parse(t.time))+delay;
    const recent=round>turns.length-2 && until>now;
    if (!urgent && recent) { next=Math.min(next,until); continue; }
    oldest??=round;
    eligible++;
    // A noisy wall of text alone cannot outrank a short, evidenced decision.
    const score=(recent ? 0 : 100)+(urgent ? 30 : 0)+signals*4 + Number(a.length>=100) + Number(a.length>=360)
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
  return text.replace(/(?:\x60{3}|~{3})([\s\S]*?)(?:\x60{3}|~{3}|$)/g,(_,block)=>{
    // Do not promote a code sample to a result or replay a long trace.
    if (unsafe.test(block) || /BEGIN .*KEY|(?:secret|access[_-]?key|authorization|cookie|pwd|credential|密钥)\s*[:=]|(?:gh[pousr]_|github_pat_|AKIA)[\w-]{10,}/i.test(block)) return ' … ';
    const code=block.replace(/^[\w+-]{1,16}\s*\n/,'').trim();
    const keep=code.length<=220 ? code : code.split('\n').filter(line=>
      /\b(?:pass(?:ed)?|fail(?:ed|ure)?|errors?|p9[059])\b|\d\s*ms\b|测试通过|失败|耗时/i.test(line) &&
      line.length<=180).slice(0,5).join('\n');
    const safe=keep.replace(/(?:[A-Za-z]:[\\/]|(?:^|(?<=[\s="'(]))(?:\.{1,2}|~)?\/)[^\s"'<>）)]+/gm,'[路径]');
    return safe ? '\n[代码或日志]\n'+clip(safe,360)+'\n[/代码或日志]\n' : ' … ';
  })
    .replace(/!\[[^\]\n]*\]\([^)\n]*\)|data:image\/[^\s]+/gi,'[图片]')
    .replace(/https?:\/\/[^\s)）]+|(?:file:\/\/)?(?:[A-Za-z]:[\\/]|~?\/(?:Users|home|private|var|tmp|root|opt|etc|mnt|srv|usr|Volumes|workspaces)\/)[^\s)）]+/gi,'[链接或路径]')
    .replace(/(?<![\w.+-])[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[邮箱]').trim();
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
    const why=middle.match(/[（(](?:保持|保留|避免|防止|确保)[^()（）\n。]{4,36}[）)]/)?.[0];
    const context=why && !/假如|如果|比如|例如|假设|建议|^[ \t]*>/m.test(q) ? '\n'+why+'\n…' : '';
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
    if (t.pending || t.aborted!==false || t.index?.sensitive || skipRecording(t.question) ||
        unsafe.test(t.question) || unsafe.test(t.answer))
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
  const proof=typeof result?.evidence==='string' && payload.turns.findLast(t=>compact(t.answer).includes(compact(result.evidence)));
  if (plan.digest!==job.digest || !Array.isArray(job.notes) || job.notes.length!==1 || !proof ||
      result?.continues!==false || !states.includes(result.state) || ['已中断','进行中'].includes(result.state) ||
      titleIssue(result.question,rounds.map(n=>scopedTurn(turns[n-1],slots?.[n]))) ||
      (result.state==='已验证' && proof!==payload.turns.at(-1)))
    throw Error('未能核对整条摘要。');
  // Never concatenate excerpts to manufacture a continuous quote. The final
  // outcome and the earlier trade-off can be grounded in different answers.
  const start=payload.round;
  const note=checkReviewNote({...proof,round:start},result,payload.turns);
  const saved=source.saved.filter(n=>!rounds.some(r=>
    (n.rounds ? n.rounds.includes(r) : r>=n.start && r<=n.end) && n.slots?.[r]===slots?.[r]));
  const end=rounds.at(-1);
  saved.push({start,end,...(slots && {slots}),...(end-start+1!==rounds.length && {rounds}),
    question:note.question,...readSemantics(note),state:note.state,signature,
    ...(note.rationale && {checkedReason:true})});
  await writeData(notesPath(id),saved);
}
const compact=s=>s.replace(/\s+/g,'');
const retest=/^(?:在.{1,14}?(?:上|端)|仅|已|对.{1,16}进行|重新|再次)*(?:复测|验证|测试|回归|重测)/;
const progress=/^(?:本次|已经|已)?(?:完成|处理|修复|更新|解决|测试通过|发布|上线)(?:了|该|本次|这个|问题|功能|代码|任务|工作|修复|修改|优化|更新|改动|测试|版本|[。！!.\s])*$/;
// Keep the quote transient. A real change and a reason must both appear in
// this turn, never just in the example, the prior note or the model output.
function supportedChange(r,quote,text,action) {
  if (typeof text!=='string' || typeof quote!=='string' || quote.length>90 || compact(quote).length<4 ||
      ![r.question,r.answer].some(s=>s && compact(s).includes(compact(quote)))) return false;
  return confirmedChange(r.answer,r.question,quote,text,action);
}
export function checkReviewNote(r,note,evidenceRows=[r]) {
  const {evidence,changeEvidence,...n}=reportNote(note,evidenceRows.map(row=>row.question));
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
  if (n.round!==r.round || typeof evidence!=='string' || compact(evidence).length<3 || evidence.length>90 ||
      !compact(r.answer).includes(compact(evidence)) || typeof n.outcome!=='string' || typeof n.action!=='string' ||
      (!n.outcome.trim() && !n.remaining?.trim()) || (n.action && compact(n.action)===compact(n.outcome)) ||
      tableRow(n.outcome) || progress.test(n.action) || (n.action && !methodScore(n.action,true) && !retest.test(n.action)))
    throw Error('缺少可核对的结论或具体方法。');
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
  if (!Array.isArray(job.notes) || job.notes.length>expected.length) throw Error('返回的摘要顺序有误。');
  const multipart=rows.some(row=>row.issues);
  for (const n of job.notes) {
    const pos=expected.findIndex(([round,part])=>n?.round===round && (multipart ? n.part===part : !n.part));
    if (pos<=last) throw Error('返回的摘要顺序有误。');
    last=pos;
  }
  const aligned=rows.map(row=>row.issues ? job.notes.filter(n=>n.round===row.round) :
    job.notes.find(n=>n.round===row.round));
  return saveRows(id,turns,source,rows,aligned,(row,note)=>
    resolveReference(checkReviewNote(row,note),rows[0]?.catalogue || [],turns));
}
