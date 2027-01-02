// Shared text predicates only. No session, model, UI or filesystem dependencies.
// Privacy is context-sensitive: a turn, a displayed snippet and a code sample
// have different exclusion rules. Share detectors without broadening any gate.
export const unsafe = /(?:sk-[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|Bearer\s+\S{8,}|(?:密码|口令|api[_ -]?key|password|token)\s*[=:：]\s*\S+)/i;
// Never enqueue a request to manage the timeline itself. In particular, a
// batch request must not create a new gap each time it completes.
export const isBatchRequest = prompt => /^(?:请)?(?:用|使用)?对话时间线补齐本会话/.test(prompt.trim());
export const management = prompt => /^(?:请)?(?:用|使用)?对话时间线(?:仅整理第|补齐本会话|整理本次会话)|^(?:请)?(?:打开|刷新|整理|补齐)(?:本次|当前|这个)?(?:会话的?)?(?:对话)?时间线/.test(prompt.trim());
export const optedOut = prompt => /(?:请勿|不要|别|无需|不必|禁止)(?:把.{0,12})?(?:记录|记入|保存到时间线|生成摘要|写入时间线|总结本轮)|(?:本轮|这一轮|这轮)(?:请)?不记录|\b(?:do not|don't) (?:record|summarize|log)\b/i.test(prompt);
export const skipRecording = prompt => optedOut(prompt) || management(prompt);

const credential=/(?:secret|access[_-]?key|authorization|cookie|pwd|credential|密钥)\s*[:=]|(?:gh[pousr]_|github_pat_|AKIA)[\w-]{10,}/i;
export const protectedText=s=>unsafe.test(s) || skipRecording(s) || credential.test(s) || /-----BEGIN |data:image/i.test(s);
export const protectedCode=s=>unsafe.test(s) || credential.test(s) || /BEGIN .*KEY/i.test(s);
export const unsafeTurn=t=>t.index?.sensitive || unsafe.test(t.question) || unsafe.test(t.answer);

// Captions remove all file: URLs. Model excerpts also mask image data and
// avoid treating version-like strings as email addresses.
const path=/(?:[A-Za-z]:[\\/]|~?\/(?:Users|home|private|var|tmp|root|opt|etc|mnt|srv|usr|Volumes|workspaces)\/)[^\s)）]+/;
const captionPath=new RegExp(/(?:https?|file):\/\/[^\s)）]+/.source+'|'+path.source,'gi');
const excerptPath=new RegExp(/https?:\/\/[^\s)）]+|(?:file:\/\/)?/.source+path.source,'gi');
const email=/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi;
const excerptEmail=new RegExp(/(?<![\w.+-])/.source+email.source,'gi');
export const redactCaption=s=>s.replace(captionPath,'[路径]').replace(email,'[邮箱]');
export const redactExcerpt=s=>s.replace(/!\[[^\]\n]*\]\([^)\n]*\)|data:image\/[^\s]+/gi,'[图片]')
  .replace(excerptPath,'[链接或路径]').replace(excerptEmail,'[邮箱]').trim();

// The history excerpt can end inside a longer fence. Only the exact opener
// closes it. Other extractors deliberately accept either triple delimiter.
export const withoutHistoryCode=s=>s.replace(/(\x60{3,}|~{3,})[\s\S]*?(?:\1|$)/g,'\n');
export const fenceLine=/^\s*(?:\x60{3}|~{3})/;
const fenced=/(?:\x60{3}|~{3})([\s\S]*?)(?:\x60{3}|~{3}|$)/g;
export const replaceFences=(s,replacement)=>s.replace(fenced,replacement);
export const replaceClosedCode=(s,replacement)=>s.replace(/\x60{3}[\s\S]*?\x60{3}/g,replacement);
export const stripInline=s=>s.replace(/[*\x60]/g,'');
export const cellText=s=>stripInline(s).trim();
export const tableCells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(s=>s.trim());

// Ignore table syntax before sentence splitting, including rows from a
// bounded excerpt missing its leading pipe. Preserve inline shell pipelines.
export const tableRow=line=>line.includes('|') && line.replace(/\x60[^\x60\n]*\x60|\\\||\|\|/g,'').includes('|');
export const prose=text=>text.includes('|') ? text.split('\n').map(line=>{
  if (!tableRow(line)) return line;
  // A clipped transcript may run two lines together. Keep only complete
  // prose sentences preceding the first cell, never the dangling fragment.
  return line.slice(0,line.indexOf('|')).match(/^.*[。！？]/u)?.[0] || '';
}).join('\n').trim() : text;

// Keep the original multiline anchors and replace all alternatives in one pass.
// Verification can use a test-results table. Decision evidence must not join
// text across an omitted table, quote, code fence or log.
const logBlock=/\[代码或日志\][\s\S]*?(?:\[\/代码或日志\]|$)/;
const exclusions=lines=>new RegExp([fenced,logBlock,lines].map(r=>r.source).join('|'),'gm');
const forVerification=exclusions(/^\s*>.*$/);
const forDecision=exclusions(/^[ \t]*[>|].*$/);
export const verificationProse=s=>s.replace(forVerification,'');
export const decisionProse=s=>stripInline(s.replace(forDecision,'\n…\n'));

export const comparisonText=s=>s.toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
export const constraints=s=>s.matchAll(/[（(]((?:保持|保留|避免|防止|确保)[^()（）\n。]{4,36})[）)]/g);

// Polarity and certainty are independent. An actual rollback is a decision,
// even though it negates the earlier implementation.
const conditional=/^(?:如果|若|假如|假设|if\b)/i;
export const startsCondition=s=>conditional.test(s);
const hypothetical=s=>startsCondition(s) ||
  /^(?:例如|比如|计划|预计|准备|考虑|待确认|尚未|还没|接下来|将(?:会|把|改|用|采|在)|打算|尚需|拟|下一步)|(?:拟采用|将会|可以考虑|可能是)|[?？]|\b(?:if|could|would|should|might)\b/i.test(s);
export const suggestion = /^(?:建议|推荐|可以(?:尝试|先|考虑|改用|换|采用)|可先|不妨|你可以|应该|计划|下一步|我会|打算|recommend\b|try\b)|(?:建议|推荐)(?:使用|采用|改|将|先|换)|\b(?:you could|you should|plan to)\b/i;
export const proposed=s=>hypothetical(s) || suggestion.test(s);

const exampleOrAdvice=/假如|如果|假设|例如|比如|建议/;
export const speculativeRequest=s=>exampleOrAdvice.test(s) || /^[ \t]*>/m.test(s);
const tentative=s=>exampleOrAdvice.test(s) || /可能|应该|计划|[?？]/.test(s);
export const uncertainChange=s=>tentative(s) || /并未|没有撤/.test(s);
export const uncertainClaim=s=>tentative(s) || /举例|示例|打算|预计|准备|\b(?:would|could|example|might|if)\b/i.test(s);
export const uncertainDecision=s=>uncertainClaim(s) || /猜测|希望|拟采用|可以考虑|\bsuggest\b/i.test(s);

function denial(prefixes,actions) {
  return new RegExp('(?:没有|尚未|未能|并未|未|不再|'+prefixes.source+')'+
    '(?:采用|使用|改用|实施|启用|'+actions.source+')');
}
const deniedAction=denial(/没能|未曾|暂不|放弃|取消|撤销/,/执行|应用|修改|修复|部署|安装|合并|替换/);
const deniedChoice=denial(/不曾|不会|不/,/选择|改为|撤销|回滚|移除|放弃|撤掉/);
export const negatedDecision=s=>deniedChoice.test(s) || /(?:did not|not yet|never)\b/i.test(s);
export const conjecture=s=>proposed(s) || deniedAction.test(s) ||
  /(?:已被|已经|已)?(?:撤回|弃用)|\b(?:reverted|not implemented|did not|not adopted)\b/i.test(s);
