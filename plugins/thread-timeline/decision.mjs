// Extract only an explicit choice and its purpose in the same sentence.
// A later improvement alone is not evidence for the earlier choice.
const uncertain=/假如|如果|假设|举例|例如|比如|没有使用|未启用|未使用|尚未|未采用|未选择|没有采用|不采用|不再|放弃|撤掉|撤销|回滚|建议|打算|计划|可能|猜测|预计|应该|希望|拟采用|准备|可以考虑|[?？]|\b(?:would|could|suggest|example|might)\b/i;
const adopted=/(?:采用|选用|选择|决定用|改用|改为|换成|切换到|引入|启用|使用|保留|新增|增加|添加|设置|已将|已把|改成|替换为|\b(?:chose|adopted|switched to|implemented)\b)/i;
const normalized=s=>s.toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
function linked(a,b) {
  const tokens=s=>s.replace(adopted,' ').toLowerCase().replace(/(?:最终|已经|实现|问题|方案|\b(?:the|and|with|for|this|from)\b)/g,' ')
    .match(/[\p{Script=Han}]{2,}|[a-z0-9_]{3,}/gu) || [];
  const targets=tokens(b);
  return tokens(a).some(key=>targets.some(other=>{
    if (/^[a-z0-9_]/.test(key)) return key===other;
    const n=Math.min(3,key.length,other.length);
    for (let i=0;i+n<=key.length;i++) if (other.includes(key.slice(i,i+n))) return true;
    return false;
  }));
}
export function choiceParts(text) {
  if (!text || text.length>230 || uncertain.test(text) || !adopted.test(text)) return;
  const first=text.match(/^(?:为了|为避免|为防止|为确保|为保证)([^，,。]{3,80})[，,]\s*(.+)$/u);
  const tail=text.match(/^(.+?)[，,]\s*(?:是)?(?:为了|因为|以便|目的是|从而|这样可以|so that |in order to )(.{3,100})$/i);
  if (!first && !tail) return;
  const method=first?first[2]:tail[1];
  const reason=first?text.slice(0,text.search(/[，,]/)).replace(/^为了|^为/,''):tail[2];
  if (!adopted.test(method) || !reason || /(?:。|！|\n).{2}/.test(reason) || /测试通过|已发布|已部署/.test(reason)) return;
  return {method:method.trim().replace(/[，,]$/,''),reason:reason.trim().replace(/[。.]$/,'')};
}

// The worker returns a short verbatim reason, never a free-form inference.
// Validate against a single actual decision; ignore an isolated example.
export function supportedReason(action,reason,answer,question='') {
  if (!action || typeof reason!=='string' || reason.length>110 || uncertain.test(reason)) return false;
  const text=normalized(reason);
  if (text.length<3 || normalized(action).includes(text)) return false;
  const sentences=answer.replace(/`{3}[\s\S]*?(?:`{3}|$)|^[ \t]*[>|].*$/gm,'').split(/[。！？\n]/u);
  const confirmed=sentences.some((s,i)=>{
    s=s.replace(/^已(?:撤掉|撤销|放弃|回滚)[^，,]{2,30}[，,](?=改用|采用|改为)/,'');
    if (!normalized(s).includes(text) || uncertain.test(s)) return false;
    const label=s.match(/^\s*(?:选择理由|采用理由|选择原因|这样做是为了|原因在于)[：:]?\s*/);
    const part=choiceParts(s);
    const method=label ? sentences[i-1] : part?.method;
    return !!method && adopted.test(method) && !uncertain.test(method) && linked(method,action) &&
      normalized(label ? s.slice(label[0].length) : part.reason)===text;
  });
  if (confirmed || !question || /[>\x60]|[?？]/.test(question)) return confirmed;
  // A requested purpose becomes relevant only when this same method was
  // actually adopted. The directive alone does not establish that.
  const request=choiceParts(question);
  return !!request && normalized(request.reason)===text && linked(request.method,action) &&
    sentences.some(s=>adopted.test(s) && !uncertain.test(s) && linked(request.method,s) && linked(s,action));
}
