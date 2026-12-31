import { choiceParts, comparedChange, explicitChange, recoveredReason, supportedReason } from './decision.mjs';
import { addTrace, addressedSlot, historyProse, evidenceKey, scopeSignature, segments } from './intents.mjs';
import { issueKey } from './turn-data.mjs';
import { bindingKey, topicHint } from './overview.mjs';
import { adoption, contextualTopic } from './continuity.mjs';
import { groupIssues, plain, subject } from './lifecycle.mjs';
import { fullTurn, imageOnly, revisionOf, rangeSignature, turnSignature, requestSignature, selectedTurns, members } from './turn-data.mjs';
export { fingerprint, turnSignature } from './turn-data.mjs';
import { focusNote, headline, inspectionTitle, titleIssue } from './title.mjs';

import { classify, informationKind, reportNote, prose, tableRow, confirmedCause, failed, openIssue, unresolved, passed, conjecture, suggestion, resolveStatus, joinFacts,
  measurements, finding, methodScore, reporting, unsafe } from './semantics.mjs';

export const states = ['已处理', '已验证', '仅建议', '待跟进', '已答复', '已中断', '进行中'];
export const clip = (s, n) => s.length <= n ? s : s.slice(0, n - 1).trimEnd() + '…';
// Quoted answers, section titles and example lists are not evidence that
// something happened. Keep these out of the evidence used in the index.
function evidence(s) {
  let example = false;
  return s.split('\n').filter(line => {
    const row = line.trim();
    if (!row) return true;
    if (example && /^(?:\d+[.、)]|[-*+]\s|>)/.test(row)) return false;
    example = /^(?:例如|比如|举例|示例|for example|example).{0,100}[：:]$/i.test(row);
    return !example && !/^(?:#{1,6}\s|>|:codex-annotation\{)/.test(row);
  }).join('\n');
}
const parts = s => plain(prose(evidence(s))).split(/\n+|(?<=[。！？!?])(?![”’」』）)\]】])|(?<=\.)\s+/u)
  .map(x=>x.trim()).filter(x=>x.length>2 && !/^[|”’」』）)\]】]/.test(x));
// Separate a concrete change from adjacent test or delivery clauses without
// splitting the steps of a method (e.g. "记录条目，随后恢复偏移").
function clauses(text) {
  // Don't break a hypothetical into a proposed condition and a fake result.
  if (/^(?:如果|假如|若|假设|if\b)/i.test(text) || suggestion.test(text)) return [text];
  const rows = [];
  for (const part of text.split(/[；;]/u)) {
    let current = '';
    for (const fragment of part.split(/(?<=[，,])\s*/u)) {
      const next = fragment.replace(/[，,]$/,'');
      const split = passed(next) || failed.test(next) || openIssue.test(next) ||
        /^(?:已(?:更新|安装|部署|发布)(?:到|至|版本|完成)|已发版|已(?:将|把|改为|改用|采用|切换|替换))/.test(next) ||
        ((reporting(current) || confirmedCause(current) || revoked.test(current)) && /^(?:改为|改用|采用|使用|通过|换成|切换|替换)/.test(next));
      if (current && split && !choiceParts(current+next)) {
        rows.push(current.trim().replace(/[，,]$/,''));
        current = '';
      }
      current += fragment;
    }
    if (current.trim()) rows.push(current.trim());
  }
  return rows;
}
const replaceAttempt = /换(?:个|一种|成其他|另一个)(?:方案|办法|思路|方法|做法|实现)|改用其他|改用另一|重做|放弃(?:此前|之前|原)|前一.*(?:无效|失败)|try another/i;
const revoked = /已(?:撤销|撤掉|撤回|放弃|回滚|弃用)|[，,](?:故|因此|所以)?(?:撤销|撤掉|撤回|弃用|放弃|回滚)|未采纳|未采用|不再使用|放弃了|已恢复原实现|\b(?:reverted|rolled back)\b/i;
const acceptance=/^(?:那|好[的啊]?[,， ]*)?(?:这个|方案)?就(?:这么定了|按这个|这样定了|用这个)(?:吧|了)?[。！! ]*$/;

// Local fallback only recognizes explicit, bounded decision statements.
// Never promote adjacent messages or an earlier benchmark to a causal claim.
function localChange(t) {
  if (t.index?.sensitive || unsafe.test(t.answer) || unsafe.test(t.question)) return '';
  for (const line of parts(t.answer)) {
    if (line.length>150 || /可能|比如|例如|建议|应该|计划|如果|假设|假如|并未|没有撤|[?？]/.test(line)) continue;
    const decision=line.split(/[，,]\s*(?=(?:已)?(?:改用|改为|采用|换成|切换))/)[0];
    if (/^(?:因(?:为)?|由于).{3,60}[，,](?:已|最终)?(?:撤掉|撤回|撤销|弃用|放弃|未采纳|回滚).{2,30}/.test(decision) ||
        /^.{2,25}(?:因|导致|会导致).{3,55}[，,](?:故|因此|所以)?(?:已|最终)?(?:撤掉|撤回|撤销|弃用|放弃|未采纳|回滚)/.test(decision))
      return decision.replace(/[。.]?$/,'。');
    const dropped=decision.match(/^已(?:撤掉|撤回|撤销|弃用|放弃|回滚)([^，,。]{2,24})[。]?$/);
    const feedback=t.question.match(/^(?:发现|实际使用时发现|实测)([^，,。？?]{3,30})[，,](?:还是)?(?:撤掉|撤回|撤销|回滚|放弃)(?:吧|了)?[，,。]/);
    if (dropped && feedback && /不到|不能|无法|失效|延迟|丢失|报错|失败|超时|卡顿/.test(feedback[1]))
      return '因'+feedback[1]+'，已撤掉'+dropped[1]+'。';
  }
  return '';
}
const pause = /先不(?:做|用|改|实施|执行|处理|采用)|暂(?:不|缓)(?!发(?:布|版)|上线|部署|热更新)|搁置|先等等|先别做|先放一放|暂时不/;
const explicitMethod = /^(?:修复方案|实际采用的?方案|已采用方案|最终方案|实际改动|修复方式|修复方法|实现方式|采用方法|最终选择|解决方案|方案|方法)[：:]\s*/;
const followEvidence = /^(?:再测|继续验证|复测|测试|结果|验证|回归|现在呢|还会|再检查)/;
const trimLabel = s => s.replace(/^(?:结论|结果|验证结果|验证|剩余事项|未决|待办)[：:]\s*/,'');
const sentences=xs=>xs.reduce(joinFacts,'');
const techNames=s=>s.replace(/(?:微软)?视窗(?:平台|系统|操作系统)/g,'Windows').replace(/\bGithub\b/g,'GitHub');
function decisionFor(t,action,title='') {
  if (!action || t.index?.sensitive || unsafe.test(t.answer) || unsafe.test(t.question)) return {};
  const removal=/移除|撤掉|撤除|回滚|弃用|放弃|取消/;
  const method=removal.test(action) && removal.test(title) ? action+' '+title : action;
  let rationale=recoveredReason(method,t.answer,t.question);
  // A restore may be justified in the middle of a long request. Look up
  // only that bounded prompt, without loading large attachment records.
  if (!rationale && /恢复|还原/.test(action) && t.question.includes('\n…\n') &&
      t.index?.bytes<=64*1024 && typeof t.index.load==='function') {
    try {
      const request=fullTurn(t).question;
      if (!unsafe.test(request)) rationale=recoveredReason(method,t.answer,request);
    } catch { /* The session may have changed since indexing. */ }
  }
  let evolution=(revoked.test(t.answer) && localChange(t)) || comparedChange(t.answer,method);
  if (!evolution && rationale) {
    const change=parts(t.answer).find(s=>/^已(?:移除|撤掉|撤销|放弃|回滚)[^，。]{2,22}[，。]/.test(s));
    if (change && removal.test(method) && !/改用|改为|换成/.test(change)) evolution=change.split(/[，。]/)[0]+'。';
  }
  return {rationale,evolution};
}

const estimate = /^(?:假设|假如|如果|预计|例如|示例|按每|以每|粗略估算)|(?:估算如下|假设每|预估如下)/;
const quantity = /\d[\d,.]*\s*(?:[kmgt]i?b|字节|毫秒|秒|分钟|小时|ms\b|元|%)/i;
const total = /合计|总计|总量|总占用|总大小|总耗时|总成本|共计/;
const storage = /占用|体积|大小|空间|磁盘|存储|容量/;
const history = /聊天记录|对话记录|原始对话|原始问答|原文|历史消息|会话记录/;

// A measured total and an independent yes/no answer can address different
// halves of the same question. Never sum rows or infer a negative from silence.
function directFacts(t) {
  if (!t.pending && !t.aborted && inspectionTitle(t.question) &&
      /只读|仅(?:做|作|进行|检查)|未修改|不改动|未改动/.test(t.answer)) {
    const finding=parts(t.answer).find(s=>/^(?:我的)?(?:判断|发现|结论|检查结果|扫描结果)(?:是|为|如下|[：:，])/.test(s));
    if (finding) return {question:headline([t]),kind:'排查',state:'已答复',action:'',
      outcome:clip(finding.replace(/^(?:我的)?(?:判断|发现|结论|检查结果|扫描结果)(?:是|为|如下)?[：:， ]*/,''),165)};
  }
  if (t.pending || t.aborted || !t.answer ||
      !/多大|多少|占用|有多|大小|是否|会不会|[?？]/.test(t.question) ||
      /帮我(?:优化|删除|清理|实现)|修复|开发|怎么减少/.test(t.question)) return;
  if (/优先级|优先顺序/.test(t.question) && /[＞>].+[＞>]/.test(t.question)) {
    const principle=parts(t.answer).find(line=>line.length<=120 && /高优先级|低优先级|优先保障|优先保证/.test(line));
    if (principle && /建议|可以考虑/.test(t.answer))
      return {question:headline([t]),kind:'咨询',state:'仅建议',action:'',outcome:principle};
  }
  let measured = '', answer = '', estimated = false;
  const lines = evidence(t.answer.replace(/\x60\x60\x60[\s\S]*?\x60\x60\x60/g,''))
    .split('\n').map(line=>line.replace(/[*\x60]/g,'').trim());
  for (const line of lines) {
    if (estimate.test(line)) { estimated = true; continue; }
    if (line.startsWith('|')) {
      const cells = line.split('|').map(c=>c.trim()).filter(Boolean);
      if (/实测|实际/.test(line)) estimated = false;
      if (/估算|预计|预估|假设/.test(line)) estimated = true;
      if (estimated || measured || cells.length!==2 || !total.test(cells[0]) || !quantity.test(cells[1])) continue;
      if (storage.test(t.question) && !/\d\s*(?:[kmgt]i?b|字节)/i.test(cells[1])) continue;
      if (cells[0].length<=24 && cells[1].length<=40)
        measured = cells[0]+(storage.test(t.question) && !/占用|大小/.test(cells[0])?'占用':'')+' '+cells[1]+'。';
    } else if (line && !tableRow(line) && !/^(?:如果|可能|假设|预计|建议)/.test(line)) {
      for (const sentence of line.split(/(?<=[。！？])/)) {
        if (history.test(t.question) && history.test(sentence) &&
            /(?:并?没[有]?|不会|无需|不再|未|不|只|仅|已经|确实|会)[^。]{0,12}(?:保存|复制|存储|备份|写入|存放|读取|存一份)/.test(sentence) &&
            !/可能|推测|尚不|不确定|[?？]/.test(sentence) && !answer) answer = sentence;
        if (!measured && storage.test(t.question) && /实测|实际占用|共占|合计占用/.test(sentence) &&
            quantity.test(sentence) && !/预计|估算|假设/.test(sentence)) measured = sentence;
      }
    }
  }
  if (measured || (answer && storage.test(t.question)))
    return {question:headline([t]),kind:'咨询',state:'已答复',action:'',outcome:clip(measured+answer,165)};
}

// Prefer the answer and its limitations over descriptions of earlier work.
// When the answer is entirely a table, keep only complete labelled rows.
function reportAnswer(answer) {
  const rows=parts(answer).filter(s=>!suggestion.test(s) && !/[?？：:]$/.test(s));
  if (rows.length) {
    const conclusion=rows.find(s=>/^(?:结论|总体|核心|要点|结果|总结|综合来看)/.test(s)) || rows[0];
    const limit=rows.find(s=>s!==conclusion && /局限|限制|仍然?|但|无法|不支持|风险/.test(s));
    return clip(sentences([trimLabel(conclusion),limit || rows.find(s=>s!==conclusion)]),165);
  }
  const lines=evidence(answer).split('\n');
  const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(s=>s.trim());
  const header=lines.findIndex(line=>line.includes('|') && cells(line).every(s=>/^:?-{3,}:?$/.test(s)));
  if (header<1) return '';
  const cell=s=>s.replace(/[*\x60]/g,'').trim();
  const labels=cells(lines[header-1]).map(cell),facts=[];
  if (labels.length<2 || labels.some(s=>!s)) return '';
  for (const line of lines.slice(header+1)) {
    const values=cells(line).map(cell);
    if (values.length!==labels.length || values.some(s=>!s)) break;
    const fact=values.map((s,i)=>labels[i]+'为'+s).join('，')+'。';
    if (sentences([...facts,fact]).length>165) break;
    facts.push(fact);
    if (facts.length===2) break;
  }
  return sentences(facts);
}

function summarize(group) {
  const direct = group.length===1 && directFacts(group[0]);
  if (direct) return direct;
  const last = group.at(-1);
  const request = group[0].question;
  if (!last.pending && !last.aborted && group.every(t=>informationKind(t.question))) {
    const outcome=reportAnswer(last.answer);
    if (outcome) return {question:headline(group),kind:informationKind(last.question),state:'已答复',action:'',outcome};
  }
  let action = '', cause = '', outcome = '', remaining = '', proposal = '', attempt = '', evolution = '';
  let rationale='';
  let verified = false, deferred = false, hasWork = false;
  for (const t of group) {
    if (t.pending || t.aborted) continue;
    if (action && outcome && acceptance.test(t.question) && !unresolved(t.answer) &&
        /^(?:保留|继续使用|已确认|好的|就按|按此)/.test(t.answer) && !/改用|改为|换成|替换|\d/.test(t.answer)) continue;
    const decision=/(?:撤掉|撤回|撤销|弃用|放弃|未采纳|回滚)/.test(t.answer) ? localChange(t) : '';
    if (decision) evolution=decision;
    const informational=!!informationKind(t.question) || classify(t.question)==='咨询';
    const rows = parts(t.answer).flatMap(clauses);
    const paused = pause.test(t.question);
    const replacing = replaceAttempt.test(t.question);
    if (replacing || paused) {
      action = attempt = outcome = remaining = '';
      verified = hasWork = false;
      if (replacing) proposal = '';
    }
    let best = 0, method = '', pass = '', issue = '', fact = '', report = '', first = '', failedAttempt = false;
    const adopted = proposal && /已(?:经)?按(?:照)?(?:上面|上述|之前|该|这个|你说的|推荐的|原)(?:的)?(?:建议|方案)(?:完成|实现|处理|修改|执行|实施|调整|修复)/.test(t.answer);
    if (adopted && !paused) {
      method = proposal.replace(/^(?:建议|推荐|可以尝试|可以先|可先)\s*/, '');
      best = 1;
    }
    const hasPass = rows.some(passed);
    for (const text of rows) {
      if (estimate.test(text) && /估算|假设每|预估如下|粗略/.test(text)) continue;
      if (/^我(?:们)?希望/.test(text)) continue;
      if (suggestion.test(text)) { proposal = text; continue; }
      if (revoked.test(text)) {
        method = action = pass = outcome = fact = report = first = '';
        best = 0;
        verified = false;
        issue = text;
        continue;
      }
      const reason = confirmedCause(text);
      if (reason) { cause = reason; continue; }
      if (failed.test(text) || openIssue.test(text)) {
        issue = trimLabel(text);
        // A failed platform alongside a passing one limits the scope of a
        // fix. The order in which platforms were listed shouldn't matter.
        if (failed.test(text) && !pass && (!hasPass || !/(?:端|环境|平台|系统|版本|浏览器|Windows|macOS|iOS|Android|Linux)/i.test(text))) {
          failedAttempt = true;
          attempt = method || action;
          method = action = pass = '';
          best = 0;
        }
        continue;
      }
      if (passed(text)) {
        pass = trimLabel(text);
        if (failedAttempt) { failedAttempt = false; issue = ''; }
        continue;
      }
      const step = text.replace(explicitMethod,'');
      const control=/^(?:现在|目前|现已支持)(?:点击|按下|打开).{1,28}(?:会|即可|可直接)/.test(step);
      const score = methodScore(step,control || explicitMethod.test(text),informational);
      if (score) {
        if (revoked.test(issue) && /^(?:最终|已)?(?:采用|改用|改为|换成|切换|回退到)/.test(step)) issue='';
        if (failedAttempt && score >= 4) {
          failedAttempt = false;
          issue = '';
        }
        if (score > best || (score === best && /最终|改用|转而/.test(text))) {
          method = step;
          best = score;
        }
        continue;
      }
      if (reporting(text) && !conjecture(text) && !/无法|不能/.test(text)) report = text;
      else if (finding.test(text) || measurements.test(text)) fact = trimLabel(text);
      else if (!first && !/[?？]$/.test(text)) first = trimLabel(text);
    }
    if (method && !paused) {
      const choice=choiceParts(method);
      action=choice?.method || method;
      const requested=choiceParts(t.question)?.reason;
      const recovered=decisionFor(t,action);
      rationale=choice?.reason || (requested && supportedReason(action,requested,t.answer,t.question) ? requested : recovered.rationale);
      if (recovered.evolution) evolution=recovered.evolution;
      attempt = '';
      verified = false;
      outcome = remaining = '';
    }
    if (method || report) hasWork = true;
    deferred = paused || Boolean(issue && /未实施|未执行|暂缓|暂不|未采纳|未采用/.test(issue));
    if (deferred) action = '';
    if (pass && !paused) {
      verified = true;
      remaining = '';
      outcome = fact && measurements.test(fact) && !unresolved(fact)
        ? joinFacts(pass,fact) : pass;
      if (!method && !action && attempt && followEvidence.test(t.question)) {
        // A passing retest alone does not establish which fix was adopted.
        attempt = '';
      }
    } else if (issue && (failedAttempt || deferred || revoked.test(issue))) {
      verified = false;
      outcome = '';
    } else if (!verified) {
      const next = fact || (report && !action ? report : '') || (!issue ? first : '');
      if (next) {
        const complementary = outcome && outcome.length + next.length <= 140 &&
          (measurements.test(outcome) || /无法|不能/.test(next));
        outcome = complementary ? joinFacts(outcome,next) : next;
      }
    }
    if (issue) {
      issue = issue.replace(/^但(?:是)?/,'');
      if (outcome && !deferred) remaining = issue;
      else { outcome = issue; remaining = ''; }
    }
  }
  if (deferred && proposal) outcome = joinFacts(proposal,outcome);
  if (group.length===1 && imageOnly(last) && !last.pending && !last.aborted &&
      !action && !outcome && !remaining && !proposal && !verified && !hasWork)
    remaining='图片中的具体问题仍待确认。';
  const onlySuggested = proposal && !action && !hasWork && !deferred && !verified && !unresolved(outcome);
  const state = last.aborted ? '已中断' : last.pending ? '进行中'
    : remaining || deferred || unresolved(outcome) ? '待跟进' : verified ? '已验证'
    : action || hasWork ? '已处理' : onlySuggested ? '仅建议' : last.answer ? '已答复' : '待跟进';
  if (state === '仅建议') outcome = proposal;
  return {
    question:headline(group),kind:classify(request,action),state,
    action:clip(action,150),outcome:clip(outcome,165),
    ...(action && rationale && state!=='仅建议' && {rationale}),
    ...(evolution && state!=='仅建议' && {evolution:clip(evolution,150)}),
    ...(cause && {cause:clip(cause,120)}),
    ...(remaining && {remaining:clip(remaining,140)}),
    ...(attempt && !action && !verified && {attempt:clip(attempt,120)})
  };
}

// Normalize only the view, including pre-0.6 records. Never rewrite the user's
// saved summary or splice an old method into an explicitly abandoned approach.
function modelView(note, group, previous) {
  const report=reportNote(note,group.map(t=>t.question));
  const {question,kind,cause} = report;
  let {state,remaining = '',outcome = ''} = report;
  const original = prose(report.action || '');
  outcome=prose(outcome);
  if (report!==note) {
    outcome ||= reportAnswer(group.at(-1).answer);
    return resolveStatus({question,kind,state,action:'',outcome,remaining,
      ...(cause && {cause}),...(note.topic && {topic:note.topic}),...(note.caveat && {caveat:note.caveat})},
      {question:group.at(-1).question,stored:true});
  }
  const allSteps = parts(original).flatMap(clauses);
  const revokedAt = allSteps.findLastIndex(s=>revoked.test(s));
  const steps = allSteps.slice(revokedAt+1);
  let action = sentences(steps.filter(s => methodScore(s,true)));
  const canceled = (revokedAt >= 0 && !action) || [outcome,remaining].some(s => revoked.test(s)) ||
    pause.test(group.at(-1).question) || state === '仅建议' || kind === '咨询';
  const negative = failed.test(outcome) && !parts(outcome).flatMap(clauses).some(passed);
  const continuation = previous && !replaceAttempt.test(group.at(-1).question) &&
    (passed(outcome) || followEvidence.test(group.at(-1).question) ||
      (!original && reporting(outcome) && !unresolved(outcome)));
  if (canceled || negative) action = '';
  else if (!action) {
    if (original && !suggestion.test(original)) action = summarize(group).action;
    if (!action && continuation) action = previous.action || '';
  }
  // Older summaries frequently store verification inside the action. Keep
  // that evidence when replacing generic progress with a concrete method.
  const evidence = sentences(steps.filter(passed));
  if (evidence && !canceled && !negative && !passed(outcome)) {
    if (!remaining && unresolved(outcome)) {
      remaining = outcome;
      outcome = evidence;
    } else if (!outcome || reporting(outcome)) outcome = evidence;
  }
  if (!outcome && !action && original) outcome = original;
  if (!action && original && reporting(original) && !canceled && !negative &&
      unresolved(outcome) && !remaining && original !== outcome) {
    remaining = outcome;
    outcome = original;
  }
  if (!remaining && state !== '仅建议') {
    const fragments = parts(outcome).flatMap(clauses);
    const good = fragments.filter(passed);
    const open = fragments.filter(unresolved);
    if (good.length && open.length) {
      remaining = sentences(open);
      outcome = sentences(fragments.filter(s => !unresolved(s)));
    }
  }
  if (state !== '仅建议' && state !== '已中断' && (remaining || unresolved(outcome))) state = '待跟进';
  if (state === '已验证' && reporting(outcome) && !passed(outcome) && !measurements.test(outcome)) state = '已处理';
  const choice=choiceParts(action);
  if (choice && group.some(t=>supportedReason(choice.method,choice.reason,t.answer,t.question))) action=choice.method;
  const recovered=group.length===1 && (!note.rationale || !note.evolution) ? decisionFor(group[0],action,question) : {};
  if (!note.evolution && !recovered.evolution && action && ['revise','adopt'].includes(note.relation) &&
      !group[0].index?.sensitive && !unsafe.test(group[0].answer+group[0].question))
    recovered.evolution=explicitChange(action,group[0].answer,group[0].question);
  const reasonText=note.rationale || recovered.rationale || choice?.reason;
  const rationale=reasonText && action && (reasonText===recovered.rationale || note.checkedReason && !choice ||
    group.some(t=>supportedReason(action,reasonText,t.answer,t.question))) ? reasonText : '';
  const reason = cause || (continuation && !canceled && previous.action === action && previous.cause);
  return resolveStatus({
    question,kind:kind || classify(group[0].question,action),state,action,outcome,
    ...(note.caveat && {caveat:note.caveat}),
    ...(note.topic && {topic:note.topic}),
    ...(rationale && {rationale}),
    ...((note.evolution || recovered.evolution) && {evolution:note.evolution || recovered.evolution}),
    ...(reason && {cause:reason}),...(remaining && {remaining}),
    ...(negative && !canceled && original && methodScore(original,true) && {attempt:original})
  },{question:group.at(-1).question,answer:group.at(-1).answer,stored:true});
}

export function indexNotes(turns, saved = [], automatic = [], filled = []) {
  const plans=new Map(),scoped=[],split=new Set();
  for (const [i,t] of turns.entries()) {
    const parts=segments(t);
    if (parts?.length>1) split.add(i+1);
    if (parts?.length>1 || parts?.[0].events.length) plans.set(i+1,parts);
  }
  const notes = new Map(saved.filter(n => Number.isInteger(n.start) && Number.isInteger(n.end) &&
    n.start >= 1 && n.end >= n.start && n.end <= turns.length &&
    (n.rounds===undefined || (Array.isArray(n.rounds) && n.rounds[0]===n.start && n.rounds.at(-1)===n.end &&
      n.rounds.every((n,i,a)=>Number.isInteger(n) && (!i || n>a[i-1])))) &&
    validSaved(n)).map(n => [n.start, focusNote(n,selectedTurns(turns,n))]));
  function validSaved(n) {
    if (!n.slots) return n.signature?.startsWith('v2-') ? n.signature==='v2-'+revisionOf(selectedTurns(turns,n)) :
      n.signature===rangeSignature(selectedTurns(turns,n));
    const rounds=members(n);
    if (rounds.some(r=>split.has(r) ? !plans.get(r).some(p=>p.slot===n.slots[r]) : n.slots[r]!==undefined) ||
        n.signature!==scopeSignature(turns,rounds,n.slots)) return false;
    scoped.push(n);
    return false;
  }
  const covered = new Set();
  for (const note of notes.values()) for (const n of members(note)) covered.add(n);
  const byTurn = new Map(automatic.map(note => [note.turnId,note]));
  const supplements = new Map(filled.map(note => [note.round,note]));
  const priorNotes=new Map();
  const completed = turns.map((t,i) => {
    if (t.pending || t.aborted !== false || !t.answer.trim()) return null;
    const note = t.turnId && byTurn.get(t.turnId);
    const supplement = supplements.get(i+1);
    const valid = note && note.request === requestSignature(t) ? note :
      supplement?.signature && supplement.signature === turnSignature(t) &&
      (!supplement.parts || supplement.partsStamp===evidenceKey(t)) ? supplement : null;
    if (covered.has(i+1)) {
      if (valid) priorNotes.set(i+1,valid);
      return null;
    }
    if (valid) covered.add(i+1);
    return valid?.parts ? valid : valid ? focusNote(valid,[t]) : null;
  });
  // Coverage counts executions, never the number of sibling cards. A
  // refinement protects just its own slice of a split turn.
  const refined=new Set(scoped.flatMap(n=>members(n).map(r=>issueKey(r,n.slots[r]))));
  for (const n of scoped) for (const r of members(n))
    if (!split.has(r) || plans.get(r).every(p=>!p.final || refined.has(issueKey(r,p.slot)))) covered.add(r);
  return {notes,completed,covered,priorNotes,plans,split,scoped,refined};
}

export function organize(turns, saved = [], automatic = [], filled = []) {
  return entriesFor(turns,indexNotes(turns,saved,automatic,filled));
}

// The card is a projection. Never mutate an earlier automatic or curated
// record when applying a follow-up. A later rollback restores it verbatim.
const replacement=/换(?:个|一种|成)|切换(?:成|为|到)|改(?:为|用|成)|替换|弃用|撤回|放弃|不再使用|重做|回滚|instead of|replac(?:e|ed)/i;
const addition=/追加|补充|补上|补齐|同时|另加|额外|保留|跳过|排除|兜底|兼容|例外|边界|空值|空请求|允许|仅对|过滤|豁免|白名单|再加|also|skip /i;
const reviewFinding=/(?:评审|审查|review|回归|测试|复测|ci).{0,34}(?:发现|指出|暴露|报错|失败|未通过|仍有)|(?:存在|仍有|还有|发现).{0,16}(?:缺陷|故障|问题|误拦截|报错|bug)|等待评审|待评审|待修复|需要修复|changes requested/i;
const normalize=s=>s.toLowerCase().replace(/[已了\s\p{P}]/gu,'');
function addStep(core,extra) {
  const a=normalize(core),b=normalize(extra);
  if (!b || a.includes(b)) return core;
  if (!a || b.includes(a)) return extra;
  // Keep the core and most recent exceptions within a bounded display size.
  const steps=parts(core);
  const missing=steps.filter(s=>!b.includes(normalize(s)));
  const joined=joinFacts(steps.length ? sentences(missing) : core,extra);
  if (joined.length<=180) return joined;
  return clip(joinFacts(clip(steps[0]||core,90),extra),180);
}

// Delivery updates the outcome, not the implementation. A request that also
// asks for a new mechanism is not a receipt, regardless of word order.
function deliveryOnly(request,action) {
  const ship=/热(?:更新|同步|加载)|发布|(?<!开)发(?:新|正式)?版|上线|部署|打包|同步.{0,12}(?:开发版|安装版|本机|本地|GitHub)/i;
  if (!ship.test(request) || action && !ship.test(action)) return false;
  const receipt=action.replace(/(?:将|把)(?:这次|本次|上述|该)?(?:改动|修复|修改|优化)(?=打包|同步|发布|部署|热更新)/g,'');
  return !/修复|修正|新增|增加|引入|支持|实现|重构|重写|替换|移除|删除|改(?:用|为|成)|采用|换成|修改|更改|关闭|开启|启用/.test(request+' '+receipt);
}

// Only keep independent sentences when a removal explicitly identifies
// the obsolete step. With no reliable anchor prefer the new solution.
function withoutRemovedStep(action,revision) {
  const label=revision.match(/(?:移除|删除|撤掉|去掉|停用)(?:了)?[「“]?([\p{L}\p{N}]{2,12}?)(?:按钮|入口|控件|图标|开关|菜单|」|”)/u)?.[1];
  if (!label) return '';
  const steps=parts(action);
  const kept=steps.filter(step=>!step.replace(/[「“][？?][」”]/g,'问号').includes(label));
  return kept.length<steps.length ? sentences(kept) : '';
}

function evolve(prior,next,t,note,pr) {
  const review=reviewFinding.test(next.outcome) && !passed(next.outcome);
  if (review && next.state!=='仅建议' && next.state!=='已中断' && !/已(?:解决|修复|处理|消除)|未发现|没有发现/.test(next.outcome))
    next.state='待跟进';
  if (!prior) return next;
  // Replacing a remedy does not disprove the original diagnosis.
  if (next.evolution && next.action && prior.cause && !next.cause &&
      !/误判|推翻|判断有误|原因有误|并非|另有原因|重新定位/.test(t.answer)) next.cause=prior.cause;
  if (!next.evolution && prior.evolution) next.evolution=prior.evolution;
  if (prior.action && next.state!=='仅建议' && !pause.test(t.question) && deliveryOnly(t.question,next.action))
    next.action=prior.action;
  if (acceptance.test(t.question) && prior.action && prior.outcome && !next.remaining &&
      !unresolved(next.outcome) && !/改用|改为|换成|替换|撤回|放弃|回滚/.test(next.action+' '+next.outcome) &&
      !measurements.test(next.outcome) && !passed(next.outcome) && next.state!=='仅建议')
    return {...prior,question:next.question};
  const changed=next.action && next.action!==prior.action;
  const revision=note?.relation==='revise';
  const removal=changed && /移除|去掉|删除|撤掉|停用|(?:^|[，。])(?:已)?取消(?!或|和|与|、)/.test(next.action);
  if (revision && removal && prior.action) {
    const keep=withoutRemovedStep(prior.action,next.action);
    if (keep) next.action=addStep(keep,next.action);
  }
  const detail=revision && /微调|局部|细节/.test(t.question) && !/撤回|弃用|回滚|不再使用|放弃/.test(next.action);
  const replaced=replaceAttempt.test(t.question) || removal ||
    (changed && !detail && replacement.test(next.action+' '+t.question));
  const canceled=revoked.test([note?.action,next.outcome,next.remaining].join(' ')) || pause.test(t.question);
  const failedNow=failed.test(next.outcome) && !passed(next.outcome);
  // A review can reopen a verified issue without revoking its implementation.
  // Failed techniques themselves remain historical, not current solutions.
  if (prior.action && !replaced && !canceled && !failedNow && next.state!=='仅建议') {
    if (!next.action && (pr || review || next.kind==='咨询' || next.state==='已验证' || reporting(next.outcome)))
      next.action=prior.action;
    else if (changed && (revision || (!note && /^(?:现在|目前)(?:点击|按下|打开)/.test(next.action)) ||
        addition.test(next.action+' '+t.question) || /评审|review|审查/i.test(t.question) ||
        (pr && /增加|新增|添加|add(?:ed)? /i.test(next.action))))
      next.action=addStep(prior.action,next.action);
    if (next.action && !next.cause && prior.cause &&
        (next.action===prior.action || normalize(next.action).includes(normalize(prior.action)))) next.cause=prior.cause;
    if (next.action && !next.rationale && prior.rationale &&
        (next.action===prior.action || normalize(next.action).includes(normalize(prior.action)))) next.rationale=prior.rationale;
    if (next.action && ['咨询','其他'].includes(next.kind)) next.kind=prior.kind;
  }
  if (failedNow && !canceled && !replaced && !next.action && !next.attempt && prior.action)
    next.attempt=prior.action;
  if (canceled && !next.action) delete next.cause;
  if (!next.action || canceled) delete next.rationale;
  return next;
}

// Missing turns can contribute progress without displacing a model title.
// At equal priority, keep the first goal until a proposal is implemented.
function keepTitle(prior,next,base,hadModel,hasModel) {
  if (!prior) return false;
  if (base) return true;
  if (hadModel!==hasModel) return hadModel;
  if (hasModel && (prior.kind==='咨询' || prior.kind==='排查' && /^验证/.test(prior.question) || prior.state==='仅建议' ||
      /^(?:评估|规划|确定.{2,24}顺序|确认.{2,24}能否)/.test(prior.question)) &&
      ['修复','开发'].includes(next.kind) && next.action && next.state!=='仅建议' &&
      !/^(?:建议|评估|规划|确定.{2,24}顺序)/.test(next.question)) return false;
  return subject(prior.question) && prior.question!=='待确认的讨论主题' &&
    !(prior.state==='仅建议' && next.action);
}

// Display-only. Neither a composite card nor a neighbouring turn is evidence
// for this execution. A replacement note takes precedence on the next render.
function localHistory(t) {
  if (t.index?.sensitive) return;
  const answer=!t.pending && !t.aborted && historyProse(t.answer);
  if (answer) {
    const lines=parts(answer).filter(s=>!/[：:？?]$/.test(s));
    const core=lines.find(s=>/^(?:结论|结果|总体|要点|总结|核心|最终|综上|答案)/.test(s)) ||
      lines.find(s=>!suggestion.test(s) && (reporting(s) || finding.test(s) || passed(s))) ||
      lines[0] || answer.split('\n')[0];
    if (core) return ['answer',clip(core,190)];
  }
  const prompt=historyProse(t.question).split('\n')[0];
  if (prompt) return ['question',clip(prompt,110)];
}

function groupView(turns,{completed,priorNotes},{numbers,base,pr,relatedStart,submitted},origin) {
  const start=numbers[0],end=numbers.at(-1);
  let view,automatic=false,j=0;
  const history={},localHistorySource={};
  if (base) {
    const subset=selectedTurns(turns,base);
    view=modelView(base,subset);
    if (titleIssue(view.question,subset)) view.question=headline(subset);
    j=members(base).length;
    if (numbers.length>1) {
      for (const n of numbers.slice(0,j)) {
        const old=priorNotes.get(n) || (j===1 ? base : undefined);
        if (old) history[n]=clip(joinFacts(old.evolution || old.action || '',old.outcome || old.remaining || ''),190);
      }
    }
  }
  while (j<numbers.length) {
    const round=numbers[j],t=turns[round-1],note=completed[round-1];
    let next;
    if (note) {
      next=modelView(note,[t],view);
      if (numbers.length>=2) {
        const change=sentences([next.evolution,next.attempt || (next.action && prose(note.action || '')),
          next.rationale && note.action && !note.action.replace(/防止/g,'避免').includes(next.rationale) && '选择理由为'+next.rationale]);
        const result=prose(note.outcome || '') || note.remaining;
        if (change || result) history[round]=techNames(joinFacts(clip(change,190),clip(result||'',108)));
      }
      j++;
    } else {
      // Keep the local proposal/adoption and multi-sentence evidence rules.
      // PR review steps also need the prior solution when no model ran.
      const from=j++;
      while (!pr && !submitted && j<numbers.length && !completed[numbers[j]-1]) j++;
      const block=numbers.slice(from,j);
      next=summarize(block.map(n=>turns[n-1]));
      if (numbers.length>1) for (const n of block) {
        const row=turns[n-1];
        if (!/为了|为避免|为保证|为确保|为防止|以便|因为|撤掉|撤回|撤销|弃用|放弃|未采纳|回滚/.test(row.answer)) continue;
        const single=block.length===1 ? next : summarize([row]);
        if (single.rationale || single.evolution)
          history[n]=clip(joinFacts(joinFacts(single.evolution,single.action),single.rationale && '选择理由为'+single.rationale),300);
      }
    }
    next=evolve(view,next,t,note,pr || submitted);
    if (!note && !base && view && adoption(t.question) && !t.pending) {
      const anchor=completed[round-2]?.topic || view.topic;
      // The next refinement may supply a better implementation title. Never
      // manufacture a new object from an approval, or discard the old goal.
      next.question=anchor && [view.question,completed[round-2]?.question].some(q=>q?.includes(anchor))
        && /实现|实施|落地|执行/.test(t.question)
        ? anchor+(/设计/.test(t.question) ? '设计与实现' : '实施') : view.question;
      if (anchor) next.topic=anchor;
    } else if (keepTitle(view,next,base,automatic,!!note)) {
      next.question=view.question;
      if (view.topic && !next.topic) next.topic=view.topic;
    }
    if (note) automatic=true;
    view=next;
  }
  if (numbers.length>1) for (const n of numbers) {
    const t=turns[n-1];
    const clean=!t.index?.sensitive && historyProse(history[n]);
    if (clean) {
      history[n]=clean.replace(/\n/g,' ');
      if (!completed[n-1] && !priorNotes.has(n) && !(base?.start===n && base.end===n))
        localHistorySource[n]='answer';
    } else {
      delete history[n];
      const final=origin?.[n]?.final;
      const fallback=localHistory(final===undefined ? t : {...t,answer:final});
      if (fallback) [localHistorySource[n],history[n]]=fallback;
    }
  }
  // A proposal may acquire a new title when adopted. Check that title
  // against the original request before letting it replace the first goal.
  if (numbers.length>1 && !base && automatic && view.question!==completed[start-1]?.question)
    view=focusNote(view,numbers.map(n=>turns[n-1]));
  view=resolveStatus(view,{question:turns[end-1].question,answer:turns[end-1].answer,stored:!!base || !!completed[end-1]});
  for (const key of ['question','action','cause','outcome','topic','remaining','caveat','evolution','rationale'])
    if (view[key]) view[key]=techNames(view[key]);
  return {start,end,time:turns[end-1].time,...view,
    ...(numbers.length!==end-start+1 && {rounds:numbers}),
    ...(pr && {pr:'PR #'+pr.number}),...(relatedStart && {relatedStart}),
    ...(base && {curated:true}),...(automatic && {automatic:true}),
    ...(Object.keys(localHistorySource).length && {localHistorySource}),
    ...(Object.keys(history).length && {history})};
}

// Feed lifecycle grouping individual goals while keeping every stored
// signature, label, link and task counter attached to the original execution.
// A linear view is allocated only for sessions containing siblings.
function project(turns,index) {
  if (!index.split?.size) return {turns,index};
  const rows=[],ids=new Map(),origin=[null],completed=[],priorNotes=new Map(),notes=new Map();
  const address=(round,slot)=>ids.get(issueKey(round,slot));
  for (const [i,t] of turns.entries()) {
    const round=i+1;
    const parts=index.split.has(round) ? index.plans.get(round) : [null];
    const prior=index.split.has(i) && index.plans.get(i);
    const target=prior ? addressedSlot(prior,t.question) : undefined;
    for (const p of parts) {
      const slot=p?.slot;
      const n=rows.length+1;
      ids.set(issueKey(round,slot),n);
      const record=index.completed[i] || index.priorNotes.get(round);
      // A legacy combined answer provides no per-issue attribution.
      // Retain it on disk but never paste it into every sibling.
      const note=p ? record?.parts?.find(s=>s.slot===slot) : record;
      rows.push(p?.turn || t);
      origin.push({round,slot,source:t,final:p?.final,...(target!==undefined && {target:address(i,target)})});
      completed.push(note && !index.notes.has(round) ? note : null);
      if (note) priorNotes.set(n,note);
    }
  }
  for (const base of [...index.notes.values(),...index.scoped]) {
    const numbers=members(base).map(n=>address(n,base.slots?.[n]));
    if (!base.slots && members(base).some(n=>index.split.has(n))) continue;
    notes.set(numbers[0],{...base,start:numbers[0],end:numbers.at(-1),rounds:numbers});
  }
  return {turns:rows,index:{completed,notes,priorNotes},origin};
}

function toPhysical(entry,numbers,origin) {
  const rounds=numbers.map(n=>origin[n].round);
  const slots={};
  for (const n of numbers) {
    const {round,slot}=origin[n];
    if (slot!==undefined) slots[round]=slot;
  }
  const {round,slot}=origin[entry.start];
  entry.start=round;
  entry.end=rounds.at(-1);
  if (slot) entry.cardId=issueKey(round,slot);
  if (Object.keys(slots).length) entry.slots=slots;
  if (rounds.length!==entry.end-entry.start+1) entry.rounds=rounds;
  else delete entry.rounds;
  if (entry.relatedStart) {
    const related=origin[entry.relatedStart];
    entry.relatedStart=related.round;
    if (related.slot) entry.relatedId=issueKey(related.round,related.slot);
  }
  for (const key of ['history','localHistorySource']) if (entry[key])
    entry[key]=Object.fromEntries(Object.entries(entry[key]).map(([n,v])=>[origin[n].round,v]));
}

export function entriesFor(turns,index,grouping) {
  const {turns:rows,index:view,origin}=project(turns,index);
  return groupIssues(rows,view,grouping,origin).map(issue=>{
    const entry=groupView(rows,view,issue,origin);
    const first=entry.start-1;
    if (!entry.curated && first>0 && !rows[first].pending && !origin?.[first+1].slot &&
        !rows[first].index?.sensitive && !rows[first-1].index?.sensitive) {
      const name=contextualTopic(rows[first].question,view.completed[first-1]);
      if (name && (!entry.topic || entry.topic===view.completed[first]?.topic)) entry.topic=name;
    }
    if (origin) toPhysical(entry,issue.numbers,origin);
    if (index.plans?.size) addTrace(entry,members(entry).map(n=>[n,
      index.plans.get(n)?.find(p=>p.slot===(entry.slots?.[n]??0))]));
    if (entry.automatic && !entry.curated && index.directory?.bindings) {
      const topic=topicHint(entry.question,index.directory.bindings[bindingKey(entry,turns)]);
      if (topic) {
        entry.topic=topic;
        entry.directoryTopic=true;
      }
    }
    return entry;
  });
}
