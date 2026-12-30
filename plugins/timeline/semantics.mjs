import { topicHint } from './overview.mjs';

export const joinFacts = (a,b) => a && b && a !== b ? a +
  (/[。！？；，：]$/.test(a) ? '' : /[.!?;]$/.test(a) ? ' ' : '。') + b : a || b || '';

// The live model, manual refinement and the offline summarizer share these
// meanings. Keep the original action/outcome wire keys for installed clients.
export const kinds = ['修复','开发','排查','选型','咨询','其他'];
export const methodGuide = '标题写清问题或目标。action 写最终采用的机制与关键步骤，交代针对哪个障碍、如何解决。自检：去掉完成、发版和测试信息，读者还能复述方法吗？“已修复重复提交并发版”只能说明进展，不能推出“用请求 ID 去重”。只有确实这样做了，才写“按请求 ID 去重，重复请求直接返回原结果”。缺乏依据时留空。';
export const semanticFields = {
  topic:{type:'string',maxLength:20,description:'可选。概括可复用的上位目标，允许不同于标题的措辞。不同问题服务于同一目标时统一用词。'},
  kind:{type:'string',enum:kinds,description:'按本轮实际工作选择。汇总历史变更或解释概念用咨询，评估效果与局限用排查。'},
  cause:{type:'string',maxLength:120,description:'可选。仅写已经证实的直接原因，不猜测或复述现象。'},
  rationale:{type:'string',maxLength:110,description:'仅写已采用方案的明确选择依据，摘取回答中说明取舍的短语。没有明确理由时留空，不从验证结果推测。'},
  evolution:{type:'string',maxLength:150,description:'仅在对话明确说明取舍时，简述放弃的方案及理由，区分评估后未采纳和实施后撤回。不要把建议写成尝试，也不要从先后顺序猜测原因。'},
  action:{type:'string',maxLength:180,description:methodGuide+'明确的采用依据放在 rationale。排查写如何得到证据，选型写选择和依据。未采纳、已撤回、已证伪的尝试不进入方案。纯咨询、仅建议时传空字符串。'},
  outcome:{type:'string',maxLength:180,description:'逐项回答提问。定量问题提取实测总数、单位和统计范围，区分估算与实测。判断问题给出有依据的明确回答。保留验证范围，包括局部通过。仅建议时注明未实施。'},
  remaining:{type:'string',maxLength:140,description:'只写妨碍当前目标完成的具体缺陷或仍未验证的必要验收项。'},
  caveat:{type:'string',maxLength:140,description:'非阻塞的使用条件、平台限制或验证范围。'}
};
export const stateGuide = '已验证须有明确验证结果。只有目标未完成、必要验收缺失或缺陷未解决且写明 remaining 时才用待跟进。刷新说明、平台边界和后续建议不算阻塞。单纯解释用已答复，未实施的提议用仅建议。';

export const unsafe = /(?:sk-[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|Bearer\s+\S{8,}|(?:密码|口令|api[_ -]?key|password|token)\s*[=:：]\s*\S+)/i;
export function readSemantics(input) {
  const fields = {};
  for (const [key,spec] of Object.entries(semanticFields)) {
    const value = key==='topic' ? topicHint(input.question || '',input.topic) : input[key];
    if (value === undefined && !['action','outcome'].includes(key)) continue;
    if (typeof value !== 'string' || (spec.enum ? !spec.enum.includes(value) : value.length > spec.maxLength))
      throw new Error('请检查摘要的类型或字段长度。');
    if (value.trim() || key === 'action' || key === 'outcome') fields[key] = value.trim();
  }
  if (unsafe.test([input.question,...Object.values(fields)].join(' ')))
    throw new Error('摘要可能包含敏感信息，已跳过。');
  if (!fields.action && !fields.outcome && !fields.remaining)
    throw new Error('请写明采用的方法、结论或未决事项。');
  if (fields.action && (input.state === '仅建议' || fields.kind === '咨询'))
    throw new Error('仅建议或纯咨询不填写已采用的方案。');
  if (input.state === '已验证' && !fields.outcome)
    throw new Error('已验证需要具体的验证结果。');
  if (input.state==='仅建议' || fields.kind==='咨询' || /可能|推测|猜测|疑似|或许|原因不明|尚不明确/.test(fields.evolution)) delete fields.evolution;
  if (!fields.action || input.state==='仅建议' || fields.kind==='咨询' ||
      /可能|推测|猜测|疑似|尚未|未确定|不明确/.test(fields.rationale) ||
      fields.rationale && fields.action.includes(fields.rationale)) delete fields.rationale;
  if (fields.cause && /(?:可能|推测|猜测|怀疑|疑似|待查|未知|未确认|尚不明确|待验证)/.test(fields.cause))
    delete fields.cause;
  return fields;
}

export const suggestion = /^(?:建议|推荐|可以(?:尝试|先|考虑|改用|换|采用)|可先|不妨|你可以|应该|计划|下一步|我会|打算|recommend\b|try\b)|(?:建议|推荐)(?:使用|采用|改|将|先|换)|\b(?:you could|you should|plan to)\b/i;
const hypothetical = /^(?:如果|若|假如|例如|比如|假设|计划|预计|准备|考虑|待确认|尚未|还没|接下来|将(?:会|把|改|用|采|在)|打算|尚需|拟|下一步)|(?:拟采用|将会|可以考虑|可能是)|[?？]|\b(?:if|could|would|should|might)\b/i;
const negative = /(?:并未|没有|没能|未能|未曾|尚未|不再|暂不|放弃|取消|撤销|未)(?:采用|执行|实施|应用|改用|修改|使用|启用|修复|部署|安装|合并|替换)|(?:已被|已经|已)?(?:撤回|弃用)|\b(?:reverted|not implemented|did not|not adopted)\b/i;
export const failed = /未解决|未修复|未通过|未生效|没(?:能)?解决|仍然?(?:会?卡住|有|失败|无法|报错|异常|不行|存在|乱码|错位|崩溃|跳回|闪退|超时|丢失|无效|卡顿)|依旧|无效|(?:测试|验证|复测|检查|回归|用例|构建)失败|(?:没有|并未|未)(?:测试|检查|验证|复测|回归)?通过|\b(?:failed|failing|did not work|does not work)\b/i;
export const openIssue = /未验证|未测试|未覆盖|未完成|未实施|未执行|未采用|未部署|待确认|待验证|待测试|仍然?需|尚未|还没有|无法确认|没能|未能|还需|未做(?:实测|验证)|没有(?:验证|测试|部署|执行)|(?:部署|上线|安装|发布)失败|已(?:撤销|撤回|放弃|弃用|回滚了)|\b(?:not (?:tested|fixed|verified|implemented)|blocked|untested|pending verification)\b/i;
const passage = /(?:验证|复测|测试|检查|回归|构建|用例|桌面端|移动端|并发请求)(?:已|全部|均|都|已全部|均已|均已全部)?通过|(?:\d+\s*项?)(?:全数|全部|均)?通过|(?:测试|用例|复测|检查).{0,8}(?:全部|均已|均)通过|(?:已|，|,|^)通过\s*\d+\s*(?:项|个|组).{0,10}(?:测试|检查|用例)|未发现异常|未再复现|(?:复测|回归).{0,8}未再(?:卡住|报错|闪退|超时|崩溃)|\b(?:tests? pass(?:ed)?|verified|checks? pass(?:ed)?)\b/i;
export const passed = s => passage.test(s) && !failed.test(s) && !hypothetical.test(s) && !suggestion.test(s) && !/(?:未|没有|尚未|不|not )verified|(?:未|没能|没有|尚未)通过|(?:预计|有望|若|如果).*通过/i.test(s);
export const unresolved = s => failed.test(s) || openIssue.test(s);

// A boundary is relative to the user's goal. Keep limitations visible without
// turning setup instructions or future work into outstanding defects.
const ship=/发布|(?<!开)发(?:正式|测试|新)?版|发行|上线|部署|上架|(?<!#)\brelease\b(?!\s*\()/i;
const verifyGoal=/实测|复测|真机|验收|验证|测试|核实|核对/;
const defect=/未解决|未修复|未修好|待修复|待解决|仍(?:然)?(?:无法|不能|失败|报错|崩溃|会卡|有缺陷|未恢复|不行|会丢|会闪退)|被阻塞|未达标|待排查|未通过|尚未完成|尚未实施|目标未|待评审|等待评审|changes requested|blocked|still fails/i;
const evidencePass=/实测.{0,25}(?:正常|成功|准确|可行)|复测.{0,15}正常|(?:校验|验证|跳转|定位|回归).{0,16}(?:成功|通过)|恢复正常|符合预期|verified successfully/i;
const segments=s=>(s||'').split(/(?<=[。！？；;])|\n/u).map(x=>x.trim()).filter(Boolean);
export function verifiedEvidence(text) {
  const narrative=text.replace(/(?:\x60{3}|~{3})[\s\S]*?(?:\x60{3}|~{3}|$)|\[代码或日志\][\s\S]*?(?:\[\/代码或日志\]|$)|^\s*>.*$/gm,'');
  // Recognize an explicit pass total only in a named test-results table.
  if (!failed.test(narrative) && /(?:验证|测试|回归)结果/.test(narrative) &&
      /^\|\s*[^|\n]{0,20}(?:测试|用例|回归)\s*\|\s*([1-9]\d*)\s*\/\s*\1\s*\|\s*$/m.test(narrative) &&
      !/假设|示例|举例|例如|尚未测试|未验证|预计通过/.test(narrative)) return true;
  return segments(narrative).some(s=>!/假设|示例|举例|比如|例如|未通过|未能|不符合|未恢复|未验证/.test(s) &&
    (passed(s) || (evidencePass.test(s) && !conjecture(s) && !/没有|尚未|失败/.test(s))));
}
// Scope delivery intent to this request. A deferred release and a local
// development build are not promises to ship. A separate positive request wins.
function requestsDelivery(goal) {
  return goal.replace(/\x60[^\x60]*\x60/g,'').split(/[，,。；;！\n]/u).some(part=>{
    if (!ship.test(part)) return false;
    if (/^(?:等|以后|后续|下次|稍后|将来|回头|之后).*(?:再|一起)|等.{1,20}(?:再|一起)(?:发|上|部署)/.test(part.trim())) return false;
    const positive=part.replace(/(?:暂不|暂时不|不必|无需|不要|尚未|先不|不要求|不用|未要求|不需要|不)(?:再|进行|正式|立即|先|急着|对外|公开|单独|这次|现在|直接|去|\s)*(?:发布|上线|发(?:正式|测试|新)?版|部署|上架)/g,'');
    return ship.test(positive);
  });
}
function blocking(text,goal,explicit) {
  const s=text.replace(/\s/g,'');
  if (!s || /^(?:无|无未决项|暂无|没有|不适用|无须跟进)[。.]?$/.test(s)) return false;
  if (/^(?:尚未|还没|未)开始(?:修复|实施|处理|开发)|^(?:没有|无一项|没有任何)(?:测试|用例|检查)(?:能|已)?通过/.test(s)) return true;
  if (/未发现(?:异常|问题)|尚无异常|无需重启/.test(s) && !defect.test(s)) return false;
  if (/^(?:已经?|现已)?(?:修复|解决|排除|消除)了?/.test(s) &&
      !/仍|尚未|未完成|不能|无法|未通过|未解决|未修复/.test(s)) return false;
  if (defect.test(s) || /(?:构建|测试|回归|检查|验证|验收|部署|发布|运行)失败|缺陷仍在|核心.{0,12}未完成|(?:评审|审查|review|发现).{0,24}(?:失败|缺陷|报错|误拦截)|仍.{0,4}(?:卡住|闪退|超时|报错)|未能完成/i.test(s))
    return !/^(?:之前|此前|原先|曾经)|(?:随后|现已|已重新|重试后).{0,15}(?:通过|成功|修复)/.test(s);
  const requestedShip=requestsDelivery(goal);
  if (ship.test(s) && /尚未|未(?:正式|公开|发|部|上)|未包含|待发|还没/.test(s))
    return requestedShip && !/许可证|后续版本/.test(s);
  if (/尚未安装|未能安装/.test(s))
    return !/先不|暂不|不必|无需|不要|仅改|只改/.test(goal) && (/安装|部署|启用/.test(goal) ||
      /修复|解决/.test(goal) && /安装到(?:日常|生产|目标)环境/.test(s));
  if (/^(?:建议|可选|下一步|后续建议|如需|若|如果)/.test(s)) return false;
  if (/(?:不支持|暂不兼容|仅支持|待适配|尚未适配)/.test(s)) {
    const platform=s.match(/windows|macOS|mac|linux|安卓|移动端|桌面端/i)?.[0];
    return !!(platform && goal.split(/[，。？！；\n]/).some(part=>part.toLowerCase().includes(platform.toLowerCase()) &&
      /修复|适配|支持|实现|解决/.test(part) && !/无需|不用|不必|不要求|暂不/.test(part)));
  }
  // Extra sampling is a caveat. Don't suppress pending acceptance checks
  // for the real environment or an explicitly requested live sample.
  if (/(?:尚缺|缺少|未做|未进行|尚未|未覆盖)(?:额外的?)?(?:真实|线上).{0,10}(?:抽测|抽样)/.test(s))
    return /真实模型|线上模型|抽测|抽样|实测|验收|必要验证/.test(goal) || /必要|必需|待验证|待验收/.test(s);
  if (/(?:尚未|未|待)(?:测试|验证|复测|实测|验收|回归)|未通过验收|未覆盖/.test(s)) {
    if (/长期|持续观察|未来|逐轮调用|额外|后续|长期表现/.test(s) && !/长期|持续观察/.test(goal)) return false;
    if (verifyGoal.test(goal) || /验收|必要|核心|移动端|桌面端|真机|生产环境/.test(s)) return true;
    return !/当前窗口|真实模型|真实长会话|后续|额外|未要求/.test(s);
  }
  if (/^(?:建议|可选|下一步|后续|如需|若|如果)|待观察|可能|风险|限制|授权|信任|审阅|需.{0,8}(?:刷新|重开|重新打开|重启|配对)|打开.{0,8}时间线|仍需更新|热(?:更新|切换|加载)|当前(?:窗口|标签)|未直接核对|未实际滚动/.test(s))
    return /尚未确认|未确认|仍需|未实际/.test(s) && verifyGoal.test(goal) && /真机|当前窗口|当前标签|实际滚动|热切换/.test(goal);
  if (/待确认|待验证|待查|待处理|未完成|尚未(?:修复|实现|解决|执行)|仍需(?:修复|排查)|无法(?:完成|运行)|未能(?:完成|修复)|仍受影响/.test(s)) return true;
  return explicit && /待核实|待解决|阻止|修复中|仍有|还需|仍需|尚缺|缺少|尚未恢复|未生效|没解决|还没完成|无法|报错|卡住|失败|超时|未部署|未修|未重试|没通过|pending|failed/i.test(s);
}

// Shared by the worker and read-only historical projection. A concrete failed
// acceptance check can be recovered from the outcome even if the model omitted it.
export function resolveStatus(note,{question='',answer='',evidence='',stored=false}={}) {
  if (['进行中','已中断'].includes(note.state)) return note;
  const n={...note};
  const answered=!n.action && !n.attempt && !!n.outcome &&
    !/无法(?:读取|访问|获取|查询|完成|分析)|无权访问|缺少权限|未能(?:读取|获取|查询|完成|分析)/.test(n.outcome);
  const consultation=answered && (n.kind==='咨询' || n.kind==='排查' && informationKind(question) ||
    n.kind==='其他' && n.state==='已处理' && !n.remaining && !unresolved(n.outcome) && !reporting(n.outcome));
  const issues=[],limits=segments(n.caveat);
  const advice=n.state==='仅建议';
  const remaining=segments(n.remaining).flatMap(s=>s.split(/(?<=未(?:公开|正式)?发布(?:新版本?|正式版)?|未发版)[，,]/u));
  for (const s of remaining) {
    if (!advice && !consultation && blocking(s,question,true)) issues.push(s);
    else if (!n.outcome?.includes(s) && !/^(无|暂无|无未决项)[。.]?$/.test(s)) limits.push(s);
  }
  if (!consultation && !advice && !issues.length) {
    const problem=segments(n.outcome).find(s=>blocking(s,question,false)) ||
      (evidence && blocking(evidence,question,false) && evidence);
    if (problem) issues.push(problem);
  }
  const combine=xs=>[...new Set(xs)].join('\n').replace(/([。；;])\n/g,'$1').replace(/\n/g,'。')
    .replace(/[；;]$/,'。').slice(0,140);
  if (issues.length) {
    n.remaining=combine(issues);
    n.state='待跟进';
  } else {
    delete n.remaining;
    if (!advice) {
      if (consultation) n.state='已答复';
      else if (n.state==='待跟进' || n.state==='已验证') {
        const proof=answer || n.outcome;
        // Stored notes may retain a retest result omitted from a bounded
        // transcript preview. A new model result cannot validate itself.
        const recorded=stored && n.state==='已验证' && !failed.test(answer) &&
          !/尚未测试|未经验证|未做验证|未执行测试|未运行测试|没有测试通过/.test(answer) && verifiedEvidence(n.outcome);
        n.state=n.outcome && (verifiedEvidence(proof) || recorded) ? '已验证':'已处理';
      }
    }
  }
  if (limits.length) n.caveat=combine(limits);
  if (!n.outcome && !n.action && !n.remaining && n.caveat) {n.outcome=n.caveat;delete n.caveat;}
  return n;
}
export const conjecture = s => hypothetical.test(s) || suggestion.test(s) || negative.test(s);
export const causeLine = /^(?:经(?:排查|确认)[，, ]*)?(?:(?:确认|定位到|已定位到|已确认)?(?:根因|原因)(?:是|为|在于|[：:])|root cause[: ])\s*/i;
export const measurements = /\d\s*(?:%|毫秒|秒|分钟|小时|个|条|次|项|[kmgt]b|ms\b)/i;
export const finding = /^(?:结论|结果|验证|最终|目前|现在|实测|本次)|未发现|没有发现|未见|已解决|恢复正常|无异常|失败|未复现|仍然|无法|不能|不支持|\b(?:result|passed|fixed)\b/i;

// Classify the user's goal before looking at verbs in the reported history.
// A mixed request ("summarize, then fix") still needs implementation evidence.
export function informationKind(request='') {
  const q=request.replace(/[*#\x60]/g,'').trim();
  if (!q || /(?:^|[，,。！？；;\n]|并且|并|然后|同时|顺便|再|接着)(?:请|帮我|把|将|直接|继续|开始|一起|进行|立即|先|也|再|去|给我|务必|需要|一下|\s)*(?:修复|修好|改为|修改|实现|开发|新增|添加|调整|优化|重构|提交|发布|部署|安装|合并(?!汇总|总结))/.test(q)) return;
  if (/效果(?:说明|如何|怎样|怎么样|分析|评估|与局限|和局限)|(?:分析|说明|评估|解释|看看|说说).{0,60}(?:效果|局限|影响|收益|限制)|(?:调研分析|分析调研|复盘|评估一下)|^(?:请|帮我)?(?:评估|调研)|\b(?:assess|evaluate)\b/i.test(q)) return '排查';
  if (/(?:汇总|总结)(?!功能|按钮|模块|界面)|做了什[么麼]|做了哪些|改了什[么麼]|改了哪些|进展梳理|梳理.{0,48}(?:进展|改动|历史|变更)|(?:最近|过去|已合并).{0,24}(?:pr|合并请求).{0,14}(?:内容|变化|有哪些)|\b(?:summari[sz]e|recap|what changed)\b/i.test(q)) return '咨询';
}

// A report can describe code changes without having made them. Apply the
// same rule to new model output and to projections of old saved notes.
export function reportNote(note,questions) {
  if (!questions.length || !questions.every(q=>informationKind(q)) ||
      ['已中断','进行中','仅建议'].includes(note.state)) return note;
  const kind=informationKind(questions.at(-1));
  return {...note,kind,action:'',rationale:'',evolution:'',attempt:''};
}

export function classify(request, action = '') {
  const report=informationKind(request);
  if (report) return report;
  if (action && /失败|出错|异常/.test(request) && execution.test(action)) return '修复';
  if (/修复|解决|修好|报错|乱码|失效|错位|跳回|崩溃|闪退|故障|\b(?:fix|bug)\b/i.test(request)) return '修复';
  if (/选型|选哪个|选哪种|选用|该选|如何选|哪个更/.test(request)) return '选型';
  if (/排查|检查|检测|诊断|监测|定位|追溯|测一次|调查|健康状况/.test(request) || /^(?:已)?(?:对比|监测|读取|抓取|测量)/.test(action)) return '排查';
  if (/实现|新增|增加|设计|开发|重构|添加|优化|调整|升级|部署|安装|合并.{0,18}(?:PR|拉取请求)/i.test(request)) return '开发';
  if (!action && /为什么|是否支持|有何作用|有什么用|怎么理解|是什[么麼]|区别|原理|含义|解释|如何理解|what is|why\b/i.test(request)) return '咨询';
  return '其他';
}

const mechanism = /改(?:为|成|用)|切换(?:为|到|成)|换(?:成|为|用)|替换|降级|回退到|启用|禁用|引入|增加|新增|添加|移除|隔离|嵌入|注入|关联|持久化|(?:创建|建立).{0,20}索引|改写|校验|限制|锁定|互斥锁|加锁|分批|防抖|节流|重试|共享|复用|合并|拆分|设置为|绑定|迁移|保留|映射|拦截|过滤|去重|重写|分离|按.+(?:定位|恢复|排序)|(?:用|将|把).+(?:取代|转为|设为|替代|移到|移至|写入|记录|保存)|\b(?:using|by|replaced|switched|changed .+ to)\b/i;
const approach = /(?:^|已|决定|最终|实际)(?:通过|采用|选用|选定|选择|使用|对比|监测|读取|测量|抓取|分析|在.+(?:前|后))|\b(?:implemented|selected|compared|measured)\b/i;
const execution = /已(?:经)?(?:在.{0,42}?(?:时|前|后|中|内)|采用|使用|改|替换|调整|启用|禁用|关闭|读取|记录|检查|对比|添加|创建|写|保存|切换|重启|移除|删除|合并|将|把|接入|应用|引入|增加|修正|改造)|(?:采用|使用|改成|替换|调整|对比|检查|执行|比较|设置|换成|监测|加上|增加|添加)了|\b(?:changed|replaced|switched|compared|implemented)\b/i;
const delivery = /^(?:目前|现已|已(?:经)?|也已|同时|本次|现在|刚刚|成功|并|我|我们|插件|版本|代码|项目|\s)*(?:完成|更新|升级|安装|发布|部署|上线|打包|提交|编译|重启|运行|执行测试|通过|修复|实现|优化|处理|解决|修改了?代码|保存了?文件|修正了?问题)|^\b(?:updated|released|published|deployed|fixed|completed|ran tests)\b/i;
const version = /(?:已|刚|刚刚)?(?:更新|升级|发布|安装|部署|构建|迭代|打包)(?:了|至|到|为)?.{0,24}\bv?\d+\.\d+|版本号|已发版|已上线/i;

// Ignore table syntax before sentence splitting, including rows from a
// bounded excerpt missing its leading pipe. Preserve inline shell pipelines.
export const tableRow=line=>line.includes('|') && line.replace(/\x60[^\x60\n]*\x60|\\\||\|\|/g,'').includes('|');
export const prose=text=>text.includes('|') ? text.split('\n').map(line=>{
  if (!tableRow(line)) return line;
  // A clipped transcript may run two lines together. Keep only complete
  // prose sentences preceding the first cell, never the dangling fragment.
  return line.slice(0,line.indexOf('|')).match(/^.*[。！？]/u)?.[0] || '';
}).join('\n').trim() : text;

// Score specificity within one attempt. A test count or a release can still
// be a result, but neither supplies a reproducible method by itself.
export function methodScore(s, explicit = false, informational = false) {
  if (!s || tableRow(s) || (informational && !execution.test(s))) return 0;
  // A quoted punctuation-only control is not an interrogative sentence.
  s=s?.replace(/[「“][？?][」”]/g,'问号');
  if (!s || conjecture(s) || failed.test(s) || causeLine.test(s)) return 0;
  if (/^(?:已(?:经)?)?(?:完成了?|做了?|进行了?|实施了?|处理了?|修复了?|修正了?|修改了?|调整了?|更新了?)(?:该|这个|相关|对应|部分|以上|全部)?(?:工作|变更|改动|任务|需求|代码|文件|配置|功能|问题|故障|缺陷|修复|bug)(?:了)?[。.!！]?$/i.test(s)) return 0;
  if (!explicit && !execution.test(s) && /(?:可以|能够|可用于|有助于|就能|通常会)(?:减少|提高|避免|解决|防止|降低|实现|支持|防范|保证|确保)/.test(s)) return 0;
  if (!explicit && !execution.test(s) && (/无法|不能|未发现|不支持/.test(s) ||
      (measurements.test(s) && !approach.test(s) && !/改为|改成|改用|设为|限制为|分批|每批/.test(s)))) return 0;
  if (/^(?:这些|此次|这次)?(?:新增|增加|减少)(?:写入|占用|耗时|流量|用量)|^(?:重启|修复|更新|修改)[前后]/.test(s)) return 0;
  const concrete = mechanism.test(s) || /^已(?:经)?(?:跳过|豁免|排除).{2,}/.test(s);
  if (/^(?:已(?:经)?)?(?:修复(?:完毕|完成)|做完|完成|已做|已处理|搞定|改好|调整完毕|优化完成|修改了?[\d一二三四五六七八九十]+(?:处|行|个文件)|按(?:上述|之前|原|这个|该).*方案)(?:了|代码)?[。.!！]?$/.test(s)) return 0;
  const route = approach.test(s) && !/^(?:已)?通过(?:了|全部|\s*\d|测试|验收|验证)/.test(s);
  if (passed(s) || openIssue.test(s)) return 0;
  if ((delivery.test(s) || version.test(s)) && !route && !/改为|改用|换成|通过.+(?:实现|解决|防止)|(?:采用|基于|利用|使用).+(?:避免|以便|确保)|降级到|替换为|从.+(?:升级|回退|迁移|切换)到/.test(s)) return 0;
  if (!concrete && !route && !execution.test(s)) return explicit ? 1 : 0;
  if (s.replace(/[已了。.!！\s]/g,'').length < 4 && !explicit) return 0;
  return 1 + (concrete ? 4 : 0) + (route ? 3 : 0) + (execution.test(s) ? 2 : 0);
}

export const reporting = s => delivery.test(s) || version.test(s);

export function confirmedCause(s) {
  return causeLine.test(s) && !/可能|疑似|推测|猜测|暂未|尚未|不确定|待确认|[?？]/.test(s)
    ? s.replace(causeLine,'') : '';
}

// Never enqueue a request to manage the timeline itself. In particular, a
// batch request must not create a new gap each time it completes.
export const isBatchRequest = prompt => /^(?:请)?(?:用|使用)?对话时间线补齐本会话/.test(prompt.trim());
export const management = prompt => /^(?:请)?(?:用|使用)?对话时间线(?:仅整理第|补齐本会话|整理本次会话)|^(?:请)?(?:打开|刷新|整理|补齐)(?:本次|当前|这个)?(?:会话的?)?(?:对话)?时间线/.test(prompt.trim());
export const optedOut = prompt => /(?:请勿|不要|别|无需|不必|禁止)(?:把.{0,12})?(?:记录|记入|保存到时间线|生成摘要|写入时间线|总结本轮)|(?:本轮|这一轮|这轮)(?:请)?不记录|\b(?:do not|don't) (?:record|summarize|log)\b/i.test(prompt);
export const skipRecording = prompt => optedOut(prompt) || management(prompt);
