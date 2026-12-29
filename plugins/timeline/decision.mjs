// A completed withdrawal is evidence of change, never evidence that the
// withdrawn method is still in use. Keep uncertainty separate from polarity.
const uncertain=/假如|如果|假设|举例|例如|比如|示例|建议|打算|计划|可能|猜测|预计|应该|希望|拟采用|准备|可以考虑|[?？]|\b(?:would|could|suggest|example|might|if)\b/i;
const negated=/(?:没有|尚未|未能|并未|未|不曾|不会|不再|不)(?:采用|选择|使用|改用|改为|实施|启用|撤销|回滚|移除|放弃|撤掉)|(?:did not|not yet|never)\b/i;
const retired=/撤掉|撤销|回滚|弃用|撤回|放弃|移除|删除|停用|不再(?:用|使用|承担|保留)|未采纳|不采用|未选|没选|discarded|reverted|removed/i;
const adopted=/(?:采用|选用|选择|决定用|改用|改为|换成|切换到|引入|启用|使用|保留|新增|增加|添加|设置|已将|已把|改成|替换为|统一|分离|限制|移除|撤掉|关闭|合并|拆分|回滚|复用|停用|调整|恢复|\b(?:chose|adopted|switched to|implemented)\b)/i;
const committed=s=>!!s && !uncertain.test(s) && !negated.test(s) && (adopted.test(s) || /(?:串行|并行)执行/.test(s)) && !/^(?:之前|原来|曾经|原先|原本|此前|最初)/.test(s);
const normalized=s=>s.toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
function linked(a,b) {
  // Normalise the modifier only when comparing a restoration, not e.g.
  // "原文" and "文" in an unrelated change.
  const restoring=/恢复|还原/.test(a) || /恢复|还原/.test(b);
  const tokens=s=>(restoring?s.replace(/原(?:有的?|来的?)?(?=\p{Script=Han}{2})/gu,''):s).replace(adopted,(m,i)=>m==='调整' && i>1 ? m : ' ').toLowerCase().replace(/(?:最终|已经|实现|问题|方案|\b(?:the|and|with|for|this|from)\b)/g,' ')
    .match(/[\p{Script=Han}]{2,}|[a-z0-9_]{3,}/gu) || [];
  const targets=tokens(b);
  return tokens(a).some(key=>targets.some(other=>{
    if (/^[a-z0-9_]/.test(key)) return key===other;
    const n=Math.min(3,key.length,other.length);
    for (let i=0;i+n<=key.length;i++) if (other.includes(key.slice(i,i+n))) return true;
    return false;
  }));
}

function mechanism(s) {
  const latest=s.split(/[，,]\s*(?=(?:已|最终)?(?:改用|改为|采用|换成|切换到|保留))/).at(-1);
  return committed(latest) ? latest.trim() : '';
}
function sameMethod(method,action) {
  // A matching object alone does not make "removed the cache" evidence for
  // "using the cache". A replacement must match the new method, too.
  if (retired.test(method) && !retired.test(action)) return false;
  const current=action.split(/[，,]\s*(?=(?:已|最终)?(?:改用|改为|采用|换成|切换到))/).at(-1);
  const concurrency=method.match(/(串行|并行)(?:执行|运行|处理|调度)/)?.[1];
  if (concurrency && !/未|不再|不会/.test(current) && current.includes(concurrency)) return true;
  return linked(method,current);
}
export function choiceParts(text) {
  if (!text || text.length>230 || uncertain.test(text)) return;
  const first=text.match(/^(?:为了|为避免|为防止|为确保|为保证|因为|由于)([^，,。]{3,80})[，,]\s*(.+)$/u);
  if (first && retired.test(first[2]) && /[，,](?:改用|改为|采用)/.test(first[2])) return;
  const tail=text.match(/^(.+?)[，,]\s*(?:是)?(?:为了|因为|以便|目的是|从而|这样可以|so that |in order to |(?=避免|防止|确保))(.{3,100})$/i);
  if (!first && !tail) return;
  const method=mechanism(first?first[2]:tail[1]);
  const reason=first?text.slice(0,text.search(/[，,]/)).replace(/^为了|^为|^因为|^由于/,''):tail[2];
  if (!method || !reason || /(?:。|！|\n).{2}/.test(reason) || /测试通过|已发布|已部署|无法避免|不能避免/.test(reason)) return;
  return {method,reason:reason.trim().replace(/[。.]$/,'')};
}

const polarity=s=>[...s.matchAll(/无法|不能|没有|尚未|不再|未|不|降低|减少|增加|提高|避免|防止|禁止|允许|\d+(?:\.\d+)?/g)].map(m=>m[0]).join('|');
function grounded(reason,source) {
  if (!source || uncertain.test(source)) return false;
  const simplify=s=>normalized(s).replace(/(?:从而|可以|能够|这样|更好地|为了|以便|因为|确保了|确实|插件|的|了)/g,'');
  const a=simplify(reason),b=simplify(source);
  if (a.length<3 || polarity(reason)!==polarity(source)) return false;
  if (b.includes(a)) return true;
  const pairs=[...a.matchAll(/(?=(..))/gu)].map(m=>m[1]);
  return a.length>=7 && pairs.filter(p=>b.includes(p)).length>=pairs.length*.88 &&
    pairs.filter(p=>!b.includes(p)).length<=2 && [...a].every(c=>b.includes(c)) && linked(reason,source);
}
const evidenceLines=text=>(text||'').replace(/(?:\x60{3}|~{3})[\s\S]*?(?:\x60{3}|~{3}|$)|\[代码或日志\][\s\S]*?(?:\[\/代码或日志\]|$)|^[ \t]*[>|].*$/gm,'\n…\n')
  .replace(/[*\x60]/g,'').split(/[。！!；\n]|(?<=[?？])(?![」”’）)\]])/u).map(s=>s.trim().replace(/^[-+]\s*/,'' )).filter(Boolean);
const reasonLabel=/^(?:选择理由|采用理由|选择原因|这样做是为了|这样做是因为|目的(?:是|在于)|原因(?:在于|是)?|因为|为了|这样可以|以便|这样能|so that |because )[\s：:]*/i;
// Only materialize a change the answer actually states. A switch does
// not in itself prove the reason, or that a previous proposal was deployed.
export function explicitChange(action,answer,question='') {
  if (!action || !answer) return '';
  for (const line of evidenceLines(answer)) {
    const s=line.replace(/[「“][？?][」”]/g,'问号');
    if (uncertain.test(s) || negated.test(s) || /^(?:待办|需要|预计|尝试|可|暂未|应|将|可选|下一步)|已取消(?:了)?(?:移除|删除|停用)|(?:不(?:会|必)|无需|不能|无法|未|无须|需要)(?:再)?(?:删除|移除|取消|停用|恢复)/.test(s) ||
        /(?:之前|此前|曾经|原来|没有|不能|请|是否|待|^无需|尚未|需先|并非|不要|未曾|不能再|并未|^若|^当)/.test(s) ||
        /[<>@/\\]|[a-z]+:|\d{7}/i.test(s)) continue;
    const change=s.match(/(?:^|[，,：:])\s*(?:现已|已经|已)?((?:移除|撤掉|取消|停用|删除|恢复)(?:了)?[^，,：:]{2,36})(?=[，,]|$)/)?.[1];
    if (change && !/失败|未成功|无法|异常|报错|步骤|方法|风险|时$|后$|前$/.test(change)) {
      const verb=change.slice(0,2);
      const object=change.slice(2).replace(/^(?:了|原有的?|原来的?)/,'');
      // A scoped, completed change can be absent from the condensed action.
      // Require that the same sentence names its enclosing feature.
      if (verb==='移除' && /^移除原(?:有|来的?)/.test(change) && linked(s,action) && /[，,：:]/.test(s)) return '已'+change+'。';
      if (!(verb==='恢复' ? /恢复/.test(action) && /改为|改用|改成|换成|恢复|还原/.test(question) :
            /移除|去掉|删除|撤掉|停用|取消|弃用/.test(action+' '+question)) ||
          !(linked(object,action) || linked(object,question))) continue;
      return '已'+change+'。';
    }
    const stopped=s.match(/^([^，,：:]{0,20}不再(?:向|使用|通过|采用|依赖|在|由|将|把)[^，,：:]{2,38})(?:[，,]|$)/)?.[1];
    if (stopped && !/失败|错误|风险|异常/.test(stopped) && linked(stopped,action)) return stopped+'。';
  }
  return '';
}

const words=new Intl.Segmenter('zh-CN',{granularity:'word'});
function* reasons(answer,question) {
  const lines=evidenceLines(answer);
  for (const [i,s] of lines.entries()) {
    if (s.length>240 || uncertain.test(s) || /(?:例如|举例|示例|比如)[：:]$/.test(lines[i-1]||'')) continue;
    const part=choiceParts(s);
    if (part) yield part;
    const method=mechanism(s);
    if (!method) continue;
    const next=lines[i+1]||'';
    if (!uncertain.test(next) && reasonLabel.test(next) && !/测试通过|已发布|已部署/.test(next))
      yield {method,reason:next.replace(reasonLabel,'')};
    const prev=lines[i-1]||'';
    // A preceding obstacle must name the specific thing being changed.
    if (/改用|换成|改为|替换/.test(method) && linked(prev,method) && !uncertain.test(prev) &&
        /阻塞|失败|过慢|超时|无法|丢失/.test(prev)) yield {method,reason:prev};
    if (retired.test(method) && !/改用|改为/.test(method)) {
      // A short retrospective can explain the old intent before the actual
      // reason for withdrawal. Never assign the original intent to the fix.
      const after=/^(?:原来|此前|之前|原先)/.test(next) && linked(method,next) ? lines[i+2]||'' : next;
      if (/^(?:但|然而|因为|原因是)/.test(after) && !uncertain.test(after) &&
          /负担|违背|不符合|太慢|无法|成本过高|导致|丢失/.test(after))
        yield {method,reason:after.replace(/^(?:但对于.{1,12}，|但|然而|因为|原因是)/,'')};
    }
    if (/^(?:因此|所以|为此|于是)/.test(s) && prev.length>=4 && !uncertain.test(prev) &&
        /无法|过高|延迟|太慢|失败|影响|耗时|丢失|阻塞|负担|限制|重复/.test(prev))
      yield {method,reason:prev};
  }
  // A parenthesized design constraint may be in the omitted middle of a
  // long request. Require both the object and the actual change in the reply.
  for (const [,reason] of question.matchAll(/[（(]((?:保持|保留|避免|防止|确保)[^()（）\n。]{4,36})[）)]/g)) {
    if (uncertain.test(reason) || /例如|比如|假设|建议|假如|如果|^[ \t]*>/m.test(question)) continue;
    const target=reason.slice(2);
    const scope=[...words.segment(target)].filter(w=>w.isWordLike && w.segment.length>=2).map(w=>w.segment);
    const method=lines.find(s=>committed(s) && !retired.test(s) && (linked(s,target) ||
      /^(?:已|已将|已把)?(?:保留|恢复)/.test(s) && /^(?:保持|保留)/.test(reason) &&
      scope.some(word=>s.includes(word) && question.split('（'+reason)[0].includes(word))));
    if (method) yield {method,reason};
  }
  const request=choiceParts(question);
  if (request && !/[>\x60?？]/.test(question) && lines.some(s=>{
    const method=mechanism(s);
    return method && linked(request.method,method) && !retired.test(method) && !choiceParts(s);
  })) yield request;
}

export function supportedReason(action,reason,answer,question='') {
  if (!action || typeof reason!=='string' || reason.length>110 || uncertain.test(reason) ||
      normalized(action).includes(normalized(reason))) return false;
  for (const fact of reasons(answer,question))
    if (sameMethod(fact.method,action) && grounded(reason,fact.reason)) return true;
  return false;
}

// Existing notes have no evidence field. Recover only a bounded original
// reason attached to the same method, never an inference from later results.
export function recoveredReason(action,answer,question='') {
  if (!action) return '';
  for (const {method,reason} of reasons(answer,question)) {
    if (reason.length<=64 && reason.length>=4 && sameMethod(method,action) &&
        !normalized(action).includes(normalized(reason)) && !/[\x60<>@/\\]|[a-z]+:|\d{7}/i.test(reason)) return reason;
  }
  return '';
}

// A before/now comparison can support a change without supporting a full
// rollback. Keep only the old obstacle and the confirmed present method.
export function comparedChange(answer,action,quote='') {
  if (!action || !/(?:此前|之前|原来|过去)/.test(answer)) return '';
  const lines=evidenceLines(answer);
  for (let i=1;i<lines.length;i++) {
    const old=lines[i-1],now=lines[i];
    if (!/^(?:此前|之前|原来|过去)/.test(old) || !/^(?:现在|目前|现已)/.test(now) ||
        old.length>55 || uncertain.test(old) || !committed(now) || retired.test(now)) continue;
    if (quote && !normalized(old).includes(normalized(quote))) continue;
    const method=now.split(/[，,]/)[0];
    if (method.length>40 || !linked(method,action) || /[<>@/\\]|[a-z]+:|\d{7}/i.test(old+method)) continue;
    if (/(?:因此|导致|但|造成).{0,16}(?:慢|高|重试|丢失|失败|超时|不一致|延迟|受阻)/.test(old))
      return old+'。'+method+'。';
  }
  return '';
}

function changeAnchor(answer,text) {
  if (!text || uncertain.test(text)) return false;
  const dropped=retired.test(text);
  return evidenceLines(answer).some((s,i,lines)=>{
    if (uncertain.test(s) || /(?:例如|举例|示例|比如)[：:]$/.test(lines[i-1]||'') ||
        /(?:没有|未曾|并未|尚未|未能|不会|不曾|未)(?:撤|回滚|放弃|移除|改|删除|停用)/.test(s)) return false;
    if (/(?:撤掉|撤回|撤销|回滚|移除)/.test(text) && /未选|不采用|未采纳|没选/.test(s)) return false;
    if (!retired.test(s) && !/改(?:用|为)|换(?:成|用)|替换|取代|instead|switched/i.test(s)) return false;
    if (dropped && !retired.test(s)) return false;
    const clean=x=>x.replace(/(?:已|不再)?(?:撤掉|撤销|回滚|弃用|撤回|放弃|移除|改用|改为|替换|未采纳|不采用|未选|没选|方案|功能|使用|选择)/g,' ');
    const object=v=>v.split(/[，,]\s*(?=(?:已)?(?:改用|改为|换成|采用|保留))/)[0];
    const actual=clean(dropped ? object(s) : s),summary=clean(text.replace(/人工/g,'手动'));
    return linked(actual,summary) || linked(summary.split(/会|导致|因/)[0],actual);
  });
}

// Only describe evidenced substitutions. An unrelated change in the same
// answer, or a plausible consequence of a switch, isn't proof of a trade-off.
export function confirmedChange(answer,question,quote,text,action) {
  if (!text || !quote || uncertain.test(quote) || uncertain.test(text) || quote.length>90 || normalized(quote).length<4) return '';
  if (!changeAnchor(answer,text)) return comparedChange(answer,action,quote);
  const sources=[answer,question].flatMap(evidenceLines).filter(s=>!uncertain.test(s));
  const proof=sources.find(s=>normalized(s).includes(normalized(quote)));
  if (!proof || !/因为|由于|导致|无法|不能|不到|不支持|不满足|不及时|太慢|慢很多|过高|过大|延迟|丢失|失效|影响|限制|失败|阻塞|排队|负担|违背|为了|避免|because|due to|caused|failed/i.test(quote)) return '';
  const problem=s=>s.replace(/搜不到|检索不到|延迟.{0,6}检索/g,'检索延迟');
  const reason=problem(text).split(/[，,。]/).find(x=>!retired.test(x) && !/改用|改为|换成/.test(x) &&
    /原因|导致|排队|阻塞|负担|延迟|超时|要求|无法|提高|降低|过大|增加/.test(x)) || problem(text);
  if (!linked(problem(quote),reason)) return '';
  const risks=/耗电|昂贵|收费|超时|不兼容|丢失|泄漏|泄露|崩溃|阻塞|排队|重复|违规/g;
  if ([...text.matchAll(risks)].some(([word])=>!quote.includes(word))) return '';
  if ([...text.matchAll(/\d+(?:\.\d+)?|[a-z][a-z0-9_-]{2,}/gi)].some(([t])=>!sources.some(s=>s.includes(t)))) return '';
  // A withdrawal can be real even when its proposed replacement isn't.
  const [past,replacement]=text.split(/[，,。]\s*(?=(?:改由|改用|改为|换成|切换到))/);
  if (replacement && retired.test(past) && !evidenceLines(answer).some(s=>{
    const method=mechanism(s);
    return method && !retired.test(method) && linked(method,replacement);
  })) return past+'。';
  return text;
}
