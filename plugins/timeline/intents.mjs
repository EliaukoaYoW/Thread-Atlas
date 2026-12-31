// A Codex execution is the durable unit for counting, rollback and billing.
// These projections are rebuilt locally from its *visible* message boundaries.
// No raw trace is persisted in a note or sent to the background model.
import { fingerprint, fullTurn, readable, turnSignature } from './turn-data.mjs';
import { unsafe, skipRecording, tableRow, joinFacts } from './semantics.mjs';

const compact=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
const preview=(s,n=92)=>s.length<=n ? Buffer.from(s).toString() : Array.from(s.slice(0,n*2)).slice(0,n-1).join('').trimEnd()+'…';
const confidential=/(?:secret|access[_-]?key|authorization|cookie|pwd|credential|密钥)\s*[:=]|(?:gh[pousr]_|github_pat_|AKIA)[\w-]{10,}|-----BEGIN |data:image/i;
const protectedText=s=>unsafe.test(s) || skipRecording(s) || confidential.test(s);
function caption(raw) {
  return readable(raw).replace(/(?:\x60{3}|~~~)[\s\S]*?(?:\x60{3}|~~~|$)/g,' ')
    .replace(/!?\[([^\]\n]*)\]\([^\n)]*\)/g,'$1')
    .replace(/(?:https?|file):\/\/[^\s)）]+|(?:[A-Za-z]:[\\/]|~?\/(?:Users|home|private|var|tmp|root|opt|etc|mnt|srv|usr|Volumes|workspaces)\/)[^\s)）]+/gi,'[路径]')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[邮箱]')
    .replace(/^\s*[-*+#]+\s+|[*\x60]/g,'').replace(/\s+/g,' ').trim();
}

// Only expose prose, never arbitrary cells, command output or stack frames.
// Sanitize before collapsing lines so a partial code block cannot become prose.
export function historyProse(raw) {
  if (!raw || protectedText(raw)) return '';
  // Compacted previews can resume halfway through a code block.
  const text=readable(raw.split('\n…\n',1)[0]).replace(/(\x60{3,}|~{3,})[\s\S]*?(?:\1|$)/g,'\n');
  if (protectedText(text)) return '';
  const result=[];
  for (const line of text.split('\n')) {
    const s=line.trim();
    if (!s || tableRow(s) || /^(?: {4}|\t)/.test(line) ||
        /^(?:>|:codex-|<|[#]{1,6}\s|[$%]\s|[{}\[\]]|(?:\w+\.)*\w+\([^)]*\);?$|(?:at|Traceback|File|import|export|const|let|function|class|def|return|SELECT)\s|\d{4}-\d\d-\d\d[T ]|\d\d:\d\d:\d\d|(?:DEBUG|TRACE|INFO|WARN(?:ING)?|ERROR|FATAL|Exception)\b)/i.test(s) ||
        /(?:\w+\s*=\s*['"]|(?:\w+\.)+\w+\(|\w+Error:|:\/\/\S+@|(?:^|\s)(?:ssh|curl|sudo|npm|git|python3?|node)\s)/.test(s)) continue;
    const clean=caption(s);
    if (clean && !protectedText(clean) && !/^(?:\[路径\]|\[邮箱\]|[^\p{L}\p{N}]+)$/u.test(clean)) result.push(clean);
  }
  return result.join('\n');
}

const achieved=/(?:已(?:经)?(?:成功|全部|正式|实际|完整|重新|分别|同步|直接|先|热)?(?:(?:把|将|为|在|给|用|从|按)[^，。！？\n]{1,32}?)?(?:完成|修好|修复|修正|实现|新增|补齐|补好|添加|接入|生成|导出|创建|更新|安装|部署|上线|发布|交付|备份|保存|同步|提交|推送|合并|迁移|恢复|移除|删除|撤销|回滚|写入|整理好|改好|改为|改成|解决|落地)|(?:修好|做好|做完|写好|修复|完成|解决|实现|生成|创建|更新|提交|导出|增加|交付|发布|添加|移除|回滚)了|(?:部署|发布|导出|更新|提交|修复|备份|迁移|安装|上传|推送)成功|(?:回归|验收|测试|验证|复测|用例|检查)(?:全部|均|已)?通过|\b(?:implemented|deployed|fixed|published|created|exported|completed|merged|tests? passed)\b)/i;
const uncertain=/我(?:们)?会|(?:仍|还)在|接下来|下一步|后续|还要|等到|还在|将继续|(?:如果|一旦|确认|完成|验证|测试|复测|验收).{0,10}后(?:再|会|将|更新)|既有|原有版本|(?:显示|出现).{0,20}(?:状态|字样|提示|已完成)|(?:通过|完成|成功)(?:后|时|才|再)|(?:有待|待|等)(?:验证|测试|完成)|(?:收到|选择|点击).{0,12}(?:后|再)|如果|假设|例如|比如|示例|举例|假如|也许|可能|建议|应该|准备|计划|将要|将会|需要|预计|打算|正在|待确认|尚未|未能|并未|还没|没有|无法|并非|误报|上次|之前|此前|看起来|似乎|请确认|声称|模拟|演示|失败|未通过|未完成|是否|能否|[?？]|\b(?:would|could|may|might|not|if|example|plan|failed|will)\b/i;
const chatter=/^(?:我(?:已经|已)?|已经|已)?(?:完成|处理|修复|改好|做完|更新|搞定|测试通过)(?:了|本轮|任务|工作|这一步|修改|修复|问题|功能|代码|测试)*[。.！!]*$/;

// Extract short, affirmative reports only. Do not cut a qualification after
// a comma, interpret quotes or code, or keep the surrounding progress log.
export function appendReport(t,raw) {
  if (!raw || typeof raw!=='string' || raw.length>12000 || protectedText(raw)) return false;
  const prompt=t.trace.at(-1);
  const reports=prompt.reports || [];
  const before=reports.length;
  let fence=false;
  for (const line of raw.split('\n')) {
    if (/^\s*(?:\x60{3}|~~~)/.test(line)) { fence=!fence; continue; }
    if (fence || /^\s*(?:>|#{1,6} |:codex-|<|[“「"])/.test(line) || tableRow(line)) continue;
    for (const phrase of line.split(/(?<=[。！？!?；;])|(?<=\.)\s+/u)) {
      if (reports.length>=4) break;
      // A separate future action does not invalidate a completed one.
      // Keep any qualification ("，但还有…") attached to its claim.
      const text=caption(phrase.replace(/[，,]\s*(?=我(?:会|将)|接下来我|接着我|下一步我|现在开始).+$/u,''));
      if (text.length<5 || text.length>140 || uncertain.test(text) || chatter.test(text) ||
          !achieved.test(text) || protectedText(text) || text.includes('[路径]') && compact(text).length<8) continue;
      if (!reports.some(s=>compact(s)===compact(text))) reports.push(Buffer.from(text).toString());
    }
  }
  if (reports.length===before) return false;
  prompt.reports=reports;
  return true;
}

export function traceStamp(t) {
  if (!t.trace || t.trace.length===1 && !t.trace[0].reports) return;
  return fingerprint(t.trace.map(({offset,length,choice,reports})=>[offset,length,choice,reports]));
}

const intro=/^(?:(?:那(?=[\s，,]|请|再|帮我)|好[的]?(?=[\s，,])|请|再|也|麻烦|帮我|顺带|顺便|另外|还有|同时|接下来|此外|然后|单独|独立|另一个(?:独立)?(?:问题|需求|任务)|换个(?:话题|问题)|另起(?:一项|一个)?任务|新(?:问题|需求|任务))[\s，,：:。]*)+/;
const separate=/^(?:另外一个|另一个|换个|换一个|还有一个|再来一个|再问一个|新的?)(?:独立|无关)?(?:问题|任务|需求|话题)|^(?:另起|独立于|不相关|单独做|新开|unrelated\b|separate (?:task|question)|new (?:task|question))/i;
const additional=/^(?:另外|另加|此外|同时|还有|顺便|顺带|再帮我|接下来|除此之外|also\b|in addition\b)/i;
const operation=/^(?:(?:把|将|为|对).{1,18})?(?:优化|设计|开发|排查|解决|修复|检查|调研|分析|总结|编写|撰写|实现|新增|增加|搭建|整理|创建|制作|生成|导出|对比|解释|评估|更新|查询|绘制|重构|写|做|画|查一下|查下|看一下|看看|build\b|create\b|design\b|write\b|implement\b|fix\b|investigate\b|analyse\b|analyze\b|explain\b|summari[sz]e\b)/i;
const follow=/^(?:补充|再加|加上|(?:查一下|检查|排查|补充|增加|加上|新增|生成|编写|写|跑|补)(?:一下|一些|几条|两条|一个|一组|对应的|相关的|\d+条|[一二三四五六七八九两](?:个|条|组))?(?:空值|边界|回归|相关|冒烟|测试|用例|单元测试|异常|兼容|覆盖)|还要|也要|顺便把这个|(?:修复|优化|调整|修改|检查|完善|更新|实现|重构|补充|看看|写)(?:这|它|刚才|上面|该|对应|相关)|继续|按(?:照)?(?:刚才|前面|之前|上述|你|这个|原来)|上面|这(?:个|里|项|块|条|一步|部分|次|份|些)|那个|它|记得|注意|要求|限制|只|仅|别忘|保留|运行测试|跑(?:一下|通|一遍)?测试|验证一下|发布(?:吧|新版本)|提交(?:吧|并)|同步到|也看一下|确认|可以|没问题|好的|就按|照此|继续|是的|同意|选[择第\sA-Z\d]|请勿|不要|别|无需|不用|暂不|also (?:make sure|include|keep)|continue\b|please (?:keep|also include))/i;
const cancel=/(?:不需要.{0,10}了|撤回|撤销|取消(?!按钮|入口|图标|文案|操作栏)|放弃|停止|回滚|算了|先别做|不(?:用|要)再?做|不做了|不用了|(?:不|别|先别|不要)(?:再)?(?:发版|发布|部署|推送|提交|导出|上传|删除)|先不(?:做|发|改|动|推|上)|^别.{1,12}了|^.{1,14}不要了|\b(?:cancel|undo|revert|drop|stop|never mind)\b)/i;
const change=/(?:改(?:为|成|用|一下|一下子|回)|换(?:成|为|用|回)|替换|更正|纠正|调整为|修改为|说错|不对|弄错|重新|不要.{0,12}(?:改|要|用)|不要.{1,16}就|不要再进行|都不好看|理解错|只(?:用|改|更新|在|保留|要|允许)|\b(?:instead|rather than|change to|replace|actually)\b)/i;
const approve=/^(?:好[的啊]?|行|可以|是的?|没问题|同意|按你说的|确认|继续|就这样|OK|yes|go ahead)[吧了。！!，,\s]*$/i;
const intentWords=/优化|设计|开发|排查|解决|修复|检查|分析|总结|编写|撰写|实现|新增|增加|整理|创建|制作|生成|解释|更新|重构|帮我|一下|问题|进行|完成|目前|本次|现在|使用|修改|调整|需要|可以|这个|那个|已经|测试|通过|支持|功能|页面|按钮|文件|任务|处理|另外|同时|顺便|继续|改成|换成|改为|撤回|取消|保持|(?:^|\b)(?:and|the|also|with|for|new|build|create|design|write|implement|fix|please|make|this|that|from|change|update|only|add)(?=\b|$)/gi;
function terms(s) {
  const text=s.slice(0,480).toLowerCase().replace(intentWords,' ');
  return new Set([...(text.match(/[a-z][a-z0-9_-]{1,}|\d{2,}/g)||[]),
    ...Array.from(text.matchAll(/(?=([\p{Script=Han}]{2}))/gu),m=>m[1])]);
}
function common(a,b) {
  let score=0;
  for (const item of a) if (b.has(item)) score+=item.length>2 ? 2 : 1;
  return score;
}
function owner(groups,text) {
  const words=terms(text);
  let best,high=0;
  for (const group of groups) {
    const score=common(words,group.terms);
    if (score>high) {best=group;high=score;}
    else if (score && score===high) best=undefined;
  }
  return best;
}

export const promptText=(t,n=0)=>{
  const p=t.trace?.[n];
  return p ? p.preview ?? t.question.slice(p.offset,p.offset+p.length) : t.question.slice(0,t.firstPromptLength);
};
// Do not treat every newline or numbered checklist in a single paste as a
// new task. Only an explicit independent heading starts a second objective.
const otherGoal=/(?<=[。！？!?\n])\s*(?=(?:另一个(?:独立)?(?:问题|需求|任务)|独立任务|新问题|separate task)\s*[:：])/i;
function groupPrompts(t) {
  const groups=[];
  let current,seq=0;
  const prompts=t.trace.flatMap((p,i)=>{
    const text=promptText(t,i);
    const fragments=p.choice || /\x60{3}|~~~|^\s*>/m.test(text) ? [text] : text.split(otherGoal);
    return fragments.map((raw,j)=>({i,raw,p,j}));
  });
  for (const {i,raw,p,j} of prompts) {
    const slot=seq++;
    const text=caption(raw).slice(0,320);
    const main=text.replace(intro,'').replace(/^(?:please |also |and |could you |can you )+/i,'');
    const match=groups.length>1 && !p.choice ? owner(groups,main) : null;
    const words=terms(main);
    const shares=current && common(current.terms,words);
    const direct=operation.test(main) && words.size>0;
    const namedChange=additional.test(text) && /^(?:把|将)?[^，。？]{2,18}(?:改为|换成|改成|改一下|修一下|修了|改掉)/.test(main) &&
      !/这个|那[个项]|刚才|原先|上面|上一个|样式|大小|颜色|背景|位置|默认值/.test(main);
    const explicit=!!j || separate.test(text);
    const role=change.test(main) ? '修改' : cancel.test(main) ? '撤回' :
      p.choice || approve.test(text) ? '确认' : '补充';
    // A new subject needs its own deliverable. Contextual corrections, short
    // answers and confirmations never become speculative new tasks.
    const independent=!!current && !p.choice && (explicit ||
      (!match && !shares && !follow.test(main) &&
       (namedChange || role==='补充' && (direct ||
        additional.test(text) && main.length>=5 && /[?？]|如何|怎么|为什么|能否/.test(main)))));
    if (!current || independent) {
      current={slot,prompt:i,items:[],terms:words};
      groups.push(current);
    } else {
      const ordinal=main.match(/第\s*([一二三四五六七八九]|\d+)\s*(?:个问题|个任务|件事|个需求|项请求|个(?=先|撤|改|取))/)?.[1];
      const position=Number(ordinal) || (ordinal && '一二三四五六七八九'.indexOf(ordinal)+1);
      current=groups[position-1] || match || current;
    }
    current.items.push({i,role:current.items.length ? role : '原请求',text:raw,reports:[]});
    if (role==='修改' || role==='补充') for (const term of words) current.terms.add(term);
  }
  // An earlier task can finish after the user has already asked for
  // something else. Route a named result by its subject, not wall time.
  for (const [i,p] of t.trace.entries()) for (const report of p.reports || []) {
    const open=groups.filter(g=>g.prompt<=i);
    const target=open.length===1 ? open[0] : owner(open,report);
    target?.items.findLast(item=>item.i<=i)?.reports.push(report);
  }
  return groups;
}

// A shared final answer must not be copied to all sibling issues. Assign
// sentences only when they identify a single target. A scoped heading can
// identify its following paragraph. Unattributed verdicts never verify all.
function distribute(groups,answer) {
  const replies=new Map(groups.map(g=>[g,[]]));
  let heading,code=false;
  for (const line of answer.split('\n')) {
    if (/^\s*(?:\x60{3}|~~~)/.test(line)) { code=!code; continue; }
    if (code || /^\s*>/.test(line) || tableRow(line)) continue;
    if (/^\s*#{1,6}\s/.test(line)) { heading=owner(groups,line); continue; }
    for (const s of line.split(/(?<=[。！？；;])|(?<=\.)\s+/)) {
      const clauses=s.split(/[，,]\s*/).map(text=>({text,part:owner(groups,text)}));
      const named=new Set(clauses.map(c=>c.part).filter(Boolean));
      if (named.size>1) {
        // Opposite outcomes in one sentence cannot be used as each other's proof.
        for (const {part,text} of clauses) if (part) replies.get(part).push(text.trim());
      } else {
        const match=owner(groups,s) || heading;
        if (match && s.trim()) replies.get(match).push(s.trim());
      }
    }
  }
  return replies;
}

const contradicted=/撤回|撤掉|回滚|取消(?!按钮|入口|图标|文案|操作栏)|作废|推翻|不再使用|未采用|已放弃|撤销|已弃用|已恢复原|之前.{0,10}(?:说错|有误|不对)|\b(?:reverted|undone|cancelled|discarded)\b/i;
// Separate finished work from a subsequent job starting. Do this only on
// the projection: the original reports are also used to sign saved notes.
const inProgress=/(?:已(?:经)?|刚刚?|正在)(?:开始|排队|进入队列)|(?:任务|流程|流水线|构建|作业)(?:也)?已(?:经)?启动|(?:进行|排队|运行)中(?=[。，,!！]|$)|\b(?:queued|in progress|started running)\b/i;
const checkOnly=/(?:检查|测试|验证|用例|构建)(?:全部|均|都|已|已经)?通过[。.!！]?$|\b(?:tests?|checks?) passed[.!]?$/i;
function completedReport(text) {
  if (!inProgress.test(text)) return text;
  const done=text.split(/[，,]/).filter(s=>!inProgress.test(s));
  return done.some(s=>achieved.test(s) && !checkOnly.test(s.trim())) ? done.join('，').trim() : '';
}

// A branch/tag receipt is not an extra deliverable once the same push is
// confirmed. Keep the reference when explicitly requested, or when the
// final response does not account for it.
const pushed=/(?:已(?:经)?(?:成功)?|成功)(?:提交[、，,和并及\s]*)?推送|推送(?:成功|完成)|\bpushed\b/i;
function coveredPush(text,final,request) {
  if (!pushed.test(text) || !pushed.test(final) || /提交号|哈希|commit\s*(?:id|sha)|标签名/i.test(request)) return false;
  if (!/分支|标签|\b(?:branch|tag)\b|提交\s*[a-f0-9]{7,40}\b/i.test(text) ||
      /[，,；;]|并(?!推送)|同时|另外/.test(text)) return false;
  const versions=s=>Array.from(s.matchAll(/\bv?(\d+\.\d+\.\d+)\b/gi),m=>m[1]);
  const targets=versions(final);
  return !targets.length || versions(text).every(v=>targets.includes(v));
}

function distinctDelivery(text,final,request,beforeFollowUp) {
  if (compact(final).includes(compact(text)) || coveredPush(text,final,request)) return false;
  if (beforeFollowUp) return true;
  const delivered=/修复|修好|做好|做完|写好|实现|生成|导出|备份|发布|上线|提交|推送|创建|交付|部署|更新|迁移|删除|移除|安装|写入|新增|添加|同步|合并|恢复|改为|改成|回滚|撤销|解决|fixed|implemented|created|exported|deployed|published/i;
  const words=terms(text), answer=terms(final);
  if (!delivered.test(text) || !common(terms(request),words) ||
      /(?:\d+\s*项|自动化|隔离|全量|模拟|回归|临时|用例|示例|样例)/.test(text)) return false;
  const object=[...words].filter(w=>!/^(通过|验证)$/.test(w));
  if (object.length && object.every(w=>answer.has(w)) && delivered.test(text)===delivered.test(final)) return false;
  return true;
}
function traceFor(g,final,split) {
  const events=[];
  const latest=[];
  const seen=new Set();
  const revised=g.items.findLastIndex(x=>x.role==='修改' || x.role==='撤回');
  for (const [pos,item] of g.items.entries()) {
    const {role,i,text,reports}=item;
    if (pos || g.items.length>1 || g.slot || split) {
      const label=caption(text);
      if (label && !protectedText(label)) events.push({role:!pos && g.slot?'新增请求':role,text:preview(label),prompt:i});
    }
    for (const report of reports) {
      const fact=completedReport(report);
      if (!fact) continue;
      const normalized=compact(fact);
      if (seen.has(normalized) || !distinctDelivery(fact,final,text,split || pos<g.items.length-1)) continue;
      seen.add(normalized);
      const past=pos<revised || contradicted.test(final) || contradicted.test(fact);
      events.push({role:past?'此前汇报':'阶段成果',text:fact,prompt:i});
      if (!past && pos===g.items.length-1) latest.push(fact);
    }
  }
  return {events,latest};
}

const cache=new WeakMap();
// Split against the full input once, before the index discards the middle
// of a long answer. Retain detached, bounded previews in the in-memory cache.
export function indexSegments(t,windowText,limit) {
  const parts=computeSegments(t);
  for (const part of parts || []) {
    part.final=windowText(part.final,960);
    if (part.turn!==t) {
      part.turn.question=windowText(part.turn.question,limit);
      part.turn.answer=part.final || windowText(part.turn.answer,960);
    }
  }
  cache.set(t,parts);
}
export function segments(t) {
  // A compacted index never changes. Live turns are recomputed on each
  // refresh so corrections become visible without waiting for task_complete.
  if (!t.index) return computeSegments(t);
  if (!cache.has(t)) cache.set(t,computeSegments(t));
  return cache.get(t);
}
function computeSegments(t) {
  if (!t.trace || t.aborted || t.index?.sensitive ||
      (t.trace.length===1 && !t.trace[0].reports && !otherGoal.test(t.question)) ||
      protectedText(t.question) || protectedText(t.answer)) return;
  const groups=groupPrompts(t);
  const split=groups.length>1;
  const replies=split && distribute(groups,t.answer);
  return groups.map(g=>{
    const final=split ? replies.get(g).join('\n') : t.answer;
    const {events,latest}=traceFor(g,final,split);
    const question=g.items.map(item=>item.text).join('\n').replace(intro,'').trim() || g.items[0].text;
    const answer=final || (!t.pending && latest.join('\n')) || '';
    const turn=split ? {time:t.time,question,answer,pending:t.pending,aborted:t.aborted} : t;
    return {slot:g.slot,prompt:g.prompt,turn,events,final};
  });
}


// Keep both the legacy signature (for existing summaries) and a second
// binding for sibling-specific notes. A split depends on the actual message
// boundaries, even for identical concatenated question/answer text.
export const evidenceKey=t=>fingerprint([turnSignature(t),t.index?.stamp ?? traceStamp(t)]);
export const scopeSignature=(turns,rounds,slots)=>'v3-'+fingerprint(
  rounds.map(n=>[n,slots[n]??0,evidenceKey(turns[n-1])]));

export function reviewSegments(t) {
  return segments(t.index?.bytes<=256*1024 ? fullTurn(t) : t);
}
export function scopedTurn(t,slot) {
  if (slot===undefined) return t;
  const part=reviewSegments(t)?.find(g=>g.slot===slot);
  if (!part) throw Error('问题分组已变化，请刷新时间线。');
  // Reports are local evidence. Only the portion of the final answer
  // attributable to this question is eligible for a background request.
  return {...part.turn,answer:part.final};
}

// Resolve explicit references after a split against the concrete objects of
// that execution. A generic follow-up stays with the last active question.
export function addressedSlot(parts,question) {
  return owner(parts.map(p=>({slot:p.slot,terms:terms(p.turn.question)})),question)?.slot;
}

function differs(fact,view) {
  const label=compact(fact);
  const text=[view.action,view.outcome,view.remaining,view.evolution].filter(Boolean).join(' ');
  if (compact(text).includes(label)) return false;
  const words=terms(fact);
  return !words.size || common(words,terms(text))<words.size*0.8;
}

// Keep audit text separate from the final verdict, including after a later
// revision. The projection never writes excerpts back to the summary store.
export function addTrace(entry,parts) {
  const trace=[],retained=[];
  for (const [round,part] of parts) {
    if (!part) continue;
    const last=round===entry.end;
    const superseded=!last && (contradicted.test([entry.action,entry.outcome,entry.evolution].join(' ')) ||
      /改用|改为|替换|换成/.test(entry.action||''));
    const history=entry.history?.[round];
    // Live results describe the round as a whole. Keep one row at the
    // last completion, even if an acknowledgement came between reports.
    // The underlying prompt events retain their exact original order.
    const results=[];
    let position,promptOfLast;
    for (const event of part.events) {
      let {role,text,prompt}=event;
      if (role==='阶段成果') {
        if (history && (compact(history).includes(compact(text)) ||
            coveredPush(text,history+' '+part.final,part.turn.question))) continue;
        if (!superseded) {
          results.push(text);
          if (differs(text,entry)) retained.push(text);
          position=trace.length;
          promptOfLast=prompt;
          continue;
        }
        role='此前汇报';
      }
      // Superseded reports must stay before the correction they belong to.
      const previous=trace.at(-1);
      if (role==='此前汇报' && previous?.round===round &&
          previous.role===role && previous.prompt===prompt) {
        previous.text=joinFacts(previous.text,text);
        continue;
      }
      trace.push({round,role,text,prompt});
    }
    if (results.length) trace.splice(position,0,{round,role:'阶段成果',text:results.reduce(joinFacts,''),prompt:promptOfLast});
    if (entry.slots?.[round]!==undefined && !part.final) entry.localEvidenceOnly=true;
    if (!last || part.turn.pending || part.turn.aborted) continue;
    if (entry.state==='已答复' && !entry.automatic && !entry.curated &&
        !['咨询','排查','选型'].includes(entry.kind) && achieved.test(part.turn.answer) &&
        !uncertain.test(part.turn.answer)) entry.state='已处理';
    // An unanswered sibling must not borrow the status or evidence of its
    // neighbour. A request to undo something does not prove it was undone.
    if (!part.turn.answer.trim() && !entry.curated && !entry.automatic) {
      entry.state='待跟进';
      entry.remaining=part.events.some(e=>e.role==='撤回')?'尚未确认是否已撤回。':'没有找到这项请求对应的结果。';
    }
  }
  if (trace.length) entry.trace=trace;
  if (retained.length) entry.milestone=preview([...new Set(retained)].slice(0,2).reduce(joinFacts,''),170);
}
