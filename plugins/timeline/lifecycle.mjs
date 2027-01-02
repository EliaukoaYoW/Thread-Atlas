import { attachment, issueKey, issueRound, members, turnSignature } from './turn-data.mjs';
import { management, optedOut, skipRecording, unsafe, replaceClosedCode } from './text-primitives.mjs';
import { adoption, remedy, focusShift } from './continuity.mjs';
import { intent } from './focus.mjs';
import { addressedSlot } from './intents.mjs';

const follow = /^(再(?!见)|那|然后|继续|所以|还是|同样|照这个|按(这个|上面|刚才|方案)|就用|这样|这个|它|为什么|还有吗|能否再|能看出|能查出|试试|换成|确认一下|结果呢|好的?$|可以[。！!]*$|不行|没用|仍然|现在呢|and\b|what about\b|try again|continue\b)|^.{1,18}也(能|可以|需要|有|要).{0,20}(吗|么|呢|？|\?)/i;
const topicChange = /^(新问题|另一个|另外|接下来|换个|换一个|现在帮我|先不|其他问题|顺便|new (question|topic)|unrelated)/i;
export const plain = s => replaceClosedCode(s,' ').replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1')
  .replace(/^[\s#>*-]+/gm, '').replace(/[*`]|[^]*/g, '').trim();

function terms(s) {
  const words = s.toLowerCase().match(/[a-z][a-z0-9._-]{2,}/g) || [];
  for (const [, pair] of s.matchAll(/(?=([\p{Script=Han}]{2}))/gu)) {
    if (!/^(这个|问题|帮我|可以|一下|怎么|什么|了吗|是否|这样|现在|之前|我的|检查|需要|没有|能否)$/.test(pair)) words.push(pair);
  }
  return new Set(words);
}

function sameTopic(group, next) {
  const text = plain(next.question);
  if (/^(?:换个|换一种)(?:办法|方案|思路|方法|做法)|^(?:先不(?:做|实施|执行|采纳|改)[，。！\s]|先等等|先别做|暂缓(?:执行|实施))/.test(text)) return true;
  if (/^(?:就按|按(?:照)?(?:你|上面|前面|之前|刚才)|同意[，。！]|好[，。！]|先不做$)/.test(text)) return true;
  if (topicChange.test(text)) return false;
  if (follow.test(text) && !/^(?:那些|这些|那个时候|那种)/.test(text) && text.length <= 100) return true;
  const prior = terms(group[0].question + ' ' + group.at(-1).question);
  const words = terms(text);
  const common = [...words].filter(w => prior.has(w));
  return common.some(w => /[a-z]/i.test(w) && !/^(the|and|this|how|can|you|could|please|what|for|with)$/.test(w))
    || (common.length >= 2 && common.length / Math.max(1, Math.min(prior.size, words.size)) >= 0.24);
}

const revisionOnly = /^(?:(?:请|好[的啊]?|可以了|麻烦你)?[，,。\s]*(?:再|继续|进一步|重新|接着|接着再|再来|再给我|麻烦再)(?:帮我)?(?:优化|打磨|调整|试|修订|改进|修改|改|修|测试|测|检查|验证|复测|完善|细化|迭代|处理|排查|修复|来)(?:一[下版次遍]|下|一点|细节|一次|一轮|第[\d一二三四五六七八九十]+版|得更好些)?(?:吧|看看)?|(?:还是|仍然?|依旧|这版还是|这次还是)(?:有问题|不对|不行|不够|没好|不满意|失败|报错|一样|没解决)|换(?:个|一种)(?:方法|方案|思路|办法)|继续|再来一版|继续下一轮|再试试|按上次的方案继续|再跑一次|try again|continue)[了吧。！!？?\s]*$/i;
const iteration = /继续|再改|再试|再优化|优化|复测|回归|验证|修订|重做|换个|换一种|改用|调整|迭代|上[次一版]|这一版|这版|依旧|还是|仍然?|同一|接着|前面|第.{1,4}[次版轮]|再测|再检查|打磨|修复|重试|retry|retest|revise/i;
export function subject(title) {
  return (title||'').toLowerCase().replace(/\s+/g,'')
    .replace(/(?:第[\d一二三四五六七八九十]+[次版轮]|优化|修复|修正|调整|改进|迭代|完善|修订|排查|复测|验证|重试|测试|方案|问题|结果|回归|再现|处理|改造|实现|故障|异常)+$/g,'');
}

// Bridge a missing model row only for an immediate control interaction
// and a concrete failure. Confirm the object from the previous work and
// the current reply, not just a generic “it doesn't work”.
function controlFeedback(previous,turn) {
  const text=plain(turn.question);
  if (text.length>52 || !/^(?:刚才|我|刚|这次)?(?:点|按|打开|切到|切换|勾选)/.test(text) ||
      !/没有|没反应|无效|不见|不对|无法|空白|没显示|报错|不生效/.test(text)) return false;
  const context=previous.question+' '+previous.answer;
  const target=text.match(/(?:点击?|按下?|打开|切到|切换|勾选)\s*[「“]?([^，。！\s」”]{1,10}?)(?=但是|但|后|了|[，。！\s」”])/u)?.[1];
  if (!target) return false;
  if (/^[?？×+]$/.test(target))
    return /按钮|图标|入口|控件/.test(context) && /按钮|图标|点击|按下/.test(turn.answer) &&
      turn.answer.normalize('NFKC').includes(target.normalize('NFKC'));
  return target.length>=2 && context.includes(target);
}

function revision(group,priorTitle,next,note) {
  const text=plain(next.question);
  if (revisionOnly.test(text)) return true;
  if (!topicChange.test(text) && text.length<=70 &&
      /(?:撤掉|撤回|撤销|回滚|放弃)(?:它|这个|上个方案|之前的方案)?(?:吧|了)?[，,。 ]*(?:再|还是)?换(?:个|一种)(?:办法|方案|思路|方法)/.test(text)) return true;
  if (topicChange.test(text) || !iteration.test(text)) return false;
  const before=subject(priorTitle), after=subject(note?.question);
  const specific=s=>s.length>=4 && !/^(?:对话时间线|时间线插件|codex插件|插件功能|当前功能|同一问题|本次改动|功能细节|整体界面)$/.test(s);
  if (specific(before) && (before===after || text.toLowerCase().includes(before))) return true;
  return specific(after) && [group[0],group.at(-1)].some(t=>plain(t.question).toLowerCase().includes(after));
}

function boundary(t) {
  return t.pending || t.aborted || (t.index?.sensitive ??
    (skipRecording(t.question) || unsafe.test(t.question) || unsafe.test(t.answer)));
}

// Only a qualified PR reference creates a PR alias. Bare #N is
// reserved for round search. Neither quoted examples nor code are identifiers.
const prPattern=/https?:\/\/([\w.-]+)\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d{0,9})\b|(?:\bPR|\bpull\s+request|合并请求|拉取请求)\s*[:：]?\s*(?:([\w.-]+\/[\w.-]+)\s*)?[#＃]?\s*([1-9]\d{0,9})(?![\da-z])/gi;
const submit=/(?:提(?:交|起|个|一个|一下)?|创建|开|发起|推送|发)(?:一下|了|一?个|这[个次]|新的?|该|份|\s)*(?:pr(?![a-z])|pull request|合并请求|拉取请求)|\b(?:open|create|submit|raise)(?:d|ed)? (?:a |the )?(?:pr|pull request)\b/i;
const review=/\breview\b|评审|审查|审阅|改动意见|检查失败|构建失败|\bci\b|回归|复测|返工|这个\s*pr|该\s*pr/i;
const followStage=/^(?:请|帮我|麻烦)?(?:换(?:个|一种)(?:方案|思路|方法|办法)(?:再)?(?:优化|调整|试试|修改)?|(?:继续|再)?(?:修复|修正|改|修|处理)(?:这个|上述|这些|刚才的|上面的)?(?:问题|缺陷|bug|反馈|评审意见)?|(?:再|重新|跑|跑下|跑一次|执行|进行)?(?:回归测试|复测|跑测试)|(?:评审|review|测试|结果)(?:中)?发现(?:了)?(?:问题|bug))(?:一下|一次|下)?[吧了。！!？?\s]*$/i;
const separate=/^(?:新问题|另一个问题|换个话题|另外(?:一个)?(?:问题|需求)|独立需求|new (?:question|topic)|unrelated)|(?:无关|独立|另一个|历史|遗留|原有)(?:的)?(?:问题|需求|缺陷|故障|bug)|(?:另开|另起|单独处理|单独跟踪|与.{0,24}无关)/i;
const referBack=/回到|接着|之前|前面|上次|继续(?:修复|处理|优化|调整|完善|验证)|重新打开|又出现|再次出现|revisit|reopen/i;

function pullRequests(text) {
  const refs=new Map();
  for (const m of text.matchAll(prPattern)) {
    const repo=(m[2] ? (m[1].toLowerCase()==='github.com'?'':m[1]+'/')+m[2] : m[4]||'').toLowerCase();
    const number=m[3]||m[5];
    if (!refs.has(number)) refs.set(number,new Set());
    if (repo) refs.get(number).add(repo);
  }
  if (refs.size!==1) return refs.size ? false : null;
  const [[number,repos]]=refs;
  return repos.size>1 ? false : {number,repo:[...repos][0]||''};
}

// Summaries and their test results are never sources of identity. A reply
// can supply a newly assigned number alongside evidence of actual delivery.
const delivered=/(?:已(?:经)?(?:成功)?(?:发起|创建|提交|提了|推送)|(?:提交|创建|发起)成功|\b(?:opened|created|submitted)\b)/i;
const literal=/(?:标题|文案|字符串|正则|文本|占位符|举例|样例|模拟(?!器)|虚构|示例).{0,16}(?:\bpr\s*[#＃]|\/pull\/)|(?:\bpr\s*[#＃]|\/pull\/)\d+.{0,12}(?:是假|示例|模拟(?!器)|虚构|样例|占位符)/i;
function referenceEvidence(goal,answer) {
  // Pasted headings and quoted UI labels can name an ID long before the
  // explanation that it is fictional, sometimes beyond the preview window.
  goal=goal.replace(/^[ \t]*#{1,6}\s+.*$/gm,'').replace(/\x60\s*[·•]\s*[^\x60\n]*\x60/g,'');
  goal=goal.split(/[，,。！？?!；;\n]/).filter(s=>!literal.test(s)).join('\n').trim();
  if (!goal || !delivered.test(answer)) return goal;
  const receipts=intent(answer).goal.replace(/[：:]\s*\n/g,' ').split(/[，,。！？?!；;\n]/)
    .filter(s=>delivered.test(s) && !literal.test(s) &&
      !/如果|假如|若|可能|将会|尚未|模拟|演示|虚构|没有|未能|\b(?:not|would|if)\b/i.test(s));
  return [goal,...receipts].join('\n');
}

function indexOnce(map,key,issue) {
  if (!map.has(key)) map.set(key,issue);
  else if (map.get(key)!==issue) map.set(key,null);
}

function compatible(a,b) {
  return !a || !b || a.number===b.number && (!a.repo || !b.repo || a.repo===b.repo);
}

function hint(title) {
  const key=subject(title);
  return key.length>=5 && !/^(?:待确认的讨论主题|对话时间线|时间线插件|codex插件|插件功能|当前功能|同一问题|本次改动|功能细节|整体界面|提交pr|代码评审)$/.test(key) ? key : '';
}

// For a literal "back to …" request without an identifier, require an
// exact, unique, concrete subject. Generic references are adjacent only.
function requestKey(text) {
  const cleaned=text.replace(/^(?:请|之前的?|原来的?|上次的?|继续|回到|再看|再次|接着|处理|修复|检查|优化|调整|实现|开发|解决|帮我|\s)+/,'')
    .split(/[，,。！？?!\n]/,1)[0];
  return cleaned.length<=36 ? hint(cleaned) : '';
}

// A shared product name or a generic follow-up is insufficient to override
// a missing model link. Look for overlap on the concrete object itself.
function related(prior,next,titles) {
  if (!next.question || topicChange.test(next.question)) return false;
  const tokens=s=>terms(subject(s).replace(/对话时间线|时间线插件|插件|继续|优化|调整|一下|修复|如何|怎么|为什么|帮我|这个|功能|问题|结果|建议|需要/g,' '));
  function overlap(a,b) {
    const left=tokens(a),right=tokens(b);
    let count=0;
    for (const word of left) if (right.has(word)) count++;
    return count>=3 && count>=Math.min(left.size,right.size)*0.45;
  }
  return (titles.every(Boolean) && overlap(...titles)) ||
    prior.some(t=>t.question && overlap(t.question,next.question));
}

const inquiry=n=>['咨询','排查','选型'].includes(n.kind) || n.state==='仅建议';
const shipped=/(?:已(?:经)?(?:正式)?(?:发布|发版|上线)|正式版.{0,6}发布成功|(?:安装|部署).{0,12}(?:验证完毕|验证通过|验收通过)|released successfully)/i;
function phaseBoundary(last,completed,note,text) {
  const prior=completed[last.numbers.at(-1)-1];
  if (!note || !prior || last.base || last.pr || last.submitted || revisionOnly.test(text)) return false;
  const a=prior.question,b=note.question;
  if (!a || !b || a===b) return false;
  const sameObject=related([], {question:text},[a,b]);
  const shift=inquiry(prior)!==inquiry(note);
  const milestone=shipped.test(prior.outcome) && !/尚未发布|未上线|未发布|发布失败|计划发布/.test(prior.outcome);
  // Keep verification, adoption and repeated repairs together. A model's
  // continuation flag alone must not bridge a new deliverable after release.
  if (milestone && !sameObject && (shift || /新增|扩展|适配|移除|撤掉|开发|重构/.test(b) ||
      note.topic && prior.topic && note.topic!==prior.topic && /修复|实现/.test(b) && note.relation!=='verify') &&
      !/复测|回归|再试|还是不行|仍然失败/.test(text)) return true;
  if (prior.state==='已答复' && note.state==='仅建议' && prior.topic!==note.topic && !sameObject) return true;
  if (prior.kind==='咨询' && note.kind==='修复' && !sameObject && prior.topic!==note.topic &&
      /移除|新增|删除|撤掉|重构/.test(b)) return true;
  if (prior.kind==='修复' && /仍(?:无法|不能|未|不支持)/.test(prior.remaining) &&
      note.kind==='咨询' && /怎么更新|如何更新|怎么安装|更新方式|安装方式/.test(text+b)) return true;
  if (/(?:已安装|已实现|已部署|验证通过)/.test(prior.outcome) &&
      /^(?:撤除|撤掉|取消|移除|废弃|下线)/.test(b) && !sameObject) return true;
  if (last.numbers.length<5 || sameObject) return false;
  return shift || (prior.topic!==note.topic && prior.kind!==note.kind &&
    !['verify','adopt'].includes(note.relation));
}

// Rebuild a per-thread index from validated summaries and bounded turn
// previews. A rollback or edit therefore cannot leave a persistent alias.
export function groupIssues(turns,{notes,completed},grouping='standard',origin) {
  const physical=n=>origin?.[n]?.round ?? n;
  const source=n=>origin?.[n]?.source ?? turns[n-1];
  const byPart=new Map(),siblings=new Map();
  function referenced(round,text) {
    const parts=siblings.get(round);
    if (!parts) return byRound.get(round);
    const slot=addressedSlot(parts,text);
    // A bare reference to a shared round cannot identify one of its goals.
    if (slot!==undefined) return byRound.get(issueKey(round,slot));
  }
  const issues=[], byRound=new Map(), byNumber=new Map(), byRepo=new Map(), byTitle=new Map();
  // Identical attachment placeholders do not imply a shared topic. An
  // explicit model link still joins a screenshot to the preceding issue.
  const goals=turns.map(t=>({question:t.question===attachment ? '' : intent(t.question).goal}));
  const manualEnds=new Map(), covered=new Set();
  for (const base of notes.values()) {
    manualEnds.set(base.end,base);
    for (const n of members(base)) covered.add(n);
  }
  let last;
  function reset() {
    byPart.clear(); siblings.clear(); byRound.clear(); byNumber.clear(); byRepo.clear(); byTitle.clear();
    last=undefined;
  }
  for (let i=0;i<turns.length;i++) {
    const round=i+1,t=turns[i],base=manualEnds.get(round), note=base || completed[i];
    if (!base && covered.has(round)) { last=undefined; continue; }
    const numbers=base ? members(base) : [round];
    // Omit old generated commands from the projection only. Keep transcript
    // numbering intact for the locator and preserve ordinary user questions.
    if (!base && /^请用对话时间线(?:仅整理第 [\d、–]+ 轮，保留一个主题。|补齐本会话(?:前\s*\d+\s*轮)?缺少的(?:历史)?摘要，)/.test(t.question.trim())) continue;
    if (!base && !t.pending && !t.aborted && management(t.question) && !optedOut(t.question) &&
        !unsafe.test(t.question) && !unsafe.test(t.answer)) {
      issues.push({numbers});
      const selection=t.question.match(/仅整理第\s*(\d+)/);
      if (selection) last=byRound.get(+selection[1]);
      continue;
    }
    const blocked=numbers.some(n=>boundary(turns[n-1]));
    const stale=note?.previous && (!i || (note.signature
      ? note.previous!==turnSignature(source(i)) || !(completed[i-1] || covered.has(i) || note.reviewLink)
      : note.previous!==source(i).turnId));
    if (blocked || stale) reset();
    const text=plain(goals[i].question);
    const independent=!!origin?.[round]?.slot || separate.test(text) || /^(?:另外|顺便|接下来).{0,10}(?:开发|实现|新增|新做)/.test(text);
    const delivery=submit.test(text) && text.length<=100 && !topicChange.test(text) &&
      !/如何|怎么|什么|为什么|例如|比如|假设|是否|能否解释|不要提|暂不提|不用提/.test(text);
    const ref=blocked ? null : pullRequests(numbers.map(n=>
      referenceEvidence(goals[n-1].question,turns[n-1].answer)).join('\n'));
    const alias=hint(note?.question);
    const byPR=ref && (ref.repo && byRepo.get(ref.repo+'#'+ref.number) || byNumber.get(ref.number));
    const owner=byPR && compatible(ref,byPR.pr) ? byPR : null;
    const back=text.match(/(?:回到|接着|继续|接续|针对|处理|之前的?)\s*第\s*(\d+)\s*轮/);
    const request=requestKey(text);
    const pointer=note?.related;
    const identity=pointer?.cardId ?? pointer?.round;
    const linked=pointer && pointer.round<physical(round)-1 && issueRound(identity)===pointer.round &&
      byRound.get(identity);
    const recalled=linked && !linked.base && referBack.test(text) &&
      pointer.signature===turnSignature(source(linked.numbers[0])) ? linked : null;
    const target=back ? referenced(+back[1],text) : recalled ||
      referBack.test(text) && (byTitle.get(alias) || byTitle.get(request));
    let issue;
    if (!base && !blocked && !stale && !independent && ref!==false) {
      const addressed=!back && byPart.get(origin?.[round]?.target);
      if (owner) issue=owner;
      else if (target && compatible(ref,target.pr)) issue=target;
      else if (addressed && compatible(ref,addressed.pr) && (note?.previous ||
          (grouping!=='strict' && iteration.test(text) && !topicChange.test(text)))) issue=addressed;
      else if (!back && (!addressed || addressed===last) && last && compatible(ref,last.pr) && !(ref && byNumber.has(ref.number) && !byPR)) {
        const prior=[goals[last.numbers[0]-1],goals[last.numbers.at(-1)-1]];
        const feedback=(last.pr || last.submitted) && review.test(text) && !topicChange.test(text);
        const local=!note && !completed[last.numbers.at(-1)-1] && !last.base;
        const accept=!note && !last.base && last.numbers.at(-1)===i && (adoption(text) || remedy(text));
        const shifted=!last.base && !last.pr && !last.submitted && last.numbers.at(-1)===i && !ref &&
          !['adopt','revise','verify'].includes(note?.relation) && !iteration.test(text) && !feedback && !delivery &&
          completed[i+1]?.previous && !boundary(turns[i+1]) &&
          completed[i+1].previous===(completed[i+1].signature ? turnSignature(source(round)) : source(round).turnId) &&
          focusShift(completed[i-1],note,completed[i+1],text,goals[i+1]?.question);
        const infer=grouping!=='strict' && (accept || delivery || feedback || followStage.test(text) ||
          (!note && !last.base && last.numbers.at(-1)===i && controlFeedback(turns[i-1],t)) ||
          revision(prior,last.title,goals[i],note) || (local && sameTopic(prior,goals[i])));
        const newPhase=!feedback && !ref && phaseBoundary(last,completed,note,text);
        if (!shifted && !newPhase && (note?.previous || infer || (grouping==='broad' && !last.base &&
            related(prior,goals[i],[last.title,note?.question])))) issue=last;
      }
    }
    if (!issue) {
      issue={numbers:[],base};
      if (independent && (owner || (last && review.test(text) && last.pr)))
        issue.relatedStart=(owner||last).numbers[0];
      issues.push(issue);
    }
    for (const n of numbers) {
      issue.numbers.push(n);
      if (!blocked) {
        const slot=origin?.[n].slot;
        byRound.set(issueKey(physical(n),slot),issue);
        if (slot!==undefined) {
          if (!siblings.has(physical(n))) siblings.set(physical(n),[]);
          siblings.get(physical(n)).push({slot,turn:turns[n-1]});
        }
        if (origin) byPart.set(n,issue);
      }
    }
    if (blocked) continue;
    if (delivery) issue.submitted=true;
    if (note) issue.title=note.question;
    if (alias) indexOnce(byTitle,alias,issue);
    if (request && issue.numbers[0]===numbers[0]) indexOnce(byTitle,request,issue);
    if (ref && !issue.relatedStart) {
      if (!issue.pr?.repo) issue.pr=ref;
      indexOnce(byNumber,ref.number,issue);
      if (ref.repo) indexOnce(byRepo,ref.repo+'#'+ref.number,issue);
    }
    last=issue;
  }
  // The newest activity stays at the bottom even when it revisits an old PR.
  return issues.sort((a,b)=>a.numbers.at(-1)-b.numbers.at(-1));
}
